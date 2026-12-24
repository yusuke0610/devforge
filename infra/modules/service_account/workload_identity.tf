# --------------------------------------------------
# GitHub Actions からのデプロイ認証（Workload Identity 連携 / ADR-0031）
#
# GitHub が実行ごとに発行する短命なトークンを検証し、デプロイ用アカウントとしての
# 操作を許可する。長期間有効なサービスアカウント鍵は発行しない。
# --------------------------------------------------
resource "google_iam_workload_identity_pool" "github" {
  count = var.deployer_service_account_email != "" ? 1 : 0

  project                   = var.project_id
  workload_identity_pool_id = "github-actions"
  display_name              = "GitHub Actions"
}

resource "google_iam_workload_identity_pool_provider" "github" {
  count = var.deployer_service_account_email != "" ? 1 : 0

  project                            = var.project_id
  workload_identity_pool_id          = google_iam_workload_identity_pool.github[0].workload_identity_pool_id
  workload_identity_pool_provider_id = "github"
  display_name                       = "GitHub"

  attribute_mapping = {
    "google.subject"          = "assertion.sub"
    "attribute.repository_id" = "assertion.repository_id"
  }

  # このリポジトリの、この環境へデプロイするブランチで動く workflow だけを受け付ける。
  # 名前は手放すと別の人が取得できるため、変わらない数値の ID で照合する。
  # Pull Request の実行は ref が refs/pull/ で始まるため拒否される。
  attribute_condition = "assertion.repository_id == '${var.github_repository_id}' && assertion.ref == 'refs/heads/${var.deploy_branch}'"

  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }
}

resource "google_service_account_iam_member" "github_impersonates_deployer" {
  count = var.deployer_service_account_email != "" ? 1 : 0

  service_account_id = "projects/${var.project_id}/serviceAccounts/${var.deployer_service_account_email}"
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github[0].name}/attribute.repository_id/${var.github_repository_id}"
}
