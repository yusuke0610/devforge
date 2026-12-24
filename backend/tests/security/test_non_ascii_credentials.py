"""秘密値の比較に ASCII 以外の文字が届いても、500 ではなく認証失敗として返すことを検証する。

``secrets.compare_digest`` は ASCII 以外を含む str を受け取ると TypeError を送出する。
"""

import pytest
from app.core.security.constant_time import constant_time_equals

from conftest import auth_header

_NON_ASCII = "é".encode("latin-1")


@pytest.mark.parametrize(
    ("left", "right", "expected"),
    [
        ("token", "token", True),
        ("token", "tokem", False),
        ("トークン", "トークン", True),
        ("トークン", "token", False),
        # JSON の "\ud800" のように、UTF-8 にできない文字
        ("\ud800", "token", False),
    ],
)
def test_constant_time_equals(left: str, right: str, expected: bool) -> None:
    assert constant_time_equals(left, right) is expected


def test_non_ascii_csrf_token_returns_403(client) -> None:
    csrf_token = auth_header(client)["X-CSRF-Token"]
    session = client.cookies.get("session")
    client.cookies.clear()

    response = client.request(
        "DELETE",
        "/api/resumes",
        headers=[
            (b"cookie", f"session={session}; csrf_token={csrf_token}".encode()),
            (b"x-csrf-token", _NON_ASCII),
        ],
    )

    assert response.status_code == 403


def test_non_ascii_admin_token_returns_403(client) -> None:
    response = client.post(
        "/api/master-data/qualification",
        headers=[(b"authorization", b"Bearer " + _NON_ASCII)],
        json={"name": "資格", "sort_order": 1},
    )

    assert response.status_code == 403


def test_non_ascii_oauth_state_returns_401(client) -> None:
    client.cookies.set("oauth_state", "issued-state")

    response = client.post("/auth/github/callback", json={"code": "code", "state": "あ"})

    assert response.status_code == 401
