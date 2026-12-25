"""``app.core.errors`` のエラーコード推定ロジックの回帰テスト。

``infer_error_code`` は status_code と detail（dict / str / None）から ErrorCode を
引く純粋関数で、FE へ返すエラーコード契約の要。detail の code を優先し、無ければ
status_code で判定する（GitHub 未検出の文言マッチは ADR-0027 で連携ごと撤去）。
"""

import pytest
from app.core.errors import ErrorCode, infer_error_code


@pytest.mark.parametrize(
    ("status_code", "detail", "expected"),
    [
        # dict + 有効な code 文字列 → その code をそのまま採用（status_code より優先）
        (500, {"code": "RATE_LIMITED", "message": "x"}, ErrorCode.RATE_LIMITED),
        # dict + 無効な code 文字列 → code を無視して status へ fall through
        (404, {"code": "NOT_A_REAL_CODE"}, ErrorCode.VALIDATION_ERROR),
        # dict + message のみ（code なし）→ status で判定
        (500, {"message": "なにかのエラー"}, ErrorCode.INTERNAL_ERROR),
        # str detail → status で判定
        (401, "認証が必要です", ErrorCode.AUTH_REQUIRED),
        # detail なし → status_code のみで判定
        (429, None, ErrorCode.RATE_LIMITED),
        # status_code マッピング
        (401, None, ErrorCode.AUTH_REQUIRED),
        (429, None, ErrorCode.RATE_LIMITED),
        (400, None, ErrorCode.VALIDATION_ERROR),
        (403, None, ErrorCode.VALIDATION_ERROR),
        (404, None, ErrorCode.VALIDATION_ERROR),
        (405, None, ErrorCode.VALIDATION_ERROR),
        (409, None, ErrorCode.VALIDATION_ERROR),
        (422, None, ErrorCode.VALIDATION_ERROR),
        # マッピングに無い status → INTERNAL_ERROR
        (500, None, ErrorCode.INTERNAL_ERROR),
        (418, None, ErrorCode.INTERNAL_ERROR),
    ],
)
def test_infer_error_code(status_code: int, detail, expected: ErrorCode) -> None:
    """status_code と detail の各組み合わせで期待する ErrorCode を返すこと。"""
    assert infer_error_code(status_code, detail) is expected

