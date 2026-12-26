# アラートポリシー Runbook

DevForge の不正アクセス検知・自動遮断・通知の運用手順をまとめる。

## 概要

| 監視対象 | 検知層 | 通知層 |
| --- | --- | --- |
| 認証失敗の急増（ブルートフォース） | `devforge/auth_failed`（ログベース指標） | `DevForge Auth Failed Surge`（メール） |
| レートリミット超過の連発 | `devforge/rate_limit_exceeded`（ログベース指標） | `DevForge Rate Limit Surge`（メール） |
| Cloud Run の API が応答しない | `monitoring.googleapis.com/uptime_check/check_passed` | `DevForge API Down`（メール） |
| Cloudflare Pages 経由の API が応答しない | 同上 | `DevForge Pages API Down`（メール） |

通知チャンネルは `google_monitoring_notification_channel.email` を全アラートで共通利用する。
通知先は `alert_email` 変数で指定する。公開リポジトリにメールアドレスを残さないよう、`terraform.tfvars` には書かず `TF_VAR_alert_email` で渡す。

## 検知パイプライン

```
FastAPI アプリ
   │ log_event(WARNING, "auth_failed", reason=...)
   │ logger.warning("rate_limit_exceeded", ...)
   ▼
stdout (JSON)
   ▼
Cloud Logging
   │ ログベース指標（フィルタ集計）
   ▼
Cloud Monitoring（アラートポリシー）
   │ 閾値超過で発火
   ▼
Notification Channel (Email)
   ▼
運用者の受信トレイ
```

## 各アラートの仕様

### 1. DevForge Auth Failed Surge

- **目的**: ブルートフォース攻撃や不正なトークン利用の急増を検知する。
- **Log-based Metric**: `devforge/auth_failed`
  - フィルター
    ```
    resource.type="cloud_run_revision"
    severity="WARNING"
    jsonPayload.message="auth_failed"
    ```
  - ラベル `reason`: `EXTRACT(jsonPayload.reason)` で抽出
    - `missing_cookie` / `jwt_decode_error` / `access_wrong_type` / `access_missing_sub` / `refresh_wrong_type` / `refresh_missing_sub` / `refresh_missing_jti` / `user_not_found`
- **発火条件**: 5 分窓（`alignment_period = 300s`）でログの件数の合計が 1,000 を超え、その状態が 60 秒持続したとき。`reason` やリビジョンをまたいで合算する。
- **自動クローズ**: 30 分で自動解消。
- **想定誤検知**: 期限切れトークンの再ログイン、フロントエンドのバグによるリトライ。閾値はこれらを許容する余裕を持たせている。

### 2. DevForge Rate Limit Surge

- **目的**: レート制限が 429 を返している状態を検知する（攻撃が自動遮断されている可能性がある）。
- **Log-based Metric**: `devforge/rate_limit_exceeded`
  - フィルター
    ```
    resource.type="cloud_run_revision"
    severity="WARNING"
    jsonPayload.message="rate_limit_exceeded"
    ```
- **発火条件**: 5 分窓でログの件数の合計が 500 を超え、その状態が 60 秒持続したとき。
- **意味**: アプリ側でブロック済みのため緊急性は Auth Failed Surge より低いが、攻撃が続いている可能性があるので無視してはいけない。全 API の合計で数える既定の制限（IP ごと 300 回/分）も含むため、IP を共有する正規の利用者や、画面の不具合による連続送信でも起こりうる。

### 3. DevForge API Down / DevForge Pages API Down

- **目的**: API が応答しない状態を検知する（5 分間隔で複数の監視拠点から確認）。
- **監視先**:
  - `DevForge API Down`: Cloud Run の `/health`（DB への接続も確認する）
  - `DevForge Pages API Down`: Cloudflare Pages の `/api/master-data/qualification`。利用者と同じ経路を通り、`INTERNAL_SECRET` の検証も受ける（`/health` は検証の対象外なので、値の不一致を検知できない）
- **発火条件**: 2 か所以上の監視拠点が失敗した状態が 5 分続いたとき。API に転送されず画面の HTML が返った場合も失敗とみなす。

## 発火試験

集計方法や閾値を変えたら、dev 環境で実際にメールが届くところまで確認する。設定の誤りは `tofu validate` では検知できない。

1. GCP Console → Monitoring → Alerting で対象のポリシーを開き、閾値を一時的に下げる（例: 1,000 → 5）
2. Cloudflare Pages の URL から、失敗するリクエストを閾値を超えて送る（Cloud Run の URL に直接送ると、`INTERNAL_SECRET` の検証で拒否されて `auth_failed` のログが出ない。1 つの IP から 1 分に 300 回を超えると、`auth_failed` ではなく `rate_limit_exceeded` になる）
   ```bash
   for _ in $(seq 20); do curl -s -o /dev/null -w '%{http_code}\n' https://<dev の Pages ドメイン>/auth/me; done
   ```
   `401` が並び、Cloud Logging に `auth_failed` が同じ件数だけ出ていれば送信できている
3. `alert_email` にメールが届くことを確認する
4. `tofu apply` で閾値を元に戻す

## アラート発火時の初動

### Auth Failed Surge を受信した場合

1. **Cloud Logging で攻撃の全体像を確認**
   - GCP Console → Logging → Logs Explorer
   - クエリ:
     ```
     resource.type="cloud_run_revision"
     jsonPayload.message="auth_failed"
     timestamp >= "<アラート発火時刻 - 10分>"
     ```
