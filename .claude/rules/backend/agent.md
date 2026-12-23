---
paths:
  - backend/app/services/agent/**
  - backend/app/prompts/agent_*.md
  - backend/app/schemas/agent.py
  - backend/tests/test_agent_output_schema.py
---

# DevForge Agent 設計ルール（ADR-0010）

詳細な設計判断・経緯は `docs/adr/0010-devforge-agent.md` が正本。
本ファイルは実装時に即参照できる要点をまとめたもの。

**Agent チャット（`POST /api/agent/chat`）・経歴書ドラフト生成（`resume_draft`）・スキル表示名提案
（`skill_display`）は ADR-0027 で撤去した。** 現在 LLM を使う機能は PDF 取り込み
（`resume_import` / ADR-0024）だけ。以下の不変条件（制約の責務分離・リトライ 1 回・エラー契約・
DB 非更新）はチャット由来だが、PDF 取り込みが継承している。

## ファイル構成

```
backend/
├── app/
│   ├── prompts/
│   │   └── agent_resume_import.md # PDF 取り込み（品質基準・捏造禁止）
│   ├── schemas/
│   │   └── agent.py               # リクエスト/レスポンス Pydantic スキーマ
│   └── services/agent/
│       ├── output_schema.py       # 共通部品: tool 定義・Ollama 向け変換・文字数上限（SCOPE_FIELDS）
│       ├── _utils.py              # 各機能の _parse_* 共通ヘルパ
│       ├── rate_limit.py          # ユーザ単位の日次上限（AGENT_DAILY_LIMIT）
│       ├── llm/
│       │   ├── base.py            # LLMClient 抽象・LLMError・LLMOutputTruncatedError・AgentResponseParseError
│       │   ├── anthropic_client.py # Claude Haiku（本番 / Vertex AI(ADC)）
│       │   ├── ollama_client.py   # ローカル開発（LLM_LOCAL_OLLAMA）
│       │   ├── retry.py           # 「呼び出し → パース → 違反時 1 回だけ再生成」の共通ループ
│       │   └── factory.py         # get_llm_client(provider) で分岐（ADR-0023: Anthropic + Ollama の 2 択）
│       └── resume_import/         # PDF 経歴書の構造化抽出（ADR-0024）
│           ├── text_extract.py    # PDF → テキスト（テキスト埋め込み PDF のみ）
│           ├── output_schema.py   # 取り込み用構造化出力スキーマ（機械制約の正本）
│           └── import_service.py  # LLM 1 コール → パース(リトライ1回)（DB 非依存）
└── tests/
    ├── test_agent_output_schema.py    # SCOPE_FIELDS drift・tool 定義・factory
    ├── test_llm_clients.py            # Anthropic / Ollama クライアント・to_portable_schema
    ├── test_resume_import_service.py  # ADR-0024: import_service（LLM モック）
    └── test_resume_import_api.py      # ADR-0024: PDF 取り込み API の統合テスト
```

## プロバイダ抽象（ADR-0023 で Haiku 一本化）

ADR-0013 のマルチプロバイダ（Anthropic / Gemini / OpenAI）は **ADR-0023 で撤去**し、
本番は Claude Haiku 固定・ローカル開発は Ollama の 2 択に縮退した。

- **本番プロバイダは Anthropic のみ**。`model_catalog` は `haiku` の 1 エントリ、
  `schemas/agent.py:AgentModelAlias` は `Literal["haiku"]`。モデル選択機構は撤去済み。
- **プロバイダ切替は `factory.get_llm_client(provider)` の 1 箇所**に集約する（この原則は維持。
  切替先が Anthropic + Ollama の 2 択に減っただけ）。`LLM_LOCAL_OLLAMA=1` の時だけ provider を
  無視してローカル Ollama に通す（dev 無料パス / ADR-0010）。
- **Anthropic は Vertex AI(ADC) 経由を維持**（ADR-0015 の PII ガバナンスを単一プロバイダでも継続 /
  ADR-0023）。`anthropic[vertex]` / `VERTEX_ANTHROPIC_LOCATION` / `GCP_PROJECT_ID` は残す。
  `ANTHROPIC_API_KEY` 直キー方式には戻さない（データ所在地を失うため）。
- **構造化出力**: Anthropic = tool use（`build_tool_definition`）で `maxLength` 等を
  そのまま解釈できるため元スキーマを使う。Ollama（`format` / llama.cpp GBNF）は数値制約で
  文法変換が壊れるため `to_portable_schema` で `maxLength` / `maxItems` を除去した移植スキーマを渡す。
  上限の実強制は従来どおり各機能のパース処理（`_parse_*`）が担う（二重防衛）。
- モデル・プロバイダを再導入する場合は ADR-0023 を `Superseded` にした上で新規 ADR を起票し、
  ADR-0013 の provider 抽象を git 履歴から再評価する（`model_catalog` と `AgentModelAlias` を
  両方更新する drift チェックの前提も復活させる）。

## 制約の責務分離（最重要）

制約を追加・修正する前に、置き場所を必ず以下の基準で判断する。

| 制約の種類 | 例 | 置き場所 |
|---|---|---|
| 機械検証可能 | 許可フィールド名、文字数上限、JSON 構造、配列件数上限、enum | 各機能の `output_schema.py`（スキーマ） + `_parse_*`（二重防衛） |
| 機械検証不能 | 文体、構成、捏造禁止、思考ステップ | `prompts/agent_{feature}.md`（プロンプト） |

**判断基準: コードでテストが書ける制約はプロンプトに書かない。**

### やってはいけないこと

- `agent_*.md` に「JSON のみ出力」「許可フィールドは〇〇」「文字数は〇〇字以内」を書く  
  → スキーマで保証済みのため書くと二重管理になる
- `output_schema.py` の `SCOPE_FIELDS` と異なる上限を `schemas/resume.py` の Pydantic フィールドに設定する  
  → `test_scope_limits_match_resume_schema` が drift を検出するが、そもそも揃えること
- プロンプトへの制約追記で問題を解決しようとする  
  → 機械検証可能なものはスキーマへ寄せる。精度問題はまずプロンプト（品質基準・few-shot）で対処する
  （ADR-0023 で Haiku 固定・上位モデルへの昇格パスは撤去済み。再導入は新規 ADR 起票が前提）

## 経歴書フィールドの文字数上限（正本: `output_schema.py` の `SCOPE_FIELDS`）

| フィールド | 文字数上限 |
|---|---|
| `career_summary` | 2000 |
| `self_pr` | 2000 |
| project の `description` | 4500 |
| project の `role` | 200 |
| experience の `business_description` | 200 |
| experience の `description` | 4500 |

上限値を変更する場合は `output_schema.py` の `SCOPE_FIELDS` を編集する。
`schemas/resume.py` の max_length と一致させること（`test_scope_limits_match_resume_schema` で検証済み）。
スコープ単位の構造はチャット（ADR-0027 で撤去）の名残。各機能の出力スキーマがここを参照する。

## プロンプト編集ルール

- `prompts/agent_{feature}.md` には品質基準・捏造禁止・思考ステップなど**機械検証不能な制約のみ**を書く
- **プロンプトは静的に保つ**: プレースホルダ（`{allowed_fields}` 等）で動的に埋め込まない。
  動的情報（抽出テキスト）は user メッセージ側に載せ、system プロンプトは
  モジュールロード時に完全静的にしてプロバイダのキャッシュを効かせる

## 検証の多段構造（変えてはいけない順序）

```
1. tool use スキーマ（API レベルで構造・必須キーをモデルに提示）
2. JSON パース + 機能ごとの検証（_parse_*）  → 失敗: AGENT_PARSE_ERROR（llm/retry.py でリトライ 1 回）
3. _parse_*: 文字数上限の実強制（切り詰めない。超過時の扱いは機能ごとの degrade 方針に従う）
```

超過した文字列を切り詰めて返すことは**禁止**（途中で切れた経歴書は品質として不可）。
出力上限で途切れた応答も同じ扱いにする。途切れた tool input は後半が欠けたまま検証を通るため、
`anthropic_client.py` が `stop_reason` を見て、中身を読む前にエラーにする。

## エラー契約（変えてはいけない）

| 事象 | HTTP | ErrorCode |
|---|---|---|
| LLM 呼び出し失敗 | 502 | `AGENT_LLM_ERROR` |
| LLM 応答のパース / スキーマ違反（リトライ後も失敗） | 502 | `AGENT_PARSE_ERROR` |
| LLM の出力が上限で途切れた（`LLMOutputTruncatedError`。再実行しても直らないためリトライしない） | 422 | `VALIDATION_ERROR` |
| レート制限超過（分単位） | 429 | — |
| 日次上限超過（`AGENT_DAILY_LIMIT`） | 429 | `AGENT_DAILY_LIMIT_EXCEEDED` |

リトライは **1 回のみ**。違反内容をフィードバックして再生成させる。3 回目は呼ばない。

## DB を更新しない原則

PDF 取り込み（`POST /agent/resume-import/pdf`）の抽出結果はフロントの state にのみ適用する。
ユーザーが保存した時点で既存の保存 API（`PUT /resumes` 系）を呼ぶ設計。
LLM の出力を直接 `resumes` に書き込まない。この原則を崩してはいけない。

`import_service.py` は DB に触れない（日次上限の記録は router が `rate_limit.py` 経由で行い、経歴書データには触れない）。

## テストの書き方

- LLM はモック（`_FakeLLM`）。DB はモックしない（実 SQLite セッション）
- `output_schema` の単体テスト: 上限、必須キー、tool 定義のラップ、`to_portable_schema` の制約除去
- drift 防止テスト: `SCOPE_FIELDS` と `schemas/resume.py` の max_length 一致を検証（`test_scope_limits_match_resume_schema`）
- リトライ契約のテスト: 逐次応答のフェイク LLM で「失敗→成功」「失敗→失敗」の両パスを検証
- 上限超過・必須欠落の扱い（破棄 / degrade / パース失敗）を機能ごとに必ず検証する
