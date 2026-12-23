"""Agent（LLM）構造化出力の共通部品（tool 定義・Ollama 向けスキーマ変換・文字数上限）。

機能ごとの出力スキーマ（現在は resume_import/output_schema.py のみ / ADR-0027）が
本モジュールの ``SCOPE_FIELDS``（経歴書フィールドの文字数上限）を参照し、LLM クライアントが
``build_tool_definition`` / ``to_portable_schema`` を使う。プロンプト（app/prompts/agent_*.md）
には機械検証不能な制約（品質基準・捏造禁止・思考ステップ）のみを書く（ADR-0010「制約の責務分離」）。

注意: Anthropic の非 strict tool use は maxLength を API 側で強制しない（モデルへの
助言扱い）。Ollama（llama.cpp の format → GBNF 文法変換）は maxLength / maxItems を
解釈できず文法変換自体が失敗するため、to_portable_schema で数値制約を除去してから渡す
（ADR-0013）。いずれの経路でも文字数上限の実強制は各機能のパース処理が担う（二重防衛）。
maxLength は JSON Schema 仕様どおり Unicode 文字数（日本語の len() と一致）。
"""

from typing import cast

# LLM に渡す tool の名前と説明。モデルが役割を判断する材料になるため、
# プロンプト（prompts/agent_resume_import.md）の「抽出・転記」と食い違わせないこと。
TOOL_NAME = "extract_resume"
TOOL_DESCRIPTION = "職務経歴書のテキストから抽出した氏名・職務要約・自己PR・職歴を返す"

# 経歴書フィールドの文字数上限（SSoT。schemas/resume.py の max_length と一致させる。
# チャット撤去（ADR-0027）前はスコープごとの編集許可フィールドを兼ねていた名残でスコープ単位の構造）
SCOPE_FIELDS: dict[str, dict[str, int]] = {
    "career_summary": {"career_summary": 2000},
    "self_pr": {"self_pr": 2000},
    "project": {"description": 4500, "role": 200},
    "experience": {"business_description": 200, "description": 4500},
}


def build_tool_definition(input_schema: dict) -> dict:
    """Anthropic Messages API に渡す tool 定義を構築する。"""
    return {
        "name": TOOL_NAME,
        "description": TOOL_DESCRIPTION,
        "input_schema": input_schema,
    }


def to_portable_schema(schema: dict, *, drop_additional_properties: bool = False) -> dict:
    """出力スキーマを、Ollama の構造化出力（``format``）に通る形へ変換する。

    Ollama ``format``（llama.cpp の GBNF 文法変換）は ``maxLength`` / ``maxItems`` で
    文法変換が壊れるため、これらを再帰的に除去する（上限の実強制は各機能のパース処理が担う /
    二重防衛）。``drop_additional_properties`` は ``additionalProperties`` も除去するオプション
    （既定 False）。

    Anthropic（tool use）は maxLength を解釈できるため元スキーマをそのまま使い、
    本関数は通さない。本番は Anthropic のみ・本関数はローカル開発の Ollama 経路専用（ADR-0023）。
    """
    strip_keys = {"maxLength", "maxItems"}
    if drop_additional_properties:
        strip_keys = strip_keys | {"additionalProperties"}
    # _strip_constraints は object を返すが、dict 入力に対しては dict を返す。
    return cast(dict, _strip_constraints(schema, strip_keys))


def _strip_constraints(node: object, strip_keys: set[str]) -> object:
    """strip_keys のキーを再帰的に除去したコピーを返す（破壊しない）。"""
    if isinstance(node, dict):
        return {
            key: _strip_constraints(value, strip_keys)
            for key, value in node.items()
            if key not in strip_keys
        }
    if isinstance(node, list):
        return [_strip_constraints(item, strip_keys) for item in node]
    return node
