"""routers/auth/oauth_flow とそれを経由する GitHub OAuth フローの統合テスト。

ユニット部:
- state 検証
- frontend URL のスキーム / netloc / CORS_ORIGINS 検証

統合部:
- /auth/github/login-url の authorization_url / state / redirect_uri
- /auth/github/callback のトークン交換と Cookie 発行
"""

import asyncio
import json
import logging
import os
from http.cookies import SimpleCookie
from unittest.mock import patch
from urllib.parse import parse_qs, urlparse

import httpx
import jwt
import pytest
from app.models import User
from app.routers.auth.oauth_flow import (
    normalize_frontend_url,
    validate_github_oauth_state,
)
from app.routers.auth.token_manager import GITHUB_OAUTH_STATE_COOKIE
from fastapi import HTTPException
from sqlalchemy import event, select

from conftest import _test_public_key


def _seed_oauth_state(client, state: str) -> None:
    """認可開始で発行される state Cookie を擬似的にセットする。

    TestClient は Secure Cookie を http で再送しないため、ラウンドトリップではなく
    手動セットで state Cookie を用意する（conftest の auth_header と同じ方式）。
    """
    client.cookies.set(GITHUB_OAUTH_STATE_COOKIE, state)


def _post_callback(client, *, state: str = "matching-state", headers: dict | None = None):
    """GitHub から戻った後のコールバックを送る。既定は Cloud Run 経由のヘッダ。"""
    return client.post(
        "/auth/github/callback",
        json={"code": "test-code", "state": state},
        headers=headers
        or {"Host": "devforge-dev-XXXXX-an.a.run.app", "X-Forwarded-Proto": "https"},
    )


def _find_set_cookie(response, name: str) -> str:
    """レスポンスの Set-Cookie 群から指定 Cookie 名のヘッダ 1 行を返す（無ければ ""）。

    複数 Cookie がマージされた文字列ではなく個別エントリで検証したい時に使う
    （他 Cookie の属性を誤って拾わないため）。
    """
    prefix = f"{name}="
    for key, value in response.headers.multi_items():
        if key.lower() == "set-cookie" and value.startswith(prefix):
            return value
    return ""


# ── state 検証テスト ─────────────────────────────────────────────────────


def test_validate_state_success() -> None:
    """state が一致する場合は例外が発生しないこと。"""
    validate_github_oauth_state("abc123", "abc123")


def test_validate_state_mismatch_raises_401() -> None:
    """state が不一致の場合は HTTP 401 が発生すること。"""
    with pytest.raises(HTTPException) as exc_info:
        validate_github_oauth_state("abc123", "xyz789")
    assert exc_info.value.status_code == 401


def test_validate_state_missing_stored_raises_401() -> None:
    """stored_state が None の場合は HTTP 401 が発生すること。"""
    with pytest.raises(HTTPException) as exc_info:
        validate_github_oauth_state(None, "abc123")
    assert exc_info.value.status_code == 401


def test_validate_state_missing_provided_raises_401() -> None:
    """provided_state が None の場合は HTTP 401 が発生すること。"""
    with pytest.raises(HTTPException) as exc_info:
        validate_github_oauth_state("abc123", None)
    assert exc_info.value.status_code == 401


# ── malformed redirect_uri テスト ───────────────────────────────────────


def test_normalize_frontend_url_invalid_scheme_raises_400() -> None:
    """http/https 以外のスキームでは HTTP 400 が発生すること。"""
    with patch(
        "app.routers.auth.oauth_flow.get_cors_origins",
        return_value=["https://example.com"],
    ):
        with pytest.raises(HTTPException) as exc_info:
            normalize_frontend_url("ftp://example.com/path")
        assert exc_info.value.status_code == 400


def test_normalize_frontend_url_no_netloc_raises_400() -> None:
    """netloc が空の場合は HTTP 400 が発生すること。"""
    with patch(
        "app.routers.auth.oauth_flow.get_cors_origins",
        return_value=["https://example.com"],
    ):
        with pytest.raises(HTTPException) as exc_info:
            normalize_frontend_url("https://")
        assert exc_info.value.status_code == 400


# ── frontend URL 許可リスト外テスト ─────────────────────────────────────


