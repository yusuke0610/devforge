import re
import unicodedata
from datetime import date, datetime, timedelta, timezone

# 日本標準時 (UTC+9)
JST = timezone(timedelta(hours=9))

# 「2020年4月」「2020/4/1」「2020.04」など、西暦で始まる年月の表記。日は読み捨てる。
_WESTERN_YEAR_MONTH = re.compile(r"([1-9][0-9]{3})\s*[年/.-]\s*(1[0-2]|0?[1-9])(?![0-9])")


def parse_iso_date(value: str) -> date:
    return date.fromisoformat(value)


def parse_year_month(value: str) -> date:
    return date.fromisoformat(f"{value}-01")


def normalize_year_month(text: str) -> str:
    """西暦の年月の表記を YYYY-MM に直す。読み取れなければ空文字を返す。"""
    match = _WESTERN_YEAR_MONTH.match(unicodedata.normalize("NFKC", text).strip())
    return f"{match[1]}-{int(match[2]):02d}" if match else ""


def format_iso_date(value: date | None) -> str | None:
    if value is None:
        return None
    return value.isoformat()


def format_year_month(value: date | None) -> str | None:
    if value is None:
        return None
    return value.strftime("%Y-%m")


def to_jst(dt: datetime) -> datetime:
    """UTC datetime を JST (UTC+9) に変換する。tzinfo なしの場合は UTC とみなす。"""
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(JST)
