"""経歴書の PDF / Markdown ダウンロード API のテスト。"""

import io

import pytest
from fastapi.testclient import TestClient
from pypdf import PdfReader

from conftest import auth_header, make_resume_payload


@pytest.fixture()
def saved_resume(client: TestClient) -> tuple[str, dict]:
    """経歴書を保存し、(ID, 認証ヘッダー) を返す。"""
    headers = auth_header(client, "downloaduser")
    response = client.post("/api/resumes", json=make_resume_payload(), headers=headers)
    assert response.status_code == 201
    return response.json()["id"], headers


def test_download_pdf(client: TestClient, saved_resume: tuple[str, dict]) -> None:
    """保存した内容が入った PDF を、添付ファイルとして返す。"""
    resume_id, headers = saved_resume

    response = client.get(f"/api/resumes/{resume_id}/pdf", headers=headers)

    assert response.status_code == 200
    assert response.headers["content-type"] == "application/pdf"
    assert (
        response.headers["content-disposition"]
        == f'attachment; filename="career-resume-{resume_id}.pdf"'
    )
    text = "".join(page.extract_text() for page in PdfReader(io.BytesIO(response.content)).pages)
    assert "Example株式会社" in text
    assert "プロジェクトA" in text


def test_download_markdown(client: TestClient, saved_resume: tuple[str, dict]) -> None:
    """保存した内容が入った Markdown を、添付ファイルとして返す。"""
    resume_id, headers = saved_resume

    response = client.get(f"/api/resumes/{resume_id}/markdown", headers=headers)

    assert response.status_code == 200
    assert response.headers["content-type"] == "text/markdown; charset=utf-8"
    assert (
        response.headers["content-disposition"]
        == f'attachment; filename="career-resume-{resume_id}.md"'
    )
    assert "### Example株式会社" in response.text
    assert "##### プロジェクトA" in response.text


@pytest.mark.parametrize("format_path", ["pdf", "markdown"])
def test_download_has_content_length(
    client: TestClient, saved_resume: tuple[str, dict], format_path: str
) -> None:
    """全体を作り終えてから返すので、サイズを伝え、細切れに送らない。"""
    resume_id, headers = saved_resume

    response = client.get(f"/api/resumes/{resume_id}/{format_path}", headers=headers)

    assert response.headers["content-length"] == str(len(response.content))


@pytest.mark.parametrize("format_path", ["pdf", "markdown"])
def test_download_missing_resume_returns_404(client: TestClient, format_path: str) -> None:
    """存在しない経歴書は 404 になる。"""
    headers = auth_header(client, "downloadmissing")
    response = client.get(
        f"/api/resumes/00000000-0000-0000-0000-000000000000/{format_path}", headers=headers
    )
    assert response.status_code == 404
