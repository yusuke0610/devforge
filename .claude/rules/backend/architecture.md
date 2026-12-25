---
paths:
  - backend/**
---

# Backend アーキテクチャ (FastAPI)

ファイル一覧は `git ls-files backend/app` で確認する。ここには、コードを読んだだけでは分かりにくい置き場所の決まりだけを書く。

| 置き場所 | 決まり |
|---|---|
| `messages.json` | ユーザー向けメッセージの正本 |
| `core/env_keys.py` / `core/errors.py` | 環境変数名 / エラーコードの正本 |
| `core/errors.py` の `error_response()` | エラー応答はここで作る（形式とログが揃う）。例外ハンドラーは `error_handlers.py`。ミドルウェアは `raise` できないため、この関数の応答を返す |
| `core/security/` | 秘密値の比較（`constant_time.py`）、リクエスト元の判定（`request_origin.py`）、認証 Cookie（`session_cookie.py`）は必ずここを使う |
| `routers/` → `services/` → `repositories/` | 層の責務と禁止事項は `layers.md` |
| `services/shared/` | ドメイン横断の処理。`resume_format.py` は Markdown と PDF が共有し、`resume_order.py` は保存前に router が呼ぶ |

## 主要モジュールのポイント

- **routers/auth/**: パッケージ化されている。auth は `endpoints` / `github_auth` / `oauth_flow` / `token_manager` に責務分割し、GitHub との通信は `services/auth/github_oauth.py`、GitHub アカウントとユーザーの対応付けは `services/auth/github_account.py` に置く。GitHub OAuth はログイン手段としてのみ使う（スコープ `read:user`。リポジトリ連携は ADR-0027 で撤去）
- **非同期タスク基盤は持たない**: GitHub 連携・経歴書ドラフト生成とともに Cloud Tasks / ワーカー / 内部コールバック API / 通知 / Redis 進捗を ADR-0027 で撤去した。現在のエンドポイントはすべて同期で完結する。再導入する場合は新規 ADR を起票し、タスクハンドラの失敗パスで黙って `return` しない（`NonRetryableError` / `RetryableError` を raise して状態遷移をワーカーに任せる）設計を git 履歴から復元する
- **LLM は使わない**: 最後の LLM 機能だった PDF の AI 自動入力は ADR-0029 で撤去した。再導入する場合は新規 ADR を起票し、ADR-0010 の不変条件（失敗を明示的なエラーで返す・出力を確認なしに保存しない）を前提にする
