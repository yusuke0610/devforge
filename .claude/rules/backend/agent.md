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

**Agent チャット（`POST /api/agent/chat`）は ADR-0027 で撤去した。** 現在 LLM を使う機能は
PDF 取り込み（`resume_import` / ADR-0024）と、GitHub 連携由来のドラフト生成（`resume_draft`）・
スキル表示名提案（`skill_display`）。後 2 者は ADR-0027 の撤去計画で GitHub 連携と一緒に撤去予定。
以下の不変条件（制約の責務分離・リトライ 1 回・エラー契約・DB 非更新）はチャット由来だが、
残る全機能が継承している。

## ファイル構成

```
backend/
├── app/
│   ├── prompts/
│   │   ├── agent_resume_import.md # PDF 取り込み（品質基準・捏造禁止）
│   │   ├── agent_resume_draft.md  # ドラフト生成
│   │   └── agent_skill_display.md # スキル表示名提案
│   ├── schemas/
│   │   └── agent.py               # リクエスト/レスポンス Pydantic スキーマ
│   └── services/agent/
│       ├── output_schema.py       # 共通部品: tool 定義・Ollama 向け変換・文字数上限（SCOPE_FIELDS）
│       ├── _utils.py              # 各機能の _parse_* 共通ヘルパ
│       ├── rate_limit.py          # ユーザ単位の日次上限（AGENT_DAILY_LIMIT）
│       ├── llm/
│       │   ├── base.py            # LLMClient 抽象・LLMError・AgentResponseParseError
│       │   ├── anthropic_client.py # Claude Haiku（本番 / Vertex AI(ADC)）
│       │   ├── ollama_client.py   # ローカル開発（LLM_LOCAL_OLLAMA）
│       │   ├── retry.py           # 「呼び出し → パース → 違反時 1 回だけ再生成」の共通ループ
│       │   └── factory.py         # get_llm_client(provider) で分岐（ADR-0023: Anthropic + Ollama の 2 択）
│       ├── resume_import/         # PDF 経歴書の構造化抽出（ADR-0024）
│       │   ├── text_extract.py    # PDF → テキスト（テキスト埋め込み PDF のみ）
│       │   ├── output_schema.py   # 取り込み用構造化出力スキーマ（機械制約の正本）
│       │   └── import_service.py  # LLM 1 コール → パース(リトライ1回)（DB 非依存）
│       ├── skill_display/         # スキル表示名の畳み込み提案（ADR-0016 D11）
│       └── resume_draft/          # プロジェクト明細ドラフト生成（ADR-0018・0020・0026。下記「resume_draft」節）
│           ├── context.py         # DB 読み取り専用（連携キャッシュ + スキル証跡 → DraftSource）
│           ├── mapper.py          # ルールベース純関数（順位付け・候補提示・採用解決・骨格構築）
│           ├── output_schema.py   # ドラフト用構造化出力スキーマ（機械制約の正本）
│           ├── draft_service.py   # LLM 1 コール → パース(リトライ1回) → 骨格へマージ（DB 非依存）
│           └── run_task.py        # 非同期タスク本体（ADR-0020: LLM→PDF検証→課金→結果保存。DB 書き込みはここ）
└── tests/
    ├── test_agent_output_schema.py    # SCOPE_FIELDS drift・tool 定義・factory
    ├── test_llm_clients.py            # Anthropic / Ollama クライアント・to_portable_schema
    ├── test_resume_import_service.py  # ADR-0024: import_service（LLM モック）
    ├── test_resume_import_api.py      # ADR-0024: PDF 取り込み API の統合テスト
    ├── test_resume_draft_mapper.py    # ADR-0018・0026: 選定・候補提示・骨格マッピングの単体テスト
    ├── test_resume_draft_service.py   # ADR-0018: draft_service（LLM モック）
    ├── test_resume_draft_api.py       # ADR-0020: enqueue/status/download の統合テスト
    └── test_worker/test_resume_draft.py  # ADR-0020: run_resume_draft_task（課金順序の不変条件）
```

## resume_draft（経歴書ドラフト生成 / ADR-0018・0020・0026）

GitHub 連携データから**プロジェクト明細のドラフト**を組み立てる機能。**ADR-0020 で
非同期タスク化**した（連携とは別の「ドラフト生成」ボタンで明示実行）。
**本ファイルの不変条件（制約の責務分離・リトライ 1 回・エラー契約・LLMError/usage の課金漏れ防止）を
全て継承する**。

**ADR-0026 で生成範囲を縮小した。以下の 3 点を崩さないこと:**

- **出力単位は project（experience ではない）**: `build_skeleton` が返すのはプロジェクト明細の
  リスト。会社・事業内容・在籍期間・顧客は GitHub に存在しないため生成しない。
  `career_summary` / `self_pr` は projects から独立した**候補**として返す。
- **プレースホルダを生成しない**: 「個人開発」等の固定値生成は撤去済み。`role` / `phases` /
  `team` は空で返し、人間が埋める。**再導入しないこと**（`test_build_skeleton_generates_no_placeholder_values`
  が定数の再出現も含めて検知する）。PDF レンダリング時だけ `build_pdf_payload` が空の
  experience / client で包む（会社名・顧客名も空のまま）。
- **選定は「候補提示 + 人間の採用」**: `rank_repos` は候補を落とさず順位付けだけを行い、
  `evaluate_default_selection` はデフォルト選択状態と理由コードだけを返す。採否は
  `GET /resume-draft/candidates` → ユーザー選択 → `repo_full_names` 指定で決まる。
  **機械が閾値で候補を除外してはいけない**（価値判断を代行して本命を落とさないため）。
