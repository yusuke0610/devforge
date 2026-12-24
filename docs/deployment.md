# デプロイ・インフラガイド

GCP への本番デプロイ手順、OpenTofu によるインフラ構成、CI/CD、ブランチ保護を扱います。

## 環境を新しく作る手順

`dev` → `stg` → `prod` の順に、環境ごとに実施します。作成後の通常のデプロイは GitHub Actions が行います（「CI/CD」を参照）。

### 環境ごとの値

| 項目 | dev | stg | prod |
|---|---|---|---|
| GCP プロジェクト / Cloudflare Pages 名の正本 | `infra/environments/dev/terraform.tfvars` | `infra/environments/stg/terraform.tfvars` | `infra/environments/prod/terraform.tfvars` |
| tfstate バケット | `devforge-tfstate-dev` | `devforge-tfstate-stg` | `devforge-tfstate-prod` |
| Pages プロジェクト（配信 URL） | `devforge-dev`（`https://devforge-dev.pages.dev`） | `devforge-stg`（`https://devforge-stg.pages.dev`） | `devforge`（`https://devforge.pages.dev`） |
| デプロイ元ブランチ | `dev` | `stg` | `main` |
| GitHub の変数（GCP の認証） | `GCP_WORKLOAD_IDENTITY_PROVIDER_DEV` | `GCP_WORKLOAD_IDENTITY_PROVIDER_STG` | `GCP_WORKLOAD_IDENTITY_PROVIDER_PROD` |

### 1. GCP の事前準備

```bash
export PROJECT_ID=<terraform.tfvars の project_id>
export ENV=<dev|stg|prod>
export REGION=asia-northeast1

# gcloud 認証（ADC は tofu と GCS backend が使う）
gcloud auth login
gcloud auth application-default login
gcloud config set project ${PROJECT_ID}

# tofu 自身が動くために必要な API だけを手動で有効化する。
# Cloud Run や Secret Manager などアプリが使う API は tofu が有効化する
# （正本: infra/modules/devforge_stack/main.tf の required_apis）
gcloud services enable serviceusage.googleapis.com cloudresourcemanager.googleapis.com \
  iam.googleapis.com

# tfstate 用バケット（初回のみ）
gcloud storage buckets create gs://devforge-tfstate-${ENV} \
  --location=${REGION} --uniform-bucket-level-access

# GitHub Actions がデプロイに使うサービスアカウント。鍵は発行しない。権限は tofu が付与するため、
# 先に作っておくこと（terraform.tfvars の deployer_service_account_email と同じ名前）
gcloud iam service-accounts create devforge-github-deploy
```

### 2. OpenTofu でインフラを作る

CLI は Nix devshell の `tofu` を使います。先に次の値を環境変数で渡します。

```bash
export TF_VAR_turso_api_token="$(turso auth token)"   # 事前準備: docs/data-model.md
export TF_VAR_cloudflare_api_token=<Cloudflare API トークン>
export TF_VAR_cloudflare_account_id=<Cloudflare アカウント ID>
export TF_VAR_alert_email=<アラートの通知先>
```

Cloud Run はシークレットの値（version）が無いと起動できません。**初回だけ、シークレットの入れ物と DB を先に作り、値を入れてから全体を適用します。**

```bash
cd infra/environments/${ENV}
nix develop --command tofu init

# (1) シークレットの入れ物と Turso の DB だけを先に作る
nix develop --command tofu apply \
  -target='module.devforge_stack.module.cloud_run.google_secret_manager_secret.app' \
  -target='module.devforge_stack.module.turso'

# (2) 下記「シークレットの値を登録する」を実施する

# (3) 全体を適用する。2 回目以降の変更はこれだけでよい
nix develop --command tofu plan
nix develop --command tofu apply
```

初回の Cloud Run は公開の hello イメージで起動します。アプリのイメージは手順 4 で反映されます。

#### シークレットの値を登録する

Cloud Run が常に参照するもの（正本: `infra/modules/cloud_run/main.tf` の `local.required_secret_env`）と、`enable_github_oauth = true`（現在は全環境）のときに参照するものです。値は環境ごとに別のものを使ってください。

| シークレット | 値の用意 |
|---|---|
| `devforge-<env>-jwt-private-key` / `devforge-<env>-jwt-public-key` | `make generate-keys` で生成した鍵の組 |
| `devforge-<env>-admin-token` | `openssl rand -hex 32` |
| `devforge-<env>-internal-secret` | `openssl rand -hex 32`。**同じ値を手順 3 で Cloudflare Pages にも登録する** |
| `devforge-<env>-turso-auth-token` | `turso db tokens create devforge-<env>`（[data-model.md](./data-model.md)「Turso セットアップ」） |
| `devforge-<env>-github-client-id` / `devforge-<env>-github-client-secret` | 環境ごとに登録した GitHub OAuth App の値 |

