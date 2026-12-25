"""全エンドポイントに既定のレート制限をかけるミドルウェア。"""

from limits import parse
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response

from ..core.errors import rate_limited_response
from ..core.security.dependencies import limiter
from ..core.security.request_origin import resolve_client_ip

# 1 つの IP から送れる回数。パスを変えて回避されないよう、全エンドポイントの合計で数える。
# より厳しくしたいエンドポイントには @limiter.limit を付ける（両方の制限がかかる）。
_DEFAULT_LIMIT = parse("300/minute")


class DefaultRateLimitMiddleware(BaseHTTPMiddleware):
    """IP ごとの合計回数が既定の上限を超えたら 429 を返す。

    slowapi の SlowAPIMiddleware は使わない。include_router で登録したルートを見つけられず、
    default_limits が黙って無効になるため。
    """

    async def dispatch(self, request: Request, call_next) -> Response:
        if not limiter.limiter.hit(_DEFAULT_LIMIT, "default", resolve_client_ip(request)):
            return rate_limited_response()
        return await call_next(request)