- **LLM は採用分のみ実行**: `run_resume_draft(model, source, repo_full_names=...)` が
  `select_requested_repos` で採用分だけに絞り、出力スキーマの enum もそれで縛る。
  コストが選択数に比例する（P1）。
- **構造はルールベース、自然文だけ LLM**: repo→プロジェクト骨格・技術スタック・期間は
  `mapper.py`（純関数）が決定論で写す。LLM が生成するのは career_summary / self_pr /
  各プロジェクト description のみ。選定スコアの式・重み・閾値・topics 語彙の**正本は
  `mapper.py` の定数**（ADR に数値を複製しない）。`mapper.py` は mutmut の
  `only_mutate` 対象なので、変更時は TDD 必須（`.claude/rules/common/tdd.md`）。
- **出力スキーマは動的**: `repo_full_name` を選定リポジトリの enum で縛る（捏造リポの構造排除）。
  PDF 取り込みの「プロンプトは静的・スキーマも静的」と異なりリクエストごとに構築するが、
  プロンプト md（`agent_resume_draft.md`）自体は静的を維持する（動的情報は user メッセージへ）。
- **非同期タスク + 最小永続化（ADR-0020）**: `TaskType.RESUME_DRAFT` の独立タスク。生成 payload
  だけを連携ドメインの `resume_draft_cache`（1 ユーザー 1 件・最新上書き）に保存し、
  `GET /api/agent/resume-draft/pdf` で再レンダリングする。**`resumes` テーブルへは書かない**
  （確定した Resume と混同させない）。DB 書き込み（課金・結果保存・状態遷移）は `run_task.py` と
  repository に閉じ込め、`draft_service.py` / `mapper.py` / `context.py`（SELECT のみ）の DB 非依存は維持。
- **課金はタスク側（ADR-0020）**: 残高の事前チェック（402）だけ enqueue で行い、実課金は
  `run_task.py` が確定する。**PDF レンダリング成功後にのみ課金**（失敗＝課金なし）、LLM/パース失敗時は
  消費済みトークンを必ず課金、課金記録の失敗は `NonRetryableError` で dead_letter 化（LLM 再実行=再課金を防ぐ）。
- **二重課金を防ぐ原子性・冪等性（ADR-0020）**: 本課金と結果保存（`completed` + `result`）は
  **同一セッションの単一トランザクション**で確定する（`record_chat_usage` の commit が staged な
  cache 変更も一括 flush する）。「課金済みだが結果未保存」の窓を作らないことで、その状態からの
  リトライ・再配信による再課金を構造的に防ぐ。加えてフェーズA に**冪等ガード**を置き、既に
  `completed` かつ `result` があるタスク再配信（原子 commit 後・ack 前のクラッシュ）は再実行しない。
  手動再実行は router が status を `pending` へ戻すためガードに掛からず、意図どおり再生成する。
- **degrade 方針**: 個別プロジェクトの説明文が欠落・上限超過した場合のみ repo description の
  定型文へフォールバック（切り詰めはしない）。career_summary / self_pr の欠落はパース失敗扱い。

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
  動的情報（抽出テキスト・連携データ）は user メッセージ側に載せ、system プロンプトは
  モジュールロード時に完全静的にしてプロバイダのキャッシュを効かせる

## 検証の多段構造（変えてはいけない順序）

```
1. tool use スキーマ（API レベルで構造・必須キーをモデルに提示）
2. JSON パース + 機能ごとの検証（_parse_*）  → 失敗: AGENT_PARSE_ERROR（llm/retry.py でリトライ 1 回）
3. _parse_*: 文字数上限の実強制（切り詰めない。超過時の扱いは機能ごとの degrade 方針に従う）
```

超過した文字列を切り詰めて返すことは**禁止**（途中で切れた経歴書は品質として不可）。

## エラー契約（変えてはいけない）

| 事象 | HTTP | ErrorCode |
|---|---|---|
| LLM 呼び出し失敗 | 502 | `AGENT_LLM_ERROR` |
| LLM 応答のパース / スキーマ違反（リトライ後も失敗） | 502 | `AGENT_PARSE_ERROR` |
| レート制限超過（分単位） | 429 | — |
| 日次上限超過（`AGENT_DAILY_LIMIT`） | 429 | `AGENT_DAILY_LIMIT_EXCEEDED` |

リトライは **1 回のみ**。違反内容をフィードバックして再生成させる。3 回目は呼ばない。

## DB を更新しない原則

PDF 取り込み（`POST /agent/resume-import/pdf`）の抽出結果はフロントの state にのみ適用する。
ユーザーが保存した時点で既存の保存 API（`PUT /resumes` 系）を呼ぶ設計。
LLM の出力を直接 `resumes` に書き込まない。この原則を崩してはいけない
（ドラフト生成の結果保存は `resume_draft_cache` に閉じる / ADR-0020）。

`import_service.py` / `draft_service.py` / `skill_display/proposer.py` は DB に触れない。

## テストの書き方

- LLM はモック（`_FakeLLM`）。DB はモックしない（実 SQLite セッション）
- `output_schema` の単体テスト: 上限、必須キー、tool 定義のラップ、`to_portable_schema` の制約除去
- drift 防止テスト: `SCOPE_FIELDS` と `schemas/resume.py` の max_length 一致を検証（`test_scope_limits_match_resume_schema`）
- リトライ契約のテスト: 逐次応答のフェイク LLM で「失敗→成功」「失敗→失敗」の両パスを検証
- 上限超過・必須欠落の扱い（破棄 / degrade / パース失敗）を機能ごとに必ず検証する
