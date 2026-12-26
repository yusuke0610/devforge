from collections.abc import Callable
from datetime import datetime

import pytest
from app.models import Resume
from app.repositories import ResumeRepository
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, update

from conftest import auth_header, make_resume_payload

# ── CRUD: Resume ────────────────────────────────────────────────


def test_resume_crud(client: TestClient) -> None:
    headers = auth_header(client, "resumeuser")

    resp = client.post(
        "/api/resumes",
        json={
            "full_name": "田中太郎",
            "email": "tanaka@example.com",
            "career_summary": "キャリアサマリー",
            "self_pr": "自己PR",
            "experiences": [],
            "qualifications": [{"acquired_date": "2020-04", "name": "応用情報技術者"}],
        },
        headers=headers,
    )
    assert resp.status_code == 201
    resume_id = resp.json()["id"]

    resp = client.get("/api/resumes/latest", headers=headers)
    assert resp.status_code == 200
    assert resp.json()["full_name"] == "田中太郎"
    assert resp.json()["career_summary"] == "キャリアサマリー"
    assert resp.json()["qualifications"][0]["name"] == "応用情報技術者"

    resp = client.put(
        f"/api/resumes/{resume_id}",
        json={
            "full_name": "田中花子",
            "email": "tanaka@example.com",
            "career_summary": "更新済みサマリー",
            "self_pr": "自己PR",
            "experiences": [],
            "qualifications": [],
        },
        headers=headers,
    )
    assert resp.status_code == 200
    assert resp.json()["career_summary"] == "更新済みサマリー"
    assert resp.json()["full_name"] == "田中花子"


def test_resume_contact_round_trips(client: TestClient) -> None:
    """メール・GitHub URL が作成→取得で往復することを確認する。"""
    headers = auth_header(client, "resume-contact-user")
    payload = make_resume_payload(
        full_name="連絡先 太郎",
        email="contact@example.com",
        github_url="https://github.com/contact-taro",
    )
    resp = client.post("/api/resumes", json=payload, headers=headers)
    assert resp.status_code == 201, resp.text

    resp = client.get("/api/resumes/latest", headers=headers)
    assert resp.status_code == 200
    body = resp.json()
    assert body["email"] == "contact@example.com"
    assert body["github_url"] == "https://github.com/contact-taro"


def test_resume_rejects_invalid_email_via_api(client: TestClient) -> None:
    """不正なメール形式は 422 で拒否される。"""
    headers = auth_header(client, "resume-bademail-user")
    payload = make_resume_payload(email="not-an-email")
    resp = client.post("/api/resumes", json=payload, headers=headers)
    assert resp.status_code == 422


def test_resume_rejects_invalid_github_url_via_api(client: TestClient) -> None:
    """github.com 以外の GitHub URL は 422 で拒否される。"""
    headers = auth_header(client, "resume-badgithub-user")
    payload = make_resume_payload(github_url="https://gitlab.com/taro")
    resp = client.post("/api/resumes", json=payload, headers=headers)
    assert resp.status_code == 422


def test_resume_qualifications_sorted_asc(client: TestClient) -> None:
    """資格一覧が取得日昇順で返ることを確認する。"""
    headers = auth_header(client, "resume-sort-user")

    resp = client.post(
        "/api/resumes",
        json={
            "full_name": "ソート確認",
            "email": "sort@example.com",
            "career_summary": "要約",
            "self_pr": "自己PR",
            "experiences": [],
            "qualifications": [
                {"acquired_date": "2023-06", "name": "基本情報技術者"},
                {"acquired_date": "2021-03", "name": "ITパスポート"},
                {"acquired_date": "2025-01", "name": "応用情報技術者"},
            ],
        },
        headers=headers,
    )
    assert resp.status_code == 201

    resp = client.get("/api/resumes/latest", headers=headers)
    assert resp.status_code == 200
    dates = [q["acquired_date"] for q in resp.json()["qualifications"]]
    assert dates == sorted(dates), f"取得日昇順でない: {dates}"


