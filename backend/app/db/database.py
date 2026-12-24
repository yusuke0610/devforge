from typing import Generator

from sqlalchemy import Engine, create_engine, event
from sqlalchemy.engine import ExceptionContext
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import declarative_base, sessionmaker
from sqlalchemy.pool import NullPool

from ..core.settings import build_sqlalchemy_database_url

# Turso (libSQL) 接続 URL を構築する。`TURSO_DATABASE_URL` を `sqlite+libsql://` 形式に変換する
_db_url = build_sqlalchemy_database_url()

# libSQL は HTTP/HTTPS 経由のため SQLAlchemy のコネクションプールは保持せず NullPool を使う
# `check_same_thread` は SQLite ドライバ固有の引数で libSQL では不要
engine = create_engine(
    _db_url,
    poolclass=NullPool,
    pool_pre_ping=True,
)


def _to_integrity_error(context: ExceptionContext) -> IntegrityError | None:
    """ValueError で上がる制約違反を IntegrityError に変換する。それ以外は元の例外のまま通す。"""
    error = context.original_exception
    if not isinstance(error, ValueError) or "constraint failed" not in str(error):
        return None
    # 入力値（経歴書の本文など）をログに残さないため、パラメータは文言に含めない。
    return IntegrityError(context.statement, context.parameters, error, hide_parameters=True)


def apply_libsql_compat(target: Engine) -> None:
    """libsql_experimental が PEP 249 から外れている点を補い、標準ドライバと同じに扱えるようにする。"""
    # `Binary` が無く、SQLAlchemy の LargeBinary bind_processor が `dialect.dbapi.Binary` を
    # 参照した時点で AttributeError になる。標準 DBAPI の `Binary` は単に bytes を生成する
    # コンストラクタなので bytes でシムする。
    if not hasattr(target.dialect.dbapi, "Binary"):
        setattr(target.dialect.dbapi, "Binary", bytes)
    # 制約違反が ValueError で上がり、repository の `except IntegrityError` を素通りする。
    event.listen(target, "handle_error", _to_integrity_error)


if engine.dialect.driver == "libsql":
    apply_libsql_compat(engine)


# expire_on_commit=False: commit 後の attribute 自動 expire を抑止する。
# libSQL (Hrana over HTTP) は idle stream が timeout すると後続 commit が
# `STREAM_EXPIRED` で 400 を返す。SQLAlchemy デフォルトの expire_on_commit=True だと
# 1 回目の commit 後に attribute が expire され、2 回目の commit 時に
# `_collect_update_commands` 内の history 比較で expired attribute を reload する
# SELECT が走り、その SELECT が失効した stream に当たって落ちる。
# バックグラウンドタスクは commit 後の fresh データ参照を必要としないため安全に無効化できる。
SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    expire_on_commit=False,
    bind=engine,
)
Base = declarative_base()


def get_db() -> Generator:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
