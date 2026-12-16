# ADR-0027: GitHub 連携・Agent チャットの撤去と経歴書ビルダーへの縮小

## ステータス

Accepted

## 関連 ADR

- Supersedes: [ADR-0016](./0016-github-skill-inference.md)（GitHub 連携によるスキル推論基盤）、[ADR-0018](./0018-github-resume-draft-generation.md)（GitHub 連携データからの経歴書ドラフト生成）、[ADR-0020](./0020-async-resume-draft-generation.md)（ドラフト生成の非同期化と最小永続化）、[ADR-0025](./0025-resume-draft-form-injection.md)（ドラフトのフォーム流し込み）、[ADR-0026](./0026-resume-draft-project-scope.md)（ドラフトの project 明細化と候補選択制）、[ADR-0010](./0010-devforge-agent.md)（DevForge Agent のチャット機能）
- 継承: [ADR-0010](./0010-devforge-agent.md) の不変条件（DB 非更新原則・スキーマ / プロンプトの制約責務分離・LLM 失敗の明示的エラー契約）は、残存する唯一の LLM 機能である PDF 取り込み（[ADR-0024](./0024-pdf-resume-import.md)）に引き続き適用する
- 関連: [ADR-0024](./0024-pdf-resume-import.md)（**存続**。フォーム注入機構 #524 と Agent 日次レート制限（[ADR-0023](./0023-remove-billing-multiprovider.md)）を本 ADR の撤去対象から切り離して残す）、[ADR-0002](./0002-jwt-cookie-auth.md)（**存続**。GitHub OAuth はログイン手段としてのみ残す）、[ADR-0005](./0005-cloudrun-single-instance.md)（Cloud Tasks / Redis 撤去で外部依存が減り、single instance 前提がより単純になる）
- 手本: [ADR-0022](./0022-remove-blog-integration.md)（撤去 ADR の体裁・全量列挙の流儀）、[ADR-0008](./0008-remove-llm-to-rule-based-design.md)（env・ErrorCode・フロント定数・docs まで残さず消す流儀）

## コンテキスト

DevForge は「職務経歴書を入力してビルド（PDF / Markdown 出力）する」ツールとして始まり、その周りに GitHub 連携（スキル推論・経歴書ドラフト生成）と対話型 Agent チャットを積み上げてきた。プロダクトの方向性を見直した結果、**「経歴書を入力して出力する」シンプルなツールに絞る**と決めた。

- **中核価値は入力 → 出力**: ユーザの成果物は経歴書そのもので、GitHub 連携とチャットはその周辺機能にとどまる。ADR-0026 で「GitHub に無い職歴をプレースホルダで埋めていた」ことを認めて縮小した通り、GitHub データから経歴書を組み立てる導線は、生成物をそのまま経歴書に使えないという限界を抱えたままである。
- **周辺機能が基盤の大半を占める**: GitHub 連携は、非同期タスク基盤（Cloud Tasks・ワーカー・内部コールバック API）、進捗表示用の Redis（Upstash）、通知（テーブル + 通知ベル）、GitHub アクセストークンの暗号化保存（`FIELD_ENCRYPTION_KEY`）を必要とする。これらは**すべて GitHub 連携とドラフト生成のためだけに存在**し、経歴書の入力・出力は1つも使っていない（棚卸しで確認済み。下記「撤去対象」参照）。
- **保守コストが機能価値に見合わない**: テーブル 7 つ・router 3 系統・intelligence サービス群・LLM プロンプト 7 本・web ページ / コンポーネント / hook 一式・infra モジュール 1 つが、lint / test / codegen / mutation / 依存追従 / Secret 管理の対象としてコストを積み上げている。
- **Agent チャットも同じ構図**: チャットは経歴書フォームの補助（職務要約・自己 PR 提案）だが、GitHub 連携データを主要コンテキストにしており、連携撤去後は根拠データが痩せる。入力そのものを楽にする PDF 取り込み（ADR-0024）とは役割が違う。

一方で、次の 2 つは「入力 → 出力」に直接寄与するため**残す**。

- **GitHub ログイン（ADR-0002）**: 経歴書を DB に保存するためのアカウント手段。ログイン手段は GitHub OAuth のみで、スコープは `read:user`（リポジトリ権限なし）のため、連携機能を外してもログインとしてはそのまま成立する。
- **PDF 取り込み（ADR-0024）**: 手持ちの PDF 経歴書をフォームへ流し込み、空フォームからの離脱を防ぐ。入力の手間を直接減らす。

## 決定内容

GitHub 連携（スキル推論・経歴書ドラフト生成）、Agent チャット、およびそれらのためだけに存在する基盤（非同期タスク・通知・Redis 進捗・GitHub トークン暗号化保存）を撤去する。経歴書の入力・保存・PDF / Markdown 出力、GitHub ログイン、PDF 取り込みは残す。

