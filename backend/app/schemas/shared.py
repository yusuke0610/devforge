"""複数のスキーマで使う型。"""

from typing import Literal

# 技術カテゴリ。経歴書の技術スタックと技術スタックマスタが同じ種類を使う。
TechnologyStackCategory = Literal[
    "language",
    "framework",
    "os",
    "db",
    "cloud_provider",
    "container",
    "iac",
    "vcs",
    "ci_cd",
    "project_tool",
    "monitoring",
    "middleware",
    "ai_agent",
]
