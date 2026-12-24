# ADR-0031: デプロイの認証に Workload Identity 連携を使う

## ステータス

Accepted

## 関連 ADR

- 関連: [ADR-0014](./0014-renovate-dependency-automation.md)（GitHub Actions を SHA で固定する運用。同じくサプライチェーン対策）、[ADR-0005](./0005-cloudrun-single-instance.md)（デプロイ先の構成）

## コンテキスト

GitHub Actions から Cloud Run へのデプロイは、サービスアカウントの鍵（JSON）を GitHub Secrets に登録して認証していた。この鍵には次の問題がある。

- **期限が無い**: 一度漏れると、気づいて無効にするまで使われ続ける
- **どこからでも使える**: GitHub Actions の外に持ち出しても、そのままデプロイ権限として働く
- **手作業が残る**: 環境ごとに発行・登録・定期的な交換が要る

稼働中の環境は無く、鍵を使っているデプロイも無い。今なら移行の手間なしに切り替えられる。

## 決定内容

GitHub が workflow の実行ごとに発行する短命なトークンを、GCP の Workload Identity 連携で検証し、デプロイ用サービスアカウントとしての操作を許可する。サービスアカウントの鍵は発行しない。

- 受け付けるのは、**このリポジトリの、その環境へデプロイするブランチ**で動いた workflow だけにする（dev 環境は `dev`、stg は `stg`、prod は `main`）
- リポジトリは名前ではなく数値の ID で照合する。名前は、変更や削除をすると別の人が取得できるため
- 連携の設定は OpenTofu で管理する（`infra/modules/service_account/workload_identity.tf`）
- `id-token: write` の権限は、デプロイのジョブだけに付ける

## 代替案

- **鍵を使い続け、定期的に交換する**: 変更は要らないが、漏れたときに使われ続ける問題と手作業が残る
- **デプロイ用サービスアカウントを無くし、連携した ID へ直接ロールを付ける**: 登場する要素が一つ減る。ただし、サービスによって対応状況に差があり、今は実環境で確かめられない。既存の権限付与をそのまま使える、サービスアカウントを経由する方式を選んだ
- **GitHub の Environments で環境を分け、`environment` の値で照合する**: 承認の手順を挟めるが、個人開発では使わない。ブランチと環境が 1 対 1 で対応しているため、ブランチの照合で足りる

## トレードオフ・既知のリスク

- **実際の GCP ではまだ動かしていない**。最初の環境を作るときに、デプロイが通ることを確認する
- 対象のブランチへ push できる人は、workflow を書き換えてデプロイ用アカウントの権限を使える。これは鍵の方式でも同じで、ブランチ保護で防ぐ
- 環境を削除して 30 日以内に作り直すと、削除したプールと同じ ID を使えず `tofu apply` が失敗する。先にプールを復元する（手順: [deployment.md](../deployment.md)「トラブルシューティング」）
- Cloudflare へのデプロイには、引き続き API トークンを使う

## 将来の移行条件

- リポジトリを作り直す、または別のリポジトリからデプロイする場合は、`infra/environments/shared/main.tf` の `github_repository_id` を変える
- 本番へのデプロイに承認を挟みたくなったら、GitHub の Environments を使い、照合する値に `environment` を加える

## 設計原則との関係

- **P7（依存は固定し、追従は自動化する）**: Actions の SHA 固定と同じく、サプライチェーンを攻撃されたときの被害を抑える
- **P3（正本を定める）**: どのリポジトリのどのブランチがデプロイできるかを、OpenTofu のコードに書く
- **P6（可逆性を設計する）**: 認証の方式だけを変え、デプロイ用アカウントの権限は変えない。鍵の方式へ戻す場合も、変更は workflow だけで済む

## 関連リンク

- [infra/modules/service_account/workload_identity.tf](../../infra/modules/service_account/workload_identity.tf) — 連携の設定
- [.github/workflows/deploy.yml](../../.github/workflows/deploy.yml) — デプロイの workflow
- [デプロイ・インフラガイド](../deployment.md) — 環境を作る手順