```bash
# 値は引数に書かず標準入力から渡す（シェルの履歴に残さない）。末尾の改行は値に含めない
openssl rand -hex 32 | tr -d '\n' | gcloud secrets versions add devforge-${ENV}-admin-token --data-file=-

# 登録した値を後から取り出す（手順 3 で internal-secret を Pages に登録するときなど）
gcloud secrets versions access latest --secret=devforge-${ENV}-internal-secret
```

GitHub OAuth App の Authorization callback URL は `<配信 URL>/github/callback` です。

### 3. Cloudflare Pages と GitHub を設定する

API へのリクエストは、Pages Functions（`web/functions/`）が Cloud Run へ転送します。

1. Cloudflare ダッシュボードの Pages プロジェクト → Settings → Environment Variables（Production）に次の 2 つを登録する。変更は次のデプロイから反映される
   - `CLOUD_RUN_URL`: 転送先の URL（下のコマンドで調べる）
   - `INTERNAL_SECRET`: 手順 2 と同じ値
2. GitHub の変数に、環境ごとの GCP の認証先（上の表の名前）を登録する。鍵は使わない（[ADR-0031](./adr/0031-workload-identity-for-deploy.md)）
3. GitHub Secrets に、全環境共通の `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` を登録する

```bash
# Cloud Run の URL（CLOUD_RUN_URL に登録する値）
gcloud run services describe devforge-${ENV} --region ${REGION} --format "value(status.url)"

# GCP の認証先（infra/environments/${ENV} で実行する）
gh variable set GCP_WORKLOAD_IDENTITY_PROVIDER_$(echo ${ENV} | tr a-z A-Z) --body "$(tofu output -raw workload_identity_provider)"
```

### 4. アプリをデプロイする

リポジトリ変数 `DEPLOY_ENABLED` を `true` にし（「自動デプロイの有効化・停止」を参照）、対象ブランチへ push します。`prod` の前に `stg` で動作を確認してください。

デプロイ後、画面と同じ URL から API に届くことを確認します。

```bash
# {"status":"ok",...} が返れば成功
curl -fsS <配信 URL>/health

# 401 が返れば成功。403 なら INTERNAL_SECRET が一致していない（/health では検知できない）
curl -sS -o /dev/null -w '%{http_code}\n' <配信 URL>/auth/me
```

CI を使わず手元からイメージを反映する場合は次のとおりです。

> **注意**: 本番は `linux/amd64` です。イメージの中で Nix build をするため、Apple Silicon の Mac では amd64 のエミュレーションが成立しません。CI でビルドしてください。

```bash
gcloud auth configure-docker ${REGION}-docker.pkg.dev   # 初回のみ

IMAGE=${REGION}-docker.pkg.dev/${PROJECT_ID}/devforge-${ENV}/devforge-${ENV}:$(git rev-parse HEAD)
# build context はリポジトリルート（Dockerfile が flake.nix を参照するため / ADR-0021）
# --provenance=false: 1 回の push を 1 件にする（古いイメージの自動削除が件数で判定するため）
docker build --provenance=false -f backend/Dockerfile -t ${IMAGE} .
docker push ${IMAGE}
gcloud run deploy devforge-${ENV} --image ${IMAGE} --region ${REGION}
```

### 古いイメージの自動削除

Artifact Registry は、作成から 1 日以上たち、最新 3 件にも入らないイメージを自動で削除します（正本: `infra/modules/artifact_registry/main.tf`）。

- **前の版に戻せるのは、残っている 3 件の範囲です。** それより古い版に戻すときは、そのコミットからイメージを作り直してデプロイします。
- **削除したイメージは元に戻せません。** 条件を変えたとき（初めて適用するときを含む）は、`tofu apply` の前に削除対象を確認してください。`tofu plan` には表示されません。

```bash
gcloud config set project ${PROJECT_ID}
bash scripts/cleanup_docker_images.sh   # 確認のみ。何も削除しない
```

残したいイメージが対象に入っている場合は、`cleanup_policy_dry_run = true` にすると削除を止められます。

### トラブルシューティング

