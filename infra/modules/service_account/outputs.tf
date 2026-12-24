output "email" {
  description = "Cloud Run runtime サービスアカウントのメールアドレス。"
  value       = google_service_account.app.email
}

output "workload_identity_provider" {
  description = "GitHub Actions の認証に使う Workload Identity プロバイダーのリソース名。"
  value       = one(google_iam_workload_identity_pool_provider.github[*].name)
}
