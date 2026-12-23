"""core/logging_utils の log_event に対するテスト。"""

import logging

from app.core.logging_utils import log_event


def test_log_event_warns_when_field_is_not_allowed(caplog) -> None:
    """許可リストに無い項目は出力されないため、項目名を警告して気づけるようにする。"""
    with caplog.at_level(logging.INFO, logger="devforge"):
        log_event(logging.INFO, "sample_event", status="failed", username="secret-value")

    event = next(r for r in caplog.records if r.getMessage() == "sample_event")
    assert getattr(event, "status", None) == "failed"
    assert not hasattr(event, "username")
    warnings = [r.getMessage() for r in caplog.records if r.levelno == logging.WARNING]
    assert len(warnings) == 1
    assert "sample_event" in warnings[0]
    assert "username" in warnings[0]
    # 許可していない項目の値は、警告にも出さない（個人情報の可能性がある）
    assert "secret-value" not in caplog.text


def test_log_event_does_not_warn_for_allowed_fields(caplog) -> None:
    """許可リストの項目だけなら警告は出ない。"""
    with caplog.at_level(logging.INFO, logger="devforge"):
        log_event(logging.INFO, "sample_event", reason="expired", http_status=401)

    assert [r.getMessage() for r in caplog.records] == ["sample_event"]
