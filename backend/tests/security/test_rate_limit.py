"""高コスト業務経路の rate limit (429) 回帰テスト。

外部 API（LLM）呼び出しを伴う経路に `@limiter.limit` が付いていることを、
上限超過で 429 が返ることで保証する（security.md §rate limit）。
"""

from app.main import limiter
from fastapi.testclient import TestClient

from conftest import auth_header


def test_resume_import_pdf_rate_limited(client: TestClient) -> None:
    """POST /api/agent/resume-import/pdf が 5/分の上限超で 429 を返す。

    非 PDF を送ってテキスト抽出で 422 に倒し、LLM を呼ばずに rate limit だけを観測する
    （日次上限の既定値 50 には届かない回数に収める）。
    """
    headers = auth_header(client, "rl-import-user")

    limiter.reset()
    statuses: list[int] = []
    try:
        for _ in range(8):
            resp = client.post(
                "/api/agent/resume-import/pdf",
                files={"file": ("x.pdf", b"not a pdf", "application/pdf")},
                headers=headers,
            )
            statuses.append(resp.status_code)
            if resp.status_code == 429:
                break
        assert 429 in statuses, f"429 が観測されなかった: {statuses}"
        assert statuses[0] == 422
    finally:
        # 失敗時もグローバルな limiter 状態を後続テストへ漏らさない
        limiter.reset()