def test_resume_qualification_date_is_year_month(client: TestClient) -> None:
    """資格取得日は在籍期間と同じ YYYY-MM で往復する（UI は type="month" に統一）。"""
    headers = auth_header(client, "resume-qual-ym-user")

    resp = client.post(
        "/api/resumes",
        json={
            "full_name": "年月確認",
            "email": "ym@example.com",
            "career_summary": "要約",
            "self_pr": "自己PR",
            "experiences": [],
            "qualifications": [
                {"acquired_date": "2020-04", "name": "応用情報技術者"},
            ],
        },
        headers=headers,
    )
    assert resp.status_code == 201

    resp = client.get("/api/resumes/latest", headers=headers)
    assert resp.status_code == 200
    quals = {q["name"]: q["acquired_date"] for q in resp.json()["qualifications"]}
    assert quals["応用情報技術者"] == "2020-04"


def test_resume_round_trips_nested_structure(client: TestClient) -> None:
    headers = auth_header(client, "resume-nested-user")

    payload = {
        "full_name": "山田 太郎",
        "email": "yamada@example.com",
        "career_summary": "キャリアサマリー",
        "self_pr": "自己PR",
        "experiences": [
            {
                "company": "Example株式会社",
                "business_description": "SES事業",
                "start_date": "2021-04",
                "end_date": "2024-03",
                "is_current": False,
                "employee_count": "300",
                "capital": "10",
                "clients": [
                    {
                        "name": "顧客A",
                        "has_client": True,
                        "projects": [
                            {
                                "name": "API開発",
                                "periods": [
                                    {"start_date": "2023-01", "end_date": "2024-03", "is_current": False}
                                ],
                                "role": "SE",
                                "description": "性能改善のため非同期化し応答時間を短縮",
                                "team": {
                                    "total": "5",
                                    "members": [{"role": "SE", "count": 3}],
                                },
                                "technology_stacks": [
                                    {"category": "language", "name": "Python"},
                                    {"category": "framework", "name": "FastAPI"},
                                ],
                                "phases": ["基本設計", "開発"],
                            }
                        ],
                    }
                ],
            }
        ],
        "qualifications": [],
    }

    resp = client.post("/api/resumes", json=payload, headers=headers)
    assert resp.status_code == 201
    resume_id = resp.json()["id"]

    resp = client.get(f"/api/resumes/{resume_id}", headers=headers)
    assert resp.status_code == 200
    data = resp.json()
    project = data["experiences"][0]["clients"][0]["projects"][0]
    assert project["name"] == "API開発"
    assert project["team"]["members"][0]["count"] == 3
    assert project["technology_stacks"][1]["name"] == "FastAPI"
    assert project["phases"] == ["基本設計", "開発"]


