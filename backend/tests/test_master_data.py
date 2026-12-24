import os

import pytest
from app.db.seed import seed_master_data
from app.repositories import (
    MQualificationRepository,
    MTechnologyStackRepository,
)


def test_list_qualifications(client, db_session):
    """GETで資格マスタが取得できること。"""
    MQualificationRepository(db_session).create("テスト資格", 1)
    response = client.get("/api/master-data/qualification")
    assert response.status_code == 200
    data = response.json()
    assert len(data) == 1
    assert data[0]["name"] == "テスト資格"


def test_list_technology_stacks(client, db_session):
    """GETで技術スタックマスタが取得できること。"""
    MTechnologyStackRepository(db_session).create("language", "Python", 1)
    response = client.get("/api/master-data/technology-stack")
    assert response.status_code == 200
    data = response.json()
    assert len(data) == 1
    assert data[0]["name"] == "Python"
    assert data[0]["category"] == "language"


def test_create_qualification_requires_admin(client):
    """admin tokenなしでPOSTすると認証エラーが返ること。"""
    os.environ["ADMIN_TOKEN"] = "test-admin-token"
    response = client.post(
        "/api/master-data/qualification",
        json={"name": "テスト", "sort_order": 0},
    )
    assert response.status_code == 401


def test_create_qualification(client):
    """admin tokenありでPOSTすると201が返ること。"""
    os.environ["ADMIN_TOKEN"] = "test-admin-token"
    response = client.post(
        "/api/master-data/qualification",
        json={"name": "テスト資格", "sort_order": 1},
        headers={"Authorization": "Bearer test-admin-token"},
    )
    assert response.status_code == 201
    data = response.json()
    assert data["name"] == "テスト資格"


def test_update_qualification(client, db_session):
    """admin tokenありでPUTすると資格マスタが更新されること。"""
    os.environ["ADMIN_TOKEN"] = "test-admin-token"
    item = MQualificationRepository(db_session).create("更新前", 1)
    response = client.put(
        f"/api/master-data/qualification/{item.id}",
        json={"name": "更新後", "sort_order": 2},
        headers={"Authorization": "Bearer test-admin-token"},
    )
    assert response.status_code == 200
    assert response.json()["name"] == "更新後"


def test_update_qualification_not_found(client):
    """存在しないIDでPUTすると404が返ること。"""
    os.environ["ADMIN_TOKEN"] = "test-admin-token"
    response = client.put(
        "/api/master-data/qualification/nonexistent",
        json={"name": "テスト", "sort_order": 0},
        headers={"Authorization": "Bearer test-admin-token"},
    )
    assert response.status_code == 404


def test_delete_qualification(client, db_session):
    """admin tokenありでDELETEすると資格マスタが削除されること。"""
    os.environ["ADMIN_TOKEN"] = "test-admin-token"
    item = MQualificationRepository(db_session).create("削除対象", 1)
    response = client.delete(
        f"/api/master-data/qualification/{item.id}",
        headers={"Authorization": "Bearer test-admin-token"},
    )
    assert response.status_code == 204
    assert client.get("/api/master-data/qualification").json() == []


def test_delete_qualification_not_found(client):
    """存在しないIDでDELETEすると404が返ること。"""
    os.environ["ADMIN_TOKEN"] = "test-admin-token"
    response = client.delete(
        "/api/master-data/qualification/nonexistent",
        headers={"Authorization": "Bearer test-admin-token"},
    )
    assert response.status_code == 404


def test_update_technology_stack(client, db_session):
    """admin tokenありでPUTすると技術スタックマスタが更新されること。"""
    os.environ["ADMIN_TOKEN"] = "test-admin-token"
    item = MTechnologyStackRepository(db_session).create("language", "更新前", 1)
    response = client.put(
        f"/api/master-data/technology-stack/{item.id}",
        json={"name": "更新後", "sort_order": 2, "category": "framework"},
        headers={"Authorization": "Bearer test-admin-token"},
    )
    assert response.status_code == 200
    data = response.json()
    assert data["name"] == "更新後"
    assert data["category"] == "framework"


