"""秘密値の比較。"""

import secrets


def constant_time_equals(left: str, right: str) -> bool:
    """比較にかかる時間から値を推測されないように、2 つの文字列を比べる。

    ``secrets.compare_digest`` は ASCII 以外を含む str で TypeError になる。送信者が書ける値を
    そのまま渡すと 500 になるため、必ずバイト列にしてから比べる。
    """
    return secrets.compare_digest(_to_bytes(left), _to_bytes(right))


def _to_bytes(value: str) -> bytes:
    # JSON の "\ud800" のような単独サロゲートも、例外にせず「不一致」として扱う
    return value.encode("utf-8", errors="surrogatepass")
