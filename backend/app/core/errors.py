import logging
from collections.abc import Mapping
from enum import Enum
from typing import Any, NoReturn
from uuid import uuid4

from fastapi import HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict

from .messages import get_error

logger = logging.getLogger(__name__)


class ErrorCode(str, Enum):
    """API エラーレスポンスの共通エラーコード。

    本 enum は FE 側の ``web/src/constants/errorCodes.ts:ERROR_CODES`` および
    ``web/src/constants/errorMessages.ts:ERROR_CONFIG`` のキー集合と一致させること。
    片方だけ変更すると FE 側で ``INTERNAL_ERROR`` にサイレント fallback して
    適切なメッセージと recovery action が表示されなくなる。

    新しいコードを追加する手順:
      1. 本 enum に値を追加
      2. ``web/src/constants/errorCodes.ts:ERROR_CODES`` に文字列を追加
      3. ``web/src/constants/errorMessages.ts:ERROR_CONFIG`` にメッセージと recovery を追加

    本 enum と ``ERROR_CODES`` の集合一致は ``scripts/lint-env-keys.sh``
    （``make lint-env-keys`` / CI の test-backend ジョブ）で機械検証する。
    FE 側の型縛りは FE 内で完結し BE 起点の追加漏れを拾えないため、それを補う。
    """

    # 認証
    AUTH_EXPIRED = "AUTH_EXPIRED"
    AUTH_REQUIRED = "AUTH_REQUIRED"
    # バリデーション
    VALIDATION_ERROR = "VALIDATION_ERROR"
    # アプリケーション全体
    RATE_LIMITED = "RATE_LIMITED"
    # サーバー
    INTERNAL_ERROR = "INTERNAL_ERROR"


class AppErrorResponse(BaseModel):
    code: ErrorCode
    message: str
    action: str | None = None
    retry_after: int | None = None
    error_id: str | None = None

    model_config = ConfigDict(use_enum_values=True)


def generate_error_id() -> str:
    """Cloud Logging と突合しやすい短いエラー ID を生成する。"""
    return uuid4().hex[:12]


def build_app_error_response(
    *,
    code: ErrorCode,
    message: str,
    action: str | None = None,
    retry_after: int | None = None,
    error_id: str | None = None,
) -> AppErrorResponse:
    return AppErrorResponse(
        code=code,
        message=message,
        action=action,
        retry_after=retry_after,
        error_id=error_id,
    )


def error_response(
    status_code: int,
    payload: AppErrorResponse,
    *,
    log_message: str = "HTTPエラー応答",
    reason: str | None = None,
    exc: Exception | None = None,
    headers: Mapping[str, str] | None = None,
) -> JSONResponse:
    """エラー応答を作り、同じ error_id でログに残す。

    エラーを返す場所（例外ハンドラー・ミドルウェア）はすべてこれを使い、応答とログの形を揃える。
    """
    payload = payload.model_copy(update={"error_id": payload.error_id or generate_error_id()})
    extra: dict[str, Any] = {
        "http_status": status_code,
        "error_id": payload.error_id,
        "status": "failed",
    }
    if reason:
        extra["reason"] = reason
    level = logging.ERROR if status_code >= 500 else logging.WARNING
    logger.log(level, log_message, exc_info=exc, extra=extra)
    return JSONResponse(
        status_code=status_code,
        content=payload.model_dump(exclude_none=True),
        headers=headers,
    )


def forbidden_response(message: str) -> JSONResponse:
    """ミドルウェアがリクエストを拒否するときの 403。例外ハンドラーの外側なので raise は使えない。"""
    return error_response(
        403, build_app_error_response(code=infer_error_code(403), message=message)
    )


def rate_limited_response() -> JSONResponse:
    """レート制限を超えたときの 429。ログの文言はアラートの集計対象（rate_limits.tf）。"""
    return error_response(
        429,
        build_app_error_response(
            code=ErrorCode.RATE_LIMITED,
            message=get_error("server.rate_limited"),
            action="しばらく待ってから再試行してください",
        ),
        log_message="rate_limit_exceeded",
    )


def raise_app_error(
    *,
    status_code: int,
    code: ErrorCode,
    message: str,
    action: str | None = None,
    retry_after: int | None = None,
    headers: dict[str, str] | None = None,
) -> NoReturn:
    raise HTTPException(
        status_code=status_code,
        detail=build_app_error_response(
            code=code,
            message=message,
            action=action,
            retry_after=retry_after,
        ).model_dump(exclude_none=True),
        headers=headers,
    )


def infer_error_code(status_code: int, detail: Any = None) -> ErrorCode:
    """detail に含まれる code、無ければ HTTP ステータスからエラーコードを推定する。"""
    if isinstance(detail, dict) and isinstance(detail.get("code"), str):
        try:
            return ErrorCode(detail["code"])
        except ValueError:
            logger.debug("未知のエラーコードのため HTTP ステータスから推定: %s", detail["code"])

    if status_code == 401:
        return ErrorCode.AUTH_REQUIRED
    if status_code == 429:
        return ErrorCode.RATE_LIMITED
    if status_code in (400, 403, 404, 405, 409, 422):
        return ErrorCode.VALIDATION_ERROR
    return ErrorCode.INTERNAL_ERROR


def normalize_http_exception_detail(
    *,
    status_code: int,
    detail: Any,
) -> AppErrorResponse:
    """FastAPI の既存 HTTPException を AppErrorResponse に正規化する。"""
    if isinstance(detail, dict) and isinstance(detail.get("code"), str) and isinstance(
        detail.get("message"), str
    ):
        return AppErrorResponse.model_validate(detail)

    if isinstance(detail, str):
        message = detail
    elif detail is None:
        message = "予期しないエラーが発生しました。"
    else:
        message = str(detail)

    return build_app_error_response(
        code=infer_error_code(status_code, detail),
        message=message,
    )