2. **攻撃元 IP を特定**
   - Logs Explorer のサマリーで `jsonPayload.client_ip` フィールドをフィールドエクスプローラに追加し、件数で降順ソート。
   - 上位の IP がブルートフォース元の可能性が高い。
3. **狙われているエンドポイントを特定**
   - `jsonPayload.path` で集計。`/auth/me` / `/auth/refresh` への大量試行ならクレデンシャル攻撃。
4. **失敗理由の傾向を確認**
   - `jsonPayload.reason` で集計。
     - `jwt_decode_error` 多発 → 改ざんトークンによる総当たり
     - `user_not_found` 多発 → 署名は正しいが、対応するユーザーが DB に無い。削除済みのユーザーの Cookie か、DB の接続先の誤り・データの消失を疑う（攻撃の可能性は低い）
     - `missing_cookie` 多発 → スキャナによるクローリング
5. **必要に応じて止める** — 「攻撃を止める手段」を参照。
6. **インシデント記録**
   - 攻撃時間帯・IP・件数・対応内容を `docs/incidents/` に記録（必要な場合）。

### Rate Limit Surge を受信した場合

1. アプリは正常にブロックしているため、まず深呼吸する。
2. Auth Failed Surge と同じ手順で、超過している IP を特定。
3. 攻撃かどうかを判断する。同じ IP の `jsonPayload.path` と、ほかのログ（`auth_failed`、`HTTPエラー応答`）を見る。
   - ログイン関連のパスや存在しないパスへの連続試行 → 攻撃の可能性が高い
   - 通常の画面操作で使うパスだけ → 共有 IP の利用者や画面の不具合を疑う。遮断せず、上限（全体は `middleware/rate_limit.py`、PDF 生成などの個別の上限は各エンドポイントの `@limiter.limit`）の見直しか不具合の修正を検討する
4. 攻撃と判断でき、影響が続くなら「攻撃を止める手段」へ進む。

### 攻撃を止める手段

IP ごとの上限（全 API の合計で 300 回/分、認証系と PDF 生成はさらに厳しい）は常に効いている。ほかの利用者や費用に影響が出ていなければ、何もせず見守ってよい。

**特定の IP だけを遮断する設定は、今の構成には無い。** Cloud Armor にはロードバランサーが、Cloudflare の WAF には独自ドメイン（ゾーン）が必要で、どちらも使っていない。影響が続くときは、次のどちらかを選ぶ。

- **IP を拒否するコードをデプロイする**: `web/functions/_proxy.ts` で `CF-Connecting-IP` を見て 403 を返す。同じ IP を共有する正規の利用者も使えなくなるため、通常の画面操作のログ（`jsonPayload.path`）が混ざっていない IP だけを対象にする。誤って遮断したら、そのコミットを revert してデプロイし、対象の IP のログが戻ることを確認する。
- **API を一時的に止める**: Pages からの転送も届かなくなり、全利用者が使えなくなる。最後の手段。環境ごとにプロジェクトが違うため、`--project` を必ず付ける（値は `infra/environments/<env>/terraform.tfvars` の `project_id`）。
  ```bash
  gcloud run services update devforge-<env> --project <project_id> --region <region> --ingress internal   # 停止
  gcloud run services update devforge-<env> --project <project_id> --region <region> --ingress all        # 再開
  ```

同じ攻撃が繰り返されるなら、独自ドメインを導入して Cloudflare の WAF で遮断することを検討する。

### API Down / Pages API Down を受信した場合

1. **どちらが届いたかで切り分ける**
   - 両方、または `API Down` だけ → Cloud Run か DB の障害。Cloud Run のログと `<Cloud Run の URL>/health` の応答を確認する
   - `Pages API Down` だけ → Pages から API への転送の問題。次の手順へ進む
2. **Pages 経由の応答を確認する**
   ```bash
   curl -sS -i https://<Pages ドメイン>/api/master-data/qualification | head -20
   ```
   - `403` → Pages と Secret Manager の `INTERNAL_SECRET` が一致していない
   - `200` で HTML → `web/functions/` がデプロイされていない
   - `5xx` → Pages の `CLOUD_RUN_URL` が未登録か誤り。または API の障害

## 閾値チューニング指針

- **誤検知が多い場合**
  - `auth_failed` の `threshold_value = 1000` を上げる（例: 2,000）。
  - 期限切れの再ログインで起こる`jwt_decode_error` を `reason` ラベルで除外したフィルタに変更することも検討。
- **検知が遅すぎる場合**
  - `alignment_period` を 300s → 60s に短縮し、閾値を比例縮小。
  - ただし瞬間スパイクで誤検知しやすくなる。

## 通知チャンネルの保守

- **メールアドレスの変更**: `TF_VAR_alert_email` に新しいアドレスを設定して `tofu apply`。
- **退職対応**: 個人アドレスは避け、ML（mailing list）を使う運用を推奨。
- **疎通確認**: GCP Console → Monitoring → Alerting → Notification channels → 「Send Test Notification」。

## 関連ファイル

- 認証失敗ログ出力: `backend/app/core/security/auth.py` の `_raise_auth_failed`
- レートリミット 429 の応答とログ: `backend/app/core/errors.py` の `rate_limited_response`
- レートリミット定義: 全体の既定値は `backend/app/middleware/rate_limit.py`、個別の制限は各エンドポイントの `@limiter.limit`
- Terraform 定義: `infra/modules/monitoring/`（`auth_failures.tf` / `rate_limits.tf` / `uptime.tf`）
- 通知チャンネル変数: `infra/modules/monitoring/variables.tf` の `alert_email`
