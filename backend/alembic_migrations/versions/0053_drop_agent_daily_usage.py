"""drop agent_daily_usage（ADR-0029）

PDF の AI 自動入力を撤去したため、その 1 日の利用回数を数えていたテーブルを削除する。
他のテーブルから参照されていない（users を参照する側）ので、そのまま DROP できる。

Revision ID: 0053_drop_agent_daily_usage
Revises: 0052_drop_github_link_and_tasks
Create Date: 2026-12-23 00:00:00.000000
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0053_drop_agent_daily_usage"
down_revision: Union[str, None] = "0052_drop_github_link_and_tasks"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_table("agent_daily_usage")


def downgrade() -> None:
    # 0050 の downgrade がこのテーブルの存在を前提にするため、空のテーブルとして作り直す
    # （利用回数の記録は戻らない）。
    op.create_table(
        "agent_daily_usage",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("user_id", sa.String(length=36), nullable=False),
        sa.Column("usage_date", sa.Date(), nullable=False),
        sa.Column("request_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"]),
        sa.UniqueConstraint("user_id", "usage_date", name="uq_agent_daily_usage_user_date"),
    )
