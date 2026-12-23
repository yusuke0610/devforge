# DevForge

職務経歴書を入力し、PDF / Markdown として出力（ビルド）するWebアプリケーションです。
手持ちの PDF 経歴書を AI で読み取ってフォームへ流し込むこともできます（ADR-0027 で機能を「入力 → 出力」に絞り込み）。

## ドキュメント

| ドキュメント | 内容 |
|---|---|
| [docs/development.md](./docs/development.md) | Nix devshell・初回セットアップ・ローカル開発・テスト/リント |
| [docs/deployment.md](./docs/deployment.md) | 本番デプロイ（GCP）・OpenTofu インフラ構成・CI/CD・ブランチ保護 |
| [docs/api.md](./docs/api.md) | REST API 一覧・環境変数リファレンス |
| [docs/data-model.md](./docs/data-model.md) | Turso (libSQL) 運用・Alembic マイグレーション・データ設計 |
| [docs/design-principles.md](./docs/design-principles.md) | 設計原則（ADR から帰納抽出した 7 原則・原則×ADR マトリクス） |
| [docs/adr/](./docs/adr/README.md) | アーキテクチャ判断記録（ADR）。索引にテーマ別の決定系統図あり |
| [docs/runbooks/](./docs/runbooks/) | 運用 Runbook |
| [docs/metrics/ai-friendliness.md](./docs/metrics/ai-friendliness.md) | AI フレンドリーさ指標の月次ダッシュボード（`make metrics-ai-friendliness` で再生成） |

## 主な機能

### ドキュメント管理
- **職務経歴書**: 氏名、職務要約、自己PR、職務経歴、技術スタック、資格の入力と PDF / Markdown 出力
- フォーム入力状態を Redux でページ遷移間に保持（入力途中で別ページに移動しても失われない）

### PDF 経歴書の取り込み（AI）
- 手持ちの PDF 経歴書（テキスト埋め込み PDF）をアップロードし、AI で構造化抽出してフォームに反映（ADR-0024）
- 抽出結果はフォームの入力状態にのみ反映し、保存はユーザーが明示的に実行（取り込み自体は DB を更新しない）
- モデルは Claude Haiku 固定（本番は Vertex AI 経由 / ADR-0023）。ローカル開発では Ollama でオフライン実行可能（`LLM_LOCAL_OLLAMA`）
- AI チャットによる文章改善提案、GitHub 連携（スキル推論・経歴書ドラフト生成）、通知は ADR-0027 で撤去済み

## 技術スタック

| レイヤー | 技術 |
|---|---|
| フロントエンド | React 19, TypeScript, Vite, Redux Toolkit, react-pdf, marked |
| バックエンドAPI | Python 3.13, FastAPI, SQLAlchemy, Pydantic |
| AI / LLM | Anthropic Claude Haiku（Vertex AI 経由・ADR-0023）、ローカルは Ollama |
| データベース | Turso (libSQL / SQLite 互換、`sqlalchemy-libsql`) |
| 認証 | GitHub OAuth, JWT Cookie (PyJWT / RS256) |
| PDF | 出力: WeasyPrint / 取り込み時のテキスト抽出: pypdf |
| インフラ | GCP (Cloud Run, Artifact Registry, Secret Manager), Turso, Cloudflare Pages |
| IaC | OpenTofu（モジュール構成、マルチ環境） |
| CI/CD | GitHub Actions |

## クイックスタート

初回セットアップ（`nix develop` / `make setup` / `make generate-keys` / `make dev`）と
CI 相当の一括実行（`make ci`）の手順は [docs/development.md](./docs/development.md) を正本として参照してください。
README にコマンドを再掲すると docs と二重管理になり同期漏れの原因になるため、リンクのみとしています。

## システム構成図

```mermaid
graph TB
    subgraph "ユーザー"
        Browser["ブラウザ"]
    end

    subgraph "GitHub"
        GitHubActions["GitHub Actions<br/>CI/CD"]
        GitHubOAuth["GitHub OAuth"]
    end

    subgraph "Cloudflare"
        CFPages["Cloudflare Pages<br/>React SPA の配信<br/>/api・/auth を Cloud Run へ中継"]
    end

    subgraph "Turso"
        TursoDB["Turso DB: devforge-{env}<br/>libSQL（nrt リージョン）"]
    end

    subgraph "GCP Project: {PROJECT_ID}"
        subgraph "Cloud Storage"
            TfstateBucket["GCS: devforge-tfstate-{env}<br/>OpenTofu State"]
        end

        subgraph "Cloud Run"
            CloudRun["Cloud Run: devforge-{env}<br/>FastAPI + libSQL クライアント<br/>max_instances=1 / min_instances=0<br/>CPU: 1000m / Memory: 512Mi"]
        end

        subgraph "Artifact Registry"
            AR["devforge-{env}<br/>Docker イメージ"]
        end

        subgraph "Secret Manager"
            Secrets["ADMIN_TOKEN<br/>JWT_PRIVATE_KEY / JWT_PUBLIC_KEY<br/>INTERNAL_SECRET<br/>TURSO_AUTH_TOKEN<br/>GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET"]
        end

        subgraph "Vertex AI"
            Claude["Claude Haiku<br/>（PDF 経歴書の読み取り）"]
        end

        subgraph "IAM"
            SA["サービスアカウント<br/>devforge-{env}-run"]
        end
    end

    Browser -->|"HTTPS"| CFPages
    Browser -->|"OAuth 認証"| GitHubOAuth
    CFPages -->|"API を中継（INTERNAL_SECRET 付き）"| CloudRun

    GitHubActions -->|"npm build → deploy"| CFPages
    GitHubActions -->|"docker push"| AR
    GitHubActions -->|"gcloud run deploy"| CloudRun

    CloudRun -->|"libsql HTTPS"| TursoDB
    CloudRun -->|"シークレット取得"| Secrets
    CloudRun -->|"ログイン時のユーザー情報取得"| GitHubOAuth
    CloudRun -->|"経歴の抽出"| Claude
    AR -->|"イメージ pull"| CloudRun
    SA -->|"実行権限"| CloudRun
    SA -->|"secretAccessor"| Secrets
    SA -->|"aiplatform.user"| Claude
```

## 使用 OSS / ライセンス表記

DevForge は多くのオープンソースソフトウェアに支えられています。直接依存している OSS の一覧と各ライセンス・配布元へのリンクは [THIRD_PARTY_LICENSES.md](./THIRD_PARTY_LICENSES.md) にまとめています（各 OSS の権利はそれぞれの著作権者に帰属します）。

依存を追加・更新した際は `make licenses` で再生成してください。
