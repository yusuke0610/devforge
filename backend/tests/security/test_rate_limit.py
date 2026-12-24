"""外部 API を呼ぶ経路の rate limit (429) 回帰テスト。

`@limiter.limit` が付いていることを、上限超過で 429 が返ることで保証する
（security.md §rate limit）。
"""

from app.main import limiter
from fastapi.testclient import TestClient


def test_github_callback_rate_limited(client: TestClient) -> None:
    """POST /auth/github/callback が 5/分の上限超で 429 を返す。

    state Cookie を送らずに 401 で終わらせ、GitHub へは通信せずに rate limit だけを観測する。
    """
    limiter.reset()
    try:
        statuses = [
            client.post(
                "/auth/github/callback", json={"code": "dummy", "state": "dummy"}
            ).status_code
            for _ in range(6)
        ]
    finally:
        # 失敗時もグローバルな limiter 状態を後続テストへ漏らさない
        limiter.reset()

    assert statuses == [401] * 5 + [429]
