"""壊れた session Cookie を、500 ではなく未認証として扱うことを検証する。"""

import pytest
from fastapi.testclient import TestClient

_BROKEN_VALUES = [
    pytest.param("{", id="JSON として不正"),
    pytest.param("[1]", id="オブジェクトでない"),
    pytest.param("{}", id="トークンが無い"),
    pytest.param("[" * 20_000, id="深い入れ子"),
]


@pytest.mark.parametrize("value", _BROKEN_VALUES)
def test_protected_endpoint_returns_401(client: TestClient, value: str) -> None:
    response = client.get("/auth/me", headers={"Cookie": f"session={value}"})

    assert response.status_code == 401


@pytest.mark.parametrize("value", _BROKEN_VALUES)
def test_refresh_returns_401(client: TestClient, value: str) -> None:
    response = client.post("/auth/refresh", headers={"Cookie": f"session={value}"})

    assert response.status_code == 401


@pytest.mark.parametrize("value", _BROKEN_VALUES)
def test_logout_still_clears_cookie(client: TestClient, value: str) -> None:
    response = client.post("/auth/logout", headers={"Cookie": f"session={value}"})

    assert response.status_code == 204
    cleared = [c for c in response.headers.get_list("set-cookie") if c.startswith('session="";')]
    assert len(cleared) == 1
    assert "Max-Age=0" in cleared[0]
