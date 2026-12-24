variable "cloudflare_account_id" {
  description = "Cloudflare アカウント ID。"
  type        = string
  sensitive   = true
}

variable "project_name" {
  description = "Cloudflare Pages プロジェクト名（例: devforge, devforge-dev）。*.pages.dev のサブドメインになる。"
  type        = string
}

variable "production_branch" {
  description = "Cloudflare Pages の本番ブランチ名。"
  type        = string
  default     = "main"
}