| エラー | 原因 | 対処 |
|---|---|---|
| `Error 403: ... is disabled` | GCP API が未有効 | `gcloud services enable <API名>` |
| `exec format error` | arm64 でビルドしたイメージを配備した | CI（amd64）でビルドし直す |
| Cloud Run が `secret ... versions/latest was not found` で起動しない | シークレットの値が未登録 | 手順 2 の表のシークレットをすべて登録する |
| API を呼ぶと画面の HTML が返る | `web/functions/` がデプロイに含まれていない | `web` フォルダーで `npm run build` の後、`npx wrangler pages deploy dist --project-name=<Pages プロジェクト> --branch=<デプロイ元ブランチ>` を実行する（正本: `deploy.yml`） |
| API がすべて 500 になる | Cloudflare Pages の `CLOUD_RUN_URL` が未登録 | 手順 3 の値を登録し、デプロイし直す |
| API がすべて 403 になる | Cloudflare Pages の `INTERNAL_SECRET` が未登録、または値が不一致 | 手順 3 の値を Secret Manager と揃える |
| デプロイの `Authenticate to GCP` が失敗する | GitHub の変数 `GCP_WORKLOAD_IDENTITY_PROVIDER_*` が未登録か誤り、または対象外のブランチから実行した | 手順 3 の値を登録する。受け付けるブランチは `terraform.tfvars` の `cloudflare_production_branch` |
| `tofu apply` で Workload Identity プールが作成済みと言われる | 環境を削除してから 30 日間は、同じ ID のプールを作れない | 下の「削除したプールを復元する」を実施してから `apply` する |
| `deletion protection is enabled` | OpenTofu destroy 時 | リソースの `deletion_protection = false` に変更 → `apply` → `destroy` |

#### 削除したプールを復元する

```bash
gcloud iam workload-identity-pools undelete github-actions --location=global
gcloud iam workload-identity-pools providers undelete github \
  --workload-identity-pool=github-actions --location=global   # 削除済みでなければ不要

cd infra/environments/${ENV}
POOL=projects/${PROJECT_ID}/locations/global/workloadIdentityPools/github-actions
tofu import 'module.devforge_stack.module.service_account.google_iam_workload_identity_pool.github[0]' ${POOL}
tofu import 'module.devforge_stack.module.service_account.google_iam_workload_identity_pool_provider.github[0]' ${POOL}/providers/github
```

## インフラ構成（OpenTofu）

GCP インフラストラクチャを OpenTofu で管理しています。CLI は Nix 管理（`nix develop` シェル内で `tofu` が利用可能）。

### ディレクトリ構成

```text
infra/
├── environments/
│   ├── shared/       # 全環境共通の定義（各環境からは symlink で参照）
│   ├── dev/          # 開発環境（固有なのは backend.tf と terraform.tfvars だけ）
│   ├── stg/          # ステージング環境（同上）
│   └── prod/         # 本番環境（同上）
└── modules/
    ├── devforge_stack/      # 下のモジュールを束ねる（各環境が呼ぶのはこれだけ）
    ├── artifact_registry/   # Docker イメージリポジトリ
    ├── cloud_run/           # Cloud Run サービス + Secret Manager
    ├── cloudflare/          # Cloudflare Pages
    ├── monitoring/          # Cloud Monitoring アラート
    ├── service_account/     # Cloud Run 用サービスアカウント
    └── turso/               # Turso の DB
```

### モジュール

| モジュール | 概要 |
|---|---|
| `devforge_stack` | 下のモジュールの組み合わせと、必要な GCP API の有効化 |
| `service_account` | Cloud Run ランタイム用のサービスアカウント、デプロイ用アカウントへの権限付与、GitHub Actions の認証（Workload Identity 連携） |
| `artifact_registry` | Docker イメージの Artifact Registry リポジトリ |
| `cloud_run` | Cloud Run サービス、Secret Manager シークレット、IAM |
| `cloudflare` | Cloudflare Pages プロジェクト |
| `monitoring` | 死活・認証失敗・レート制限のアラート（[runbooks/alert-policies.md](./runbooks/alert-policies.md)） |
| `turso` | Turso (libSQL) の DB 本体 |

> Turso の DB 本体は OpenTofu で管理します。auth token だけは、state に残さないため CLI で発行して Secret Manager に登録します（[data-model.md](./data-model.md)「Turso セットアップ」）。

### バージョン管理

- OpenTofu 本体: 各環境の `versions.tf` で `required_version` を固定（~> 1.8）
- インフラテンプレート: 各環境の `terraform.tfvars` の `template_version`（output に出すだけの目印で、リソースには影響しない）

### ローカル検証コマンド

```bash
# Makefile 経由（nix develop ラップ済み）
make infra-fmt-check
make infra-validate          # dev / stg / prod をすべて
make infra-validate-dev      # 個別: dev 環境
make infra-validate-stg      # 個別: stg 環境
make infra-validate-prod     # 個別: prod 環境

# 直接実行する場合
nix develop --command tofu -chdir=infra/environments/dev init -backend=false
nix develop --command tofu -chdir=infra/environments/dev validate
```

### plan/apply 実行時の注意

