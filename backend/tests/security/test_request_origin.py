"""リクエスト元 IP の判定と、それを使うレート制限・ログの回帰テスト。

本番では全リクエストが Cloudflare Pages を通って Cloud Run に届く。接続元をそのまま使うと
利用者全員が 1 つの上限を分け合い、送信者が書けるヘッダーを信じると上限を回避できてしまう。
"""

import pytest
from app.core.context import client_ip_var
from app.middleware.request_id import RequestIDMiddleware
from fastapi import FastAPI
from fastapi.testclient import TestClient

_SECRET = "test-internal-secret"
# 1 分に 10 回まで
_LIMITED_PATH = "/auth/github/login-url"
_LIMIT = 10


@pytest.fixture(autouse=True)
def _internal_secret(monkeypatch) -> None:
    monkeypatch.setenv("INTERNAL_SECRET", _SECRET)


def _via_pages(ip: str, **extra: str) -> dict[str, str]:
    """Cloudflare Pages を経由したリクエストのヘッダー。"""
    return {"X-Internal-Secret": _SECRET, "CF-Connecting-IP": ip, **extra}


def _statuses(client, headers_list: list[dict[str, str]]) -> list[int]:
    return [client.get(_LIMITED_PATH, headers=headers).status_code for headers in headers_list]


def test_rate_limit_is_counted_per_visitor(client) -> None:
    """ある利用者が上限に達しても、別の利用者は影響を受けないこと。"""
    heavy = _statuses(client, [_via_pages("203.0.113.1")] * (_LIMIT + 1))
    assert heavy == [200] * _LIMIT + [429]

    assert _statuses(client, [_via_pages("203.0.113.2")]) == [200]


@pytest.mark.parametrize(
    "forged",
    [
        pytest.param(lambda i: {"CF-Connecting-IP": f"198.51.100.{i}"}, id="秘密値なし"),
        pytest.param(
            lambda i: {"X-Internal-Secret": "wrong", "CF-Connecting-IP": f"198.51.100.{i}"},
            id="秘密値が違う",
        ),
        pytest.param(
            lambda i: {"X-Forwarded-For": f"198.51.100.{i}, 203.0.113.9"},
            id="X-Forwarded-For の先頭",
        ),
        pytest.param(
            lambda i: _via_pages("203.0.113.1", **{"X-Forwarded-For": f"198.51.100.{i}"}),
            id="Pages 経由での X-Forwarded-For",
        ),
    ],
)
def test_rate_limit_cannot_be_evaded_with_forged_headers(client, forged) -> None:
    """送信者が書けるヘッダーを毎回変えても、上限を回避できないこと。"""
    statuses = _statuses(client, [forged(i) for i in range(_LIMIT + 1)])

    assert statuses[-1] == 429


@pytest.mark.parametrize(
    ("headers", "expected"),
    [
        pytest.param(_via_pages("203.0.113.1"), "203.0.113.1", id="Pages 経由"),
        pytest.param(
            {"CF-Connecting-IP": "198.51.100.1", "X-Forwarded-For": "198.51.100.2, 203.0.113.9"},
            "203.0.113.9",
            id="Cloud Run への直接アクセス",
        ),
        pytest.param({}, "testclient", id="プロキシなし"),
    ],
)
def test_logged_client_ip_uses_trusted_value(headers: dict[str, str], expected: str) -> None:
    """ログに残す IP も、送信者が書き換えられない値であること。"""
    app = FastAPI()
    app.add_middleware(RequestIDMiddleware)

    @app.get("/ip")
    def ip() -> str:
        return client_ip_var.get()

    assert TestClient(app).get("/ip", headers=headers).json() == expected