撤去は ADR-0008 / 0022 の流儀に倣い、env・ErrorCode・メッセージ・フロント定数・docs・infra まで残さず消す。以下は実装 PR のチェックリストとして使える粒度の全量だが、**各実装 PR では着手時に `grep` で残存参照を洗い直す**（列挙漏れを前提にしない）。

### 残すもの（撤去しないことを明示）

- 経歴書: `routers/resumes.py`・`services/pdf/`・`services/markdown/`・`services/shared/`・`models/resume.py`・マスタデータ（`routers/master_data.py`・`m_qualification`・`m_technology_stack`）
- 経歴書の `github_url` 項目（ユーザが手入力するプロフィール URL。連携機能とは無関係）
- 認証: `routers/auth/`（GitHub OAuth `read:user` ログイン・JWT Cookie）、`users` テーブル（`github_id` 含む）、web の `LoginPage` / `GitHubCallbackPage` / `components/auth/`
- PDF 取り込み: `POST /api/agent/resume-import/pdf`、`services/agent/resume_import/`、`services/agent/llm/`、`services/agent/model_catalog.py`、`services/agent/rate_limit.py`・`repositories/agent_rate_limit.py`・`agent_daily_usage` テーブル・`AGENT_DAILY_LIMIT`、LLM 系 env（`GCP_PROJECT_ID` / `LLM_LOCAL_OLLAMA` / `VERTEX_ANTHROPIC_LOCATION` / `OLLAMA_*`）、`prompts/agent_resume_import.md`、web の `useResumeImport` / `utils/resumeImport.ts`
- フォーム注入機構（#524）: PDF 取り込みが使うため残す。ドラフト専用の分岐（`appendResumeDraftProjects` 等の追加マージ）だけを撤去する
- `INTERNAL_SECRET`: Cloud Tasks 専用ではなく、`/health` 以外の全リクエストを検証するミドルウェアのため残す
- 未ログイン時のお試し入力（`utils/careerDraft.ts` のローカル下書き）: 経歴書ドラフト生成とは別物のため残す

### 撤去対象（全量）

**DB テーブル（7 つ）と列** — Alembic の drop マイグレーションを新規追加して撤去する:

- `github_link_cache`、`resume_draft_cache`（`models/cache.py`）
- `github_skills`、`github_skill_evidence`、`github_skill_display_decisions`、`github_skill_proficiency`（`models/skill.py`）
- `notifications`（`models/notification.py`）
- `users.github_token` 列（リポジトリ API 用の暗号化アクセストークン。ログインには不要）

**backend コード**:

- GitHub 連携: `routers/github_link/`、`services/intelligence/`（`github/`・`skills/`・`github_collector.py`・`github_link_service.py`・`pipeline.py`・`response_mapper.py`）、`repositories/github_link.py`・`repositories/skill.py`、`schemas/github_link.py`・`schemas/github_skill.py`
- ドラフト生成: `services/agent/resume_draft/`、`repositories/resume_draft.py`、`routers/agent.py` の `/resume-draft/*` 5 エンドポイント、`prompts/agent_resume_draft.md`
- スキル表示提案: `services/agent/skill_display/`、`prompts/agent_skill_display.md`
- Agent チャット: `routers/agent.py` の `POST /chat`、`services/agent/chat_service.py`・`context_builder.py`・`output_schema.py`（チャット用）、`prompts/agent_base.md`・`agent_career_summary.md`・`agent_experience.md`・`agent_project.md`・`agent_self_pr.md`、`schemas/agent.py` のチャット / ドラフト用スキーマ
- 非同期タスク基盤: `services/tasks/`（`worker.py`・`dispatch_service.py`・`cloud_tasks.py`・`local.py`・`factory.py`・`handlers/`）、`routers/internal.py`（Cloud Tasks コールバック）
- 通知: `routers/notifications.py`、`repositories/notification.py`
- 進捗: `services/progress_service.py`、`core/redis_client.py`
- 暗号化: `core/encryption.py`（`github_token` の暗号化専用）、`routers/auth/github_auth.py` のトークン保存処理
- `require_github_user` 依存（連携系エンドポイント専用）
- `main.py` / `routers/__init__.py` の router 登録、`models/__init__.py` / `schemas/__init__.py` の export
- `messages.json` の `error.github_link`・`error.task`・`notification.*`・`success.github_link`、`error.agent` のうちチャット / ドラフト専用キー（PDF 取り込みとレート制限が使うキーは残す）
- `core/errors.py` の `GITHUB_RATE_LIMITED`・`GITHUB_USER_NOT_FOUND`（`AGENT_LLM_ERROR`・`AGENT_PARSE_ERROR`・`AGENT_DAILY_LIMIT_EXCEEDED` は PDF 取り込みが使うため残す）
- `pyproject.toml` の `[tool.mutmut] only_mutate` から撤去モジュール（`resume_draft/mapper.py`・`intelligence/skills/*`・`intelligence/github/*`・`tasks/worker.py`）を外す
- 上記に紐づくテスト一式

