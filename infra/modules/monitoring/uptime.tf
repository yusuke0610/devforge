# --------------------------------------------------
# Uptime Check（無料枠: 月 1M チェックまで）
# 5分間隔で /health を監視する
# --------------------------------------------------
resource "google_monitoring_uptime_check_config" "api_health" {
  project      = var.project_id
  display_name = "DevForge API Health"
  timeout      = "10s"
  period       = "300s"

  http_check {
    path         = "/health"
    port         = "443"
    use_ssl      = true
    validate_ssl = true
  }

  monitored_resource {
    type = "uptime_url"
    labels = {
      project_id = var.project_id
      host       = var.cloud_run_domain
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
  project      = var.project_id
  display_name = "DevForge API Down"
  combiner     = "OR"

  conditions {
    display_name = "Uptime check failure"
    condition_threshold {
      filter          = "metric.type=\"monitoring.googleapis.com/uptime_check/check_passed\" AND metric.label.check_id=\"${google_monitoring_uptime_check_config.api_health.uptime_check_id}\" AND resource.type=\"uptime_url\""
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