def test_normalize_frontend_url_not_in_cors_origins_raises_400() -> None:
    """CORS_ORIGINS に含まれないオリジンでは HTTP 400 が発生すること。"""
    with patch(
        "app.routers.auth.oauth_flow.get_cors_origins",
        return_value=["https://allowed.example.com"],
    ):
        with pytest.raises(HTTPException) as exc_info:
            normalize_frontend_url("https://evil.example.com/page")
        assert exc_info.value.status_code == 400


def test_normalize_frontend_url_allowed_origin_succeeds() -> None:
    """CORS_ORIGINS に含まれるオリジンは正常に正規化されること。"""
    with patch(
        "app.routers.auth.oauth_flow.get_cors_origins",
        return_value=["https://allowed.example.com"],
    ):
        result = normalize_frontend_url("https://allowed.example.com/dashboard")
    assert result == "https://allowed.example.com/dashboard"


# ── GitHub OAuth エンドポイント統合テスト ────────────────────────────────


def test_github_login_url_returns_state(client) -> None:
    """login-url エンドポイントが authorization_url と state を JSON で返すことを確認する。"""
    response = client.get(
        "/auth/github/login-url",
        headers={"Origin": "http://localhost:8788"},
    )

    assert response.status_code == 200
    data = response.json()
    assert "https://github.com/login/oauth/authorize" in data["authorization_url"]
    assert isinstance(data["state"], str)
    assert len(data["state"]) > 0
    # state はサーバー側の HttpOnly Cookie にも保存される（CSRF 照合の正本）。
    # Cookie 値が JSON で返した state と一致していることまで確認する。
    state_cookie = _find_set_cookie(response, GITHUB_OAUTH_STATE_COOKIE)
    assert state_cookie, "state Cookie が Set-Cookie に存在すること"
    assert "HttpOnly" in state_cookie
    cookie_value = state_cookie[len(f"{GITHUB_OAUTH_STATE_COOKIE}=") :].split(";", 1)[0].strip('"')
    assert cookie_value == data["state"]
    # /auth/** rewrite を回避するため redirect_uri は /github/callback でなければならない
    parsed = urlparse(data["authorization_url"])
    redirect_uri = parse_qs(parsed.query)["redirect_uri"][0]
    assert redirect_uri.endswith("/github/callback")
    assert "/auth/github/callback" not in redirect_uri


def test_github_login_url_uses_frontend_origin_when_callback_base_url_unset(client) -> None:
    response = client.get(
        "/auth/github/login-url",
        headers={
            "Origin": "http://localhost:8788",
            "Host": "devforge-dev-XXXXX-an.a.run.app",
            "X-Forwarded-Proto": "https",
        },
    )

    assert response.status_code == 200
    parsed = urlparse(response.json()["authorization_url"])
    redirect_uri = parse_qs(parsed.query)["redirect_uri"][0]
    assert redirect_uri == "http://localhost:8788/github/callback"


def test_github_login_url_uses_callback_base_url_when_set(client) -> None:
    """CALLBACK_BASE_URL が設定されている場合、x-forwarded-host より優先されることを確認する。

    settings.py のドキュメントに従い、scheme 付きの URL（``https://<host>``）を期待値とする。
    GitHub OAuth は scheme 付きの redirect_uri しか受け付けないため、現実的な値で検証する。
    """
    with patch.dict(
        os.environ,
        {"CALLBACK_BASE_URL": "https://devforge-dev-XXXXX-an.a.run.app"},
    ):
        response = client.get(
            "/auth/github/login-url",
            headers={
                "Origin": "http://localhost:8788",
                "Host": "devforge-dev-XXXXX-an.a.run.app",
                "X-Forwarded-Proto": "https",
            },
        )

    assert response.status_code == 200
    parsed = urlparse(response.json()["authorization_url"])
    redirect_uri = parse_qs(parsed.query)["redirect_uri"][0]
    assert redirect_uri == "https://devforge-dev-XXXXX-an.a.run.app/github/callback"


def test_github_callback_post_rejects_missing_state_cookie(client, github) -> None:
    """POST /auth/github/callback は state Cookie が無いと 401 で拒否する。

    API を直叩きして Cookie を持たない攻撃者のリクエストはトークン交換に進めない。
    """
    client.cookies.clear()  # 認可開始を経ていない（state Cookie 無し）

    response = _post_callback(client, state="any-state-from-frontend")

    assert response.status_code == 401
    # state 照合より先に外部 API を叩いていないこと
    assert github.requests == []


