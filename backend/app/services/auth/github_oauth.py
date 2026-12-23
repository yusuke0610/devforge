"""GitHub OAuth の外部通信（アクセストークン交換・ユーザー情報取得）。

失敗はドメイン例外で表す。HTTP ステータスとユーザー向けメッセージへの変換は router が担う。
"""

from dataclasses import dataclass
from typing import Any

import httpx

_ACCESS_TOKEN_URL = "https://github.com/login/oauth/access_token"
_USER_URL = "https://api.github.com/user"


class GitHubOAuthError(Exception):
    """GitHub OAuth の失敗。``reason`` はログに残す機械可読コード。"""

    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


class GitHubTokenExchangeError(GitHubOAuthError):
    """GitHub が認可コードを拒否した（期限切れ・使用済み・redirect_uri の不一致など）。"""


class GitHubUserInfoError(GitHubOAuthError):
    """アクセストークンは得られたが、ユーザー情報を取得できなかった。"""


class GitHubUnavailableError(GitHubOAuthError):
    """GitHub と通信できない、または GitHub 側の障害で応答を解釈できない。"""


@dataclass(frozen=True)
class GitHubUser:
    """ログインに使う GitHub ユーザーの情報。"""

    id: int
    login: str


async def _request_json(
    client: httpx.AsyncClient, method: str, url: str, **kwargs: Any
) -> dict[str, Any]:
    """リクエストを送り、JSON オブジェクトの応答を返す。

    Raises:
        GitHubUnavailableError: 通信失敗・5xx・JSON オブジェクト以外の応答。
    """
    try:
        response = await client.request(method, url, **kwargs)
        # 障害時の応答は HTML のことがあり、JSON でも中身はエラー説明なので解釈しない
        if response.is_server_error:
            raise GitHubUnavailableError("github_unavailable")
        data = response.json()
    except (httpx.HTTPError, ValueError) as exc:
        raise GitHubUnavailableError("github_unavailable") from exc
    if not isinstance(data, dict):
        raise GitHubUnavailableError("github_unavailable")
    return data


async def fetch_github_user(
    *, client_id: str, client_secret: str, code: str, redirect_uri: str
) -> GitHubUser:
    """認可コードをアクセストークンに交換し、ログインした GitHub ユーザーを返す。

    redirect_uri は認可リクエストで指定したものと同じ値を渡すこと。

    Raises:
        GitHubTokenExchangeError: 認可コードが拒否された。
        GitHubUserInfoError: ユーザー情報を取得できなかった。
        GitHubUnavailableError: GitHub と通信できない。
    """
    async with httpx.AsyncClient() as client:
        token_data = await _request_json(
            client,
            "POST",
            _ACCESS_TOKEN_URL,
            json={
                "client_id": client_id,
                "client_secret": client_secret,
                "code": code,
                "redirect_uri": redirect_uri,
            },
            headers={"Accept": "application/json"},
        )
        access_token = token_data.get("access_token")
        if not access_token:
            # GitHub が返す固定のコード（bad_verification_code / redirect_uri_mismatch 等）
            raise GitHubTokenExchangeError(str(token_data.get("error", "unknown")))

        user = await _request_json(
            client,
            "GET",
            _USER_URL,
            headers={
                "Authorization": f"Bearer {access_token}",
                "Accept": "application/vnd.github+json",
            },
        )

    github_id = user.get("id")
    login = user.get("login")
    if not github_id or not login:
        raise GitHubUserInfoError("user_info_unavailable")
    return GitHubUser(id=github_id, login=login)
