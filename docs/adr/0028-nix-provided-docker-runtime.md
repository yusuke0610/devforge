# ADR-0028: ローカル Docker 実行環境の Nix 提供（Docker Desktop 非依存化）

## ステータス

Accepted

## 関連 ADR

- Supersedes: なし
- 関連:
  - [ADR-0021](./0021-nix-managed-python-env.md)（Nix フルマネージド化）: 「開発ツールは devshell が提供する」方針を、残っていた Docker 実行環境まで拡張する
  - [ADR-0014](./0014-renovate-dependency-automation.md)（Renovate）: Docker CLI / Colima のバージョンは `flake.lock` で固定され、既存の nix manager が追従する

## コンテキスト

開発ツールは Nix devshell に集約済みだが、`make dev`（compose）と `make build-backend` だけは Docker Desktop の手動インストール・手動起動を前提にしていた。リポジトリに `cd` すれば Docker の実行環境まで揃う状態にしたい。

制約は次の 2 つ。

- macOS では Linux コンテナを直接動かせず、**必ず Linux VM が要る**。Docker CLI を Nix で配るだけでは動かない
- 同じマシンで Docker Desktop や、他プロジェクトの Colima が動いていることがある。それらの設定や VM を壊してはならない

## 決定内容

**macOS では Colima（VM + dockerd）と Docker CLI（compose / buildx 同梱）を `flake.nix` の devshell で提供する。**

1. **VM は遅延起動する**。devshell の `docker` はラッパーで、VM が応答しなければ起動してから本物の CLI に引き渡す。`cd`（direnv）や `nix develop` だけでは起動しない
2. **状態をプロジェクト専用に分離する**。`COLIMA_HOME=~/.colima-devforge` に VM・ソケット・`DOCKER_CONFIG` をまとめ、`~/.docker`・`~/.colima`・`~/.ssh/config`・グローバルな docker context は変更しない
3. **ホストのディレクトリは VM に共有しない**（`--mount none`）。compose は bind mount を使っておらず、Colima の既定（ホーム全体を書き込み可で共有）は不要に広い
4. **Linux は対象外**。ホストの Docker Engine をそのまま使う。CI（`smoke-backend`）も変更しない
5. web（Vite）は従来どおり devshell の Node で直接動かし、コンテナ化しない

## 代替案

- **`cd` した時点で VM を起動する**: 素直だが、lint / test しか使わないときも VM がメモリを占有し、エディタや AI エージェントが devshell を開くたびに起動する。遅延起動でも「`cd` すれば `docker` が使える」は満たせるため不採用
- **Podman**: デーモンレスだが macOS では同じく VM が要り、compose / BuildKit との互換差を抱える。得られるものが無い
- **OrbStack**: Docker Desktop と同じく GUI アプリの別途インストールが前提になり、flake で完結しない
- **コンテナを廃止し api / libSQL を devshell で直接動かす**: VM は不要になるが、本番イメージの起動経路をローカルで再現できなくなる
- **`~/.colima` にプロファイルを追加する**: Colima 標準の分け方だが、他プロジェクトが別バージョンの Lima で同じディレクトリ（共有ネットワークを含む）を操作しうるため、ホームごと分ける

## トレードオフ・既知のリスク

- Docker Desktop の既存ボリューム（`libsql_data`）は引き継がれない。移行手順は `docs/development.md` に置く
- VM は使い終わっても自動では止まらない（`make docker-stop` で止める）
- bind mount を compose に足すと、エラーにならず空ディレクトリに見える。必要になったら `--mount` で対象ディレクトリだけを共有する
- `DOCKER_HOST` を直接読むツール（IDE 拡張など）は VM を自動起動しない。先に `docker ps` などを実行する
- VM の割り当て（4 CPU / 4 GiB）は flake に固定している

## 将来の移行条件

- Colima の保守が止まる、または macOS の更新に追従できなくなったとき → 他の VM ランタイムへ差し替える。利用側の入口は `docker` と `DOCKER_HOST` だけなので、変更は `flake.nix` に閉じる
- 元に戻す場合は、flake の該当ブロックを外してホストの Docker を使えばよい。compose / Dockerfile は特定の実行環境に依存しない

## 設計原則との関係

- **P7（依存は固定し、追従は自動化する）**: 手動インストールだった Docker 実行環境を `flake.lock` の固定対象に入れる。ただし VM 内の dockerd は Colima が配布する VM イメージのバージョンに従う
- **P6（可逆性を設計する）**: 接続先の差し替えに閉じており、compose / Dockerfile を変えずに戻せる

## 関連リンク

- 手順: [docs/development.md](../development.md)「Docker 実行環境」
- [Colima](https://github.com/abiosoft/colima)
