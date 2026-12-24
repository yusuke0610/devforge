# レビュー観点（共通）

差分レビューで当てる観点の**正本**。`.claude/skills/RV/SKILL.md`（実装後レビューループ）がこのファイルを読んで差分に当てる。
PR 後の CodeRabbit 指摘対応・手動レビュー・`/code-review` の結果を読むときも同じ観点で判断する。

**このファイルは育てるもの。** RV や PR レビューで新しい種類の指摘が出たら、直したコードだけで終わらせず、**該当カテゴリに 1 行追記する**（同じ手戻りを次回は観点として先に当てるため）。追記のルールは末尾の「観点の追記」を参照。

## 重大度

| 重大度 | 定義 | 扱い |
|---|---|---|
| **High** | バグ・契約違反・SSoT 破綻・CI が落ちる。マージ前に必須 | 自動修正する |
| **Medium** | 直すべきだが即座に壊れはしない（ルール違反・テスト不足・可読性の実害） | 自動修正する |
| **Low** | 好みの範囲・将来の改善余地 | 記録のみ。直さない |

**重大度によらず自動修正しないもの**（レポートに記録してユーザー判断を仰ぐ）:

- **設計判断を伴う指摘**: 実装方針が複数あって選択が要る / API・型契約の変更 / 挙動変更
- **差分範囲を逸脱する指摘**: 直すのに今回の依頼範囲外を触る必要がある

## 観点

差分の行と、その行が依存・被依存する範囲だけを見る。差分に出てこないファイルの粗探しはしない（リポジトリ全体の棚卸しは `*_refacter` 系 skill の担当）。

### 正しさ

- 境界値（0 / 空配列 / 最大値 / off-by-one）
- `None` / `undefined` / 空文字の扱い、Optional の unwrap
- 例外パス: 失敗時に何が起きるか、リソースが解放されるか
- 非同期の競合: await 漏れ、順序依存、並行更新
- 画面に出ていない欄・送信しない欄を検証していないか（「取引先なし」で隠れた案件名の文字数超過が、直す欄が見えないまま保存を止めていた実例。文字数上限の RV で検出）
- 変更した条件分岐の反転・取りこぼし
- 認証 Cookie の無い要求にも、Cookie の削除・発行を返していないか（`SameSite` は Cookie の送信を止めるだけで、応答の `Set-Cookie` は画面遷移なら有効になる。別サイトからログアウトさせられた実例。PR #724 のブラウザー検証で発覚）
- 「空の行は送らない」などの除外判定が、一部の項目しか見ずに入力を黙って捨てていないか（会社名が空のまま案件だけ入力して保存すると、成功と表示されて案件が消えた実例。WEB レポートの再検証で発覚）
- 外部サービスの設定ファイルや配置（Cloudflare Pages の `_redirects` / `functions/` など）を、そのサービスの再現環境で動かして確かめたか（無効なルールは警告だけで無視され、API へ転送されない状態に気づけなかった実例）
- 受け取ったパスを `new URL(path, base)` で転送先に組み立てていないか（`//` で始まるパスが別のホストになる）
- URL のパラメータなど外から渡せる文字列を、そのまま画面に出していないか。決まった値だけを受け取り、文言に変える（`/login?github_error=` の値が内部名のまま表示され、任意の文章も表示できた実例。WEB レポートの再検証で発覚）
- 日時文字列を日付へ切り詰めて期間・閾値判定に使っていないか（時刻成分が落ちて閾値直下が通る。PR #581 で CodeRabbit が検出）
- DB ドライバの例外型で分岐する処理（`except IntegrityError` 等）を、本番と同じドライバで確かめたか（libsql は制約違反を `ValueError` で上げるため、標準 SQLite のテストは通るのに本番でだけ素通りしていた実例。日付形式統一の RV で発覚）
- 自作の lint / パーサが対象言語の**全コメント形式**（行末 `#` / `//`、ブロック `/* */`）と文字列リテラル・複数行文字列（heredoc `<<` / `<<-`）を考慮しているか（`sensitive = true # 説明` を値ごと読んで誤検知する、コメント内の brace で深さ計算が壊れる、heredoc 本文の `key = value` を宣言として拾う。PR #615 で CodeRabbit が検出）
- パス・識別子を grep で突合する自作 lint が固定文字列検索（`grep -F`）になっているか（`variables.tf` の `.` が任意一文字に一致し、`variablesXtf` のような誤エントリでも通過する。PR #615 で CodeRabbit が検出）
- 「正本 A と複製 B の一致」を検証する lint が、比較対象から実際に drift する属性を落としていないか（`description` を比較していなければ文言の分裂は検知できない。PR #615 で CodeRabbit が検出）
- 監視アラートの集計方法（aligner / reducer）が、しきい値の単位と合っているか。`tofu validate` では検知できないため、変えたら発火試験をする（ログの件数を数えるつもりで `ALIGN_COUNT` = データ点の数を使い、しきい値に届かないアラートになっていた実例。リファクタレビューで発覚）
- 死活監視が利用者と同じ経路を通り、間違った応答を失敗と判定できるか（Cloud Run だけを監視していて、Pages からの転送や秘密値の不一致に気づけなかった実例。転送が無いと画面の HTML が 200 で返る。リファクタ再検証で発覚）
- 集合 A→B を検証する lint に逆方向 B→A があるか（shared 起点の symlink 検査は環境側だけに増えた野良ファイルを拾えない。PR #615 で CodeRabbit が検出）
- docs の疎通確認コマンドが失敗を検知できる形か（`curl -s` は HTTP 4xx/5xx でも成功終了する。`curl -fsS` を使う。PR #604 で CodeRabbit が検出）
- docs の手順に実行時決定の値（IP / サブネット / 動的ポート）を決め打ちで書いていないか（compose が `networks` / `ipam` を宣言しなければ Docker がサブネットを動的割り当てするため `172.17.0.0/16` 前提は成立しない。実値を取得する手順を書く。PR #604 で CodeRabbit が検出）
- PATH 上の既存コマンドを同名ラッパーで包むとき、ラッパーが起動するツールがその同名コマンドを呼び返さないか（`docker` ラッパー → `colima start` → `docker context` → ラッパーが自分のロックを待って固まった実例。ADR-0028）
- データ移行手順が、読み出しの失敗や途中切れを検知する前に書き込み先を消していないか（`読み出し | 消去して書き込み` の 1 本パイプや、失敗を隠す `tar -tf ... | head` での確認は不可。全体を検証してから消す。ADR-0028 の RV と PR #668 の CodeRabbit で発覚）
- DB ダンプなど PII を含む一時ファイルを、共有の固定パス（`/tmp/xxx`）や既定の権限で作っていないか。本人専用の一時ディレクトリに置き、終了時に消しているか（PR #668 で CodeRabbit が検出）
- OS ごとに違う処理を、コマンドの有無（`command -v`）で分岐していないか（Linux に `colima` が入っていると macOS 用の処理に入る。`uname -s` で判定する。PR #668 で CodeRabbit が検出）
- 利用者の入力を含む HTML をサーバー側で描画するとき（WeasyPrint 等）、取得先を制限する `url_fetcher` を渡しているか。既定では `file://` や内部 HTTP も取得する（職務経歴書 PDF の生成で発覚）

