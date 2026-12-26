"""
GitHub ログインの処理をつなぎ、失敗時の HTTP エラーへの変換を担うモジュール。

GitHub との通信は services/auth/github_oauth.py、ユーザーの対応付けは services/auth/github_account.py が担う。
"""

import logging
from typing import NoReturn

from fastapi import status
from fastapi.concurrency import run_in_threadpool
from sqlalchemy.orm import Session

from ...core.errors import ErrorCode, raise_app_error
from ...core.logging_utils import log_event
from ...core.messages import get_error
from ...core.settings import get_github_client_id, get_github_client_secret
from ...models import User
from ...services.auth.github_account import resolve_github_account
from ...services.auth.github_oauth import (
    GitHubOAuthError,
    GitHubUnavailableError,
    GitHubUserInfoError,
    fetch_github_user,
)


def _raise_oauth_failure(exc: GitHubOAuthError) -> NoReturn:
    """GitHub OAuth の失敗をログに残し、対応する HTTP エラーを送出する。"""
    unavailable = isinstance(exc, GitHubUnavailableError)
    status_code = status.HTTP_502_BAD_GATEWAY if unavailable else status.HTTP_401_UNAUTHORIZED
    log_event(
        logging.WARNING,
        "github_oauth_failed",
        reason=exc.reason,
        http_status=status_code,
        status="failed",
    )
    if unavailable:
        raise_app_error(
            status_code=status_code,
            code=ErrorCode.INTERNAL_ERROR,
            message=get_error("auth.github_unavailable"),
            action="時間をおいてもう一度ログインしてください",
        )
    message_key = (
        "auth.github_user_info_failed"
        if isinstance(exc, GitHubUserInfoError)
        else "auth.github_oauth_failed"
    )
    raise_app_error(
        status_code=status_code,
        code=ErrorCode.AUTH_REQUIRED,
        message=get_error(message_key),
        action="GitHub ログインをやり直してください",
    )


async def authenticate_github_user(db: Session, code: str, redirect_uri: str) -> User:
    """GitHub OAuth コードを使ってユーザーを認証する。初回ログインならユーザーを作成する。

    redirect_uri は認可リクエストで指定したものと同じ値を渡すこと。
    """
    client_id = get_github_client_id()
    client_secret = get_github_client_secret()
    if not client_id or not client_secret:
        raise_app_error(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            code=ErrorCode.INTERNAL_ERROR,
            message=get_error("auth.github_oauth_not_configured"),
            action="システム管理者に連絡してください",
        )

    try:
        github_user = await fetch_github_user(
            client_id=client_id,
            client_secret=client_secret,
            code=code,
            redirect_uri=redirect_uri,
        )
    except GitHubOAuthError as exc:
        _raise_oauth_failure(exc)

    # DB の処理は同期なので、イベントループを止めないよう別スレッドで行う。
    return await run_in_threadpool(resolve_github_account, db, github_user)
