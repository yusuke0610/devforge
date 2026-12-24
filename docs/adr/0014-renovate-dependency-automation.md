# ADR-0014: Renovate による依存更新の自動化

## ステータス

Accepted

## コンテキスト

DevForge は依存をすべて「固定」運用している。GitHub Actions は SHA(digest) ピン留め
（`uses: actions/checkout@34e1148... # v4`）、Python は `backend/requirements.txt` で
`==` 完全固定（導入当時。現在は `pyproject.toml` + `uv.lock` / ADR-0021）、infra プロバイダは `~>` 制約 + `.terraform.lock.hcl`、Nix は `flake.lock`
で固定している。これはサプライチェーン攻撃（レンジ内 yank / 侵害バージョンの混入）に
対して安全な一方で、**固定したバージョンを追従する仕組みが無い**という弱点があった。

- 古いバージョンに固定され続け、機能改善・バグ修正・非互換のないセキュリティ修正を取り
  こぼす。
- CVE 対応が CI の pip-audit による検知頼みで、後追いになる。
- 追従が手作業のため、更新が後回しになりがちで、いざ上げる時の差分が大きくなる。

Dependabot / Renovate のいずれも未導入だったため、依存更新を自動で提案する仕組みを
入れることにした。

## 決定内容

**Renovate（Mend hosted GitHub App）を導入する。** 固定運用は維持したまま、更新の
「提案（PR 起票）」だけを自動化する。

- 設定の正本は `.github/renovate.json5`（コメントを日本語で残すため JSON5）。
- 対象エコシステム: github-actions / pip(requirements)（導入当時。現在は pep621） / npm /
  terraform / docker・docker-compose / nix の 6 種。
  - **更新（2026-07-16 / ADR-0021）**: backend の依存が pyproject + `uv.lock` 管理へ移行したため、pip(requirements) manager は pep621 manager（`uv lock` で lockfile 追従）へ置き換えた。
- 固定方式は維持する:
  - github-actions は `pinDigests: true` で digest 固定 + `# v4` コメントを継続。
  - pip（現 pep621）は `rangeStrategy: "pin"` で `==` 固定を維持。
    ただし `requires-python` は例外として更新対象から外す（`==3.13.*` を維持）。patch まで固定すると uv2nix が nixpkgs の Python 実バージョンとの一致を assert してbackend の Nix build が失敗するため（ADR-0021 / PR #595）。
  - docker は `docker:pinDigests` で digest 固定。
  - nix は `flake.lock` の locked input を追従。
- `vulnerabilityAlerts` を優先起票し、pip-audit の後追いを Renovate の先回りで補強する。
- すべての更新は Dependency Dashboard（Issue）で一覧管理する。
- **自動マージは行わない。** 全 PR を人間がレビューし、CI green を確認して手動マージする。

## 代替案

- **Dependabot**: GitHub 純正で導入は容易だが、(1) Nix manager が無い、(2) monorepo の
  グルーピングや digest pin 維持の柔軟性が Renovate に劣る。本リポジトリは Nix を含む
  多エコシステム構成のため Renovate を採用した。
- **セルフホスト Renovate（GitHub Action で cron 実行）**: トークン・権限・ランナーを
  自前管理する必要があり、特に Nix manager 用に nix 入りランナーの用意が要る。hosted
  app なら nix がサポート済みで運用負荷が小さいため採用しなかった。
- **導入しない（現状維持）**: 追従の取りこぼしと CVE 後追いの課題が解消しないため却下。

## トレードオフ・既知のリスク

- 定期的に更新 PR が起票され、レビュー工数が発生する（`schedule` / `prConcurrentLimit`
  / devDependencies のグルーピングで負荷を抑制）。
- 自動マージしないため、PR を放置すると追従が滞る運用リスクは残る。
- `ghcr.io/tursodatabase/libsql-server:latest` は tag 固定不可のため digest 運用となり、
  tag ベースの版差分は追えない。
- Renovate App のインストール（リポジトリへの権限付与）は GitHub 上の手動操作が必要。

## 将来の移行条件

- レビュー負荷が高い場合、`lockfile` / `digest` など低リスク更新に限定した自動マージの
  導入を検討する（最初から有効化はしない）。
- Nix manager の hosted サポートに問題が出た場合は、セルフホスト Action 方式へ切り替える。

## 関連リンク

- 設定: `.github/renovate.json5`
- 関連方針: `.claude/rules/common/duplication.md`（環境変数・バージョン固定の SSoT）
- Renovate ドキュメント: https://docs.renovatebot.com/

---

> **追記（2026-07-16）**: ADR-0021 の Accepted 昇格に伴い、対象 manager の pip(requirements) → pep621 置き換えを反映した（設定の正本は `.github/renovate.json5`）。
>
> **追記（2026-08-22）**: pep621 の `rangeStrategy: "pin"` が `requires-python` にも及び、`==3.13.15` への pin PR が Nix build を壊したため、`requires-python` を `enabled: false` で除外した（設定の正本は `.github/renovate.json5`）。
>
> **追記（2026-12-24）**: 2026-10-26 以降、更新 PR が作られていなかったため、原因を調べて次のとおり見直した。
>
> - **PR の上限**: 2026-10-26 から 12-15 までは、開いたままの PR が `prConcurrentLimit` の 8 件に達していた。上限は変えない。PR をためると更新が止まるので、マージするか閉じる。
> - **作成する時間帯**: 12-21（月）は、PR を作れる 0〜9 時に Renovate が動いた形跡がなかった。Mend が実行する時刻は指定できないため、`schedule` を月曜の終日に広げた。Mend は、時間切れやメモリ不足で失敗したリポジトリの定期実行を週 1 回まで減らす。月曜に PR が作られないときは、Mend の画面でリポジトリの状態を確認する。
> - **脆弱性の PR**: `vulnerabilityAlerts` は GitHub の Dependabot alerts を情報源にする。調査した時点では無効で、脆弱性の PR は導入以来 1 件も作られていなかった。リポジトリの設定で有効にする必要がある。
