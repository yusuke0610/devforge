"""環境変数名の SSoT 定義モジュール。

本モジュールは backend / infra / CI / docker-compose を跨いで使われる
環境変数名（文字列リテラル）を Python 定数として集約する。

## SSoT 違反の背景

同じ環境変数名（例: `TURSO_DATABASE_URL`）が以下 4 箇所にリテラルとして
独立に書かれており、rename 時に同期忘れの事故が起きやすい状態だった:

- `backend/app/core/**` の `os.getenv("XXX", ...)`
- `infra/modules/cloud_run/main.tf` の env block
- `.github/workflows/ci.yml` の env / with ブロック
- `docker-compose.yml` の environment ブロック

## 運用ルール

- backend 内では本モジュールの定数を参照する（`os.getenv("XXX")` ではなく `os.getenv(env_keys.XXX)`）
- 新規環境変数を追加する場合は、まず本モジュールに定数を追加する
- 環境変数名を rename する場合:
  1. 本モジュールの定数値を更新
  2. `infra/modules/cloud_run/main.tf` の env block を追従
  3. `.github/workflows/ci.yml` の env / secrets 参照を追従
  4. `docker-compose.yml` の environment ブロックを追従
  5. `docs/api.md` の環境変数表を更新

## drift 検知（自動）

`scripts/lint-env-keys.sh`（`make lint-env-keys` / CI）が以下を機械検証する:

- 本モジュールの定数値が `docker-compose.yml` の environment にすべて存在するか。
  ローカル開発で意図的に注入しない定数（起動時内部フラグ等）は同スクリプトの
  `COMPOSE_ALLOWLIST` に明示的に追記する。
- `docker-compose.yml` / `infra/modules/cloud_run/main.tf` に書かれた env 名が
  すべて本モジュールに存在するか（rename / 削除時の旧名残留・typo を検知）。
  cloud_run は環境変数ごとに注入要否が異なるため逆方向のみ検証する。
- backend/app が `os.getenv("XXX")` 等の文字列リテラルで env を参照していないか
  （本モジュールの定数経由を機械強制する）。

`.github/workflows/ci.yml` は検証対象外（実 API を CI から呼ばないため）。
`docs/api.md` の環境変数表は手動同期のまま。

## 関連ドキュメント

- 環境変数一覧と用途: `docs/api.md`「環境変数」セクション
- インフラでの注入経路: `infra/modules/cloud_run/main.tf`
- ローカル開発での注入経路: `docker-compose.yml`
"""

# --- Turso (libSQL) ---

TURSO_DATABASE_URL = "TURSO_DATABASE_URL"
TURSO_AUTH_TOKEN = "TURSO_AUTH_TOKEN"

# --- 認証 / Cookie / CORS ---

ADMIN_TOKEN = "ADMIN_TOKEN"
JWT_PRIVATE_KEY = "JWT_PRIVATE_KEY"
JWT_PUBLIC_KEY = "JWT_PUBLIC_KEY"
COOKIE_SECURE = "COOKIE_SECURE"
COOKIE_SAMESITE = "COOKIE_SAMESITE"
CORS_ORIGINS = "CORS_ORIGINS"

# --- GitHub OAuth ---

GITHUB_CLIENT_ID = "GITHUB_CLIENT_ID"
GITHUB_CLIENT_SECRET = "GITHUB_CLIENT_SECRET"
CALLBACK_BASE_URL = "CALLBACK_BASE_URL"

# --- Cloudflare Pages → Cloud Run 連携 ---

INTERNAL_SECRET = "INTERNAL_SECRET"

# --- アプリケーション識別 ---

APP_VERSION = "APP_VERSION"
ENVIRONMENT = "ENVIRONMENT"

# --- GCP ---

# PDF 取り込みの Vertex AI（Claude Haiku）呼び出しで使う（ADR-0015 / ADR-0023）
GCP_PROJECT_ID = "GCP_PROJECT_ID"

# --- 撤去予定（ADR-0027 ④ infra 撤去で消す） ---
# 以下はアプリからは参照しなくなった（ADR-0027 ②③ で GitHub 連携・非同期タスク・Redis・
# トークン暗号化を撤去）。infra/modules/cloud_run/main.tf がまだ注入しているため、
# scripts/lint-env-keys.sh の逆方向検査（cloud_run の env 名 ⊆ 本モジュール）を満たす目的で
# 定数だけ残す。infra 撤去（④）と同じ PR で compose・docs と併せて削除すること。

# GitHub アクセストークンの暗号化鍵（Fernet）
FIELD_ENCRYPTION_KEY = "FIELD_ENCRYPTION_KEY"

# 非同期タスク（Cloud Tasks / Local BackgroundTasks）
TASK_RUNNER = "TASK_RUNNER"
CLOUD_TASKS_QUEUE = "CLOUD_TASKS_QUEUE"
CLOUD_TASKS_LOCATION = "CLOUD_TASKS_LOCATION"
CLOUD_TASKS_SERVICE_URL = "CLOUD_TASKS_SERVICE_URL"
CLOUD_TASKS_SERVICE_ACCOUNT = "CLOUD_TASKS_SERVICE_ACCOUNT"
# Upstash Redis（タスク進捗表示用）
UPSTASH_REDIS_URL = "UPSTASH_REDIS_URL"
UPSTASH_REDIS_TOKEN = "UPSTASH_REDIS_TOKEN"

# --- ログ ---

LOG_FORMAT = "LOG_FORMAT"
LOG_LEVEL = "LOG_LEVEL"

# --- LLM（DevForge Agent / ADR-0010・ADR-0023） ---

# ローカル Ollama 上書き（"1"/"true"/"yes" で有効）。全リクエストを
# ローカル Ollama に通す無料パス。本番（Cloud Run）では未設定＝無効。
LLM_LOCAL_OLLAMA = "LLM_LOCAL_OLLAMA"
# Anthropic（Claude Haiku）は Vertex AI（Cloud Run の SA → ADC）経由で叩く（ADR-0015/0023）。
# 認証は SA + GCP_PROJECT_ID で行い、API キーは持たない。
# ロケーションは asia-southeast1（Claude が Tokyo で提供されないため Singapore）。
# infra（cloud_run）が plaintext env として注入する。
VERTEX_ANTHROPIC_LOCATION = "VERTEX_ANTHROPIC_LOCATION"
OLLAMA_BASE_URL = "OLLAMA_BASE_URL"
OLLAMA_MODEL = "OLLAMA_MODEL"
# ローカル Ollama 呼び出しの HTTP タイムアウト秒数（既定 300。ローカル開発専用）
OLLAMA_TIMEOUT_SECONDS = "OLLAMA_TIMEOUT_SECONDS"

# Agent エンドポイントのユーザ単位日次リクエスト上限（#521 / ADR-0023）。
# プリペイド課金の残高チェックに代わる abuse 防止。未設定時は既定値
# （services/agent/rate_limit.py の DEFAULT_AGENT_DAILY_LIMIT）を使う。
AGENT_DAILY_LIMIT = "AGENT_DAILY_LIMIT"

# --- アプリ起動制御 ---

APP_BOOTSTRAPPED = "APP_BOOTSTRAPPED"
