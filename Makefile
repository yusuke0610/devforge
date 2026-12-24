.PHONY: help \
	setup install-hooks install-backend install-web generate-keys \
	dev dev-build dev-down docker-stop dev-web preview-web dev-proxy dev-proxy-only stripe-webhook \
	test test-backend test-web mutation-backend mutation-web \
	lint lint-backend typecheck-backend lint-web lint-web-messages lint-env-keys lint-adr-index lint-tdd lint-fix \
	format format-check \
	ci \
	dupe-check dupe-check-html dupe-clean \
	build-web build-backend deploy-web \
	gen-redirects codegen-types licenses \
	metrics-ai-friendliness \
	migrate migrate-create \
	infra-fmt infra-fmt-check lint-infra infra-validate-dev infra-validate-stg infra-validate-prod infra-validate \
	clean

# ------------------------------------------------------------------ #
# Nix devshell 実行ラッパー（ADR-0021）
# ------------------------------------------------------------------ #
# ホスト側に Python / Node / tofu 等は入っていない前提のため、開発ツールは
# すべて devshell 経由で実行する。direnv（.envrc の use flake）を有効化して
# いない環境でも make が通るように、素の実行はしないこと。
#   $(NIX)      … 単一コマンドをそのまま実行する（例: tofu fmt / stripe listen）
#   $(NIX_BASH) … シェル式を渡す（cd や && を含む場合。引数は " " で囲む）
# rm / find / bash のみに依存するスクリプトはラップ不要（各所のコメント参照）。
NIX      := nix develop --command
NIX_BASH := $(NIX) bash -c

# デフォルトターゲット: ヘルプ表示
help:
	@echo "Usage: make <target>"
	@echo ""
	@echo "セットアップ"
	@echo "  setup             初回セットアップ (hooks + backend + web)"
	@echo "  install-hooks     git hooks を設定"
	@echo "  install-backend   Backend 依存パッケージをインストール"
	@echo "  install-web  Frontend 依存パッケージをインストール"
	@echo "  generate-keys     JWT RSA 鍵ペアを生成"
	@echo ""
	@echo "ローカル開発"
	@echo "  dev               docker-compose で API を起動"
	@echo "  dev-build         再ビルドして起動"
	@echo "  dev-down          docker-compose を停止"
	@echo "  docker-stop       Docker 用 VM (Colima) を停止してメモリを解放 (macOS のみ)"
	@echo "  dev-web      Frontend 開発サーバーを起動 (Vite / localhost:5173)"
	@echo "  preview-web  ビルド済みを wrangler でローカル提供 (HMR なし / localhost:8788)"
	@echo "  stripe-webhook    Stripe Webhook を localhost:8000 へ転送 (要 stripe login / whsec を .env へ)"
	@echo ""
	@echo "テスト・リント"
	@echo "  ci                lint + test + build-web を一括実行 (CI 相当)"
	@echo "  test              全テスト (backend + web)"
	@echo "  test-backend      Backend: pytest"
	@echo "  test-web     Frontend: vitest"
	@echo "  mutation-backend  Backend: mutmut (長時間。結果閲覧: nix develop 内で cd backend && mutmut browse)"
	@echo "  mutation-web      Frontend: Stryker (長時間。レポート: web/reports/mutation/)"
	@echo "  lint              全リント (backend + web)"
	@echo "  lint-backend      Backend: ruff check"
	@echo "  typecheck-backend Backend: pyright 型チェック"
	@echo "  lint-web     Frontend: eslint"
	@echo "  lint-web-messages  Frontend: setError等にリテラル日本語が渡っていないか検知"
	@echo "  lint-env-keys     env名/エラーコードの SSoT drift を検知 (env_keys.py↔compose/cloud_run 双方向, リテラル参照禁止, errors.py↔errorCodes.ts, Node.js の版 flake.nix↔workflows)"
	@echo "  lint-adr-index    ADR 索引の drift を検知 (docs/adr/README.md↔ADR ファイルの存在/ステータス/見出し番号)"
	@echo "  lint-tdd          TDD 対象 (mutmut/stryker スコープ) の実装変更にテスト差分が随伴しているか検知 (ADR-0019)"
	@echo "  lint-fix          リント自動修正 (ruff + eslint)"
	@echo "  format            Prettier で整形"
	@echo "  format-check      Prettier チェック"
	@echo ""
	@echo "コード重複検知 (jscpd)"
	@echo "  dupe-check        重複検知を実行し report/dupe/ に JSON/HTML/Markdown を出力"
	@echo "  dupe-check-html   同上 (HTML レポート出力後にパスを表示)"
	@echo "  dupe-clean        report/dupe/ を削除"
	@echo ""
	@echo "計測"
	@echo "  metrics-ai-friendliness  AI フレンドリーさ指標を GitHub 履歴から集計し docs/metrics/ を再生成"
	@echo ""
	@echo "ビルド"
	@echo "  build-web    Vite ビルド"
	@echo "  build-backend     Docker イメージビルド"
	@echo "  deploy-web   Cloudflare Pages へビルド＆デプロイ (CLOUD_RUN_URL=... 指定可)"
	@echo "  gen-redirects     Cloudflare Pages 用 _redirects を生成 (CLOUD_RUN_URL=... 指定可)"
	@echo "  codegen-types     OpenAPI から web 型 (src/api/generated.ts) を再生成 (ADR-0007)"
	@echo "  licenses          使用 OSS の一覧 (THIRD_PARTY_LICENSES.md) を再生成"
	@echo ""
	@echo "マイグレーション"
	@echo "  migrate           alembic upgrade head"
	@echo "  migrate-create    マイグレーション生成 (例: make migrate-create MSG=\"add user table\")"
	@echo ""
	@echo "インフラ (OpenTofu)"
	@echo "  infra-fmt           tofu fmt -recursive infra"
	@echo "  infra-fmt-check     tofu fmt -check -recursive infra"
	@echo "  lint-infra          記述規約・2 層同期・symlink 整合を検知 (tofu 不要)"
	@echo "  infra-validate-dev  dev 環境を validate"
	@echo "  infra-validate-stg  stg 環境を validate"
	@echo "  infra-validate-prod prod 環境を validate"
	@echo "  infra-validate      dev/stg/prod を順に validate"
	@echo ""
	@echo "クリーンアップ"
	@echo "  clean             docker-compose 停止 + キャッシュ削除"