def test_resume_round_trips_non_it_and_vacation(client: TestClient) -> None:
    headers = auth_header(client, "resume-nonit-vacation-user")

    payload = {
        "full_name": "佐藤 花子",
        "email": "sato@example.com",
        "career_summary": "キャリアサマリー",
        "self_pr": "自己PR",
        "experiences": [
            {
                "company": "〇〇商事",
                "business_description": "小売業",
                "start_date": "2016-04",
                "end_date": "2019-03",
                "is_current": False,
                "is_it_company": False,
                "description": "店舗運営・在庫管理・スタッフ教育を担当",
                "clients": [],
            },
            {
                "company": "Example株式会社",
                "business_description": "SES事業",
                "start_date": "2019-04",
                "end_date": "2024-03",
                "is_current": False,
                "is_it_company": True,
                "clients": [
                    {
                        "is_vacation": True,
                        "vacation_start_date": "2020-04",
                        "vacation_end_date": "2021-03",
                        "vacation_is_current": False,
                        "vacation_description": "育児休暇を取得。期間中にProgateで学習",
                    },
                    {
                        "name": "顧客A",
                        "has_client": True,
                        "projects": [
                            {
                                "name": "API開発",
                                "periods": [
                                    {
                                        "start_date": "2021-04",
                                        "end_date": "2024-03",
                                        "is_current": False,
                                    }
                                ],
                                "role": "SE",
                                "description": "性能改善",
                                "technology_stacks": [{"category": "language", "name": "Python"}],
                            }
                        ],
                    },
                ],
            },
        ],
        "qualifications": [],
    }

    resp = client.post("/api/resumes", json=payload, headers=headers)
    assert resp.status_code == 201
    resume_id = resp.json()["id"]

    resp = client.get(f"/api/resumes/{resume_id}", headers=headers)
    assert resp.status_code == 200
    data = resp.json()

    # 経歴は在籍期間の降順（新しい在籍が先）でソートされる。
    # dict 化すると順序が失われるため、変換前にリストの並びを明示検証する。
    ordered = data["experiences"]
    assert [exp["company"] for exp in ordered] == ["Example株式会社", "〇〇商事"]
    end_dates = [exp["end_date"] for exp in ordered]
    assert all(
        prev >= curr for prev, curr in zip(end_dates, end_dates[1:], strict=False)
    ), f"在籍期間の降順ソートが崩れている: {end_dates}"

    experiences = {exp["company"]: exp for exp in ordered}

    non_it = experiences["〇〇商事"]
    assert non_it["is_it_company"] is False
    assert non_it["description"] == "店舗運営・在庫管理・スタッフ教育を担当"
    assert non_it["clients"] == []

    it_exp = experiences["Example株式会社"]
    assert it_exp["is_it_company"] is True
    vacation = next(c for c in it_exp["clients"] if c["is_vacation"])
    assert vacation["vacation_start_date"] == "2020-04"
    assert vacation["vacation_end_date"] == "2021-03"
    assert vacation["vacation_description"] == "育児休暇を取得。期間中にProgateで学習"
    normal = next(c for c in it_exp["clients"] if not c["is_vacation"])
    assert normal["name"] == "顧客A"
    assert normal["projects"][0]["name"] == "API開発"


# ── Health Check ───────────────────────────────────────────────


def test_health_check(client: TestClient) -> None:
    resp = client.get("/health")
    assert resp.status_code == 200


def test_health_check_returns_503_when_database_is_unreachable(client: TestClient) -> None:
    client._db_session.close()
    client._db_session.bind = create_engine("sqlite:////nonexistent-dir/devforge.db")

    resp = client.get("/health")

    assert resp.status_code == 503
    assert resp.json()["message"] == "サービスを一時的に利用できません。"


# ── 404: Not Found ─────────────────────────────────────────────


def test_resume_get_by_id(client: TestClient) -> None:
    headers = auth_header(client, "resumegetuser")
    resp = client.post(
        "/api/resumes",
        json={
            "full_name": "山田 太郎",
            "email": "yamada@example.com",
            "career_summary": "サマリー",
            "self_pr": "自己PR",
            "experiences": [],
            "qualifications": [],
        },
        headers=headers,
    )
    assert resp.status_code == 201
    resume_id = resp.json()["id"]

    resp = client.get(f"/api/resumes/{resume_id}", headers=headers)
    assert resp.status_code == 200
    assert resp.json()["career_summary"] == "サマリー"


@pytest.mark.parametrize("value", ["2020年4月", "2021/04", "2021-13"])
def test_resume_with_invalid_date_returns_422(client: TestClient, value: str) -> None:
    """不正な年月は、作成でも更新でも 422 で拒否し、保存済みの内容を変えない。"""
    headers = auth_header(client, "invaliddateuser")
    invalid = make_resume_payload(qualifications=[{"acquired_date": value, "name": "資格"}])

    created = client.post("/api/resumes", json=invalid, headers=headers)
    assert created.status_code == 422
    assert created.json()["code"] == "VALIDATION_ERROR"
    assert client.get("/api/resumes/latest", headers=headers).status_code == 404

    resume = client.post("/api/resumes", json=make_resume_payload(), headers=headers).json()
    updated = client.put(f"/api/resumes/{resume['id']}", json=invalid, headers=headers)
    assert updated.status_code == 422
    latest = client.get("/api/resumes/latest", headers=headers).json()
    assert latest["qualifications"] == resume["qualifications"]


