from fastapi import Header, HTTPException, status
from slowapi import Limiter

from ..messages import get_error
from ..settings import get_admin_token
from .constant_time import constant_time_equals
from .request_origin import resolve_client_ip

# エンドポイント個別のレート制限（@limiter.limit）に使う。
# 全体の既定値は middleware/rate_limit.py が別にかける。default_limits は指定しても効かない。
# 既定は URL ごとに数えるため、パスに ID が入るエンドポイントでは URL を変えて回避できる。関数ごとに数える。
limiter = Limiter(key_func=resolve_client_ip, key_style="endpoint")


def verify_admin_token(
    authorization: str | None = Header(default=None),
) -> None:
    configured_token = get_admin_token()
    if not configured_token:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=get_error("server.admin_token_not_configured"),
        )

    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=get_error("server.bearer_token_missing"),
        )

    provided_token = authorization.removeprefix("Bearer ").strip()
    if not constant_time_equals(provided_token, configured_token):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=get_error("auth.forbidden"),
        )
