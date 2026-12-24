"""リクエストの検証エラー（422）を、利用者に見せる文言とログ用の理由に変換する。

応答にもログにも入力値は含めない（経歴書の入力は個人情報のため）。
"""

from collections.abc import Sequence
from typing import Any

from .messages import get_error


def _field_names(error: dict[str, Any]) -> list[str]:
    """エラーの位置から、配列の番号を除いた項目名を返す（例: body, experiences, company）。"""
    return [part for part in error["loc"] if isinstance(part, str)]


def _field_label(error: dict[str, Any]) -> str | None:
    """画面での項目名を返す。用意していない項目は None。"""
    names = _field_names(error)
    # 先頭の "body" を除き、明細は「直近の親.項目」で引く（同じ name でも資格と案件で呼び方が違う）。
    key = "validation.fields." + ".".join(names[1:][-2:])
    label = get_error(key)
    # get_error は、見つからないとキーをそのまま返す。
    return None if label == key else label


def validation_error_message(errors: Sequence[dict[str, Any]]) -> str:
    """最初の検証エラーから、直す項目と理由が分かる文言を作る。"""
    error = errors[0]
    cause = error.get("ctx", {}).get("error")
    if isinstance(cause, ValueError):
        # schemas の validator が messages.json の文言で投げたもの
        return str(cause)

    label = _field_label(error)
    if label is None:
        return get_error("validation.invalid_input")
    if error["type"] == "string_too_long":
        limit = str(error["ctx"]["max_length"])
        return get_error("validation.too_long", field=label, max=limit)
    if error["type"] in ("string_too_short", "missing"):
        return get_error("validation.required", field=label)
    return get_error("validation.invalid_field", field=label)


def validation_error_reason(errors: Sequence[dict[str, Any]]) -> str:
    """ログ用に「項目:エラーの種類」を並べる。同じ項目の繰り返しは 1 つにまとめる。"""
    reasons = {f"{'.'.join(_field_names(error))}:{error['type']}" for error in errors}
    return ",".join(sorted(reasons))
