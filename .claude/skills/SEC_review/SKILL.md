---
name: SEC_review
description: DevForge 固有の前提（GitHub OAuth・Cookie 認証・Pages → Cloud Run の転送・PDF 生成・Secret Manager）に沿ったセキュリティレビュー。既定は現ブランチの差分、`full` で全体。「セキュリティチェック」「脆弱性を見て」「設計のセキュリティホール」「サプライチェーン」「PR 前のセキュリティ確認」「SEC_review 実行」などで使う。提案までで、修正はしない。
---

# セキュリティレビュー

範囲は既定で差分（`origin/main...HEAD` + 未コミット + 未追跡）、`/SEC_review full` で `backend/` `web/` `infra/` `.github/workflows/` 全体。

正本は `.claude/rules/security.md`（末尾のチェックリスト）と `.claude/rules/backend/auth-security.md`。grep で見つかる規約違反だけでなく、コードの流れを追って次を確かめる。

## DevForge で崩れると困る前提

- **所有者の境界**: 認証だけでなく、repository のクエリまで `user_id` で絞られているか。入力スキーマが `user_id` や権限の項目を受け付けないか
- **信頼境界**: `INTERNAL_SECRET` の検証が `/health` 以外の全リクエストに効くか。リクエスト元 IP を `resolve_client_ip()` 以外で取っていないか
- **OAuth**: `state` を backend の Cookie で検証しているか。戻り先が `CORS_ORIGINS` に限られるか
- **Cookie**: 認証 Cookie の無い要求に `Set-Cookie` を返していないか。ログアウトで Cookie と個人情報の保存がすべて消えるか
- **SSRF**: PDF の `url_fetcher` が同梱フォント以外を拒むか。利用者の入力を宛先にした外部通信が増えていないか
- **コスト増幅**: PDF 生成・外部 API に rate limit があるか
- **情報漏洩**: 生の例外・SQL・トークン・メールアドレスが、応答やログに出ないか

## 依存・サプライチェーン

- `nix develop --command node web/scripts/audit-check.mjs` と `nix develop --command bash scripts/audit-backend.sh` を実行し、許容リストの理由と期限が今も妥当か見る
- 依存の版固定と lockfile、`uses:` の commit SHA 固定、追加された依存の素性（似た名前・`postinstall`・取得元）を見る

## テスト

「攻撃が失敗すること」を確かめるテストの不足を挙げる（他人のリソース・トークン欠落や改竄・`state` 不一致・`INTERNAL_SECRET` 欠落・`file://` の取得・rate limit 超過）。

## 報告

Critical / High / Medium / Low の順に、場所・攻撃の筋書き・違反しているルール・直し方を書く。実行できなかった検査は、その理由を書く。

コミット済みの秘密情報を見つけたら、値は書かずに最優先で報告する（扱いは `security.md`「秘密情報管理」）。
