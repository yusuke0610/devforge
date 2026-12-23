"""DevForge Agent（LLM 機能）の Pydantic スキーマ（ADR-0010 の不変条件 / ADR-0027）。

LLM の結果はフォーム注入用の緩い payload として返し、保存契約（``resume.py`` の
strict なバリデーション）とは分離する。DB は更新せず、フロントがフォーム state へ
注入 → ユーザー確認 → 既存の保存 API を呼ぶ。チャット・ドラフト生成は ADR-0027 で撤去し、
現在は PDF 取り込み（ADR-0024）のみ。
"""

from typing import Literal

from pydantic import BaseModel, Field

# 使用する LLM モデルのエイリアス。ADR-0023 で Haiku 無料一本化へ縮退したため haiku のみ。
# 実モデル ID は services/agent/model_catalog.py の MODEL_CATALOG が正本（キー集合を一致させる）。
AgentModelAlias = Literal["haiku"]


class ResumeImportExperience(BaseModel):
    """PDF から抽出した職歴 1 件（フラット / ADR-0024 v1）。

    日付は YYYY-MM か空文字。``is_current=False`` で ``end_date`` が空なら、終了日を
    読み取れなかったことを表す。フォーム注入用のため全フィールド任意（欠落は空文字）。深いネスト（clients /
    projects / periods / technology_stacks）は v1 では抽出せず、ユーザーがフォームで追記する。
    """

    company: str = ""
    business_description: str = ""
    start_date: str = ""
    end_date: str = ""
    is_current: bool = False
    description: str = ""


class ResumeImportResponse(BaseModel):
    """手持ち PDF 経歴書の抽出結果（ADR-0024）。

    Resume 互換のフォーム注入用 payload。保存契約（schemas/resume.py の strict な
    バリデーション）とは分離し、抽出できた分だけを返す（全フィールド任意・欠落は空）。
    DB は更新せず、フロントがフォーム state へ注入 → ユーザー確認 → 既存の保存 API を呼ぶ。
    email 等の未抽出フィールドはフォームでユーザーが補完する。
    """

    full_name: str = ""
    career_summary: str = ""
    self_pr: str = ""
    experiences: list[ResumeImportExperience] = Field(default_factory=list)

