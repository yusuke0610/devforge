"""リクエスト ID ミドルウェア。

受信リクエストごとに一意の X-Request-ID を付与し、ContextVar に格納する。
すべてのログは CloudLoggingFormatter が ContextVar から request_id を自動注入するため、
各モジュールで明示的に extra={"request_id": ...} を書く必要はない。

不正アクセス追跡のため、client_ip / path / method も ContextVar に格納し、
ログから攻撃元 IP・対象パスを後追いできるようにする。

処理フロー:
  1. X-Request-ID リクエストヘッダーが存在すれば使用、なければ UUID4 を生成
  2. request_id_var / client_ip_var / request_path_var / request_method_var に格納
  3. レスポンスヘッダーに X-Request-ID を付与して返す

未処理例外のハンドラー（error_handlers.py）は、このミドルウェアの外側で動く。その時点では ContextVar が
元に戻っているため、ハンドラー側も request_context() を使って同じ値を設定し直す。
"""

import uuid
from collections.abc import Iterator
from contextlib import contextmanager

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response

from ..core.context import (
    client_ip_var,
    request_id_var,
    request_method_var,
    request_path_var,
)
from ..core.security.request_origin import resolve_client_ip

REQUEST_ID_HEADER = "X-Request-ID"


@contextmanager
def request_context(request: Request) -> Iterator[str]:
    """リクエストの追跡情報を ContextVar に設定し、リクエスト ID を返す。

    ID は request.state に残すため、同じリクエストで何度使っても同じ値になる。
    """
    request_id = getattr(request.state, "request_id", None)
    if request_id is None:
        request_id = request.headers.get(REQUEST_ID_HEADER) or str(uuid.uuid4())
        request.state.request_id = request_id
    tokens = [
        (var, var.set(value))
        for var, value in (
            (request_id_var, request_id),
            (client_ip_var, resolve_client_ip(request)),
            (request_path_var, request.url.path),
            (request_method_var, request.method),
        )
    ]
    try:
        yield request_id
    finally:
        for var, token in tokens:
            var.reset(token)


class RequestIDMiddleware(BaseHTTPMiddleware):
    """X-Request-ID と攻撃追跡用メタデータをリクエスト/レスポンスに付与するミドルウェア。"""

    async def dispatch(self, request: Request, call_next) -> Response:
        with request_context(request) as request_id:
            response = await call_next(request)
        response.headers[REQUEST_ID_HEADER] = request_id
        return response
