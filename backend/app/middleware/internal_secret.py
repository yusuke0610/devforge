"""Cloudflare Pages を経由しない直接アクセスを拒否するミドルウェア。"""

import secrets

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse, Response

# INTERNAL_SECRET 検証をスキップするパス（ヘルスチェックのみ）
_INTERNAL_SECRET_SKIP_PATHS = {"/health"}
_INTERNAL_SECRET_HEADER = "x-internal-secret"


class InternalSecretMiddleware(BaseHTTPMiddleware):
    """Cloudflare Pages 以外からの直接アクセスを遮断するミドルウェア。

    CF Pages の Functions が X-Internal-Secret ヘッダーを付与し、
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

        incoming = request.headers.get(_INTERNAL_SECRET_HEADER, "")
        # 比較時間から値を推測されないよう compare_digest を使う
        if not self._secret or not secrets.compare_digest(incoming, self._secret):
            return JSONResponse(status_code=403, content={"detail": "forbidden"})

        return await call_next(request)
