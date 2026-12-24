from collections.abc import Callable

import pytest
from app.schemas import (
    Client,
    Experience,
    Project,
    ResumeCreate,
)
from app.schemas.resume import ProjectPeriod, ResumeQualificationItem
from pydantic import ValidationError


def experience_payload() -> dict:
    return {
        "company": "Example株式会社",
        "business_description": "SES事業",
        "start_date": "2021-04",
        "end_date": "2024-03",
        "is_current": False,
        "employee_count": "300名",
        "capital": "1億円",
        "clients": [
            {
                "name": "クライアントA",
                "projects": [
                    {
                        "name": "API開発",
                        "start_date": "2021-04",
                        "end_date": "2024-03",
                        "is_current": False,
                        "role": "メンバー",
                        "description": "課題・行動・成果をまとめた詳細",
                        "team": {
                            "total": "5",
                            "members": [
                                {"role": "SE", "count": 3},
                                {"role": "PG", "count": 2},
                            ],
                        },
                        "technology_stacks": [{"category": "language", "name": "Python"}],
                    }
                ],
            }
        ],
    }


def test_end_date_is_required_when_not_current() -> None:
    payload = experience_payload()
    payload["is_current"] = False
    payload["end_date"] = ""

    with pytest.raises(ValidationError):
        Experience(**payload)


def test_framework_category_is_accepted() -> None:
    payload = experience_payload()
    payload["clients"][0]["projects"][0]["technology_stacks"] = [
        {"category": "framework", "name": "FastAPI"}
    ]

    experience = Experience(**payload)

    assert experience.clients[0].projects[0].technology_stacks[0].category == "framework"


def test_unknown_category_is_rejected() -> None:
    payload = experience_payload()
    payload["clients"][0]["projects"][0]["technology_stacks"] = [
        {"category": "ミドルウェア", "name": "Nginx"}
    ]

    with pytest.raises(ValidationError):
        Experience(**payload)


def test_resume_requires_career_summary() -> None:
    payload = {
        "full_name": "山田 太郎",
        "email": "yamada@example.com",
        "self_pr": "自己PR",
        "experiences": [experience_payload()],
        "qualifications": [],
    }

    with pytest.raises(ValidationError):
        ResumeCreate(**payload)


def test_resume_requires_full_name() -> None:
    payload = {
        "email": "yamada@example.com",
        "career_summary": "要約",
        "self_pr": "自己PR",
        "experiences": [experience_payload()],
        "qualifications": [],
    }

    with pytest.raises(ValidationError):
        ResumeCreate(**payload)


def _resume_payload(**overrides) -> dict:
    """メール・GitHub URL 検証用の最小 ResumeCreate payload。"""
    payload = {
        "full_name": "山田 太郎",
        "email": "yamada@example.com",
        "career_summary": "要約",
        "self_pr": "自己PR",
        "experiences": [],
        "qualifications": [],
    }
    payload.update(overrides)
    return payload


def test_resume_requires_email() -> None:
    """email は必須。欠落で ValidationError。"""
    payload = _resume_payload()
    del payload["email"]
    with pytest.raises(ValidationError):
        ResumeCreate(**payload)


@pytest.mark.parametrize("bad_email", ["", "not-an-email", "foo@bar", "a@b.", "no domain.com"])
def test_resume_rejects_invalid_email(bad_email: str) -> None:
    """不正なメール形式は ValidationError。"""
    with pytest.raises(ValidationError):
        ResumeCreate(**_resume_payload(email=bad_email))


def test_resume_accepts_valid_github_url() -> None:
    """https://github.com/ 始まりの GitHub URL は受理される。"""
    resume = ResumeCreate(**_resume_payload(github_url="https://github.com/yamada"))
    assert resume.github_url == "https://github.com/yamada"


def test_resume_allows_empty_github_url() -> None:
    """GitHub URL は任意。空文字（デフォルト）でも受理される。"""
    resume = ResumeCreate(**_resume_payload())
    assert resume.github_url == ""


@pytest.mark.parametrize(
    "bad_url",
    ["http://github.com/yamada", "https://gitlab.com/yamada", "github.com/yamada", "ftp://x"],
)
def test_resume_rejects_invalid_github_url(bad_url: str) -> None:
    """github.com 以外・スキーム不正の URL は ValidationError。"""
    with pytest.raises(ValidationError):
        ResumeCreate(**_resume_payload(github_url=bad_url))


def test_project_migrates_scale_to_team() -> None:
    """旧形式 scale → team に自動変換されることを検証する。"""
    proj = Project(
        **{
            "name": "テスト",
            "start_date": "2021-04",
            "end_date": "2024-03",
            "scale": "10",
            "technology_stacks": [],
        }
    )
    assert proj.team.total == "10"
    assert proj.team.members == []


