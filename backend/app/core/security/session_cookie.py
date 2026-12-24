"""認証セッション Cookie の名前・有効期間・読み取り。

アクセストークンとリフレッシュトークンを、JSON で 1 つの HttpOnly Cookie にまとめて保持する。
発行と削除は routers/auth/token_manager.py が行う。
"""

import json
import logging
from typing import Any

from starlette.requests import Request

logger = logging.getLogger(__name__)

SESSION_COOKIE_NAME = "session"

# リフレッシュトークンの有効期間。Cookie（session / CSRF）もこれに合わせる
REFRESH_TOKEN_EXPIRE_DAYS = 7
SESSION_COOKIE_MAX_AGE = REFRESH_TOKEN_EXPIRE_DAYS * 24 * 60 * 60


def has_session_cookie(request: Request) -> bool:
    """session Cookie が付いているかを返す（中身は検証しない）。"""
    return bool(request.cookies.get(SESSION_COOKIE_NAME))


def read_session_cookie(request: Request) -> dict[str, Any] | None:
    """session Cookie の中身を返す。Cookie が無い・壊れている場合は None を返す。"""
    raw = request.cookies.get(SESSION_COOKIE_NAME)
    if not raw:
        return None
    try:
        data = json.loads(raw)
    except (ValueError, RecursionError):
        # 深く入れ子にした JSON は RecursionError になる
        logger.debug("session Cookie の JSON パースに失敗", exc_info=True)
        return None
    return data if isinstance(data, dict) else None