# ------------------------------------------------------------------ #
# セットアップ
# ------------------------------------------------------------------ #

setup: install-hooks install-backend install-web

install-hooks:
	./scripts/setup-git-hooks.sh

# 依存の SSoT は backend/pyproject.toml [project.dependencies] + uv.lock（ADR-0021 Phase 0）。
# Python 依存は Nix devshell（flake.nix の uv2nix build）が提供し、.venv は作らない（Phase 1）。
# devshell を一度ビルドしておくことがセットアップに相当する。
install-backend:
	$(NIX_BASH) "python3 --version && echo 'backend 依存は Nix devshell が提供します（.venv 不要 / ADR-0021 Phase 1）'"

install-web:
	$(NIX_BASH) "cd web && npm ci"

generate-keys:
	$(NIX_BASH) "cd backend && python scripts/generate_keys.py"

# ------------------------------------------------------------------ #
# ローカル開発
# ------------------------------------------------------------------ #

# docker は devshell が提供する（ADR-0028）。macOS では初回実行時に Colima の VM が自動起動する。
dev:
	$(NIX) docker compose up

dev-build:
	$(NIX) docker compose up --build

dev-down:
	$(NIX) docker compose down

# macOS の Docker 用 VM（Colima）を停止してメモリを解放する。イメージとボリュームは残る。
docker-stop:
	$(NIX_BASH) "if [ \$$(uname -s) = Darwin ]; then colima stop; else echo 'Linux ではホストの Docker Engine を使うため停止対象はありません'; fi"

stripe-webhook:
	$(NIX) stripe listen --forward-to localhost:8000/api/billing/webhook

dev-web:
	$(NIX_BASH) "cd web && npm run dev"

preview-web:
	$(NIX_BASH) "cd web && CLOUD_RUN_URL='http://localhost:8000' npm run build && npx wrangler pages dev dist --port 8788"

dev-proxy:
	$(NIX_BASH) "cd web && npm run dev:all"

dev-proxy-only:
	$(NIX_BASH) "cd web && npm run dev:proxy"

# ------------------------------------------------------------------ #
# テスト・リント
# ------------------------------------------------------------------ #

ci: lint test build-web

test: test-backend test-web

