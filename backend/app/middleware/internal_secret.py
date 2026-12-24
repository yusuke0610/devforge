"""Cloudflare Pages を経由しない直接アクセスを拒否するミドルウェア。"""

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse, Response

from ..core.messages import get_error
from ..core.security.request_origin import has_internal_secret

# INTERNAL_SECRET 検証をスキップするパス（ヘルスチェックのみ）
_INTERNAL_SECRET_SKIP_PATHS = {"/health"}


class InternalSecretMiddleware(BaseHTTPMiddleware):
    """Cloudflare Pages 以外からの直接アクセスを遮断するミドルウェア。

    Cloudflare Pages の Function（web/functions/_proxy.ts）が X-Internal-Secret ヘッダーを付与し、
    Cloud Run 側で値を照合することで多層防御を実現する。
    local 環境（ENVIRONMENT=local）では検証をスキップする。
    """

    def __init__(self, app, secret: str, env: str) -> None:
        super().__init__(app)
        self._secret = secret
        self._skip = env == "local"

    async def dispatch(self, request: Request, call_next) -> Response:
        if self._skip or request.url.path in _INTERNAL_SECRET_SKIP_PATHS:
            return await call_next(request)

        if not has_internal_secret(request, self._secret):
            return JSONResponse(
                status_code=403,
                content={"detail": get_error("server.direct_access_forbidden")},
            )

        return await call_next(request)
