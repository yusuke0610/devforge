#!/usr/bin/env bash
# backend 依存（uv.lock の全依存・推移的依存込み）の脆弱性監査。CI の test-backend が呼ぶ。
#
# 原則は「脆弱パッケージを更新して解消する」。ALLOWLIST は、修正版が無く、かつ攻撃面へ
# 到達しないと確認できた advisory だけを期限付きで許容する一時退避（web 側の
# web/scripts/audit-check.mjs と同じ方針）。期限切れ・不正な日付のエントリは CI を落とす。
# 解消したら、パッケージの更新と同じ差分でエントリを削除すること。
set -euo pipefail
cd "$(dirname "$0")/../backend"

# 形式: "advisory ID|見直し期限 YYYY-MM-DD|理由"
ALLOWLIST=(
  # pillow 13.0.0: ImageMath の整数除算・剰余のオーバーフローによるクラッシュ（DoS）。修正版は未リリース。
  # アプリと依存（weasyprint / reportlab / pypdf / fonttools）に ImageMath の利用は無く到達しない。
  "CVE-2026-137940|2027-01-31|修正版なし・ImageMath 不使用のため到達不能"
)

today="$(date +%F)"
ignore_args=()
for entry in ${ALLOWLIST[@]+"${ALLOWLIST[@]}"}; do
  IFS='|' read -r id review_by reason <<<"$entry"
  if ! [[ "$review_by" =~ ^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$ ]] || [ -z "$reason" ]; then
    echo "エラー: 許容リストの形式が不正です（期限 YYYY-MM-DD と理由が必須）: ${entry}" >&2
    exit 1
  fi
  if [[ "$today" > "$review_by" ]]; then
    echo "エラー: ${id} の許容期限（${review_by}）が切れました。修正版への更新、または期限の見直しが必要です" >&2
    exit 1
  fi
  echo "許容中: ${id}（期限 ${review_by}）${reason}"
  ignore_args+=(--ignore-vuln "$id")
done

requirements="$(mktemp)"
trap 'rm -f "$requirements"' EXIT
uv export --frozen --no-emit-project --no-hashes \
  --format requirements-txt --output-file "$requirements" >/dev/null
# --no-deps --disable-pip: export 結果は完全固定の全依存なので依存解決・install は不要。
# （一時 venv を作らないため、ensurepip を持たない Nix の python でも動く）
uv tool run --python 3.13 pip-audit --no-deps --disable-pip \
  ${ignore_args[@]+"${ignore_args[@]}"} -r "$requirements"
