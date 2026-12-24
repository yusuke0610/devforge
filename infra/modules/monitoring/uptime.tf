# --------------------------------------------------
# Uptime Check（無料枠: 月 1M チェックまで）
# 5 分間隔で、Cloud Run と、利用者が通る Cloudflare Pages 経由の両方を監視する。
# 両方が失敗すれば API 側、Pages 経由だけが失敗すれば転送の設定が原因と切り分けられる。
# --------------------------------------------------
locals {
  uptime_targets = {
    cloud_run = {
      check_name = "DevForge API Health"
      alert_name = "DevForge API Down"
      host       = var.cloud_run_domain
      path       = "/health"
    }
    # /health は INTERNAL_SECRET の検証を通らず、値の不一致に気づけない。
    # 検証を通り、ログインの要らない API を使う。
    pages = {
      check_name = "DevForge Pages API Health"
      alert_name = "DevForge Pages API Down"
      host       = var.pages_domain
      path       = "/api/master-data/qualification"
    }
  }
}

resource "google_monitoring_uptime_check_config" "api_health" {
  for_each = local.uptime_targets

  project      = var.project_id
  display_name = each.value.check_name
  timeout      = "10s"
  period       = "300s"

  http_check {
    path         = each.value.path
    port         = "443"
    use_ssl      = true
    validate_ssl = true
  }

  # Pages から API へ転送されていないと、画面の HTML が 200 で返る。これも失敗とみなす。
  content_matchers {
    content = "<html"
    matcher = "NOT_CONTAINS_STRING"
  }

  monitored_resource {
    type = "uptime_url"
    labels = {
      project_id = var.project_id
      host       = each.value.host
    }
  }
}

# --------------------------------------------------
# アラートポリシー: Uptime Check 失敗
# 2 か所以上の監視拠点が失敗した状態が 5 分続いたら発火する。
# 条件の形は Google 公式モジュール（terraform-google-cloud-operations の
# simple-uptime-check）に合わせている。
# --------------------------------------------------
resource "google_monitoring_alert_policy" "uptime_failure" {
  for_each = local.uptime_targets

  project      = var.project_id
  display_name = each.value.alert_name
  combiner     = "OR"

  conditions {
    display_name = "Uptime check failure"
    condition_threshold {
      filter          = "metric.type=\"monitoring.googleapis.com/uptime_check/check_passed\" AND metric.label.check_id=\"${google_monitoring_uptime_check_config.api_health[each.key].uptime_check_id}\" AND resource.type=\"uptime_url\""
      comparison      = "COMPARISON_GT"
      threshold_value = 1
      duration        = "300s"

      aggregations {
        alignment_period     = "1200s"
        per_series_aligner   = "ALIGN_NEXT_OLDER"
        cross_series_reducer = "REDUCE_COUNT_FALSE"
        group_by_fields      = ["resource.label.*"]
      }
    }
  }

  notification_channels = [google_monitoring_notification_channel.email.name]
}