**環境変数**（`env_keys.py` のコメント手順に従い 4 箇所同期で撤去）:

- `TASK_RUNNER`、`CLOUD_TASKS_QUEUE`、`CLOUD_TASKS_LOCATION`、`CLOUD_TASKS_SERVICE_URL`、`CLOUD_TASKS_SERVICE_ACCOUNT`、`TASK_MAX_ATTEMPTS`
- `UPSTASH_REDIS_URL`、`UPSTASH_REDIS_TOKEN`
- `FIELD_ENCRYPTION_KEY`
- `GCP_PROJECT_ID` は**残す**（Cloud Tasks と共用しているが、PDF 取り込みの Vertex AI 呼び出しでも使う）

**web コード**:

- GitHub 連携: `pages/GitHubLinkPage.tsx`、`components/github-link/` 一式、`api/githubLink.ts`、`hooks/useGitHubSkills.ts`、`utils/skillDisplay.ts`、`routes.tsx` の `/github_link` ルート、`SidebarLayout.tsx` の連携導線
- ドラフト: `hooks/useResumeDraftCandidates.ts`・`useResumeDraftPdf.ts`、`utils/resumeDraftCandidates.ts`、`components/forms/ResumeDraftInjectDialog.tsx`、`CareerResumeForm.tsx` のドラフト受け取り処理（`location.state.resumeDraftPayload`）
- Agent チャット: `components/forms/AgentChatWidget.tsx`、`hooks/career/useAgentChat.ts`、`api/agent.ts` のチャット / ドラフト関数
- 非同期タスク・通知: `components/NotificationBell.tsx`、`hooks/useNotifications.ts`、`api/notifications.ts`、`hooks/useTaskPolling.ts`・`useAsyncTaskPage.ts`（撤去後に利用者が残らないことを確認のうえ）
- `api/paths.ts`・`api/types.ts` の該当パス / 型、`constants/messages.ts` の該当定数、`stryker.conf.json` の `mutate` から撤去ファイルを外す
- 上記に紐づくテスト・E2E

**codegen 生成物**:

- `web/src/api/generated.ts`（`make codegen-types` で再生成してコミット。codegen-drift 対策）

**infra**:

- `infra/modules/cloud_tasks/` と `devforge_stack` からの呼び出し、`service_account` の `cloud_tasks_enqueuer` IAM
- `cloud_run` モジュールの `TASK_RUNNER` / `CLOUD_TASKS_*` / `UPSTASH_*` env と変数、`field-encryption-key` Secret 参照
- `environments/shared` の `upstash_redis_*` 変数

**docs**:

- `docs/api.md` の「GitHub連携」「通知」「Agent（LLM チャット）」「経歴書ドラフト生成」「内部 API」節と、環境変数節の該当行
- `docs/data-model.md` の該当テーブル記述
- `.claude/rules/backend/agent.md` などの rules / CLAUDE.md で、撤去機能（チャット・ドラフト・非同期タスク）を前提にしている記述

### 実装の分割（PR 単位）

依存の向きに沿って、次の順で別 PR に分けて撤去する。各 PR で `make ci` と E2E を通す。

1. **Agent チャット撤去**: backend のチャット経路と web のチャット UI。他機能から独立しているため最初に外す
2. **GitHub 連携・ドラフト生成・非同期タスク基盤・通知・Redis 撤去**: 連携 / ドラフト / スキル表示の backend・web 一式と、それらのためだけに存在する基盤（タスク / ワーカー / 内部コールバック API・通知・Redis 進捗・トークン暗号化）をまとめて外す。GitHub 系 6 テーブルと `notifications` の drop、`users.github_token` 列の drop を 1 本のマイグレーションで行う
   - 当初は「連携・ドラフト」と「基盤・通知・Redis」を別 PR に分ける計画だったが、基盤の利用者が連携・ドラフトのみで、片方だけ外すと残る側が死んだコードになる（ワーカーにハンドラが無い・連携がタスク基盤を失う）ため 1 PR に統合した
   - アプリが参照しなくなった env のうち、infra（`cloud_run` モジュール）がまだ注入しているもの（`FIELD_ENCRYPTION_KEY` / `TASK_RUNNER` / `CLOUD_TASKS_*` / `UPSTASH_REDIS_*`）は、`lint-env-keys` の逆方向検査（cloud_run の env ⊆ `env_keys.py`）を通すため `env_keys.py` と `docker-compose.yml` に「撤去予定」として残し、3 で infra と同時に消す。アプリ専用の `TASK_MAX_ATTEMPTS` はこの PR で消す
