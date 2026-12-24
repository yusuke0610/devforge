provider "google" {
  project = var.project_id
  region  = var.region
}

provider "cloudflare" {
  api_token = var.cloudflare_api_token
}

provider "turso" {
  api_token = var.turso_api_token
}

# --------------------------------------------------------------------
# フロントエンドの配信 URL（CORS_ORIGINS / OAuth コールバックの導出元）
#
# 配信元は Cloudflare Pages（cloudflare_pages_project.app）。
# URL は Pages のデフォルトサブドメイン <cloudflare_pages_project_name>.pages.dev。
# tfvars に URL をベタ書きすると Pages プロジェクト名との二重管理になり、
# 改名時に CORS と OAuth コールバックが同時に壊れるため、ここで導出する。
#
# 独自ドメインには対応していない。導入するときは DNS レコードに加えて、
# Pages へのドメイン登録（cloudflare_pages_domain）とこの local の変更、
# GitHub OAuth App の callback URL の変更が必要になる。
# --------------------------------------------------------------------
locals {
  frontend_url = "https://${var.cloudflare_pages_project_name}.pages.dev"

  # デプロイを許可する GitHub リポジトリの数値 ID（公開情報）。
  # 調べ方: gh api repos/<owner>/<repo> --jq .id
  github_repository_id = "1138343124"
}

# --------------------------------------------------------------------
# stack composition（全環境共通）
# 各 module の呼び出しは ../../modules/devforge_stack に集約されている。
# 環境差分は terraform.tfvars 経由（environment / Cloudflare Pages 設定 /
# production branch 等）で渡し、この main.tf 自体は全環境で共有する。
# --------------------------------------------------------------------
module "devforge_stack" {
  source = "../../modules/devforge_stack"

  environment                    = var.environment
  project_id                     = var.project_id
  app_name                       = var.app_name
  region                         = var.region
  deployer_service_account_email = var.deployer_service_account_email
  github_repository_id           = local.github_repository_id

  cors_origins        = local.frontend_url
  callback_base_url   = local.frontend_url
  enable_github_oauth = var.enable_github_oauth

  alert_email = var.alert_email

  turso_organization = var.turso_organization
  turso_group        = var.turso_group

  cloudflare_account_id         = var.cloudflare_account_id
  cloudflare_pages_project_name = var.cloudflare_pages_project_name
  cloudflare_production_branch  = var.cloudflare_production_branch
}