def test_project_requires_start_date() -> None:
    """プロジェクト: 案件名があっても開始年月が空なら 422（日本語メッセージ）。

    旧実装ではここを素通りし、repositories 層の parse_year_month("") で 500 になっていた。
    """
    with pytest.raises(ValidationError, match="開始年月を入力してください"):
        Project.model_validate(
            {
                "name": "API開発",
                "start_date": "",
                "end_date": "2024-03",
                "is_current": False,
                "technology_stacks": [],
            }
        )


def test_project_requires_end_date_when_not_current() -> None:
    """プロジェクト: 参画中でなければ終了年月が必須。"""
    with pytest.raises(ValidationError, match="終了年月"):
        Project.model_validate(
            {
                "name": "API開発",
                "start_date": "2021-04",
                "end_date": "",
                "is_current": False,
                "technology_stacks": [],
            }
        )


def test_project_current_without_end_date_is_accepted() -> None:
    """プロジェクト: 参画中（is_current=True）なら終了年月が空でも OK。"""
    proj = Project.model_validate(
        {
            "name": "API開発",
            "periods": [{"start_date": "2021-04", "end_date": "", "is_current": True}],
            "technology_stacks": [],
        }
    )
    assert proj.periods[0].start_date == "2021-04"
    assert proj.periods[0].end_date == ""


def test_experience_requires_start_date_with_japanese_message() -> None:
    """経歴: 会社名があっても開始年月が空なら 422（日本語メッセージ）。"""
    payload = experience_payload()
    payload["start_date"] = ""

    with pytest.raises(ValidationError, match="開始年月を入力してください"):
        Experience(**payload)


def test_experience_allows_empty_employee_count_and_capital() -> None:
    """経歴: 会社名・在籍期間があれば従業員数・資本金は空でも保存できる（任意入力）。"""
    payload = experience_payload()
    payload["employee_count"] = ""
    payload["capital"] = ""

    exp = Experience(**payload)
    assert exp.employee_count == ""
    assert exp.capital == ""


def _build_experience_period(
    start_date: str, end_date: str | None, is_current: bool
) -> Experience:
    """経歴の期間を検証する（期間フィールドは Experience 自身が持つ）。"""
    payload = experience_payload()
    payload["start_date"] = start_date
    payload["end_date"] = end_date
    payload["is_current"] = is_current
    return Experience(**payload)


def _build_project_period(
    start_date: str, end_date: str | None, is_current: bool
) -> ProjectPeriod:
    """プロジェクトの期間を検証する（フラット日付 → periods[0] 移行経路を通す）。"""
    proj = Project.model_validate(
        {
            "name": "テスト",
            "start_date": start_date,
            "end_date": end_date,
            "is_current": is_current,
            "technology_stacks": [],
        }
    )
    return proj.periods[0]


# 経歴・プロジェクトは共通の期間バリデーション契約を持つため、両モデルを同一系列で検証する
_period_builders = pytest.mark.parametrize(
    "build_period",
    [_build_experience_period, _build_project_period],
    ids=["experience", "project"],
)
PeriodBuilder = Callable[[str, str | None, bool], Experience | ProjectPeriod]


@_period_builders
def test_end_date_before_start_date_is_rejected(build_period: PeriodBuilder) -> None:
    """終了日が開始日より前の場合は 422 エラーとなること。"""
    with pytest.raises(ValidationError, match="開始日は終了日より前"):
        build_period("2024-04", "2021-03", False)


@_period_builders
def test_end_date_equals_start_date_is_accepted(build_period: PeriodBuilder) -> None:
    """終了日 = 開始日は正常に保存されること。"""
    period = build_period("2024-04", "2024-04", False)
    assert period.start_date == "2024-04"
    assert period.end_date == "2024-04"


@_period_builders
def test_end_date_after_start_date_is_accepted(build_period: PeriodBuilder) -> None:
    """終了日 > 開始日は正常に保存されること。"""
    period = build_period("2021-04", "2024-03", False)
    assert period.start_date == "2021-04"
    assert period.end_date == "2024-03"


@_period_builders
@pytest.mark.parametrize("end_date", ["2024-03", ""], ids=["value", "empty"])
def test_in_progress_end_date_is_normalized_to_empty(
    build_period: PeriodBuilder, end_date: str
) -> None:
    """在職中/参画中（is_current=True）は end_date が "" に正規化されること。

    schema 上は str 必須・None 不可。値が入っていても "" に丸める。
    """
    period = build_period("2021-04", end_date, True)
    assert period.end_date == ""


