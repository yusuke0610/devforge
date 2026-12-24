"""リクエストがどこから来たかの判定。レート制限・ログ・直接アクセスの拒否で共有する。"""

import secrets

from starlette.requests import Request

from ..settings import get_internal_secret

_INTERNAL_SECRET_HEADER = "x-internal-secret"


def has_internal_secret(request: Request, secret: str) -> bool:
    """Cloudflare Pages だけが知る秘密値を、リクエストが持っているかを返す。"""
    if not secret:
        return False
    incoming = request.headers.get(_INTERNAL_SECRET_HEADER, "")
    # 比較時間から値を推測されないよう compare_digest を使う
    return secrets.compare_digest(incoming.encode(), secret.encode())


def resolve_client_ip(request: Request) -> str:
    """送信者が書き換えられない値から、リクエスト元の IP を決める。

    1. Cloudflare Pages 経由: Cloudflare が付ける CF-Connecting-IP。
       経由していないリクエストでは誰でも書けるため、秘密値が一致したときだけ信じる
    2. それ以外（ヘルスチェックや、拒否される直接アクセス）: X-Forwarded-For の末尾。
       先頭側は送信者が書けるが、末尾は直前のプロキシ（Cloud Run）が付ける
    3. どちらも無い（ローカル開発）: 接続元
    """
    if has_internal_secret(request, get_internal_secret()):
        connecting_ip = request.headers.get("cf-connecting-ip", "").strip()
        if connecting_ip:
            return connecting_ip
    forwarded = request.headers.getlist("x-forwarded-for")
    last_hop = forwarded[-1].rsplit(",", 1)[-1].strip() if forwarded else ""
    if last_hop:
        return last_hop
    # 空文字を返すと slowapi が制限を飛ばすため、必ず値を返す
    return request.client.host if request.client else "unknown"
