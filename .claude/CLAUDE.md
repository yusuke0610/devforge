# DevForge - AI エージェント向けガイド

毎回読み込まれるファイルなので、領域をまたいで常に必要なことだけを書く。領域ごとの規約は `.claude/rules/` にあり、対象のファイルを触ると読み込まれる。

## コマンドの実行

**開発ツールはすべて Nix devshell 経由で動かす。** ホストに Python / Node / ruff / tofu は無い前提で、生シェルで `python -m pytest` などを叩くと環境が見つからないか、WeasyPrint の import が落ちる。

`make` ターゲットは devshell でラップ済みなので、まずこれを使う（一覧は `make help`、詳細は `docs/development.md`）。

| 用途 | コマンド |
|---|---|
| CI 相当を一括 | `make ci`（= lint + test + build-web） |
| 領域ごとの lint / test | `make lint-backend` / `make test-backend` / `make lint-web` / `make test-web` |
| lint の自動修正 | `make lint-fix` |
| マイグレーション | `make migrate` / `make migrate-create MSG="..."` |
| infra | `make lint-infra` / `make infra-validate` |
| E2E | `nix develop --command bash -c "cd web && npm run test:e2e"` |

`make` に無い操作は `nix develop --command bash -c "cd backend && python -m pytest tests/test_endpoints.py -q"` の形で包む。

sandbox が有効だと `~/.cache/nix/fetcher-locks/*.lock: Operation not permitted` で落ちることがある。その場合は sandbox を無効にして再実行してよい。

ミューテーションテスト（`make mutation-*`）は長時間かかる週次の検査で、通常の作業では回さない。

## 規約（共通）

- コメント・docstring・JSDoc・ユーザーに返すメッセージは**日本語**で書く
- 例外を握りつぶさない。抑制するときも `logger.warning` などでログを残す
- 過剰な抽象化を避ける（PEP8 を守るな、PEP8 を理解した上で抽象化しろ）
- web のエラー・通知メッセージは ts/tsx に直書きしない（正本: `.claude/rules/web/messages.md`）
- 環境変数は `backend/app/core/env_keys.py` の定数で参照する。追加するときは同ファイルのコメントにある 4 箇所を同期する
- テストで DB をモックしない
- 職務経歴書は `Resume` / `resumes` テーブルと呼ぶ

## TDD

決定論的ロジック層（`backend/pyproject.toml` の `[tool.mutmut] only_mutate` / `web/stryker.conf.json` の `mutate`）を変えるときは、テストを先に書く。手順は `.claude/rules/common/tdd.md`、テスト差分の有無は `make lint-tdd` が検証する。

## 生成物の更新（必須）

正本を変えたら、生成物も再生成して同じ PR に含める。

| 変えたもの | コマンド | コミットする生成物 | CI での検知 |
|---|---|---|---|
| OpenAPI に出るもの（`app/schemas/`、router の引数・戻り値、**endpoint / schema の docstring**） | `make codegen-types` | `web/src/api/generated.ts` | `codegen-drift` |
| `backend/pyproject.toml` の依存 | `nix develop --command bash -c "cd backend && uv lock"` | `backend/uv.lock` | `test-backend` |
| 直接依存の追加・削除・更新（backend / web） | `make licenses` | `THIRD_PARTY_LICENSES.md` | **なし。必ず手で回す** |

## 完了の条件

- `make ci` が通っている
- ルート・認証・ナビゲーション・レイアウト、または UI に影響する API を変えたときは、E2E も通っている
- `/RV` で差分をレビューし、High / Medium の指摘が残っていない

## ブランチ

- `main` にいるなら、コードに触れる前に `git fetch origin main` し、`origin/main` 起点で切る（`feat/` `fix/` `docs/` `refactor/` などを付けた英語の kebab-case）
- feature ブランチに別作業らしい差分があるときは、勝手に切り直さず相談する

## コミット / PR の合言葉

各段で必ず止まる。diff 全文は会話に出さない。「PR まで」のように言われたら、コミットメッセージの承認だけ挟んで続けてよい。
`/issue-to-pr` の間は、合言葉ごとの停止とコミット文の承認を省く。

| 合言葉 | やること |
|---|---|
| **stage** | 完了の条件を満たして `git add` し、要約と「判断が必要な事案」を示す |
| **commit** | メッセージ案（日本語）を示し、**承認を得てから** commit する |
| **pr** | 最新の `origin/main` との差分を確かめて push し、日本語で PR を作る（base = `main`） |

PR 作成後は CI と指摘を確認し、green になるまで直す。設計・契約・挙動の変更や、差分の範囲を超える指摘は、対応案を示して承認を待つ。

**判断が必要な事案**: 破壊的変更（削除・挙動・契約） / 複数案から選んだ設計 / 依頼範囲外の変更 / 落ちた・飛ばした検証 / 依存や環境変数の追加 / 大量の自動生成差分 / 未完の作業 / RV で直さなかった指摘

## ADR

技術選定やアーキテクチャの判断をするときは、索引（`docs/adr/README.md`）から関連する ADR を確認し、矛盾しないようにする。新しい判断は、`CONTRIBUTING.md` に従って実装前に ADR を書き、索引も同じ PR で更新する（`make lint-adr-index` が検証する）。
