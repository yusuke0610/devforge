# ADR-0029: PDF の AI 自動入力の撤去と LLM 依存の全廃

## ステータス

Accepted

## 関連 ADR

- Supersedes: [ADR-0024](./0024-pdf-resume-import.md)（手持ち PDF 経歴書のフォーム流し込み）、[ADR-0023](./0023-remove-billing-multiprovider.md)（Haiku 無料一本化・ユーザー単位の日次上限。残っていた利用箇所が ADR-0024 だけだったため、あわせて役目を終える）
- 関連: [ADR-0027](./0027-simplify-to-resume-builder.md)（「将来の移行条件」に書いた LLM 依存の全撤去を実行する）、[ADR-0010](./0010-devforge-agent.md)（LLM 機能の不変条件。再導入するときの出発点として参照する）、[ADR-0015](./0015-vertex-ai-for-gemini-anthropic.md)（Vertex AI 経由の認証。ADR-0023 が継承していた）
- 手本: [ADR-0008](./0008-remove-llm-to-rule-based-design.md) / [ADR-0022](./0022-remove-blog-integration.md)（env・ErrorCode・メッセージ・docs・infra まで残さず消す流儀）

## コンテキスト

ADR-0027 で GitHub 連携と Agent チャットを撤去し、LLM を使う機能は「PDF から自動入力」（ADR-0024）の 1 つだけになった。リファクタリングの棚卸しでこの機能を見直した結果、続ける負担に対して得られるものが小さいと判断した。

- **1 機能のための基盤が大きい**: LLM クライアントの抽象、Vertex AI の権限と環境変数、日次上限のテーブル、Ollama によるローカル実行の手順、専用のエラーコードとメッセージ、環境ごとのモデル利用申請が、すべてこの 1 機能のためだけに存在する。この機能のために入れていたパッケージを外すと、推移的依存を含めて 12 個減る。
- **使える場面が限られる**: 表示されるのは経歴書が未保存でフォームが空のときだけで、実質 1 人 1 回しか使わない。抽出できるのは氏名・職務要約・自己 PR・職歴の概要までで、経歴書の中心になるプロジェクト明細は手入力になる。棚卸しでは、長い PDF で AI の応答が上限に達して必ず失敗する問題も見つかった。
- **PII を外部の LLM に送る唯一の経路**: 職務経歴書の全文を Vertex AI に送っていた。学習利用の除外と所在地の管理（ADR-0015）で許容していた例外で、無くせるなら無いほうがよい。
- **代わりの手段がある**: 手持ちの PDF / Markdown を画面の右側に表示し、選んだ文字を入力欄へ流し込む「原本ビュー」がある。ブラウザ内で完結し、AI もサーバーも使わない。

なお、本番での利用回数（`agent_daily_usage`）は、この判断の材料にしていない。

## 決定内容

PDF の AI 自動入力を撤去し、アプリから LLM の利用を無くす。着手時に `grep` で参照を洗い直し、次を 1 つの PR で消す。

### 撤去するもの

- **backend**: `POST /api/agent/resume-import/pdf`、`services/agent/`、`prompts/`、`schemas/agent.py`、`routers/_shared.py`（日次上限の検査だけを持っていた）、`models/agent_usage.py`・`repositories/agent_rate_limit.py`、ErrorCode の `AGENT_*` 3 つ、`messages.json` の `error.agent`
- **DB**: `agent_daily_usage` テーブル（`0053_drop_agent_daily_usage`）
- **環境変数**: `GCP_PROJECT_ID`（Vertex AI だけが使っていた）、`VERTEX_ANTHROPIC_LOCATION`、`LLM_LOCAL_OLLAMA`、`OLLAMA_BASE_URL`・`OLLAMA_MODEL`・`OLLAMA_TIMEOUT_SECONDS`、`AGENT_DAILY_LIMIT`
- **依存**: `anthropic[vertex]`、`python-multipart`（ファイルのアップロードがこの機能だけだった）、`urllib3`・`pyasn1`（`anthropic[vertex]` 経由の脆弱性対策の固定）
- **web**: 自動入力パネルと確認ダイアログ、`useResumeImport`、`utils/resumeImport.ts`、`api/agent.ts`、関連する文言・エラーコード、このパネルだけが使っていた `InlineSpinner` と `api/client.ts` のアップロード用の分岐
- **infra**: Cloud Run サービスアカウントの `roles/aiplatform.user`、上記の環境変数の注入
- **docs / rules**: Ollama・Vertex AI の手順、`.claude/rules/backend/agent.md`

