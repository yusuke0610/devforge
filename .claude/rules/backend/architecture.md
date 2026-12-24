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
│       ├── constant_time.py  # 秘密値の比較
│       ├── csrf.py
│       ├── dependencies.py
│       ├── request_origin.py  # リクエスト元 IP と Pages 経由かどうかの判定
│       └── session_cookie.py  # 認証 Cookie の名前・有効期間・読み取り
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
│   ├── download_utils.py
│   ├── health.py
│   ├── master_data.py
│   └── resumes.py
├── models/              # SQLAlchemy 2.0 宣言的マッピング
│   ├── user.py
│   ├── master_data.py / resume.py
├── schemas/             # Pydantic リクエスト/レスポンススキーマ
│   ├── auth.py
│   ├── master_data.py / resume.py
├── repositories/        # データアクセス層
│   ├── base.py / user.py
│   ├── master_data.py / resume.py
├── services/
│   ├── auth/                    # GitHub OAuth の外部通信（失敗はドメイン例外で返す）と、GitHub アカウントの対応付け
│   ├── markdown/                # Markdown 生成（generators / templates / utils）
│   ├── pdf/                     # WeasyPrint による PDF 生成（generators / templates）
│   └── shared/                  # ドメイン横断の service util
│       ├── resume_format.py     # レジュメ整形の共通ロジック（md/pdf 共有）
│       ├── resume_order.py      # 経歴書の明細の並び順（保存前に router が呼ぶ）
│       └── sort_utils.py
└── fonts/               # PDF 生成用フォント
```

## 主要モジュールのポイント

- **routers/auth/**: パッケージ化されている。auth は `endpoints` / `github_auth` / `oauth_flow` / `token_manager` に責務分割し、GitHub との通信は `services/auth/github_oauth.py`、GitHub アカウントとユーザーの対応付けは `services/auth/github_account.py` に置く。GitHub OAuth はログイン手段としてのみ使う（スコープ `read:user`。リポジトリ連携は ADR-0027 で撤去）
- **非同期タスク基盤は持たない**: GitHub 連携・経歴書ドラフト生成とともに Cloud Tasks / ワーカー / 内部コールバック API / 通知 / Redis 進捗を ADR-0027 で撤去した。現在のエンドポイントはすべて同期で完結する。再導入する場合は新規 ADR を起票し、タスクハンドラの失敗パスで黙って `return` しない（`NonRetryableError` / `RetryableError` を raise して状態遷移をワーカーに任せる）設計を git 履歴から復元する
- **LLM は使わない**: 最後の LLM 機能だった PDF の AI 自動入力は ADR-0029 で撤去した。再導入する場合は新規 ADR を起票し、ADR-0010 の不変条件（失敗を明示的なエラーで返す・出力を確認なしに保存しない）を前提にする
