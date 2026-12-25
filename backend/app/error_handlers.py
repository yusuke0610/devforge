"""例外を、共通のエラー形式（AppErrorResponse）の応答に変換するハンドラー。"""

from fastapi import FastAPI, Request
from fastapi import HTTPException as FastAPIHTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded
from starlette.exceptions import HTTPException

from .core.errors import (
    ErrorCode,
    build_app_error_response,
    error_response,
    normalize_http_exception_detail,
    rate_limited_response,
)
from .core.messages import get_error
from .core.validation_errors import validation_error_message, validation_error_reason
from .middleware.request_id import REQUEST_ID_HEADER, request_context

# ルーティングの失敗はフレームワークが英語の文言で送出するため、日本語に置き換える
_ROUTING_ERROR_MESSAGE_KEYS = {
    404: "server.url_not_found",
    405: "server.method_not_allowed",
}


async def _handle_rate_limit(_request: Request, _exc: RateLimitExceeded) -> JSONResponse:
    return rate_limited_response()


async def _handle_validation_error(_request: Request, exc: RequestValidationError) -> JSONResponse:
    errors = exc.errors()
    return error_response(
        422,
        build_app_error_response(
            code=ErrorCode.VALIDATION_ERROR,
            message=validation_error_message(errors),
            action="入力内容を見直して再試行してください",
        ),
        log_message="リクエストバリデーションエラー",
        reason=validation_error_reason(errors),
    )


async def _handle_http_exception(_request: Request, exc: HTTPException) -> JSONResponse:
    detail = exc.detail
    # アプリのコードは FastAPI 側の HTTPException を送出する。それ以外はルーティングの失敗
    if not isinstance(exc, FastAPIHTTPException) and exc.status_code in _ROUTING_ERROR_MESSAGE_KEYS:
        detail = get_error(_ROUTING_ERROR_MESSAGE_KEYS[exc.status_code])
    return error_response(
        exc.status_code,
        normalize_http_exception_detail(status_code=exc.status_code, detail=detail),
        headers=exc.headers,
    )


async def _handle_unexpected_error(request: Request, exc: Exception) -> JSONResponse:
    with request_context(request) as request_id:
        return error_response(
            500,
            build_app_error_response(
                code=ErrorCode.INTERNAL_ERROR,
                message=get_error("server.internal_error"),
                action="ページを再読み込みして、解消しない場合は時間を置いて再試行してください",
            ),
            log_message="未処理例外",
            exc=exc,
            headers={REQUEST_ID_HEADER: request_id},
        )


def register_error_handlers(app: FastAPI) -> None:
    """アプリに例外ハンドラーを登録する。"""
    app.exception_handler(RateLimitExceeded)(_handle_rate_limit)
    app.exception_handler(RequestValidationError)(_handle_validation_error)
    # starlette 側に登録する。FastAPI 側（派生クラス）だけだと、存在しないパスなどの 404 / 405 を拾えない
    app.exception_handler(HTTPException)(_handle_http_exception)
    app.exception_handler(Exception)(_handle_unexpected_error)