GCS backend を使用しているため、`tofu init` 時にバックエンドの認証が必要です。ローカルで `plan` する場合は `gcloud auth application-default login` を実施してください。

```bash
nix develop --command bash -c "cd infra/environments/dev && tofu init && tofu plan"
```

Cloud Run の `image` の差分は OpenTofu では無視します。GitHub Actions が配備したイメージを、後の `apply` で巻き戻さないためです。

### 運用ルール

- `dev` → `stg` → `prod` の順に `plan` を確認して `apply` する
- `main` マージ前に GitHub Actions の `OpenTofu CI` が成功していることを確認

### Terraform からの移行メモ

- 本リポジトリは Terraform から OpenTofu に切り替え済み。`.tf` ファイル本体の構文は互換のためそのまま使用可能。
- 旧 `.terraform.lock.hcl` は削除済み。初回 `tofu init` で `registry.opentofu.org` のプロバイダ向けに再生成されます。
- GCS バックエンドの state はそのまま流用できます（破壊的な変換は不要）。

## CI/CD（GitHub Actions）

### アプリケーション CI（`.github/workflows/ci.yml`）

- **実行タイミング**: `pull_request` / `push`（target: `dev` / `stg` / `main`、`web/**` / `backend/**` と、テストの実行に使う `flake.nix` / `docker-compose.yml` / `Makefile` などの変更時。対象の正本は `ci.yml` の `app` フィルタ）
- **テスト内容**:
  - web: `npm run lint`, `npm run test`, `npm run build`, E2E（Playwright / Chromium）
  - backend: `ruff check`, `pytest`
- **自動デプロイ**（リポジトリ変数 `DEPLOY_ENABLED` が `true` の間だけ。`dev` / `stg` / `main` への push を、それぞれ dev / stg / prod 環境へ反映。`flake.nix` / `docker-compose.yml` / `Makefile` などだけの変更では実行しない。対象の正本は `ci.yml` の `deploy` フィルタ）:
  - フロントエンド → Cloudflare Pages へデプロイ
  - バックエンド → Artifact Registry へイメージ push → Cloud Run デプロイ
  - GitHub Actions 実行用サービスアカウントには、Cloud Run runtime SA に対する `roles/iam.serviceAccountUser` が必要
- **低コスト運用**: Linuxランナー、依存キャッシュ、`concurrency` で古い実行を自動キャンセル、アプリ差分がない場合は重い処理をスキップ

#### 自動デプロイの有効化・停止

サービス停止中は `DEPLOY_ENABLED` を未設定にしておく。デプロイジョブは失敗ではなく skip になり、テストは通常どおり実行される。

```bash
gh variable set DEPLOY_ENABLED --body true   # 有効化（全環境共通）
gh variable delete DEPLOY_ENABLED            # 停止
```

有効化しただけではデプロイは始まらず、次にアプリを変更した push から反映される。再開時は、先にインフラ、GitHub の変数（`GCP_WORKLOAD_IDENTITY_PROVIDER_*`）、GitHub Secrets（`CLOUDFLARE_*`）が有効かを確認すること。

### OpenTofu 検証 CI（`.github/workflows/opentofu-ci.yml`）

- **実行タイミング**: `pull_request` / `push`（target: `dev` / `stg` / `main`、`infra/**` 変更時）
- **実行内容**:
  - `tofu fmt -check -recursive`
  - `tofu init -backend=false`
  - `tofu validate`
- **OpenTofu の版**: 手元の devshell と同じく `flake.lock` が決める（`.github/actions/setup-opentofu`）。版を上げるときは `flake.lock` を更新する

## ブランチ保護

### ローカル（ターミナル）での直コミット/直push防止

```bash
./scripts/setup-git-hooks.sh
```

- `.githooks/pre-commit`: `dev` / `stg` / `main` への直接コミットを拒否
- `.githooks/pre-push`: `dev` / `stg` / `main` への直接pushを拒否

### GitHub 側での強制保護（推奨）

1. GitHub リポジトリの `Settings` -> `Branches` -> `Add branch protection rule`
2. `Branch name pattern` に `dev` を設定
3. 以下を有効化
   - `Require a pull request before merging`
   - `Require status checks to pass before merging`
     - `tests / test-web`
     - `tests / test-backend`
     - `tests / test-e2e`
     - `tests / codegen-drift`
     - `tests / lint-ssot`
     - `tests / smoke-backend`
     - `opentofu-fmt`
     - `opentofu-validate-dev`
     - `opentofu-validate-stg`
     - `opentofu-validate-prod`
4. `stg` と `main` についても同じ設定を追加
5. `Do not allow bypassing the above settings`（利用可能な場合）を有効化
6. 保存
