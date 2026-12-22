#!/usr/bin/env bash
# Docker Desktop のローカル DB（compose の libsql_data ボリューム）を、devshell の
# Docker 実行環境（Colima / ADR-0028）へ一度だけコピーする。移行先の中身は置き換わる。
#
# 使い方（devshell 内・リポジトリルートで実行）:
#   bash scripts/import-docker-desktop-db.sh                 # 移行元ボリュームの一覧を表示
#   bash scripts/import-docker-desktop-db.sh <移行元ボリューム名>
#
# 移行元は読み取り専用で扱う。途中で失敗しても移行元は残るため、そのまま再実行できる。
set -euo pipefail

OLD_DOCKER_HOST="${OLD_DOCKER_HOST:-unix://$HOME/.docker/run/docker.sock}"
IMAGE="debian:13-slim"

old_docker() { DOCKER_HOST="$OLD_DOCKER_HOST" docker "$@"; }

if [ $# -ne 1 ]; then
  echo "移行元の候補（libsql_data ボリューム）:"
  old_docker volume ls --filter label=com.docker.compose.volume=libsql_data
  echo "使い方: bash scripts/import-docker-desktop-db.sh <移行元ボリューム名>"
  exit 1
fi
src="$1"

# 存在しない名前を -v に渡すと空のボリュームが新規作成されてしまうため、先に確認する
old_docker volume inspect "$src" >/dev/null

# DB には氏名・メール等が入るため、本人だけが読める一時ディレクトリに置き、終了時に必ず消す
work="$(mktemp -d)"
chmod 700 "$work"
trap 'rm -rf "$work"' EXIT
archive="$work/libsql_data.tar"

echo "移行元のボリュームを使っているコンテナを停止します"
# for のコマンド置換に直接書くと一覧取得の失敗が無視され、稼働中の DB をコピーしてしまう
containers="$(old_docker ps -q --filter "volume=$src")"
for container in $containers; do
  old_docker stop "$container" >/dev/null
done

echo "移行元を書き出します: $src"
old_docker run --rm -v "$src:/data:ro" "$IMAGE" tar -C /data -cf - . >"$archive"
# 移行先を消す前に、アーカイブを最後まで読めることと中身があることを確かめる
entries="$(tar -tf "$archive" | wc -l)"
if [ "$entries" -le 1 ]; then
  echo "エラー: 移行元のボリュームが空です。移行先は変更していません" >&2
  exit 1
fi

# 移行先のボリューム名は compose のプロジェクト名で変わるため、作成したコンテナから取得する
docker compose down
docker compose create libsql
dst="$(docker inspect "$(docker compose ps -aq libsql)" \
  --format '{{range .Mounts}}{{if eq .Destination "/var/lib/sqld"}}{{.Name}}{{end}}{{end}}')"
if [ -z "$dst" ]; then
  echo "エラー: 移行先のボリュームを特定できません。移行先は変更していません" >&2
  exit 1
fi

# 同じボリューム内の一時ディレクトリへ展開し、成功してから既存の中身と入れ替える
# （展開の途中で失敗しても、移行先の既存データを失わないため）
echo "移行先へ書き込みます: $dst"
if ! docker run --rm -i -v "$dst:/data" "$IMAGE" sh -euc '
  new=/data/.import
  rm -rf "$new"
  mkdir "$new"
  tar -C "$new" -xf - || { rm -rf "$new"; exit 1; }
  find /data -mindepth 1 -maxdepth 1 ! -name .import -exec rm -rf {} +
  find "$new" -mindepth 1 -maxdepth 1 -exec mv -t /data {} +
  chown --reference="$new" /data
  chmod --reference="$new" /data
  rmdir "$new"
' <"$archive"; then
  echo "エラー: 移行先 $dst への書き込みに失敗しました。移行元は残っているので再実行してください" >&2
  exit 1
fi
echo "完了しました。make dev で起動できます"
