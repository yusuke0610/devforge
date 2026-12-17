"""IDOR (Insecure Direct Object References) 検証。
user A のリソースが user B からは見えない・操作できないことを固定化する。
"""

from __future__ import annotations

from app.models import Resume
from app.repositories import UserRepository
from fastapi.testclient import TestClient
from sqlalchemy import select

from conftest import auth_header

from ._helpers import RESUME_PAYLOAD, create_resume


class TestIDOR:
    """user A のリソースは user B からは見えない・操作できないことを固定化する。"""

    def test_resume_get_by_id_returns_404_for_other_user(self, client: TestClient) -> None:
        headers_a = auth_header(client, "idor-resume-a")
        a_id = create_resume(client, headers_a)
        headers_b = auth_header(client, "idor-resume-b")
        resp = client.get(f"/api/resumes/{a_id}", headers=headers_b)
        assert resp.status_code == 404

    def test_resume_put_does_not_modify_other_user_data(
        self, client: TestClient, db_session
    ) -> None:
        headers_a = auth_header(client, "idor-resume-put-a")
        a_id = create_resume(client, headers_a)
        headers_b = auth_header(client, "idor-resume-put-b")
        resp = client.put(
            f"/api/resumes/{a_id}",
            json={**RESUME_PAYLOAD, "full_name": "侵入者"},
            headers=headers_b,
        )
        assert resp.status_code == 404
        # A の full_name が書き換わっていないこと
        user_a = UserRepository(db_session).get_by_username("idor-resume-put-a")
        assert user_a is not None
        a_resume = db_session.scalar(select(Resume).where(Resume.user_id == user_a.id))
        assert a_resume is not None
        assert a_resume.full_name == RESUME_PAYLOAD["full_name"]

    def test_resume_download_endpoints_reject_other_user(self, client: TestClient) -> None:
        headers_a = auth_header(client, "idor-resume-dl-a")
        a_id = create_resume(client, headers_a)
        headers_b = auth_header(client, "idor-resume-dl-b")
        for suffix in ("pdf", "markdown"):
            resp = client.get(f"/api/resumes/{a_id}/{suffix}", headers=headers_b)
            assert resp.status_code == 404, f"{suffix} should reject other-user access"

    def test_resume_delete_does_not_touch_other_user_data(
        self, client: TestClient, db_session
    ) -> None:
        """B が DELETE しても A の resume は残り、B 自身は 404。"""
        headers_a = auth_header(client, "idor-resume-del-a")
        create_resume(client, headers_a)
        headers_b = auth_header(client, "idor-resume-del-b")
        resp = client.delete("/api/resumes", headers=headers_b)
        assert resp.status_code == 404
        user_a = UserRepository(db_session).get_by_username("idor-resume-del-a")
        assert user_a is not None
        remaining = db_session.scalar(select(Resume).where(Resume.user_id == user_a.id))
        assert remaining is not None