def test_github_callback_post_rejects_mismatched_state(client, github) -> None:
    """POST /auth/github/callback は Cookie と body の state 不一致を 401 で拒否する。

    攻撃者が任意の code/state を投げても、サーバー保持の state と一致しなければ通らない。
    """
    _seed_oauth_state(client, "real-state")

    response = _post_callback(client, state="attacker-state")

    assert response.status_code == 401
    assert github.requests == []


def test_github_callback_post_succeeds_with_matching_state(client, github) -> None:
    """POST /auth/github/callback は Cookie と body の state 一致でトークン交換に進む。

    照合成功後は使い捨ての state Cookie を破棄する（リプレイ防止）。
    """
    _seed_oauth_state(client, "matching-state")

    response = _post_callback(client)

    assert response.status_code == 200
    # username に "github:" プレフィックスを付けない（素の login 名で保存する）
    assert response.json()["username"] == "octo-post"
    assert response.json()["is_github_user"] is True
    assert "access_token=" in response.headers["set-cookie"]
    # 照合済みの state Cookie が Max-Age=0 で破棄されること（リプレイ防止）
    state_cookie = _find_set_cookie(response, GITHUB_OAUTH_STATE_COOKIE)
    assert state_cookie, "state Cookie の削除 Set-Cookie が存在すること"
    assert "max-age=0" in state_cookie.lower()
    # GitHub への redirect_uri も /github/callback でトークン交換していることを確認する
    assert github.token_request["redirect_uri"].endswith("/github/callback")
    assert "/auth/github/callback" not in github.token_request["redirect_uri"]
    # ユーザー情報は、交換で得たアクセストークンで取得すること
    assert github.requests[1].headers["authorization"] == "Bearer github-access-token"


def test_github_callback_does_not_run_sql_on_event_loop(client, db_session, github) -> None:
    """DB の処理は別スレッドで行う。イベントループ上だと、待つ間ほかの要求がすべて止まる。"""
    ran_on_event_loop: list[bool] = []

    def record(*_args) -> None:
        try:
            asyncio.get_running_loop()
        except RuntimeError:
            ran_on_event_loop.append(False)
        else:
            ran_on_event_loop.append(True)

    event.listen(db_session.get_bind(), "before_cursor_execute", record)
    _seed_oauth_state(client, "matching-state")

    assert _post_callback(client).status_code == 200

    assert ran_on_event_loop
    assert not any(ran_on_event_loop)


def test_github_callback_post_uses_frontend_origin_when_callback_base_url_unset(
    client, github
) -> None:
    """ローカル開発では frontend の Origin を redirect_uri の base に使うことを確認する。"""
    _seed_oauth_state(client, "matching-state")

    response = _post_callback(
        client, headers={"Origin": "http://localhost:8788", "Host": "localhost:8000"}
    )

    assert response.status_code == 200
    assert github.token_request["redirect_uri"] == "http://localhost:8788/github/callback"


def test_github_callback_logs_user_id_on_first_login(client, github, caplog) -> None:
    """初回ログインでユーザーを作成したとき、どのユーザーかがログに残ること。"""
    _seed_oauth_state(client, "matching-state")

    with caplog.at_level(logging.INFO, logger="devforge"):
        response = _post_callback(client)

    assert response.status_code == 200
    records = [r for r in caplog.records if r.getMessage() == "github_user_created"]
    assert len(records) == 1
    assert getattr(records[0], "user_id", None)


# ── GitHub のユーザー名の変更・再利用 ───────────────────────────────────────


def _login(client, github, *, github_id: int, login: str) -> User:
    """指定した GitHub アカウントでログインし、対応するユーザーを返す。"""
    github.user = httpx.Response(200, json={"id": github_id, "login": login})
    _seed_oauth_state(client, "matching-state")
    response = _post_callback(client)
    assert response.status_code == 200, response.text
    assert response.json()["username"] == login
    db = client._db_session
    return db.scalars(select(User).where(User.github_id == github_id)).one()


def test_tokens_identify_user_by_internal_id(client, github) -> None:
    """発行するトークンは、変わり得るユーザー名ではなく内部 ID を識別子に使うこと。"""
    user = _login(client, github, github_id=1, login="octocat")

    cookie = SimpleCookie(f"session={client.cookies['session']}")
    session = json.loads(cookie["session"].value)
    for token in (session["access_token"], session["refresh_token"]):
        payload = jwt.decode(token, _test_public_key, algorithms=["RS256"])
        assert payload["sub"] == user.id


