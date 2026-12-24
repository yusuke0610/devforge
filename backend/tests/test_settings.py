"""環境変数の読み取りの検証。"""

import pytest
from app.core import settings


@pytest.mark.parametrize("blank", ["", "  "])
@pytest.mark.parametrize(
    ("name", "getter"),
    [
        ("COOKIE_SECURE", settings.get_cookie_secure),
        ("COOKIE_SAMESITE", settings.get_cookie_samesite),
        ("APP_VERSION", settings.get_app_version),
        ("LOG_LEVEL", settings.get_log_level),
    ],
)
def test_blank_is_treated_as_unset(monkeypatch, name, getter, blank):
    """`.env` の空欄や docker compose の未設定変数は空文字で届くため、未設定と同じ既定値になること。"""
    monkeypatch.delenv(name, raising=False)
    default = getter()

    monkeypatch.setenv(name, blank)

    assert getter() == default


@pytest.mark.parametrize(
    ("name", "getter"),
    [
        ("COOKIE_SECURE", settings.get_cookie_secure),
        ("COOKIE_SAMESITE", settings.get_cookie_samesite),
    ],
)
def test_invalid_cookie_setting_is_rejected(monkeypatch, name, getter):
    """書き間違いは、既定値で動かさずにエラーにすること。"""
    monkeypatch.setenv(name, "typo")

    with pytest.raises(RuntimeError, match=name):
        getter()


def test_blank_environment_is_not_treated_as_local(monkeypatch):
    """ENVIRONMENT の空欄を local とみなすと、本番の設定漏れで内部シークレットの検査が外れる。"""
    monkeypatch.setenv("ENVIRONMENT", "")
    monkeypatch.setenv("INTERNAL_SECRET", "")

    with pytest.raises(RuntimeError, match="INTERNAL_SECRET"):
        settings.get_internal_secret()
