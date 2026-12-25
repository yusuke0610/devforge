def field_line(label: str, value: str) -> str:
    """Format a bold label-value line."""
    return f"**{label}:** {value}"


def block_field_lines(label: str, value: str) -> list[str]:
    """箇条書きなどの Markdown を含む値を、ラベルと別の段落で出力する。

    空行で区切らないと、値の 1 行目がラベルや前後の項目とつながって箇条書きや表にならない。
    """
    return ["", f"**{label}:**", "", value, ""]


def format_period(start: str, end: str, is_current: bool) -> str:
    """Format a date period string. 在籍中は end を "" で受ける契約。"""
    return f"{start} - {'現在' if is_current else end}"