def test_login_after_github_rename_keeps_the_same_user(client, github) -> None:
    """GitHub でユーザー名を変えても同じユーザーとしてログインし、表示名が新しくなること。"""
    before = _login(client, github, github_id=1, login="old-name")
    user_id = before.id

    after = _login(client, github, github_id=1, login="new-name")

    assert after.id == user_id
    assert after.username == "new-name"


def test_login_with_name_released_by_another_user(client, github) -> None:
    """他の人が手放したユーザー名でもログインでき、元の持ち主のアカウントと混ざらないこと。"""
    previous = _login(client, github, github_id=1, login="popular-name")
    previous_id = previous.id

    newcomer = _login(client, github, github_id=2, login="popular-name")
    assert newcomer.id != previous_id

    # 元の持ち主は、新しい名前で自分のアカウントに戻れる
    returned = _login(client, github, github_id=1, login="renamed")
    assert returned.id == previous_id
    assert returned.username == "renamed"


def test_login_with_name_swapped_between_users(client, github) -> None:
    """2 人が互いの名前に変えても、それぞれ自分のアカウントにログインできること。"""
    first_id = _login(client, github, github_id=1, login="name-a").id
    second_id = _login(client, github, github_id=2, login="name-b").id

    assert _login(client, github, github_id=1, login="name-b").id == first_id
    assert _login(client, github, github_id=2, login="name-a").id == second_id


def _failure_reasons(caplog) -> list[str | None]:
    """github_oauth_failed のログに残った理由を返す。"""
    return [
        getattr(r, "reason", None)
        for r in caplog.records
        if r.getMessage() == "github_oauth_failed"
    ]


def test_github_callback_logs_reason_when_token_exchange_fails(client, github, caplog) -> None:
    """GitHub がトークン交換を拒否したら 401 を返し、理由のコードがログに残ること。"""
    github.token = httpx.Response(
        200,
        json={
            "error": "redirect_uri_mismatch",
            "error_description": "The redirect_uri MUST match the registered callback URL.",
        },
    )
    _seed_oauth_state(client, "matching-state")

    with caplog.at_level(logging.WARNING, logger="devforge"):
        response = _post_callback(client)

    assert response.status_code == 401
    assert _failure_reasons(caplog) == ["redirect_uri_mismatch"]


def test_github_callback_returns_401_when_user_info_is_rejected(client, github, caplog) -> None:
    """トークンが拒否されてユーザー情報を取れないときは 401 を返し、理由がログに残ること。"""
    github.user = httpx.Response(401, json={"message": "Bad credentials"})
    _seed_oauth_state(client, "matching-state")

    with caplog.at_level(logging.WARNING, logger="devforge"):
        response = _post_callback(client)

    assert response.status_code == 401
    assert "ユーザー情報の取得に失敗" in response.json()["message"]
    assert _failure_reasons(caplog) == ["user_info_unavailable"]


@pytest.mark.parametrize("step", ["token", "user"])
@pytest.mark.parametrize(
    "failure",
    [
        pytest.param(httpx.ConnectTimeout("timeout"), id="通信失敗"),
        pytest.param(httpx.Response(502, text="<html>Bad Gateway</html>"), id="JSON 以外"),
        pytest.param(httpx.Response(503, json={"message": "unavailable"}), id="5xx の JSON"),
        pytest.param(httpx.Response(200, json=["unexpected"]), id="想定外の形"),
    ],
)
def test_github_callback_returns_502_when_github_is_unavailable(
    client, github, caplog, step: str, failure
) -> None:
    """GitHub 側の障害では 500 ではなく 502 を返し、理由がログに残ること。"""
    setattr(github, step, failure)
    _seed_oauth_state(client, "matching-state")

    with caplog.at_level(logging.WARNING, logger="devforge"):
        response = _post_callback(client)

    assert response.status_code == 502
    assert "GitHub に接続できませんでした" in response.json()["message"]
    assert _failure_reasons(caplog) == ["github_unavailable"]
    # ログインが成立していないこと
    assert _find_set_cookie(response, "session") == ""