@_period_builders
def test_end_date_none_is_rejected(build_period: PeriodBuilder) -> None:
    """end_date に None を渡すと ValidationError になる（str 必須契約）。"""
    with pytest.raises(ValidationError):
        build_period("2021-04", None, True)


def test_non_it_experience_with_description_and_no_clients() -> None:
    """非IT経歴: is_it_company=False で取引先なし・詳細のみでも保存できる。"""
    payload = experience_payload()
    payload["is_it_company"] = False
    payload["description"] = "店舗運営・在庫管理を担当"
    payload["clients"] = []

    exp = Experience(**payload)

    assert exp.is_it_company is False
    assert exp.description == "店舗運営・在庫管理を担当"
    assert exp.clients == []


def test_experience_defaults_to_it_company() -> None:
    """経歴: is_it_company は既定 True（後方互換）。"""
    exp = Experience(**experience_payload())
    assert exp.is_it_company is True
    assert exp.description == ""


def test_vacation_client_accepts_valid_period() -> None:
    """休暇: is_vacation=True で期間・詳細を保持できる。"""
    client = Client(
        is_vacation=True,
        vacation_start_date="2020-04",
        vacation_end_date="2021-03",
        vacation_is_current=False,
        vacation_description="育児休暇",
    )
    assert client.is_vacation is True
    assert client.vacation_start_date == "2020-04"
    assert client.vacation_end_date == "2021-03"


def test_vacation_client_current_normalizes_end_to_empty() -> None:
    """休暇: 継続中（vacation_is_current=True）なら終了年月は "" に正規化される。"""
    client = Client(
        is_vacation=True,
        vacation_start_date="2020-04",
        vacation_end_date="2021-03",
        vacation_is_current=True,
    )
    assert client.vacation_end_date == ""


def test_vacation_client_requires_start_date() -> None:
    """休暇: 開始年月が空なら 422（日本語メッセージ）。"""
    with pytest.raises(ValidationError, match="開始年月を入力してください"):
        Client(is_vacation=True, vacation_start_date="", vacation_description="育児休暇")


def test_vacation_client_end_before_start_is_rejected() -> None:
    """休暇: 終了年月が開始年月より前ならエラー。"""
    with pytest.raises(ValidationError, match="開始日は終了日より前"):
        Client(
            is_vacation=True,
            vacation_start_date="2021-04",
            vacation_end_date="2020-03",
            vacation_is_current=False,
        )


def test_non_vacation_client_skips_vacation_validation() -> None:
    """休暇でない取引先は vacation 期間が空でも検証対象外。"""
    client = Client(name="クライアントA", has_client=True)
    assert client.is_vacation is False
    assert client.vacation_start_date == ""


# ── 年月の形式（YYYY-MM） ─────────────────────────────────────────

INVALID_YEAR_MONTHS = [
    "2020年4月",
    "2021/04",
    "2021-4",
    "2021-13",
    "2021-00",
    "2020-04-01",
    "0999-01",
    "２０２１-04",
    "2021-04\n",
    "abc",
]


@_period_builders
@pytest.mark.parametrize("value", INVALID_YEAR_MONTHS)
def test_period_start_rejects_non_year_month(build_period: PeriodBuilder, value: str) -> None:
    """repository の日付変換で 500 になる前に、日本語のメッセージで拒否する。"""
    with pytest.raises(ValidationError, match="年月は YYYY-MM の形式"):
        build_period(value, "", True)


@_period_builders
@pytest.mark.parametrize("value", INVALID_YEAR_MONTHS)
def test_period_end_rejects_non_year_month(build_period: PeriodBuilder, value: str) -> None:
    with pytest.raises(ValidationError, match="年月は YYYY-MM の形式"):
        build_period("2000-01", value, False)


@pytest.mark.parametrize("value", INVALID_YEAR_MONTHS)
def test_vacation_and_qualification_reject_non_year_month(value: str) -> None:
    with pytest.raises(ValidationError, match="年月は YYYY-MM の形式"):
        Client(is_vacation=True, vacation_start_date=value, vacation_is_current=True)
    with pytest.raises(ValidationError, match="年月は YYYY-MM の形式"):
        Client(is_vacation=True, vacation_start_date="2000-01", vacation_end_date=value)
    with pytest.raises(ValidationError, match="年月は YYYY-MM の形式"):
        ResumeQualificationItem(name="応用情報技術者", acquired_date=value)


def test_qualification_requires_acquired_date() -> None:
    """空文字は「未入力」を表す値だが、資格の取得年月では許可しない。"""
    with pytest.raises(ValidationError):
        ResumeQualificationItem(name="応用情報技術者", acquired_date="")
