---
paths:
  - backend/**
---

# DB設計ルール

- `resumes` は **1ユーザー1件** を前提にし、`user_id` を一意制約で縛ること（氏名などの基本情報も `resumes` に持つ）
- 可変長データを JSON カラムへ増やさないこと。資格・職歴・プロジェクトの明細は子テーブルへ正規化すること
- 日付は可能な限り DB の `DATE` / `TIMESTAMP` を使うこと
- 子テーブルは親（アカウント / ドキュメント）起点で管理し、`user_id` 等を不要に冗長保持しないこと
- マイグレーション: Alembic（`backend/alembic_migrations/versions/`）。詳細は下記「マイグレーション運用」を参照
- **`IntegrityError` 後の再 SELECT は `None` を判定する**: ユニーク制約衝突後の再取得で、他セッションが先に commit していたケースを想定する。再 SELECT が `None` を返したら明示的に `RuntimeError` を上げ、戻り値型が non-Optional な関数で握りつぶさないこと
- **libSQL ドライバは制約違反を `ValueError` で上げる**: `app/db/database.py` の `apply_libsql_compat()` が `IntegrityError` に変換しているので、repository では標準どおり `except IntegrityError` を使う。engine を別に作る場合は同じ関数を適用すること（標準 SQLite を使う pytest では差異が出ない）

## マイグレーション運用

- **ADD COLUMN**: libSQL は `ALTER TABLE ADD COLUMN` を直接サポートするので `op.add_column` をそのまま使う
- **ALTER COLUMN（型・制約変更）**: libSQL は非対応。`batch_alter_table`（テーブル再作成）で行う
- **DROP COLUMN は原則 `op.drop_column` を直接使う**: SQLite/libSQL 3.35+ は `ALTER TABLE ... DROP COLUMN` をサポートする。インデックス・FK・制約のない素のカラムはこれで消せる（テーブル再作成不要）
- **FK 参照される親テーブルに `batch_alter_table` を使わない**: batch は「新テーブル作成 → 旧テーブル DROP → リネーム」で動くため、`users` のように子テーブルから FK 参照される親を batch で触ると、旧テーブル DROP 時に libSQL（`foreign_keys=ON`）で `FOREIGN KEY constraint failed` になる。標準 SQLite ドライバは `foreign_keys` がデフォルト OFF で通ってしまい差異を見落とすので注意。子テーブル（他から参照されない）の `drop_column` でのみ batch は安全
- **マイグレーション／libsql ネイティブ経路は `make test-backend`（pytest）では通らないが、CI の `smoke-backend` ジョブで検証する**: pytest は `conftest.py` の `Base.metadata.create_all` でスキーマを作るため alembic を通らず、libsql ネイティブドライバの実行パスも踏まない。これを補うため CI は本番イメージを build → 実 libSQL を起動 → alembic 適用 → `/health`（DB 接続を検証）が 200 を返すことを確認する（`.github/workflows/test.yml` の `smoke-backend`）。ローカルで個別に migration の upgrade/downgrade を確認したい場合は **実 libSQL に対して**行うこと:
  - offline SQL の事前確認: `nix develop --command bash -c "cd backend && TURSO_DATABASE_URL='file:///tmp/x.db' alembic upgrade <from>:<to> --sql"`
  - 実適用: `make dev-build` で docker stack を起動し `docker compose logs api` で適用成功を確認する（本番 arch = amd64 での検証は CI の `smoke-backend` ジョブが担う。ローカルでの amd64 エミュレーション実行環境は QEMU の seccomp 非互換のため廃止済み）
- 失敗した `batch_alter_table` が残す `_alembic_tmp_<table>` テーブルは `turso db shell http://localhost:8080 "DROP TABLE IF EXISTS _alembic_tmp_<table>"` で掃除する

## Turso (libSQL) 接続方式

- 接続 URL は `TURSO_DATABASE_URL` 環境変数で指定する。`TURSO_AUTH_TOKEN` は本番では Secret Manager から注入される
- SQLAlchemy 用の URL は `app.core.settings.build_sqlalchemy_database_url()` が以下のように変換する:
  - `http://...` / `https://...` / `libsql://...` → `sqlite+libsql://...?authToken=...`（本番経路: libSQL ドライバ）
  - ローカルファイルパス → `sqlite:///...`（テスト・開発用: 標準 SQLite ドライバ）
- libsql-experimental のローカルファイルドライバは複雑な DDL/DML でロック競合を起こすため、ローカル/テスト用途では標準 SQLite ドライバを使用する。HTTP/HTTPS 接続は別ドライバなので Turso Cloud / turso dev 経路には影響しない
- コネクションプール: HTTP 経由なので `NullPool` を使用（SQLAlchemy のプールは保持しない）
- **ローカル DB**: `backend/local.sqlite` は `turso dev --db-file` で生成する開発用の生成物であり、Git に含めないこと
