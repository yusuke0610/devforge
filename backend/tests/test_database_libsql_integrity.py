"""libsql_experimental の制約違反を IntegrityError として扱えることの検証。

このドライバは制約違反を DBAPI の例外ではなく ValueError で上げるため、変換しないと
repository の `except IntegrityError` が本番（Turso）でだけ素通りする。
標準 SQLite を使う他のテストでは再現しないので、実際の libsql ドライバで確認する。
"""

import pytest
from app.db.database import apply_libsql_compat
from sqlalchemy import create_engine, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.pool import NullPool


@pytest.fixture()
def libsql_connection(tmp_path):
    engine = create_engine(f"sqlite+libsql:///{tmp_path}/libsql.db", poolclass=NullPool)
    apply_libsql_compat(engine)
    with engine.connect() as connection:
        connection.execute(text("CREATE TABLE items (name TEXT NOT NULL UNIQUE)"))
        connection.execute(text("INSERT INTO items VALUES ('既存の値')"))
        connection.commit()
        yield connection


@pytest.mark.parametrize(
    ("name", "constraint"),
    [("既存の値", "UNIQUE constraint failed"), (None, "NOT NULL constraint failed")],
)
def test_constraint_violation_is_integrity_error(libsql_connection, name, constraint):
    with pytest.raises(IntegrityError, match=constraint):
        libsql_connection.execute(text("INSERT INTO items VALUES (:name)"), {"name": name})


def test_integrity_error_does_not_expose_parameters(libsql_connection):
    """経歴書の本文などがログに残らないよう、例外の文言に入力値を含めない。"""
    with pytest.raises(IntegrityError) as exc_info:
        libsql_connection.execute(text("INSERT INTO items VALUES (:name)"), {"name": "既存の値"})
    assert "既存の値" not in str(exc_info.value)


def test_other_driver_errors_are_not_converted(libsql_connection):
    """制約違反ではないエラーまで IntegrityError にすると、原因を取り違える。"""
    with pytest.raises(ValueError, match="no such table"):
        libsql_connection.execute(text("SELECT * FROM missing_table"))
