"""体制の人数の上限が、libSQL に保存したあと読み出せる値と一致することの検証。

このドライバは大きな整数を小数として保存する。上限が高すぎると、保存した経歴書を応答の検証で
開けなくなる。低すぎても、保存済みの経歴書を開けなくなる。
標準 SQLite を使う他のテストでは再現しないので、実際の libsql ドライバで確認する。
"""

import pytest
from app.schemas.resume import TeamMember
from pydantic import ValidationError
from sqlalchemy import create_engine, text
from sqlalchemy.pool import NullPool

# libSQL に保存しても整数のまま読み出せる最大値
_MAX_READABLE = 2**63 - 513


@pytest.fixture()
def save_and_load(tmp_path):
    engine = create_engine(f"sqlite+libsql:///{tmp_path}/libsql.db", poolclass=NullPool)
    with engine.connect() as connection:
        connection.execute(text("CREATE TABLE members (count INTEGER NOT NULL)"))

        def _save_and_load(count: int) -> object:
            connection.execute(text("INSERT INTO members VALUES (:count)"), {"count": count})
            return connection.execute(text("SELECT count FROM members")).scalar_one()

        yield _save_and_load


@pytest.mark.parametrize("count", [2**53, _MAX_READABLE])
def test_accepted_count_stays_readable(save_and_load, count: int) -> None:
    """受け付けた人数は、丸められることはあっても、保存後に読み出せる。"""
    accepted = TeamMember(role="SE", count=count).count

    TeamMember(role="SE", count=save_and_load(accepted))


def test_count_unreadable_after_save_is_rejected(save_and_load) -> None:
    """保存すると整数で読み出せなくなる人数は、入力の時点で受け付けない。"""
    assert isinstance(save_and_load(_MAX_READABLE + 1), float)
    with pytest.raises(ValidationError):
        TeamMember(role="SE", count=_MAX_READABLE + 1)
