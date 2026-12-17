"""drop GitHub 連携・ドラフト・通知のテーブルと users.github_token（ADR-0027 ②③）

GitHub 連携（スキル推論・ドラフト生成）と、そのためだけに存在した非同期タスク基盤・
通知を撤去する（ADR-0027）。経歴書本体（resumes 系）・users（github_id）・
agent_daily_usage には触れない。

FK 依存の順（子 → 親）でテーブルを削除する。libSQL は foreign_keys=ON のため、
親（github_skills）を先に落とすと子からの FK 参照で失敗する:
  github_skill_evidence / github_skill_proficiency → github_skills
  github_skill_display_decisions（users のみを参照）
  github_link_cache / resume_draft_cache / notifications（users のみを参照）

users.github_token はインデックス・制約のない素のカラムなので op.drop_column で直接消す。
users は子テーブルから FK 参照される親のため batch_alter_table は使わない
（.claude/rules/backend/database.md）。

Revision ID: 0052_drop_github_link_and_tasks
Revises: 0051_drop_billing
Create Date: 2026-12-16 00:00:00.000000
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0052_drop_github_link_and_tasks"
down_revision: Union[str, None] = "0051_drop_billing"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# 子 → 親の順。github_skills を参照する子テーブルを先に置く。
_TABLES_TO_DROP: tuple[str, ...] = (
    "github_skill_evidence",
    "github_skill_proficiency",
    "github_skills",
    "github_skill_display_decisions",
    "github_link_cache",
    "resume_draft_cache",
    "notifications",
)


def _table_exists(name: str) -> bool:
    conn = op.get_bind()
    result = conn.execute(
        sa.text("SELECT name FROM sqlite_master WHERE type='table' AND name=:name"),
        {"name": name},
    )
    return result.fetchone() is not None


def _column_exists(table: str, column: str) -> bool:
    conn = op.get_bind()
    columns = {col["name"] for col in sa.inspect(conn).get_columns(table)}
    return column in columns


def upgrade() -> None:
    for table in _TABLES_TO_DROP:
        if _table_exists(table):
            op.drop_table(table)
    if _column_exists("users", "github_token"):
        op.drop_column("users", "github_token")


def downgrade() -> None:
    # 撤去した機能のテーブルは派生データ（GitHub から再取得・再生成できる）のため復元しない
    # （no-op / ADR-0027）。users.github_token のみ、スキーマ整合のため列を復元する
    # （値は復元できない。再導入時はユーザに再ログインを求める）。
    op.add_column(
        "users",
        sa.Column("github_token", sa.String(length=255), nullable=True),
    )