### 契約

- API / 型 / スキーマの後方互換（レスポンスのフィールド削除・必須化・型変更）
- 層境界（`.claude/rules/backend/layers.md`）: router がドメイン判断や永続化を持っていないか、ORM model に表示ロジックが漏れていないか
- タスクハンドラが黙って `return` していないか（`.claude/rules/backend/architecture.md`）
- service 層が `HTTPException` を持ち込んでいないか

### SSoT

- codegen 生成物の再生成漏れ: `app/schemas/` / `app/routers/`（**docstring の変更を含む**）を触ったのに `web/src/api/generated.ts` に差分が無い
- `backend/pyproject.toml` の依存を変えたのに `backend/uv.lock` が未更新
- 依存のバージョンを更新したのに `THIRD_PARTY_LICENSES.md` が `make licenses` で再生成されていない（CI に drift 検知が無いため落ちず、マージ済み依存 PR 数件分が陳腐化していた実例。Renovate PR 統合時に発覚）
- 脆弱性・警告を恒久解消したら、それを抑制していた allowlist / 無視設定のエントリも同じ差分で削除する（`audit-check.mjs` の ALLOWLIST・`eslint-disable`・`type: ignore` 等。未マッチのエントリは検知されず fail-open のまま残る。js-yaml を override で更新した際に GHSA-52cp のエントリが死に設定として残った実例）
- 依存を更新する差分では、`make ci` に含まれない脆弱性ゲート（`node web/scripts/audit-check.mjs` / CI の pip-audit）もローカルで回したか（`make ci` green でも CI の npm audit ステップで落ちる。Renovate PR 一括取り込みの RV で検出）
- CVE 対策で推移的依存を `backend/pyproject.toml` に明示固定するとき、親依存の直後に置き脆弱版・修正版をコメントに残しているか（fastapi→starlette / PyJWT→cryptography の既存配置に揃える。certifi / dnspython を親から離れた位置に追加した実例。依存脆弱性修正の RV で検出）
- 新規環境変数の 4 箇所同期（`backend/app/core/env_keys.py` のコメント手順）
- CI の変更検知フィルタ（paths-filter）に、ジョブが検証する成果物の材料がすべて入っているか（`flake.nix` / `flake.lock` が漏れ、本番イメージの材料が変わっても smoke-backend が skip されていた実例。PR #668 で発覚）
- ADR の新規作成・ステータス変更に対する `docs/adr/README.md` 索引の更新漏れ
- **手順・フローを変えたら、それを記述している他の docs / rules も同じ差分で更新する**（RV 導入時に `rules/common/tdd.md` の「`make ci` → stage」と CLAUDE.md のモデル切り替えタイミングが drift した実例）
- docs / rules に書いてある事実と差分の実装が矛盾していないか
- 同じ variable / 定数を層をまたいで二重宣言している箇所で、description の言語・文言・宣言順が食い違っていないか（infra の `environments/shared` ↔ `devforge_stack` で英語/日本語に分裂していた実例。`make lint-infra` が検知する）
- **設定値を直したら、同じ値に言及している同一ファイル内の他の行も突合する**（手順書は表・チェックリスト・本文で同じ値を繰り返しがち。ENV_CHECKLIST の表だけ直して手順の行が古いままだった実例。PR #571 で CodeRabbit が検出）
- **docs に書いた手順が特定 OS / 実行形態でのみ成立する前提を持つなら、その前提を明記する**（compose のコンテナ→ホスト Ollama 疎通は macOS では動くが Linux では bind アドレス次第で届かない、を書き分けなかった実例）
- **docs で「`.env` に設定する」と書くときは、どの `.env` がどの経路で読まれるか特定して書く**（`docker compose` の変数補間はプロジェクトルートの `.env` のみで `backend/.env` は読まれない、を曖昧に書いた実例。PR #604 で CodeRabbit が検出）
- **ネットワーク公開範囲を広げる手順（`0.0.0.0` bind 等）を docs に書くなら、認証の有無と絞り込み手段を併記する**（Ollama の HTTP API は無認証。PR #604 で CodeRabbit が検出）