def test_resume_update_of_details_only_changes_updated_at(client: TestClient, db_session) -> None:
    """氏名などを変えず、経歴の中身だけを直した場合も更新日時が進む。"""
    headers = auth_header(client, "updatedatuser")
    payload = make_resume_payload()
    resume_id = client.post("/api/resumes", json=payload, headers=headers).json()["id"]
    db_session.execute(update(Resume).values(updated_at=datetime(2020, 1, 1)))
    db_session.commit()
    payload["experiences"][0]["company"] = "社名変更株式会社"

    updated = client.put(f"/api/resumes/{resume_id}", json=payload, headers=headers)

    assert updated.status_code == 200
    assert updated.json()["experiences"][0]["company"] == "社名変更株式会社"
    assert not updated.json()["updated_at"].startswith("2020-01-01")


def _projects_directly_under_experience(experience: dict) -> None:
    experience["projects"] = experience.pop("clients")[0]["projects"]


def _period_directly_under_project(experience: dict) -> None:
    project = experience["clients"][0]["projects"][0]
    project.update(project.pop("periods")[0])


def _scale_instead_of_team(experience: dict) -> None:
    project = experience["clients"][0]["projects"][0]
    del project["team"]
    project["scale"] = "10"


@pytest.mark.parametrize(
    "to_old_format",
    [_projects_directly_under_experience, _period_directly_under_project, _scale_instead_of_team],
)
def test_resume_update_in_old_format_is_rejected_and_keeps_details(
    client: TestClient, to_old_format: Callable[[dict], None]
) -> None:
    """更新は全体を置き換えるため、廃止した形式を無視すると保存済みの明細が消える。"""
    headers = auth_header(client, "oldformatuser")
    saved = client.post("/api/resumes", json=make_resume_payload(), headers=headers).json()
    payload = make_resume_payload()
    to_old_format(payload["experiences"][0])

    updated = client.put(f"/api/resumes/{saved['id']}", json=payload, headers=headers)

    assert updated.status_code == 422
    latest = client.get("/api/resumes/latest", headers=headers).json()
    assert latest["experiences"] == saved["experiences"]


def test_resume_duplicate_create_returns_409(client: TestClient) -> None:
    headers = auth_header(client, "duplicateuser")
    first = client.post("/api/resumes", json=make_resume_payload(), headers=headers)
    assert first.status_code == 201

    second = client.post("/api/resumes", json=make_resume_payload(), headers=headers)

    assert second.status_code == 409
    assert second.json()["message"] == "職務経歴書は既に存在します。"


def test_resume_concurrent_create_returns_409(client: TestClient, monkeypatch) -> None:
    """存在確認の直後に別のリクエストが作成を終えていた場合も、500 ではなく 409 にする。"""
    headers = auth_header(client, "concurrentuser")
    first = client.post("/api/resumes", json=make_resume_payload(), headers=headers)
    assert first.status_code == 201
    actual_get_current = ResumeRepository.get_current
    calls: list[ResumeRepository] = []

    def _get_current(self: ResumeRepository):
        """最初の存在確認だけ「まだ無い」と答え、一意制約の違反を実 DB で起こす。"""
        calls.append(self)
        return None if len(calls) == 1 else actual_get_current(self)

    monkeypatch.setattr(ResumeRepository, "get_current", _get_current)

    second = client.post("/api/resumes", json=make_resume_payload(), headers=headers)

    assert second.status_code == 409
    assert client.get("/api/resumes/latest", headers=headers).json() == first.json()


def test_resume_not_found(client: TestClient) -> None:
    headers = auth_header(client, "resume404user")
    resp = client.get(
        "/api/resumes/00000000-0000-0000-0000-000000000000",
        headers=headers,
    )
    assert resp.status_code == 404
