---
paths:
  - backend/**
---

# 認証・セキュリティ

## 認証

- **認証方式**: GitHub OAuth のみ。パスワード認証は実装していない（`users` テーブルにパスワード関連カラムは持たない、OAuth 専用設計）
- **JWT**: `PyJWT[crypto]`、RS256 署名（`JWT_PRIVATE_KEY` / `JWT_PUBLIC_KEY`）
- **ユーザーの識別子は内部 ID（`users.id`）**: JWT の `sub` に入れる（ADR-0030）。`username` は GitHub 側で変わる表示用の値なので、認証や所有者の判定に使わないこと
- **トークン有効期間**: アクセストークン 15 分、リフレッシュトークン 7 日
- **認証 Cookie は `session` の 1 つだけ**: 両トークンを JSON でまとめた HttpOnly Cookie。名前・有効期間・読み取りは `core/security/session_cookie.py` を使い、`request.cookies.get("session")` を直接書かないこと
- 起動時に `validate_jwt_key_pair()` で秘密鍵と公開鍵の整合性を検証する
- GitHub OAuth の `state` は **backend 側 Cookie で検証**する。web だけで検証しないこと
- 認証 Cookie 属性は `COOKIE_SECURE` / `COOKIE_SAMESITE` で制御する。`SameSite` の既定は `lax`（画面と API は同じオリジン。ADR-0002 の追記）

- **秘密値の比較は `core/security/constant_time.py` の `constant_time_equals()` を使う**: `secrets.compare_digest` に str を渡すと、ASCII 以外の入力で TypeError（500）になる

## 暗号化
- アプリ層のフィールド暗号化は持たない（GitHub アクセストークンの Fernet 暗号化保存は `users.github_token` 列とともに ADR-0027 で撤去。`FIELD_ENCRYPTION_KEY` と Secret Manager の `field-encryption-key` も同 ADR の infra 撤去で削除済み）

## セキュリティ

- 外部 API 呼び出しや PDF 生成のような**高コスト endpoint**には `@limiter.limit`（`slowapi`）で個別の rate limit を付けること。全体の既定値（IP ごと 300/分）は `middleware/rate_limit.py` がかける
- **リクエスト元の IP は `core/security/request_origin.py` の `resolve_client_ip()` で取る**: 接続元アドレスは本番ではプロキシのもので、`X-Forwarded-For` の先頭は送信者が書き換えられる。転送の処理（`web/functions/_proxy.ts`）を変えたら、この関数も見直すこと
- OAuth 開始 URL は backend で発行し、許可された `CORS_ORIGINS` のみをリダイレクト先に使うこと
- Cookie 認証を使う変更では `Secure` / `SameSite` / CORS の整合を必ず確認すること
- Cloudflare Pages → Cloud Run 間は Pages Functions（`web/functions/_proxy.ts`）が転送し、`INTERNAL_SECRET` ヘッダで認証する（local 環境では省略可）
