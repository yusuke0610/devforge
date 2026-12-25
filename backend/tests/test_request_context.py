"""リクエストの追跡情報（X-Request-ID・接続元・パス）がログと応答に付くことを検証する。"""

import json
import logging

import pytest
from app.core.logging_utils import CloudLoggingFormatter
from app.main import app
from fastapi.testclient import TestClient


class _JsonLogHandler(logging.Handler):
    """本番と同じ形式で整形したログを、出力した時点の内容で記録する。"""

    def __init__(self) -> None:
        super().__init__()
        self.setFormatter(CloudLoggingFormatter())
        self.entries: list[dict] = []

    def emit(self, record: logging.LogRecord) -> None:
        self.entries.append(json.loads(self.format(record)))


@pytest.fixture()
def app_logs():
    handler = _JsonLogHandler()
    logger = logging.getLogger("app.core.errors")
    logger.addHandler(handler)
    yield handler.entries
    logger.removeHandler(handler)


@pytest.fixture()
def failing_path():
    """未処理例外を送出するルートを、テストの間だけ追加する。"""
    path = "/__test__/unhandled"

    def _raise() -> None:
        raise ValueError("想定外の失敗")

    app.add_api_route(path, _raise, methods=["GET"])
    yield path
    app.router.routes.pop()


def test_unhandled_error_log_can_be_traced_to_the_request(failing_path, app_logs) -> None:
    client = TestClient(app, raise_server_exceptions=False)

    response = client.get(
        failing_path, headers={"X-Request-ID": "req-1", "X-Forwarded-For": "203.0.113.5"}
    )

    assert response.status_code == 500
    assert response.headers["X-Request-ID"] == "req-1"
    assert len(app_logs) == 1
    assert app_logs[0] | {
        "request_id": "req-1",
        "client_ip": "203.0.113.5",
        "path": failing_path,
        "method": "GET",
        "error_id": response.json()["error_id"],
    } == app_logs[0]


def test_generated_request_id_is_shared_by_log_and_response(failing_path, app_logs) -> None:
    client = TestClient(app, raise_server_exceptions=False)

    response = client.get(failing_path)

    assert response.headers["X-Request-ID"]
    assert app_logs[0]["request_id"] == response.headers["X-Request-ID"]