### ルール違反

- 例外の握りつぶし（`except X: pass`、ログ無しの `catch {}`）— `.claude/rules/backend/python.md`
- web のエラー・通知メッセージの直書き（画面ラベルは直書きしてよい）— `.claude/rules/web/messages.md`
- テストで DB をモックしている — `.claude/rules/backend/test.md`
- `os.getenv("XXX")` の文字列リテラル直接参照 — `.claude/rules/security.md`
- 秘密情報のログ出力・`dangerouslySetInnerHTML` の新規使用 — `.claude/rules/security.md`
- 個人情報を持つ state・キャッシュ・ブラウザー保存を増やしたとき、ログアウト操作ですべて消えるか（経歴書がログアウト後も入力欄と `sessionStorage` に残り、次にログインした人の経歴書として保存されうる状態だった実例）

### テスト随伴

- TDD 対象（backend: `[tool.mutmut] only_mutate` / web: `stryker.conf.json` の `mutate`）の実装変更にテスト差分が伴っているか（`make lint-tdd` が CI で検知する）
- 変更した分岐が既存テストで踏まれるか（踏まれないなら「テスト不足」として起票）
- 契約を変えたのに既存 assert が古い期待値のまま残っていないか
- テストの安全網（キャッチオールのモックなど）が、わざと漏らしたときに実際に働くか（一致しない URL を対象にしていて、E2E が実 backend へ通信しに行っていたのに気づけなかった実例）
- 新規エンドポイントに ハッピーパス + 認可失敗 + 不正入力 の 3 ケースがあるか（`.claude/rules/backend/test.md` の OK 基準）

## 観点の追記

RV / PR レビューで**既存の観点に無い**指摘が出たら、その場で本ファイルに追記する。

- **1 指摘 1 行**。該当カテゴリの箇条書きに足す（カテゴリが無ければ新設する）
- **由来を括弧で残す**（「〜した実例」「PR #568 で発覚」など）。なぜその観点があるのかが後から辿れるようにする
- **領域固有の詳細はここに書かない**。1 行の観点だけ置き、詳細は `.claude/rules/{backend,web,infra}/*.md` 側に書いてリンクする
- 既存の観点で拾えた指摘は追記しない（観点の重複はレビューのノイズになる）
- 機械検証できる形（lint / CI ジョブ）に落とせる観点は、追記と併せてスクリプト化を検討する（`scripts/lint-*.sh` の系統）