# --cov は pyproject の addopts ではなくここで付与する（mutmut 干渉回避 / ADR-0017）
test-backend:
	$(NIX_BASH) "cd backend && python -m pytest -q --cov=app --cov-report=term-missing tests"

test-web:
	$(NIX_BASH) "cd web && npm test"

# ミューテーションテスト（ADR-0017）。フル実行は長時間かかるため通常 CI には含めず、
# 週次の .github/workflows/mutation.yml で実行する。対象は pyproject [tool.mutmut] /
# web/stryker.conf.json を参照。
mutation-backend:
	$(NIX_BASH) "cd backend && python -m mutmut run"

mutation-web:
	$(NIX_BASH) "cd web && npm run test:mutation"

lint: lint-backend typecheck-backend lint-web lint-web-messages lint-env-keys lint-adr-index lint-tdd lint-infra

lint-backend:
	$(NIX_BASH) "cd backend && ruff check app tests alembic_migrations"

# Backend 型チェック（pyright）。import 解決は devshell の python（uv2nix build 環境）を
# --pythonpath で明示する（ADR-0021 Phase 1 で .venv 参照を撤廃）。
# バージョンは CI（.github/workflows/test.yml）と揃えてピン留めする（drift 防止）。
typecheck-backend:
	$(NIX_BASH) "cd backend && uvx pyright@1.1.411 --pythonpath \"\$$(command -v python3)\" app tests alembic_migrations"

lint-web:
	$(NIX_BASH) "cd web && npm run lint"

# ts/tsx で setError/toast.error/alert にリテラル日本語を直接渡していないか検知。
# ESLint は throw new Error の AST しか拾えないため、関数呼び出し系をここで補完する。
lint-web-messages:
	$(NIX) bash scripts/lint-web-messages.sh

# env 名 / エラーコードの SSoT drift を検知。
# env_keys.py↔docker-compose.yml（双方向）/ cloud_run main.tf（逆方向）、
# backend のリテラル env 参照禁止、errors.py↔errorCodes.ts の集合一致を検証する。
# grep/sed/comm のみに依存（ripgrep 不要）。他 lint と揃えて nix wrap で実行する。
lint-env-keys:
	$(NIX) bash scripts/lint-env-keys.sh

# ADR 索引（docs/adr/README.md）↔ ADR ファイルの drift を検知。
# 存在（双方向）・ステータス・見出し番号の突合。bash/grep/sed/comm のみに依存するため
# nix wrap 不要（devshell に無い依存を使わない）。
lint-adr-index:
	bash scripts/lint-adr-index.sh

# TDD 対象（mutmut/stryker スコープの決定論的ロジック層）の実装変更にテスト差分が
# 随伴しているかを検知（ADR-0019）。対象 glob は mutation 設定から動的に読み出す。
# bash/git/awk/sed のみに依存するため nix wrap 不要。
lint-tdd:
	bash scripts/lint-tdd.sh

lint-fix:
	$(NIX_BASH) "cd backend && ruff check --fix app tests alembic_migrations"
	$(NIX_BASH) "cd web && npm run lint:fix"

format:
	$(NIX_BASH) "cd web && npm run format"

format-check:
	$(NIX_BASH) "cd web && npm run format:check"

# ------------------------------------------------------------------ #
# コード重複検知 (jscpd)
# ------------------------------------------------------------------ #

# jscpd は npx 経由で実行する（devShell の nodejs_22 を利用）。
# 設定は .jscpd.json、出力は report/dupe/。Phase 1 は warn-only（threshold=100）。
dupe-check:
	$(NIX_BASH) "mkdir -p report/dupe && npx --yes jscpd@4 --config .jscpd.json"

dupe-check-html:
	$(NIX_BASH) "mkdir -p report/dupe && npx --yes jscpd@4 --config .jscpd.json"
	@echo "HTML レポート: report/dupe/html/index.html"

dupe-clean:
	rm -rf report/dupe

# ------------------------------------------------------------------ #
# ビルド
# ------------------------------------------------------------------ #

build-web:
	$(NIX_BASH) "cd web && npm run build"

build-backend:
	$(NIX) docker build -f backend/Dockerfile -t devforge-api .

deploy-web:
	$(NIX_BASH) "cd web && CLOUD_RUN_URL='$(CLOUD_RUN_URL)' npm run build && npm run deploy"

gen-redirects:
	$(NIX_BASH) "cd web && CLOUD_RUN_URL='$(CLOUD_RUN_URL)' node scripts/gen-redirects.mjs"

