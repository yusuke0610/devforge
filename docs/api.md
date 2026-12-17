# API・環境変数リファレンス

REST API エンドポイント一覧と、バックエンド／フロントエンドで使用する環境変数を扱います。

## API概要

### 認証

認証方式は **GitHub OAuth のみ**（パスワード認証は未実装）。

- `GET /auth/me`: 現在のログインユーザー取得
- `POST /auth/logout`: ログアウト
- `POST /auth/refresh`: リフレッシュトークンでアクセストークンを更新
- `GET /auth/github/login-url`: GitHub OAuth 開始URL取得
- `GET /auth/github/login`: GitHub OAuth 認可URLへリダイレクト
- `GET /auth/github/callback`: GitHub OAuth コールバック（GitHub→backend）
- `POST /auth/github/callback`: 互換用コールバック

### 職務経歴書
- `POST /api/resumes`: 作成（1ユーザー1件。既存時は `409`）
- `PUT /api/resumes/{id}`: 更新
- `DELETE /api/resumes`: 削除
- `GET /api/resumes/latest`: 現在データ取得
- `GET /api/resumes/{id}`: 取得
- `GET /api/resumes/{id}/pdf`: PDFダウンロード
- `GET /api/resumes/{id}/markdown`: Markdownダウンロード

### マスタデータ管理
- `GET /api/master-data/qualification`: 資格一覧
- `POST /api/master-data/qualification`: 資格追加（管理者）
- `PUT /api/master-data/qualification/{id}`: 資格更新（管理者）
- `DELETE /api/master-data/qualification/{id}`: 資格削除（管理者）
- `GET /api/master-data/technology-stack`: 技術スタック一覧
- `POST /api/master-data/technology-stack`: 技術スタック追加（管理者）
- `PUT /api/master-data/technology-stack/{id}`: 技術スタック更新（管理者）
- `DELETE /api/master-data/technology-stack/{id}`: 技術スタック削除（管理者）

### PDF 経歴書の取り込み（ADR-0024）
- `POST /api/agent/resume-import/pdf`: 手持ちの PDF 経歴書（テキスト埋め込みのみ）をアップロードし、LLM で構造化抽出した Resume 互換 payload を返す。DB は更新せず、フォームへの反映と保存はフロント側でユーザーが行う。rate limit 5/min + ユーザ単位の日次上限（`AGENT_DAILY_LIMIT`。超過は 429 `AGENT_DAILY_LIMIT_EXCEEDED`）。モデルは Claude Haiku 固定（本番 Vertex AI(ADC)、ローカルは Ollama / ADR-0023）。Agent チャット（`POST /api/agent/chat`）・GitHub 連携（`/api/github-link/*`）・経歴書ドラフト生成（`/api/agent/resume-draft/*`）・通知（`/api/notifications/*`）・内部 API（`/internal/tasks/*`）は ADR-0027 で撤去済み

### その他
- `GET /health`: ヘルスチェック

## 環境変数

ローカル開発では `backend/.env` に設定する（`make generate-keys` で JWT 鍵を生成後に各値を記入）。主要な設定:

### DB・認証

| 変数 | 用途 |
|---|---|
| `TURSO_DATABASE_URL` | Turso (libSQL) 接続 URL（ローカル: `http://127.0.0.1:8080` / 本番: `libsql://<db>.turso.io`） |
| `TURSO_AUTH_TOKEN` | Turso 認証トークン（本番は Secret Manager から注入。`turso dev` では空） |
| `JWT_PRIVATE_KEY` | RS256署名用秘密鍵（PEM形式） |
| `JWT_PUBLIC_KEY` | RS256検証用公開鍵（PEM形式） |
| `ADMIN_TOKEN` | 管理者操作用トークン |

### HTTP・Cookie・CORS

