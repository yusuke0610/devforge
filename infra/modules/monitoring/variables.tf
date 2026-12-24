variable "project_id" {
  description = "GCP プロジェクト ID。"
  type        = string
}

variable "cloud_run_domain" {
  description = "Cloud Run サービスのドメイン（例: devforge-prod-xxxxx.run.app）。"
  type        = string
}

variable "pages_domain" {
  description = "利用者がアクセスする Cloudflare Pages のドメイン（例: devforge.pages.dev）。"
  type        = string
}

variable "alert_email" {
  description = "アラート通知先メールアドレス。"
  type        = string
  sensitive   = true
}
