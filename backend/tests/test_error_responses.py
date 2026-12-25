"""どの層で失敗しても、同じ形のエラー応答とログになることのテスト。"""

import logging

import pytest
from app.middleware.internal_secret import InternalSecretMiddleware
from fastapi import FastAPI
from fastapi.testclient import TestClient
from httpx import Response

from conftest import auth_header


def _unknown_path(client: TestClient) -> Response:
    return client.get("/api/unknown")


def _method_not_allowed(client: TestClient) -> Response:
    return client.put("/health")


def _csrf_token_missing(client: TestClient) -> Response:
    auth_header(client, "error-shape-user")
    client.cookies.delete("csrf_token")
    return client.delete("/api/resumes")


def _csrf_token_invalid(client: TestClient) -> Response:
    auth_header(client, "error-shape-user")
    return client.delete("/api/resumes", headers={"X-CSRF-Token": "invalid"})


def _direct_access(_client: TestClient) -> Response:
    mini = FastAPI()
    mini.add_middleware(InternalSecretMiddleware, secret="test-secret", env="dev")
    return TestClient(mini).get("/api/test")


@pytest.mark.parametrize(
    ("send", "status_code", "message"),
    [
        pytest.param(_unknown_path, 404, "指定されたURLは存在しません。", id="存在しないパス"),
        pytest.param(
            _method_not_allowed, 405, "このURLでは使えない操作です。", id="許可していないメソッド"
        ),
        pytest.param(_csrf_token_missing, 403, "CSRFトークンがありません。", id="CSRF トークンなし"),
        pytest.param(_csrf_token_invalid, 403, "CSRFトークンが無効です。", id="CSRF トークン不一致"),
        pytest.param(_direct_access, 403, "このURLには直接アクセスできません。", id="直接アクセス"),
    ],
)
def test_error_has_common_shape_and_log(
    client: TestClient, caplog, send, status_code: int, message: str
) -> None:
    """code・message・error_id を返し、同じ error_id のログが残ること。"""
    with caplog.at_level(logging.WARNING):
        response = send(client)

    assert response.status_code == status_code
    error_id = response.json().get("error_id")
    assert response.json() == {
        "code": "VALIDATION_ERROR",
        "message": message,
        "error_id": error_id,
    }
    records = [r for r in caplog.records if getattr(r, "error_id", None)]
    assert [(getattr(r, "error_id"), getattr(r, "http_status")) for r in records] == [
        (error_id, status_code)
    ]


def test_method_not_allowed_keeps_allow_header(client: TestClient) -> None:
    """405 が、使えるメソッドを示すヘッダーを落とさないこと。"""
    assert "GET" in _method_not_allowed(client).headers["Allow"]