def test_technology_stack_rejects_unknown_category(client, db_session, monkeypatch):
    """経歴書で使えないカテゴリは、作成でも更新でも登録できないこと。"""
    monkeypatch.setenv("ADMIN_TOKEN", "test-admin-token")
    headers = {"Authorization": "Bearer test-admin-token"}
    url = "/api/master-data/technology-stack"
    item = MTechnologyStackRepository(db_session).create("language", "Python", 1)
    body = {"name": "Python", "category": "typo_category"}

    assert client.post(url, json=body, headers=headers).status_code == 422
    assert client.put(f"{url}/{item.id}", json=body, headers=headers).status_code == 422
    assert [row["category"] for row in client.get(url).json()] == ["language"]


def test_list_technology_stacks_keeps_working_with_unknown_category(client, db_session):
    """以前に登録された想定外のカテゴリが 1 件あっても、一覧全体を失敗させないこと。"""
    MTechnologyStackRepository(db_session).create("typo_category", "Python", 1)

    response = client.get("/api/master-data/technology-stack")

    assert response.status_code == 200
    assert response.json()[0]["category"] == "typo_category"


def test_delete_technology_stack(client, db_session):
    """admin tokenありでDELETEすると技術スタックマスタが削除されること。"""
    os.environ["ADMIN_TOKEN"] = "test-admin-token"
    item = MTechnologyStackRepository(db_session).create("db", "削除対象", 1)
    response = client.delete(
        f"/api/master-data/technology-stack/{item.id}",
        headers={"Authorization": "Bearer test-admin-token"},
    )
    assert response.status_code == 204


def test_seed_idempotent(db_session):
    """2回実行してもデータが重複しないこと。"""
    seed_master_data(db_session)
    count_first = len(MQualificationRepository(db_session).list_all())
    seed_master_data(db_session)
    count_second = len(MQualificationRepository(db_session).list_all())
    assert count_first == count_second
    assert count_first > 0


@pytest.fixture
def admin_headers(monkeypatch) -> dict[str, str]:
    monkeypatch.setenv("ADMIN_TOKEN", "test-admin-token")
    return {"Authorization": "Bearer test-admin-token"}


@pytest.mark.parametrize(
    ("path", "extra", "label"),
    [
        ("qualification", {}, "資格マスタ"),
        ("technology-stack", {"category": "language"}, "技術スタックマスタ"),
    ],
)
def test_duplicate_name_is_conflict(client, admin_headers, path, extra, label):
    """登録済みの名前での作成・更新は、サーバーエラーではなく 409 と理由を返すこと。"""
    url = f"/api/master-data/{path}"
    first, second = (
        client.post(url, json={"name": name, **extra}, headers=admin_headers).json()
        for name in ("登録済み", "別の名前")
    )

    created = client.post(url, json={"name": "登録済み", **extra}, headers=admin_headers)
    updated = client.put(
        f"{url}/{second['id']}", json={"name": "登録済み", **extra}, headers=admin_headers
    )

    for response in (created, updated):
        assert response.status_code == 409
        assert response.json()["message"] == f"同じ名前の{label}が既に登録されています。"
    # 失敗した操作は何も残さない
    assert sorted(client.get(url).json(), key=lambda item: item["id"]) == sorted(
        [first, second], key=lambda item: item["id"]
    )


def test_same_technology_name_in_another_category_is_allowed(client, admin_headers):
    """技術名の重複は、カテゴリの中だけで判定すること。"""
    url = "/api/master-data/technology-stack"
    for category in ("language", "framework"):
        body = {"category": category, "name": "Dart"}
        assert client.post(url, json=body, headers=admin_headers).status_code == 201


def test_update_without_renaming_is_allowed(client, admin_headers):
    """名前を変えずに並び順だけ更新しても、自分自身とは重複しないこと。"""
    url = "/api/master-data/qualification"
    item = client.post(url, json={"name": "資格"}, headers=admin_headers).json()

    response = client.put(
        f"{url}/{item['id']}", json={"name": "資格", "sort_order": 5}, headers=admin_headers
    )

    assert response.status_code == 200
    assert response.json()["sort_order"] == 5
