import logging

from ..core.logging_utils import log_event
from ..core.security.auth import validate_jwt_key_pair
from .migrations import run_migrations


def bootstrap() -> None:
    validate_jwt_key_pair()
    # Turso (libSQL) がデータ永続化を担うため、起動時の DB 復元処理は不要
    run_migrations()
    log_event(logging.INFO, "bootstrap_migration_succeeded")

    from .database import SessionLocal
    from .seed import seed_master_data

    db = SessionLocal()
    try:
        seed_master_data(db)
        log_event(logging.INFO, "bootstrap_seed_succeeded")
    finally:
        db.close()


if __name__ == "__main__":
    bootstrap()
