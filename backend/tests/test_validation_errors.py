"""リクエストの検証エラー（422）が、利用者とログに理由を伝えることのテスト。"""

import logging

import pytest
from app.core.validation_errors import validation_error_message
from fastapi.testclient import TestClient

from conftest import auth_header, make_resume_payload


def _post(client: TestClient, **overrides):
    headers = auth_header(client, "validation-error-user")
    return client.post("/api/resumes", json=make_resume_payload(**overrides), headers=headers)


def _with_experience(**overrides) -> list[dict]:
    return [{**make_resume_payload()["experiences"][0], **overrides}]


def _with_project(**overrides) -> list[dict]:
    project = {**make_resume_payload()["experiences"][0]["clients"][0]["projects"][0], **overrides}
    return _with_experience(clients=[{"name": "顧客A", "projects": [project]}])


@pytest.mark.parametrize(
    ("overrides", "message"),
    [
        ({"self_pr": "あ" * 2001}, "自己PRは2000文字以内で入力してください。"),
        (
            {"experiences": _with_project(description="あ" * 4501)},
            "プロジェクトの詳細は4500文字以内で入力してください。",
        ),
        ({"full_name": ""}, "氏名を入力してください。"),
        ({"full_name": 1}, "氏名の入力内容を確認してください。"),
        ({"email": "not-an-email"}, "メールアドレスの形式が正しくありません。"),
        (
            {"experiences": _with_experience(start_date="2024-04", end_date="2021-03")},
            "開始日は終了日より前に設定してください。",
        ),
        # 項目名を用意していないもの（画面からは送られない形）は、全体の文言にする
        ({"experiences": "不正な型"}, "入力内容を確認してください。"),
    ],
)
def test_validation_error_tells_which_field_and_why(
    client: TestClient, overrides: dict, message: str
) -> None:
    """検証エラーの文言から、直す項目と理由が分かること。"""
    resp = _post(client, **overrides)

    assert resp.status_code == 422
    assert resp.json()["code"] == "VALIDATION_ERROR"
    assert resp.json()["message"] == message


def test_validation_error_log_has_field_and_type_without_input(client: TestClient, caplog) -> None:
    """ログには項目名とエラーの種類だけを残し、入力値（個人情報）は残さないこと。"""
    secret = "秘密の経歴" * 500
    with caplog.at_level(logging.WARNING, logger="app.core.errors"):
        _post(client, self_pr=secret, experiences=_with_experience(company=""))

    record = next(r for r in caplog.records if r.getMessage() == "リクエストバリデーションエラー")
    assert getattr(record, "reason", None) == (
        "body.experiences.company:string_too_short,body.self_pr:string_too_long"
    )
    assert "秘密の経歴" not in str(record.__dict__)


@pytest.mark.parametrize("body", [b"{", b"", b"[]"])
def test_malformed_body_returns_general_message(client: TestClient, body: bytes) -> None:
    """本文が JSON として壊れている・無い・形が違う場合も、全体の文言で 422 を返すこと。"""
    headers = {**auth_header(client, "malformed-user"), "Content-Type": "application/json"}
    resp = client.post("/api/resumes", content=body, headers=headers)

    assert resp.status_code == 422
    assert resp.json()["message"] == "入力内容を確認してください。"


def test_value_error_without_cause_uses_field_label() -> None:
    """Pydantic 自身の value_error（EmailStr など）は原因の例外を持たない。その場合も落ちないこと。"""
    error = {"type": "value_error", "loc": ("body", "email"), "ctx": {"reason": "英語の説明"}}

    assert validation_error_message([error]) == "メールアドレスの入力内容を確認してください。"