3. **infra 撤去**: アプリ側が env と Cloud Tasks を参照しなくなった後（1・2 のデプロイ後）に、Cloud Tasks キュー・IAM・Secret・env を外し、2 で残した「撤去予定」env を `env_keys.py` / compose / docs から消す。順序を逆にすると、デプロイ済みアプリが存在しないキューへ enqueue して失敗するため、必ず最後に行う

## 代替案

- **GitHub 連携を休眠させて残す**（UI 導線だけ消す）: 再開は容易だが、非同期タスク・Redis・通知・暗号化鍵という「連携のためだけの基盤」が保守対象として残り続ける。ADR-0022 と同じ理由で、還流のない機能を温存する利点は薄いと判断し却下。
- **ドラフト生成だけ撤去し、スキル推論（ADR-0016）は残す**: スキル推論の出力先はドラフト生成とスキル表示提案で、経歴書の入力・出力には流れていない。単独で残しても還流のない島になるため却下。
- **ログインも撤去してアカウントレスにする**: さらに単純になるが、DB 保存の代わりにブラウザ保存や JSON 入出力が要り、PII をブラウザに置かない方針（ADR-0002 / 0003）とも衝突する。撤去範囲が最大になるため今回は見送る。
- **PDF 取り込みも撤去して LLM 依存をゼロにする**: Vertex AI・レート制限・`agent_daily_usage` まで外せるが、入力の手間を直接減らす唯一の機能を失う。「入力 → 出力」の価値に寄与するため残す。

## トレードオフ・既知のリスク

- **公開 API の破壊的変更**: `/api/github-link/*`・`/api/agent/chat`・`/api/agent/resume-draft/*`・`/api/notifications/*`・`/internal/tasks/*` を削除する。API は認証（GitHub OAuth + Cookie）必須の自サービス専用で、外部の公開クライアント・API キー発行の仕組みを持たないため、外部消費者はいないものとして撤去する。各実装 PR で web 側の参照残存 0 を `grep` で確認する。
- **データの消失**: GitHub 連携キャッシュ・スキル推論結果・表示判断・ドラフト・通知が消える。いずれも GitHub から再取得・再生成できる派生データで、経歴書本体（`resumes` 系テーブル）には影響しない。
- **GitHub トークンの破棄**: `users.github_token` を drop するため、再導入時はユーザに再ログイン（再認可）を求めることになる。ログイン自体は `read:user` のままなので影響しない。
- **再導入コスト**: 再導入する場合は、テーブル・パイプライン・タスク基盤・infra をゼロから組み直す必要がある（ただし git 履歴と ADR-0016 / 0018 / 0020 / 0025 / 0026 から設計を復元できる）。
- **infra 撤去の順序依存**: infra を先に外すと稼働中のアプリが壊れる（上記「実装の分割」3）。

## 将来の移行条件

- GitHub 連携を再開する場合は、本 ADR を `Superseded` とした上で新規 ADR を起票し、「生成物がそのまま経歴書として使えるか」（ADR-0026 で露呈した限界）を設計の前提に組み込む。
- 対話型 Agent を再導入する場合は、ADR-0010 の不変条件を踏まえた新規 ADR を起票する。PDF 取り込みが LLM 基盤（`services/agent/llm/`・レート制限）を維持しているため、それを再利用できる。
- PDF 取り込みの利用が見込めないと判断した場合は、LLM 依存の全撤去（ADR-0008 相当）を別 ADR で検討する。

## 設計原則との関係

- **P6（可逆性を設計する）**: 撤去は git 履歴と本 ADR（全量列挙）から復元できる可逆操作として行う。infra の撤去を最後にし、各段階で稼働状態を保つ。
- **P1（コスト最適化を第一制約にする）**: Cloud Tasks・Upstash Redis・Secret・保守対象のコードを減らし、個人開発規模（ADR-0005）に見合う最小構成へ戻す。
- **P5（デフォルトは決定論、LLM は対話型に限定する）**: 残る LLM 利用を PDF 取り込みの 1 箇所に絞り、それ以外は決定論的な入力 → 出力に戻す。

## 関連リンク

- [ADR-0022: ブログ連携機能の撤去](0022-remove-blog-integration.md)（撤去 ADR の手本）
- [ADR-0024: 手持ち PDF 経歴書のフォーム流し込み](0024-pdf-resume-import.md)（存続する LLM 機能）
- [ADR-0026: 経歴書ドラフトのプロジェクト明細化と候補選択制への縮小](0026-resume-draft-project-scope.md)（GitHub 起点の生成の限界を認めた直前の判断）