### 残すもの

- 原本ビュー（`ResumeSourceTracePanel`・`useResumeImportAssist`・`utils/pdfjs.ts`）。名前に `ResumeImport` を含むが AI とは無関係
- `pypdf`: 生成した PDF の中身を検証するセキュリティテストが使う。アプリ本体からは使わない
- 技術スタックの分類「AIエージェント」（`ai_agent`）: 利用者が経歴書に書く技術の分類で、この機能とは無関係
- トーストの構造化エラー表示（`useAppErrorToast`）: ADR-0009 の共通基盤の一部

### 反映の順序と手作業

- アプリと infra のどちらを先に反映しても、影響は撤去する機能だけにとどまる。ADR-0027 のときのような順序の制約は無い
- `tofu apply` のあと、各 GCP プロジェクトで Vertex AI の API が有効のままなら、ほかで使っていないことを確認して手動で無効にする（`gcloud services disable aiplatform.googleapis.com`。API の有効化は OpenTofu で管理していない）

## 代替案

- **不具合だけ直して続ける**: 長い PDF で失敗する問題などは直せるが、1 機能のための基盤と PII の外部送信は残る。利用場面が限られるため見合わないと判断した。
- **AI を使わず、規則だけで PDF から項目を抜き出す**: 職務経歴書の書式は人によって違い、実用になる精度を規則だけで出すのは難しい。原本ビューで利用者が選ぶほうが確実。
- **画面の入口だけ隠す**: 依存・権限・テーブル・環境変数が保守対象として残り続けるため却下（ADR-0022 / 0027 と同じ理由）。

## トレードオフ・既知のリスク

- **初回入力の手間が増える**: 手持ちの PDF から氏名・職務要約・自己 PR・職歴の概要を一括で埋める手段が無くなる。原本ビューからの流し込みか、手入力になる。
- **公開 API の破壊的変更**: `POST /api/agent/resume-import/pdf` を削除する。自サービス専用の API で、web 側の呼び出しも同じ PR で消す。
- **利用回数の記録が消える**: `agent_daily_usage` の内容は戻せない。経歴書のデータには影響しない。
- **再導入の手間**: 再導入するときは、クライアント・権限・上限管理を組み直す必要がある（git 履歴と ADR-0010 / 0015 / 0023 / 0024 から設計を復元できる）。

## 将来の移行条件

LLM を使う機能を再び入れる場合は、新規 ADR を起票し、次を設計の前提に組み込む。

- ADR-0010 の不変条件: LLM の失敗を明示的なエラーで返す、機械で検証できる制約はスキーマに置く、LLM の出力を利用者の確認なしに保存しない
- 入力の長さに応じた応答上限の設計（今回見つかった、長い PDF で必ず失敗する問題を繰り返さない）
- PII を送る先の所在地と、学習利用の除外（ADR-0015）

## 設計原則との関係

- **P1（コスト最適化を第一制約にする）**: 実質 1 人 1 回の機能のために、LLM の従量課金・権限・依存・手順を抱えない。
- **P2（PII を信頼境界の外に出さない）**: 職務経歴書を外部の LLM に送る唯一の経路を無くす。
- **P5（デフォルトは決定論、LLM は対話型に限定する）**: 残っていた LLM 利用が無くなり、経歴書の入力から出力までがすべて決定論になる。
- **P6（可逆性を設計する）**: ADR-0027 に書いた撤去の条件に沿って実行し、再導入の前提も残す。

## 関連リンク

- [ADR-0027: GitHub 連携・Agent チャットの撤去と経歴書ビルダーへの縮小](./0027-simplify-to-resume-builder.md)（1 つ前の縮小判断）
- [ADR-0024: 手持ち PDF 経歴書のフォーム流し込み](./0024-pdf-resume-import.md)（撤去する機能の設計）
