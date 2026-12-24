"""
認証エンドポイント定義。

各関数は薄いラッパーとして実装し、ロジックはサブモジュールに委譲する。
"""

import logging

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from ...core.errors import ErrorCode, raise_app_error
from ...core.messages import get_error
from ...core.security.auth import (
    _decode_token,
    get_current_user,
    verify_refresh_token,
)
from ...core.security.dependencies import limiter
from ...core.settings import get_callback_base_url
from ...db import get_db
from ...models import User
from ...repositories import UserRepository
from ...schemas import GitHubCallbackRequest, GitHubLoginUrlResponse, TokenResponse
from .github_auth import authenticate_github_user
from .oauth_flow import (
    begin_github_oauth,
    get_frontend_origin,
    resolve_frontend_url_from_request,
    validate_github_oauth_state,
)
from .token_manager import (
    GITHUB_OAUTH_SESSION_COOKIE,
    clear_auth_cookies,
    delete_oauth_state_cookie,
    extract_refresh_token_from_session,
    read_oauth_state_cookie,
    set_auth_cookies,
    set_oauth_state_cookie,
)

# GitHub OAuth Callback URL のパス
# /github/callback はフロントの React ルートで受け取り、POST /auth/github/callback でトークン交換する。
# Cloudflare Pages（web/functions/）が Cloud Run へ転送するのは /auth/* などだけなので、
# GitHub がリダイレクトする /github/callback は SPA フォールバックで React が処理する。
GITHUB_CALLBACK_PATH = "/github/callback"

router = APIRouter(prefix="/auth", tags=["auth"])
logger = logging.getLogger(__name__)


def _to_token_response(user: User) -> TokenResponse:
    """ログイン中のユーザーを応答の形にする。"""
    return TokenResponse(username=user.username, is_github_user=user.github_id is not None)


@router.post("/refresh", response_model=TokenResponse)
@limiter.limit("20/minute")
def refresh(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> TokenResponse:
    """リフレッシュトークンで新しいアクセストークンを発行する。"""
    token = extract_refresh_token_from_session(request)
    if not token:
        raise_app_error(
            status_code=status.HTTP_401_UNAUTHORIZED,
            code=ErrorCode.AUTH_REQUIRED,
            message=get_error("auth.login_required"),
            action="ログインし直してください",
        )
    user_id, jti = verify_refresh_token(token)

    user = UserRepository(db).get_by_id(user_id)
    if not user:
        raise_app_error(
            status_code=status.HTTP_401_UNAUTHORIZED,
            code=ErrorCode.AUTH_REQUIRED,
            message=get_error("auth.user_not_found"),
            action="ログインし直してください",
        )

    # DB の refresh_jti と一致しない場合は失効済みとして拒否する
    if user.refresh_jti != jti:
        raise_app_error(
            status_code=status.HTTP_401_UNAUTHORIZED,
            code=ErrorCode.AUTH_EXPIRED,
            message=get_error("auth.invalid_token"),
            action="ログインし直してください",
        )

    set_auth_cookies(response, user, db)
    return _to_token_response(user)


@router.post("/logout", status_code=204)
@limiter.limit("20/minute")
def logout(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> None:
    """ログアウト処理。DB の refresh_jti を無効化し Cookie を削除する。
    トークン解析が失敗した場合でも Cookie を削除して 204 を返す。
    session Cookie が無い要求では何もせず 204 を返す。
    """
    # 別サイトからの要求には Cookie が付かない（SameSite=Lax）。それでも応答の Cookie 削除は
    # ブラウザーで有効になりうるため、返さない。
    if not request.cookies.get(GITHUB_OAUTH_SESSION_COOKIE):
        return

    token = extract_refresh_token_from_session(request)
    if token:
        try:
            payload = _decode_token(token)
            user_id: str | None = payload.get("sub")
            if user_id:
                user = UserRepository(db).get_by_id(user_id)
                if user:
                    UserRepository(db).update_refresh_jti(user, None)
        except HTTPException:
            logger.debug("ログアウト時のトークン解析に失敗（Cookie 削除を継続）", exc_info=True)
    clear_auth_cookies(response)


@router.get("/me", response_model=TokenResponse)
@limiter.limit("60/minute")
def me(request: Request, current_user=Depends(get_current_user)) -> TokenResponse:
    """現在のログインユーザー情報を返す。"""
    return _to_token_response(current_user)


@router.get("/github/login-url", response_model=GitHubLoginUrlResponse)
@limiter.limit("10/minute")
def github_login_url(
    request: Request,
    response: Response,
    return_to: str | None = None,
) -> GitHubLoginUrlResponse:
    """GitHub OAuth 認可 URL と state を返す。

    state は HttpOnly Cookie に保存し、コールバックでサーバー側照合する（CSRF 対策の正本）。
    レスポンスの state はフロントの sessionStorage 照合（多層防御）にも併用する。
    """
    frontend_url = resolve_frontend_url_from_request(request, return_to)
    authorization_url, state = begin_github_oauth(request, frontend_url)
    set_oauth_state_cookie(response, state)
    return GitHubLoginUrlResponse(authorization_url=authorization_url, state=state)


@router.post("/github/callback", response_model=TokenResponse)
@limiter.limit("5/minute")
async def github_callback(
    request: Request,
    response: Response,
    payload: GitHubCallbackRequest,
    db: Session = Depends(get_db),
) -> TokenResponse:
    """GitHub OAuth コードを受け取り、認証 Cookie を発行する。

    state は認可開始時に発行した HttpOnly Cookie とサーバー側で照合する（CSRF 対策）。
    フロントの sessionStorage 照合に依存せず API 直叩きのログイン CSRF を防ぐ。
    redirect_uri は GitHub OAuth App の登録値 (`/github/callback`) と一致させる必要がある。
    """
    # CSRF 対策: Cookie の state と body の state を照合（欠落・不一致は 401）
    validate_github_oauth_state(read_oauth_state_cookie(request), payload.state)

    frontend_url = resolve_frontend_url_from_request(request)
    callback_base = get_callback_base_url() or get_frontend_origin(frontend_url)
    redirect_uri = f"{callback_base}{GITHUB_CALLBACK_PATH}"
    user = await authenticate_github_user(db, payload.code, redirect_uri)
    set_auth_cookies(response, user, db)
    # 照合済みの state Cookie を破棄（使い捨て・リプレイ防止）
    delete_oauth_state_cookie(response)
    return _to_token_response(user)
