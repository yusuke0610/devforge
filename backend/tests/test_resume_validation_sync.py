"""入力検証の規則が backend と web で一致することを検証するテスト。

正本は backend のスキーマ。web は保存前にその場で知らせるために同じ規則を持つ。
片方だけ変えると「画面で通って API で落ちる」ことになるため、同じ入力例
（``web/src/test/fixtures/resumeValidationCases.json``）を両方のテストで使う。
web 側は ``web/src/validation/careerValidation.test.ts``。
"""

import json
from collections.abc import Callable

import pytest
from app.core.messages import get_error
from app.schemas import Client, Experience, ResumeCreate
from app.schemas.resume import (
    Project,
    ProjectPeriod,
    ProjectTeam,
    ResumeQualificationItem,
    TeamMember,
    TechnologyStackItem,
)
from pydantic import BaseModel, ValidationError

from web_source import read_web_source

_CASES = json.loads(read_web_source("src/test/fixtures/resumeValidationCases.json"))


def _error_fields(build: Callable[[], object]) -> set[object]:
    """検証エラーになった項目名を返す。通れば空集合。"""
    try:
        build()
    except ValidationError as exc:
        return {part for error in exc.errors() for part in error["loc"] or ("(全体)",)}
    return set()


@pytest.mark.parametrize("field", ["email", "github_url"])
def test_basic_field_rules_match_shared_cases(field: str) -> None:
    """メール形式と GitHub URL の判定が、共通の入力例どおりになること。"""
    base = {
        "full_name": "山田 太郎",
        "email": "yamada@example.com",
        "career_summary": "要約",
        "self_pr": "自己PR",
    }
    for case in _CASES[field]:
        errors = _error_fields(lambda: ResumeCreate(**{**base, field: case["value"]}))
        assert errors == (set() if case["valid"] else {field}), case


def _build_experience(start: str, end: str, is_current: bool) -> Experience:
    return Experience(
        company="A社",
        business_description="受託開発",
        start_date=start,
        end_date=end,
        is_current=is_current,
    )


def _build_vacation(start: str, end: str, is_current: bool) -> Client:
    return Client(
        is_vacation=True,
        vacation_start_date=start,
        vacation_end_date=end,
        vacation_is_current=is_current,
    )


def _build_project_period(start: str, end: str, is_current: bool) -> ProjectPeriod:
    return ProjectPeriod(start_date=start, end_date=end, is_current=is_current)


@pytest.mark.parametrize("build", [_build_experience, _build_vacation, _build_project_period])
def test_period_rules_match_shared_cases(build: Callable[[str, str, bool], object]) -> None:
    """期間の必須・形式・前後関係の判定が、共通の入力例どおりになること。"""
    for case in _CASES["period"]:
        errors = _error_fields(
            lambda: build(case["start_date"], case["end_date"], case["is_current"])
        )
        assert bool(errors) is not case["valid"], case


def test_team_member_count_rules_match_shared_cases() -> None:
    """体制の人数の判定が、共通の入力例どおりになること。"""
    for case in _CASES["team_member_count"]:
        errors = _error_fields(lambda: TeamMember(role="SE", count=case["value"]))
        assert errors == (set() if case["valid"] else {"count"}), case


# web の textLimits.json のキー（API の項目名）と、対応するスキーマ
_TEXT_LIMIT_SCHEMAS: dict[str, type[BaseModel]] = {
    "resume": ResumeCreate,
    "experiences": Experience,
    "clients": Client,
    "projects": Project,
    "team": ProjectTeam,
    "members": TeamMember,
    "technology_stacks": TechnologyStackItem,
    "qualifications": ResumeQualificationItem,
}
# 画面では数値の入力欄か選択肢なので、上限を超える入力を想定しない（API の検証だけで足りる）
_NOT_FREE_TEXT = {
    ("experiences", "employee_count"),
    ("experiences", "capital"),
    ("team", "total"),
    ("members", "role"),
}


def _field_label(section: str, field: str) -> str:
    path = field if section == "resume" else f"{section}.{field}"
    return get_error(f"validation.fields.{path}")


def test_text_limits_match_web() -> None:
    """文字数の上限とエラーに出す項目名が、backend と web で一致すること。"""
    expected: dict[str, dict[str, object]] = {}
    for section, schema in _TEXT_LIMIT_SCHEMAS.items():
        for name, info in schema.model_fields.items():
            limit = next((m.max_length for m in info.metadata if hasattr(m, "max_length")), None)
            if limit is None or (section, name) in _NOT_FREE_TEXT:
                continue
            expected.setdefault(section, {})[name] = {
                "label": _field_label(section, name),
                "max": limit,
            }

    assert json.loads(read_web_source("src/validation/textLimits.json")) == expected
