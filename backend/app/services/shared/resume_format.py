"""
職務経歴書フォーマット用の共通ユーティリティ。

PDF（HTML 経由）と Markdown の両ジェネレータで重複していた
- 技術スタックカテゴリの日本語ラベル
- dict / ORM 両対応の属性アクセス
- 技術スタックのカテゴリ別グルーピング

を集約する。

注意:
- 期間表示の `format_period` は PDF（「YYYY 年 MM 月〜現在」）と Markdown（「YYYY-MM - 現在」）で
  意図的に出力フォーマットが異なる。共通化すると出力崩れが起きるためここには置かない。
- HTML エスケープと Markdown エスケープも別物のためここでは扱わない。
- ここに置くのは「表示形式に依存しない処理」だけ。ラベル付けや HTML/Markdown 組み立ては
  各ジェネレータ側に残す（同じ処理を両者で別々に持つと片方だけ乖離する事故を防ぐ）。
- 旧スキーマ（scale / 取引先の無い projects）の変換は、入力を受け取る schemas/resume.py が行う。
"""

from collections.abc import Iterable
from typing import Any

#: 技術スタックカテゴリの日本語ラベル。PDF / Markdown で共通利用する。
#: 画面の表示名（web/src/constants.ts）と同じにする（tests/test_technology_category_sync.py が検証）。
CATEGORY_LABELS: dict[str, str] = {
    "language": "言語",
    "framework": "FW",
    "os": "OS",
    "db": "DB",
    "cloud_provider": "クラウド",
    "container": "コンテナ",
    "iac": "IaC",
    "vcs": "バージョン管理",
    "ci_cd": "CI/CD",
    "project_tool": "プロジェクトツール",
    "monitoring": "監視・可観測性",
    "middleware": "ミドルウェア",
    "ai_agent": "AIエージェント",
}


def attr(obj: Any, key: str, default: Any = "") -> Any:
    """dict / ORM オブジェクト両対応の属性アクセスヘルパ。"""
    if isinstance(obj, dict):
        return obj.get(key, default)
    return getattr(obj, key, default)


def group_stacks_by_category(stacks: Iterable[Any]) -> dict[str, list[str]]:
    """technology_stacks を ``{category: [name, ...]}`` にグルーピングする（dict / ORM 両対応）。

    最初に出現した category の順序を保持する。表示用ラベル付けは呼び出し側が行う。
    """
    grouped: dict[str, list[str]] = {}
    for st in stacks:
        grouped.setdefault(attr(st, "category"), []).append(attr(st, "name"))
    return grouped
