"""rate limit (429) の回帰テスト。

制限が設定されていることではなく、本番と同じ app で上限を超えたときに 429 が返ることで保証する
（security.md §rate limit）。
"""

import logging
import time
import uuid

import pytest
from app.main import limiter
from fastapi.testclient import TestClient
from httpx import Response

from conftest import auth_header

from ._helpers import create_resume

# 個別の制限を付けていないエンドポイント
_UNDECORATED_PATH = "/api/master-data/qualification"
_DEFAULT_LIMIT = 300


@pytest.fixture(autouse=True)
def _reset_limiter(monkeypatch):
    """limiter は app 全体で共有するため、前後のテストと回数を分ける。

    途中で 1 分の区切りをまたぐと数え直しになるので、時刻も止める。
    """
    now = time.time()
    monkeypatch.setattr(time, "time", lambda: now)
    limiter.reset()
    yield
    limiter.reset()


def _exceed_default_limit(client: TestClient, **kwargs) -> Response:
    """上限ちょうどまでは通ることを確かめ、次の 1 回の応答を返す。"""
    allowed = [
        client.get(_UNDECORATED_PATH, **kwargs).status_code for _ in range(_DEFAULT_LIMIT)
    ]
    assert allowed == [200] * _DEFAULT_LIMIT
    return client.get(_UNDECORATED_PATH, **kwargs)


def _assert_rate_limited(response: Response, caplog) -> None:
    """共通のエラー形式で返り、アラートが数えるログ（rate_limits.tf）が 1 件出ていること。"""
    assert response.status_code == 429
    body = response.json()
    assert body["code"] == "RATE_LIMITED"
    assert body["message"] == "リクエストが多すぎます。しばらくしてからお試しください。"

    records = [r for r in caplog.records if r.getMessage() == "rate_limit_exceeded"]
    assert [(r.levelname, getattr(r, "error_id", None)) for r in records] == [
        ("WARNING", body["error_id"])
    ]


def test_default_limit_applies_to_endpoint_without_own_limit(client: TestClient, caplog) -> None:
    """個別の制限が無いエンドポイントも、既定の上限を超えると 429 を返すこと。"""
    with caplog.at_level(logging.WARNING):
        response = _exceed_default_limit(client)

    _assert_rate_limited(response, caplog)


def test_default_limit_is_shared_across_paths_but_not_visitors(
    client: TestClient, monkeypatch
) -> None:
    """パスを変えても回避できず、別の利用者には影響しないこと。"""
    monkeypatch.setenv("INTERNAL_SECRET", "test-internal-secret")

    def visitor(ip: str) -> dict[str, str]:
        return {"X-Internal-Secret": "test-internal-secret", "X-Client-IP": ip}

    assert _exceed_default_limit(client, headers=visitor("203.0.113.1")).status_code == 429

    other_path = "/api/master-data/technology-stack"
    assert client.get(other_path, headers=visitor("203.0.113.1")).status_code == 429
    assert client.get(other_path, headers=visitor("203.0.113.2")).status_code == 200


def test_github_callback_rate_limited(client: TestClient, caplog) -> None:
    """POST /auth/github/callback が、既定より厳しい 5/分の上限超で 429 を返す。

    state Cookie を送らずに 401 で終わらせ、GitHub へは通信せずに rate limit だけを観測する。
    """
    with caplog.at_level(logging.WARNING):
        responses = [
            client.post("/auth/github/callback", json={"code": "dummy", "state": "dummy"})
            for _ in range(6)
        ]

    assert [r.status_code for r in responses] == [401] * 5 + [429]
    _assert_rate_limited(responses[-1], caplog)


def test_resume_pdf_rate_limited_even_if_url_varies(client: TestClient, caplog) -> None:
    """負荷の高い PDF 生成は 10/分に制限し、URL の ID を変えても回避できないこと。

    同じ経歴書の ID も、大文字やハイフンなしなど複数の表記で受け付けるため、URL ごとに数えると回避される。
    """
    headers = auth_header(client, "pdf-limit-user")
    resume_id = uuid.UUID(create_resume(client, headers))
    spellings = [str(resume_id), str(resume_id).upper(), resume_id.hex, f"{{{resume_id}}}"]

    with caplog.at_level(logging.WARNING):
        responses = [
            client.get(f"/api/resumes/{spellings[i % len(spellings)]}/pdf", headers=headers)
            for i in range(11)
        ]

    assert [r.status_code for r in responses] == [200] * 10 + [429]
    _assert_rate_limited(responses[-1], caplog)
    # PDF の上限に達しても、ほかの操作は続けられる
    assert client.get(f"/api/resumes/{resume_id}/markdown", headers=headers).status_code == 200
