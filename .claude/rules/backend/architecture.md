---
paths:
  - backend/**
---

# Backend アーキテクチャ (FastAPI)

```
backend/app/
├── main.py              # FastAPI アプリ（lifespan で DB bootstrap・鍵検証）
├── messages.json        # ユーザー向けメッセージの定義
├── core/                # 設定・メッセージ・認証などの横断基盤
│   ├── settings.py
│   ├── env_keys.py      # 環境変数名の定数定義（正本）
│   ├── messages.py
│   ├── logging_utils.py
│   ├── date_utils.py
│   ├── errors.py        # ErrorCode / raise_app_error
│   ├── context.py       # リクエスト相関 ID 等のコンテキスト
│   └── security/
│       ├── auth.py      # JWT（RS256）発行・検証
│       ├── csrf.py
│       ├── dependencies.py
│       └── request_origin.py  # リクエスト元 IP と Pages 経由かどうかの判定
├── middleware/
│   ├── internal_secret.py   # Cloudflare Pages を経由しない直接アクセスの拒否
│   ├── request_id.py        # リクエスト ID 付与
│   └── security_headers.py  # セキュリティヘッダーの付与
├── db/                  # DB 接続・bootstrap・migration 補助
│   ├── database.py
│   ├── bootstrap.py
│   ├── migrations.py
│   ├── seed.py
│   └── seeds/
├── routers/             # FastAPI エンドポイント
│   ├── auth/            # 認証関連（endpoints, github_auth, oauth_flow, token_manager）
│   ├── _shared.py       # router 共通ヘルパ（Agent 日次上限の検査 → 429 変換）
│   ├── agent.py         # PDF 経歴書の取り込み（ADR-0024）
│   ├── download_utils.py
│   ├── health.py
│   ├── master_data.py
│   └── resumes.py
├── models/              # SQLAlchemy 2.0 宣言的マッピング
│   ├── user.py / agent_usage.py
│   ├── master_data.py / resume.py
├── schemas/             # Pydantic リクエスト/レスポンススキーマ
│   ├── auth.py / agent.py
│   ├── master_data.py / resume.py
├── repositories/        # データアクセス層
│   ├── base.py / user.py / agent_rate_limit.py
│   ├── master_data.py / resume.py
├── services/
│   ├── auth/                    # GitHub OAuth の外部通信（失敗はドメイン例外で返す）
│   ├── agent/                   # LLM 利用機能（ADR-0010。チャット・ドラフト生成は ADR-0027 で撤去）
│   │   ├── model_catalog.py     # エイリアス→provider/実モデル ID（SSoT / Haiku 固定・ADR-0023）
│   │   ├── output_schema.py     # 構造化出力の共通部品（機械制約の正本）
│   │   ├── rate_limit.py        # ユーザ単位の日次上限（AGENT_DAILY_LIMIT）
│   │   ├── llm/                 # LLM プロバイダ抽象（失敗は raise / ADR-0023: Anthropic + Ollama）
│   │   │   ├── base.py          # LLMClient 抽象・LLMError・共通ヘルパ
│   │   │   ├── factory.py       # get_llm_client(provider) で分岐（Anthropic + Ollama の 2 択）
│   │   │   ├── anthropic_client.py # Claude Haiku（本番 / Vertex AI(ADC)）
│   │   │   ├── ollama_client.py # ローカル開発用（LLM_LOCAL_OLLAMA）
│   │   │   └── retry.py         # 呼び出し → パース → 違反時 1 回だけ再生成
│   │   └── resume_import/       # PDF 経歴書の構造化抽出（ADR-0024）
│   ├── markdown/                # Markdown 生成（generators / templates / utils）
│   ├── pdf/                     # WeasyPrint による PDF 生成（generators / templates）
│   └── shared/                  # ドメイン横断の service util
│       ├── resume_format.py     # レジュメ整形の共通ロジック（md/pdf 共有）
│       ├── resume_order.py      # 経歴書の明細の並び順（保存前に router が呼ぶ）
│       └── sort_utils.py
└── fonts/               # PDF 生成用フォント
```

## 主要モジュールのポイント

- **routers/auth/**: パッケージ化されている。auth は `endpoints` / `github_auth` / `oauth_flow` / `token_manager` に責務分割し、GitHub との通信は `services/auth/github_oauth.py` に置く。GitHub OAuth はログイン手段としてのみ使う（スコープ `read:user`。リポジトリ連携は ADR-0027 で撤去）
- **非同期タスク基盤は持たない**: GitHub 連携・経歴書ドラフト生成とともに Cloud Tasks / ワーカー / 内部コールバック API / 通知 / Redis 進捗を ADR-0027 で撤去した。現在のエンドポイントはすべて同期で完結する。再導入する場合は新規 ADR を起票し、タスクハンドラの失敗パスで黙って `return` しない（`NonRetryableError` / `RetryableError` を raise して状態遷移をワーカーに任せる）設計を git 履歴から復元する
- **LLM は services/agent/ のみ**: 残る LLM 利用は PDF 取り込み（ADR-0024）の 1 箇所。不変条件は `.claude/rules/backend/agent.md` を参照
