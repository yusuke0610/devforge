#!/bin/bash
# Artifact Registry の古い Docker イメージを確認・削除するスクリプト。
#
# 削除は Artifact Registry が自動で行う（正本: infra/modules/artifact_registry/main.tf）。
# このスクリプトは同じ条件を使い、適用前に削除対象を確認するときと、すぐに削除したいときに使う:
#   - イメージごとに、作成日時の新しい順で最新 3 件を残す
#   - それ以外で、作成から 1 日 (86400 秒) 以上経過したものを、タグの有無によらず削除する
#
# 対象: 指定リージョンの全 Docker リポジトリ
#
# 使用方法:
#   bash scripts/cleanup_docker_images.sh             # dry-run（確認のみ）
#   bash scripts/cleanup_docker_images.sh --dry-run   # dry-run（明示指定）
#   bash scripts/cleanup_docker_images.sh --execute   # 実際に削除を実行
#
# 依存: gcloud (認証済み), python3

set -euo pipefail

# ── 引数処理 ──────────────────────────────────────────────────────────

DRY_RUN=true

for arg in "$@"; do
  case "$arg" in
    --dry-run)
      DRY_RUN=true
      ;;
    --execute)
      DRY_RUN=false
      ;;
    *)
      echo "不明なオプション: $arg" >&2
      echo "使用方法: $0 [--dry-run|--execute]" >&2
      exit 1
      ;;
  esac
done

# ── 設定 ──────────────────────────────────────────────────────────────

KEEP_COUNT=3           # イメージごとの保持件数（OpenTofu の keep_count と同値）
MAX_AGE_SECS=86400     # 削除までの経過秒数（1 日。OpenTofu の older_than と同値）
LOCATION="asia-northeast1"

PROJECT_ID=$(gcloud config get-value project 2>/dev/null)

if [[ -z "$PROJECT_ID" ]]; then
  echo "エラー: GCP プロジェクトが設定されていません。" >&2
  echo "  gcloud config set project PROJECT_ID を実行してください。" >&2
  exit 1
fi

if [[ "$DRY_RUN" == "true" ]]; then
  echo "=== DRY-RUN モード: 削除は行いません ==="
else
  echo "=== EXECUTE モード: イメージを実際に削除します ==="
fi

echo "対象プロジェクト: $PROJECT_ID"
echo "対象リージョン  : $LOCATION"
echo ""

# ── ユーティリティ ────────────────────────────────────────────────────

# ISO 8601 タイムスタンプ ("2024-01-15T10:00:00Z" 等) を UNIX エポック秒に変換する。
# macOS (BSD date) と Linux (GNU date) の両方に対応するため python3 を使用する。
# 読めない日時は失敗させ、スクリプトごと止める（古いイメージとみなすと、誤って削除するため）。
to_epoch() {
  python3 -c "
from datetime import datetime, timezone
s = '$1'.replace('Z', '').split('+')[0].split('.')[0]
dt = datetime.strptime(s, '%Y-%m-%dT%H:%M:%S').replace(tzinfo=timezone.utc)
import calendar; print(calendar.timegm(dt.timetuple()))
"
}

NOW_EPOCH=$(python3 -c "import time; print(int(time.time()))")
CUTOFF_EPOCH=$((NOW_EPOCH - MAX_AGE_SECS))

# ── 全 Docker リポジトリ取得 ──────────────────────────────────────────

repos=$(gcloud artifacts repositories list \
  --project="$PROJECT_ID" \
  --location="$LOCATION" \
  --filter="format=DOCKER" \
  --format="value(name)" \
  2>/dev/null) || {
  echo "エラー: リポジトリ一覧の取得に失敗しました。gcloud の認証を確認してください。" >&2
  exit 1
}

if [[ -z "$repos" ]]; then
  echo "Docker リポジトリが見つかりませんでした。"
  exit 0
fi

total_delete=0

# ── 各リポジトリのイメージを処理 ──────────────────────────────────────

while IFS= read -r repo_full; do
  repo_name="${repo_full##*/}"
  registry="$LOCATION-docker.pkg.dev/$PROJECT_ID/$repo_name"

  echo "─── リポジトリ: $repo_name ($registry) ───────────────────────────────"

  # イメージごとに、作成日時の新しい順で一覧を取得する。
  # updateTime はタグの付け替えで変わり「最後に push された順」を表さないため、createTime を使う。
  # TAGS は空のことがある。read は連続するタブを 1 つにまとめて列がずれるので、最後の列に置く。
  images_raw=$(gcloud artifacts docker images list "$registry" \
    --include-tags \
    --sort-by="package,~createTime" \
    --format="value(package,version,createTime,tags.list())" \
    2>/dev/null) || {
    echo "  警告: イメージ一覧の取得に失敗しました。スキップします。"
    echo ""
    continue
  }

  if [[ -z "$images_raw" ]]; then
    echo "  イメージなし。"
    echo ""
    continue
  fi

  current_img=""
  rank=0
  repo_delete=()

  while IFS=$'\t' read -r img_path digest create_time tags; do
    [[ -z "$img_path" ]] && continue

    if [[ "$img_path" != "$current_img" ]]; then
      current_img="$img_path"
      rank=0
    fi
    rank=$((rank + 1))

    label="${img_path##*/} ${digest:0:19}... [${tags:-タグなし}]"
    img_epoch=$(to_epoch "$create_time")
    if [[ "$rank" -le "$KEEP_COUNT" ]]; then
      echo "  保持     [最新 $rank/$KEEP_COUNT]: $label"
    elif [[ "$img_epoch" -ge "$CUTOFF_EPOCH" ]]; then
      echo "  保持     [作成から 1 日未満]: $label"
    else
      repo_delete+=("$img_path@$digest")
      echo "  削除対象 [経過 $(( (NOW_EPOCH - img_epoch) / 86400 )) 日]: $label"
    fi
  done <<< "$images_raw"

  echo "  → 削除対象: ${#repo_delete[@]} 件"
  total_delete=$((total_delete + ${#repo_delete[@]}))

  # 実際の削除（--execute 時のみ）
  if [[ "$DRY_RUN" == "false" ]]; then
    for ref in ${repo_delete[@]+"${repo_delete[@]}"}; do
      echo -n "  delete: $ref ... "
      # --delete-tags: タグ付きイメージも削除できるようタグを同時に削除する
      # --async: 削除完了を待たない（大量削除時のタイムアウト回避）
      if gcloud artifacts docker images delete "$ref" \
          --quiet \
          --async \
          --delete-tags \
          2>/dev/null; then
        echo "受付済み"
      else
        echo "失敗（手動確認が必要）"
      fi
    done
  fi

  echo ""
done <<< "$repos"

# ── サマリ ────────────────────────────────────────────────────────────

echo "======================================="
echo "削除対象イメージ数: $total_delete"

if [[ "$DRY_RUN" == "true" ]]; then
  echo ""
  echo "DRY-RUN モードのため実際の削除は行いませんでした。"
  echo "削除を実行するには以下を実行してください:"
  echo "  bash scripts/cleanup_docker_images.sh --execute"
else
  echo "削除リクエスト送信完了（--async のため完了まで数分かかる場合があります）。"
fi