# ------------------------------------------------------------------ #
# OpenAPI 型コード生成 (ADR-0007)
# ------------------------------------------------------------------ #

# backend の FastAPI OpenAPI スキーマから web の型定義を生成する。
# export_openapi.py で backend/openapi.json を出力し、gen-types.mjs で
# web/src/api/generated.ts を再生成する。backend app の import に
# WeasyPrint 等のネイティブ依存解決が必要なため Nix devshell 経由で実行する。
codegen-types:
	$(NIX_BASH) "set -e; cd backend && python scripts/export_openapi.py && cd ../web && node scripts/gen-types.mjs"

# ------------------------------------------------------------------ #
# 計測（AI フレンドリーさダッシュボード）
# ------------------------------------------------------------------ #

# 手戻りコミット率・CodeRabbit 指摘密度等を GitHub 履歴から月次集計し、
# docs/metrics/ai-friendliness.md（ダッシュボード）を再生成する。
# gh の認証（ホスト側 keyring）を使うため nix wrap しない（依存: gh / jq / git のみ）。
metrics-ai-friendliness:
	bash scripts/metrics-ai-friendliness.sh

# ------------------------------------------------------------------ #
# 使用 OSS ライセンス一覧
# ------------------------------------------------------------------ #

# 直接依存 OSS の一覧と各ライセンスを web/package.json・backend/pyproject.toml
# から収集し THIRD_PARTY_LICENSES.md を再生成する。importlib.metadata を使うため
# backend の依存がインストール済みの Nix devshell 経由で実行する。
licenses:
	$(NIX_BASH) "python3 scripts/gen-third-party-licenses.py"

# ------------------------------------------------------------------ #
# マイグレーション
# ------------------------------------------------------------------ #

migrate:
	$(NIX_BASH) "cd backend && alembic upgrade head"

migrate-create:
	@if [ -z "$(MSG)" ]; then echo "エラー: MSG を指定してください (例: make migrate-create MSG=\"add user table\")"; exit 1; fi
	$(NIX_BASH) "cd backend && alembic revision --autogenerate -m \"$(MSG)\""

# ------------------------------------------------------------------ #
# インフラ (OpenTofu)
# ------------------------------------------------------------------ #

infra-fmt:
	$(NIX) tofu fmt -recursive infra

infra-fmt-check:
	$(NIX) tofu fmt -check -recursive infra

# infra の記述規約と層間 drift を検知。fmt は整形しか見ず、validate は provider の DL
# （ネットワーク）が要るため、その手前で止められるものをオフラインで検証する。
# description の必須・日本語、秘匿 variable の sensitive、environments/shared ↔
# devforge_stack の 2 層同期、tfvars/module 引数の突合、shared 化 symlink と
# .jscpd.json ignore の整合。bash/awk/grep/sed のみに依存するため nix wrap 不要。
lint-infra:
	bash scripts/lint-infra.sh

infra-validate-dev:
	$(NIX_BASH) "tofu -chdir=infra/environments/dev init -backend=false -input=false && tofu -chdir=infra/environments/dev validate"

infra-validate-stg:
	$(NIX_BASH) "tofu -chdir=infra/environments/stg init -backend=false -input=false && tofu -chdir=infra/environments/stg validate"

infra-validate-prod:
	$(NIX_BASH) "tofu -chdir=infra/environments/prod init -backend=false -input=false && tofu -chdir=infra/environments/prod validate"

infra-validate: infra-validate-dev infra-validate-stg infra-validate-prod

# ------------------------------------------------------------------ #
# クリーンアップ
# ------------------------------------------------------------------ #

# VM が停止中でもコンテナは残っており、次の起動時に restart ポリシーで復活するため down は省略しない。
# 省略するのは、macOS で VM を一度も作っていない場合だけ（掃除のために VM を新規作成しない）。
clean:
	$(NIX_BASH) "if [ \$$(uname -s) = Darwin ] && [ ! -d \"\$$COLIMA_HOME/_lima/colima\" ]; then echo 'Docker 用 VM が未作成のため compose down を省略します'; else docker compose down; fi"
	rm -rf backend/.pytest_cache backend/.ruff_cache
	find . -type d -name __pycache__ -not -path "./.venv/*" -not -path "./web/node_modules/*" | xargs rm -rf
