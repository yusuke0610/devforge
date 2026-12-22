# 開発ガイド

ローカル環境のセットアップ、開発サーバー起動、テスト・リント実行までを扱います。

## セットアップ

### Nix devshell（必須）

開発ツール（Python 3.13 / Node.js 22 / ruff / tofu / WeasyPrint ネイティブライブラリ等）はすべて [Nix](https://nixos.org/download/) devshell で提供する。ホスト OS への直接インストールは想定していない。

```bash
# フレーク機能を有効化（初回のみ）
# ~/.config/nix/nix.conf または /etc/nix/nix.conf に以下を追加
# experimental-features = nix-command flakes

nix develop
```

#### direnv で自動起動

[direnv](https://direnv.net/) がインストール済みであれば、`.envrc` が同梱されているためディレクトリに移動するだけで Nix devshell が自動起動する。

```bash
direnv allow   # 初回のみ許可が必要
```

### ローカル開発

> **前提**: 開発ツール（Python / Node / ruff / tofu / WeasyPrint 用ネイティブライブラリ）はすべて Nix devshell で提供する。ホスト側に直接インストールしない方針のため、コマンドは `make` 経由（内部で `nix develop --command` ラップ）で実行する。

#### 初回セットアップ

```bash
nix develop          # devshell に入る（または direnv で自動）
make setup           # git hooks + backend (Nix devshell が依存を提供 / .venv なし) + web (npm ci)
make generate-keys   # JWT RS256 鍵ペアを生成
touch backend/.env   # 環境変数を設定する（必要な変数一覧: docs/api.md「環境変数」セクション参照）
```

#### Docker 実行環境

macOS では Docker CLI（compose / buildx 同梱）と、コンテナを動かす VM（[Colima](https://github.com/abiosoft/colima)）を devshell が提供する。**Docker Desktop は不要**（ADR-0028）。direnv で `cd` するか `nix develop` に入れば `docker` が使え、最初の実行時に VM が自動起動する（初回だけ VM イメージの取得に時間がかかる）。

```bash
docker ps            # VM が停止していれば起動してから実行される
colima status        # VM の状態確認
make docker-stop     # VM を停止してメモリを解放（イメージとボリュームは残る）
colima delete --data # VM をイメージ・ボリュームごと削除して作り直す（ローカル DB も消える）
```

- VM・ソケット・docker の設定は `~/.colima-devforge` に分離している。Docker Desktop（`~/.docker`）や他プロジェクトの Colima（`~/.colima`）には影響しない。レジストリへのログイン情報も共有されないため、必要なら devshell 内で `docker login` する
- この設定は devshell 内だけで有効。以降の `docker` コマンドも devshell 内で実行する（`make` 経由なら自動で入る）
- ホストのディレクトリは VM に共有していない。`docker run -v "$PWD:/x"` のような bind mount は空に見える
- **Docker Desktop と同時に起動するとポート（8000 / 8080）が衝突する**。Docker Desktop 側の devforge コンテナは停止しておく
- Linux ではホストの Docker Engine（compose / buildx プラグイン込み）を使う

Docker Desktop で使っていたローカル DB を引き継ぐ場合は、Docker Desktop を起動した状態で一度だけ次を devshell 内で実行する。**新しい側の `libsql_data` の中身は置き換わる。**

```bash
# 1. 移行元を止めて、ボリュームをファイルへ書き出す
export OLD="unix://$HOME/.docker/run/docker.sock"
DOCKER_HOST="$OLD" docker stop devforge-api devforge-libsql
DOCKER_HOST="$OLD" docker run --rm -v devforge_libsql_data:/data:ro debian:13-slim \
  tar -C /data -cf - . > /tmp/libsql_data.tar
tar -tf /tmp/libsql_data.tar | head   # 中身があることを確認してから次へ進む

# 2. 新しい VM 側のボリュームを空にして書き込む
docker compose down && docker compose create libsql
docker run --rm -i -v devforge_libsql_data:/data debian:13-slim \
  sh -c 'find /data -mindepth 1 -delete && tar -C /data -xf -' < /tmp/libsql_data.tar
```

#### Docker 起動（推奨: FastAPI + libSQL）

```bash
make dev             # docker compose up
make dev-build       # 再ビルドして起動
make dev-down        # 停止（VM は動いたまま。VM も止めるなら make docker-stop）
```

`docker-compose.yml` で以下のサービスをまとめて起動する:

- `api`: FastAPI（`backend/Dockerfile` をビルド）
- `libsql`: libSQL サーバー（`ghcr.io/tursodatabase/libsql-server`）。`/var/lib/sqld` を `libsql_data` ボリュームに永続化

DB 接続先は compose 内で `TURSO_DATABASE_URL=http://libsql:8080` に固定されている。

#### Agent 機能（LLM）をローカルで試す場合

Ollama は compose に含めず**ホスト側で起動する**設計（ADR-0010）。macOS の Docker は GPU（Metal）を使えず、コンテナ内推論は大幅に遅くなるため。`ollama/ollama` コンテナは使わず、ホストにインストールした Ollama（`ollama serve` / Ollama.app）を使うこと。API コンテナは `OLLAMA_BASE_URL`（compose 既定: `http://host.docker.internal:11434`）でホストの Ollama に接続する（`extra_hosts` で Linux でも `host.docker.internal` が解決される）。

```bash
ollama serve          # アプリ（Ollama.app）起動済みなら不要。前景で動くので以降は別ターミナルで実行する
ollama pull llama3.2  # OLLAMA_MODEL の既定値
ollama list           # pull 済みモデルを確認
```

**Linux の注意**: Ollama が既定どおり `127.0.0.1` だけで待ち受けると、`host.docker.internal` が解決できてもコンテナからは届かない。コンテナから到達できるアドレスで待ち受けさせる。

```bash
# 手動起動（前景。ollama pull などは別ターミナルで）
OLLAMA_HOST=0.0.0.0:11434 ollama serve
```

systemd サービス（公式インストールスクリプト経由）で常駐させている場合は、サービス設定に環境変数を足して再起動する。

```bash
sudo systemctl edit ollama.service   # [Service] に Environment="OLLAMA_HOST=0.0.0.0:11434" を追記
sudo systemctl daemon-reload
sudo systemctl restart ollama
```

> **注意（公開範囲）**: Ollama の HTTP API に認証は無い。`0.0.0.0` で待ち受けると、そのポートに到達できるネットワーク上の誰でもモデルの実行・追加・削除ができる。信頼できるネットワーク（開発マシン単体 / 自宅 LAN）に限って使い、ファイアウォールで `11434/TCP` への接続を localhost と compose のネットワークだけに絞ること。

`docker-compose.yml` は `networks` / `ipam` を宣言していないため、**サブネットとゲートウェイの IP は Docker が動的に割り当てる**（`172.17.0.0/16` などの決め打ちは当てにしない）。実行中のネットワークから実際の値を取る。

```bash
api_container=$(docker compose ps -q api)
network=$(docker inspect "$api_container" \
  --format '{{range $name, $net := .NetworkSettings.Networks}}{{println $name}}{{end}}' | head -n1)

# ファイアウォールで許可するサブネット
docker network inspect "$network" \
  --format '{{range .IPAM.Config}}{{println "subnet=" .Subnet "gateway=" .Gateway}}{{end}}'

# コンテナから見えるホストの IP（OLLAMA_HOST の bind 先候補）
docker compose exec -T api getent ahostsv4 host.docker.internal
```

全インターフェースへの公開を避けたい場合は、`0.0.0.0` ではなく上で得たホスト側 IP を使って `OLLAMA_HOST=<その IP>:11434` にバインドし、ファイアウォールの許可範囲は上で得た `subnet` に合わせる。

モデル名（`OLLAMA_MODEL`）は compose が変数補間に使う**プロジェクトルートの `.env`**、または shell の環境変数から読む。`make dev` は devshell 内で `docker compose up` を実行するだけなので、**`backend/.env` は compose の補間には読まれない**（読ませるなら `docker compose --env-file backend/.env up` のように明示する）。既定以外のモデルを使う場合は、ルートの `.env` に `OLLAMA_MODEL=<モデル名>` を設定し、同じモデルを `ollama pull <モデル名>` しておく。

疎通確認（コンテナ側から見えているか）:

```bash
curl -fsS http://localhost:11434/api/tags                     # ホストから
docker compose exec api curl -fsS http://host.docker.internal:11434/api/tags  # api コンテナから
```

ローカルの compose では `LLM_LOCAL_OLLAMA` が既定 `1`（無料パス）で、選択モデルに関わらず全リクエストがホストの Ollama に流れる。実プロバイダの API（Anthropic / OpenAI / Gemini）で試す場合は、`.env` に `LLM_LOCAL_OLLAMA=0` と対応する API キー（例: `ANTHROPIC_API_KEY`）を設定して再起動し、UI のモデル選択で該当プロバイダのモデル（Claude / GPT / Gemini）を選ぶ。プロバイダはモデルエイリアスに紐づいて切り替わるため、グローバルな `LLM_PROVIDER` は無い（ADR-0013）。

#### フロントエンド単体起動（バックエンドは docker / 別途）

```bash
make dev-web    # Vite 開発サーバー（http://localhost:5173）
make dev-proxy       # Vite + Cloudflare Pages dev proxy（http://localhost:8788）
```

#### バックエンドだけ uvicorn で動かしたい場合

```bash
# libSQL だけ compose で起動（ホストの 127.0.0.1:8080 に公開）
docker compose up libsql

# 別ターミナルで uvicorn 起動（nix devshell 内で実行）
nix develop --command bash -c "cd backend && uvicorn app.main:app --reload --host 0.0.0.0 --port 8000"
```

`backend/.env`:

```env
TURSO_DATABASE_URL=http://127.0.0.1:8080
TURSO_AUTH_TOKEN=
```

#### マスタデータ変更時の再起動

シードデータ（`backend/app/db/seed.py`）を変更した場合は、libSQL ボリュームを破棄して再起動する。

```bash
make dev-down
docker volume rm devforge_libsql_data
make dev
```

#### TablePlus からローカル libSQL に接続する

1. TablePlus で **新規接続** → **libSQL** を選択
2. **URL** に `http://127.0.0.1:8080` を指定（`docker compose up libsql` 経由）
3. **Token** は空のままで OK
4. **テスト** → **接続**

> **注意**: 旧 SQLite ファイル方式（`data/devforge.sqlite` の bind mount, DBeaver の SQLite 直接接続）は廃止しました。

## テスト・リント

> すべて Nix devshell 経由で実行する（`make` が `nix develop --command` をラップしている）。

### CI 相当を一括実行

```bash
make ci          # lint + test + build-web
```

### TDD（決定論的ロジック層）— ADR-0019

ミューテーションテスト対象と同じスコープ（backend: `backend/pyproject.toml` の `[tool.mutmut] only_mutate` / web: `web/stryker.conf.json` の `mutate`）の実装変更は、**テストを先に書く TDD（red → green → refactor）で行う**。手順の正本は [`.claude/rules/common/tdd.md`](../.claude/rules/common/tdd.md)。

テスト差分の随伴は機械ゲートで検証される（`make lint` / `make ci` / CI の test-backend ジョブに含まれる）:

```bash
make lint-tdd    # TDD 対象の実装変更にテスト差分が随伴しているか検知
```

- 振る舞いを変えない変更（リネーム・コメント修正・機械的リファクタ等）は、コミットメッセージに `Tdd-Exempt: <理由>` トレーラーを付けると skip される（理由は PR レビューで確認）。コミット前のローカル一時実行は `TDD_EXEMPT=1 make ci` で代用できる
- 対象スコープの追加・削除は mutation 設定側を編集する（TDD 用の別リストは持たない）

### バックエンド

```bash
make lint-backend       # ruff check（app / tests / alembic_migrations）
make typecheck-backend  # pyright 型チェック（make lint に含まれる）
make test-backend       # pytest -q tests
make lint-fix           # ruff --fix（自動修正）
```

特定ファイルだけ ruff したい場合:

```bash
nix develop --command bash -c "cd backend && ruff check <path>"
```

> **pyright の前提**: import 解決先の Python は実行側が `--pythonpath` で明示する（ADR-0021 Phase 1）。ローカル・CI とも `make typecheck-backend` が devshell の python3（uv2nix build）を渡す（CI も同じ make ターゲットを呼ぶ / ADR-0021 Phase 2）。pyright のバージョンピンは Makefile の `typecheck-backend` が正本。

### フロントエンド（ユニット・ビルド）

```bash
make lint-web       # eslint
make test-web       # vitest
make build-web      # Vite ビルド
```

### フロントエンド E2E（Playwright）

```bash
nix develop --command bash -c "cd web && npm run test:e2e"        # ヘッドレス
nix develop --command bash -c "cd web && npm run test:e2e:ui"     # UI モード（デバッグ用）
```

E2E テストは `web/e2e/` に配置。新しいページ・ルート・認証/ナビゲーション/レイアウト変更時は必ず実行すること。

### インフラ（OpenTofu）

```bash
make lint-infra             # 記述規約・層間 drift の検知（tofu 不要・ネットワーク不要）
make infra-fmt-check        # tofu fmt -check
make infra-validate         # dev / stg / prod を順に validate
```

`make lint-infra`（`make lint` / `make ci` に含まれる）は fmt と validate の隙間を埋める:
variable / output の description 必須・日本語、秘匿値 variable の `sensitive = true`、
`environments/shared` ↔ `modules/devforge_stack` の 2 層同期（属性・宣言順）、
`terraform.tfvars` と module 引数の突合、shared 化 symlink と `.jscpd.json` ignore の整合。
`tofu validate` は provider の DL が必要でオフラインでは回らないため、同種の事故を
ネットワーク無しで先に止める役割も持つ。検証内容の詳細は `scripts/lint-infra.sh` の冒頭コメント。

詳細は [deployment.md](./deployment.md) の「インフラ構成（OpenTofu）」を参照。

### ミューテーションテスト（mutmut / Stryker）— 週次

テストスイートの検出力（弱い assertion / 実装なぞりテスト）を測る（設計判断: [ADR-0017](./adr/0017-mutation-testing-and-slack-notifications.md)）。
**フル実行は長時間かかるため通常 CI には含まれない。** 週次（毎週月曜 3:00 JST）の `.github/workflows/mutation.yml` が実行し、結果を Slack（`SLACK_WEBHOOK_URL_QUALITY`）へ通知する。手動実行は GitHub Actions の workflow_dispatch（`gh workflow run mutation.yml`）。

```bash
make mutation-backend   # mutmut（対象: backend/pyproject.toml の [tool.mutmut]）
make mutation-web       # Stryker（対象: web/stryker.conf.json）
```

ローカルで短時間だけ試す場合（対象を絞る）:

```bash
# backend: ミュータント名のグロブで絞る（モジュールパス + '*'）
nix develop --command bash -c "cd backend && python -m mutmut run 'app.services.shared.sort_utils*'"
# web: --mutate でファイルを絞る
nix develop --command bash -c "cd web && npx stryker run --mutate 'src/utils/text.ts'"
```

結果の確認:

```bash
# backend: 生存ミュータント一覧 / TUI ブラウズ / CI 用 JSON（mutants/mutmut-cicd-stats.json）
nix develop --command bash -c "cd backend && python -m mutmut results"
nix develop --command bash -c "cd backend && python -m mutmut browse"
# web: HTML レポート
open web/reports/mutation/mutation.html
```

- 生成物（`backend/mutants/` / `web/reports/` / `web/.stryker-tmp/`）は gitignore 済み。
- score が `MUTATION_SCORE_THRESHOLD`（初期値 80%。`mutation.yml` の env）未満だと Slack 通知が ⚠️ で強調される。Phase 1 は warn-only（fail しない）。

## Slack 通知（CI / デプロイ / 品質 / 依存更新）

GitHub Actions の結果を用途別の Slack チャンネルへ Incoming Webhook で通知する（[ADR-0017](./adr/0017-mutation-testing-and-slack-notifications.md)）。

| GitHub Secret | 用途 | 送信元 workflow |
|---|---|---|
| `SLACK_WEBHOOK_URL_CI` | 通常 CI の失敗のみ | `notify.yml` |
| `SLACK_WEBHOOK_URL_DEPLOY` | Cloud Run / Cloudflare Pages デプロイ結果（成功・失敗とも） | `notify.yml` |
| `SLACK_WEBHOOK_URL_QUALITY` | 週次ミューテーションテスト結果（killed / survived / score） | `mutation.yml` |
| `SLACK_WEBHOOK_URL_DEPS` | Renovate / Dependabot の依存更新 PR 起票 | `deps-notify.yml` |

### Secrets の登録手順（チャンネル作成後）

1. Slack で通知先チャンネルを作成し、各チャンネルに [Incoming Webhook](https://api.slack.com/messaging/webhooks) を発行する（チャンネルごとに 1 つ）
2. 発行された Webhook URL を GitHub Secrets に登録する:

   ```bash
   gh secret set SLACK_WEBHOOK_URL_CI      --body "https://hooks.slack.com/services/..."
   gh secret set SLACK_WEBHOOK_URL_DEPLOY  --body "https://hooks.slack.com/services/..."
   gh secret set SLACK_WEBHOOK_URL_QUALITY --body "https://hooks.slack.com/services/..."
   gh secret set SLACK_WEBHOOK_URL_DEPS    --body "https://hooks.slack.com/services/..."
   ```

3. 動作確認: `gh workflow run mutation.yml` を手動実行し QUALITY チャンネルへの通知を確認する

> **Secret 未登録の間の挙動**: 各通知ステップは Webhook が空だと静かに skip される（ワークフローは green のまま）。チャンネル作成前に導入しても CI は壊れない。
