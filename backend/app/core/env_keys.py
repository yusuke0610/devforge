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

# --- ログ ---

LOG_FORMAT = "LOG_FORMAT"
LOG_LEVEL = "LOG_LEVEL"

# --- アプリ起動制御 ---

APP_BOOTSTRAPPED = "APP_BOOTSTRAPPED"
