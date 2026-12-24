"""レスポンスに付くセキュリティヘッダーのテスト。"""

from fastapi.testclient import TestClient


def test_responses_have_security_headers(client: TestClient):
    """本番のアプリ構成で、応答にセキュリティヘッダーが付くこと。"""
    resp = client.get("/health")

    assert resp.headers["X-Content-Type-Options"] == "nosniff"
    assert resp.headers["X-Frame-Options"] == "DENY"
    assert resp.headers["Referrer-Policy"] == "strict-origin-when-cross-origin"
    assert "frame-ancestors 'none'" in resp.headers["Content-Security-Policy"]
