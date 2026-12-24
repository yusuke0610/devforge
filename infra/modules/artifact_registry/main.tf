resource "google_artifact_registry_repository" "app" {
  project       = var.project_id
  location      = var.region
  repository_id = var.stack_name
  format        = "DOCKER"

  # 作成から 1 日以上たち、最新 3 件にも入らないイメージを、タグの有無によらず自動で削除する。
  # CI は全イメージにコミット SHA のタグを付けるため、タグなしだけを対象にすると古いものが残り続ける。
  # 条件を変えるときは scripts/cleanup_docker_images.sh も合わせ、dry-run で削除対象を確認してから適用する
  # （plan には、どのイメージが消えるかは表示されない）。
  cleanup_policy_dry_run = false

  # 削除条件に当てはまっても、最新 3 件は残す（KEEP が DELETE より優先される）。前の版へ戻すために使う。
  # 1 回のデプロイを 1 件として数えられるよう、deploy.yml は --provenance=false でビルドする。
  cleanup_policies {
    id     = "keep-latest-3"
    action = "KEEP"
    most_recent_versions {
      keep_count = 3
    }
  }

  cleanup_policies {
    id     = "delete-old"
    action = "DELETE"
    condition {
      tag_state  = "ANY"
      older_than = "86400s"
    }
  }
}
