def field_line(label: str, value: str) -> str:
    """Format a bold label-value line."""
    return f"**{label}:** {value}"


def format_period(start: str, end: str, is_current: bool) -> str:
    """Format a date period string. 在籍中は end を "" で受ける契約。"""
    return f"{start} - {'現在' if is_current else end}"