| 変数 | 用途 |
|---|---|
| `CORS_ORIGINS` | 許可するオリジン（カンマ区切り） |
| `COOKIE_SECURE` | 認証Cookieに `Secure` を付与するか（本番: `true`） |
| `COOKIE_SAMESITE` | 認証Cookieの SameSite（`lax` / `strict` / `none`） |
| `INTERNAL_SECRET` | Cloudflare Pages → Cloud Run 間の秘密ヘッダー値（local 環境では省略可） |
| `CALLBACK_BASE_URL` | GitHub OAuth `redirect_uri` のベース URL。未設定時は `x-forwarded-host` から自動検出 |

### GitHub OAuth

| 変数 | 用途 |
|---|---|
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | GitHub OAuth クライアント情報 |

### LLM（PDF 取り込み / ADR-0024）

| 変数 | 用途 |
|---|---|
| `GCP_PROJECT_ID` | Vertex AI（Claude Haiku）を呼ぶ GCP プロジェクト ID。認証は Cloud Run の SA（ADC）で行う |
| `LLM_LOCAL_OLLAMA` | ローカル Ollama 上書き（`1`/`true`/`yes` で有効）。全リクエストを Ollama に通す無料パス。本番は未設定＝無効（ADR-0023） |
| `VERTEX_ANTHROPIC_LOCATION` | Claude を叩く Vertex AI のロケーション（ADR-0015。既定: `asia-southeast1`。Tokyo 未提供のため Singapore）。regional endpoint は global 比 +10% 課金 |
| `OLLAMA_BASE_URL` | ホスト側で動かす Ollama のベース URL（backend 既定: `http://localhost:11434`。compose 経由では `docker-compose.yml` が `http://host.docker.internal:11434` を既定として注入する） |
| `OLLAMA_MODEL` | ローカル Ollama のモデル名（既定: `llama3.2`） |
| `OLLAMA_TIMEOUT_SECONDS` | ローカル Ollama 呼び出しの HTTP タイムアウト秒数（既定: `300`） |
| `AGENT_DAILY_LIMIT` | Agent エンドポイント（`/agent/resume-import/pdf`）のユーザ単位日次リクエスト上限（#521・ADR-0023。未設定時の既定: `50`）。本番は未設定＝既定値で運用 |

### 撤去予定（ADR-0027 ④ infra 撤去で削除）

アプリはもう参照しないが、本番の `infra/modules/cloud_run/main.tf` がまだ注入しているため `env_keys.py` / `docker-compose.yml` に残している（`lint-env-keys` の逆方向検査を通すため）。infra 撤去 PR で 4 箇所同期して消す。

| 変数 | 旧用途 |
|---|---|
| `FIELD_ENCRYPTION_KEY` | GitHub アクセストークン（`users.github_token`）の Fernet 暗号化キー |
| `TASK_RUNNER` / `CLOUD_TASKS_QUEUE` / `CLOUD_TASKS_LOCATION` / `CLOUD_TASKS_SERVICE_URL` / `CLOUD_TASKS_SERVICE_ACCOUNT` | GitHub 連携・ドラフト生成の非同期タスク（Cloud Tasks） |
| `UPSTASH_REDIS_URL` / `UPSTASH_REDIS_TOKEN` | GitHub 連携の進捗表示（Upstash Redis） |

### 運用・ロギング

| 変数 | 用途 |
|---|---|
| `ENVIRONMENT` | 環境名（`local` / `dev` / `stg` / `prod`） |
| `APP_VERSION` | アプリケーションバージョン（ログ・メトリクス用） |
| `LOG_LEVEL` | ログレベル（`DEBUG` / `INFO` / `WARNING` / `ERROR`） |
| `LOG_FORMAT` | ログフォーマット（`json` / `text`） |
| `APP_BOOTSTRAPPED` | `1` 指定で起動時 bootstrap（DB / 鍵検証）をスキップ。マイグレーションを別途流す環境で使用 |

### フロントエンド

| 変数 | 用途 |
|---|---|
| `VITE_API_BASE_URL` | フロントエンド→バックエンドURL |
