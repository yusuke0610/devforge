#!/usr/bin/env bash
# infra（OpenTofu）の記述規約と層間 drift を検知する。
#
# 背景:
#   infra 層には従来 fmt（tofu fmt -check）と validate（tofu validate）しか無かった。
#   fmt は整形しか見ず、validate は provider の DL（ネットワーク）が必要なうえ
#   「構文と参照が通るか」しか見ないため、以下が素通りしていた:
#     - description が英語のまま（CLAUDE.md のコメント規約違反）／そもそも無い
#     - 同じ variable を environments/shared と devforge_stack で二重宣言していて
#       description の文言・宣言順が食い違う（実例: 英語/日本語で分裂していた）
#     - トークン類の variable に sensitive = true が付いていない
#   これらを機械検証して、レビューの目視に頼らずに済ませる。
#
# 検証内容:
#   (1) description 必須: すべての variable / output に description があるか。
#   (2) description 日本語: 全角句読点・括弧を除いたうえで日本語文字
#       （U+3000-U+9FFF）が残るか。末尾の 。 だけを足した英文も、Café や
#       キリル文字のような「非 ASCII だが日本語ではない」文字列も弾く。
#       固有名詞だけで構成される正当なケースは DESC_ASCII_ALLOWLIST で除外する。
#   (3) sensitive: 名前が秘匿値パターン（token / secret / password / api_key /
#       private_key）に一致する variable に sensitive = true が付いているか
#       （tofu の plan / output に平文で出る事故の防止。.claude/rules/security.md）。
#   (4) 2 層同期: environments/shared/variables.tf と modules/devforge_stack/variables.tf は
#       同じ variable を二重宣言する（HCL の module 境界上、避けられない構造的重複）。
#       共通 variable の description / type / default / sensitive と、validation の
#       中身（condition / error_message）の一致、および宣言順の相対順序の一致を
#       検証する。片側専用の variable は LAYER_ONLY_* で除外。
#       validation は「ブロックの有無」だけでなく中身まで見る（両層にブロックがあるが
#       条件が違う、を見逃さないため）。
#   (5) tfvars: environments/<env>/terraform.tfvars のキーがすべて宣言済み variable か
#       （rename 時に tfvars 側へ旧名が残留する drift と typo を検知）。
#   (6) module 呼び出し: module ブロックに渡している引数が呼び出し先の variables.tf に
#       存在するか（正方向）、および default を持たない variable の渡し漏れが無いか（逆方向）。
#       validate と重複する検証だが、validate は provider DL が要るためローカルで回らない
#       ことがある。ネットワーク不要で同じ事故を先に止める。
#   (7) symlink 整合（双方向）: 正方向は environments/shared/*.tf が dev / stg / prod の
#       3 環境すべてから ../shared/<同名>.tf の symlink で参照されているか、実ファイルに
#       戻されていないか、各 symlink が .jscpd.json の ignore に登録されているか
#       （実体 1 ファイルを 3 回スキャンして 100% 重複と誤検知するため）。
#       逆方向は環境側に shared 対応の無い .tf が増えていないか（環境固有として
#       許容するのは ENV_LOCAL_TF のみ）。shared 化の片手落ちと ignore 追記漏れ、
#       環境ごとの野良ファイルを止める。.claude/rules/infra/opentofu.md
#
# 対象外（意図的）:
#   - resource ブロックの引数: provider スキーマが必要で、validate の担当。
#   - 命名規約（stack_name の組み立て等）: module ごとに正当な差異があり誤検知が多い。
#   - terraform.tfvars の値の妥当性: 環境依存のため機械判定できない。
#
# 依存: bash / awk / grep / sed のみ（tofu 不要・ネットワーク不要）。
#
# 正本: .claude/rules/infra/opentofu.md（記述規約・2 層同期）
#       .claude/rules/infra/test.md（infra の検証方針）
set -euo pipefail

cd "$(dirname "$0")/.."

INFRA_DIR="infra"
ENV_VARS="infra/environments/shared/variables.tf"
STACK_VARS="infra/modules/devforge_stack/variables.tf"

# (2) description が ASCII のみでも許容する variable / output 名。
#     固有名詞・型名だけで説明が成立するケースを想定。現状は空。
DESC_ASCII_ALLOWLIST=""

# (2) 「日本語文字」とみなすバイト範囲。UTF-8 では U+3000-U+9FFF（CJK 記号・
#     ひらがな・カタカナ・漢字）の先頭バイトが 0xE3-0xE9 に対応する。
#     grep -P は macOS の BSD grep に無いため使わず、LC_ALL=C でバイト評価する。
JP_CHAR_CLASS=$(printf '[\343-\351]')

# (2) 日本語判定の前に落とす全角句読点・括弧（これ自体は「日本語文字」と
#     みなさない）。bracket 表現はマルチバイトを壊すため 1 文字ずつ置換する。
DESC_PUNCT_STRIP='s/。//g; s/、//g; s/（//g; s/）//g; s/「//g; s/」//g; s/・//g; s/：//g; s/〜//g'

# (3) 秘匿値とみなす variable 名のパターン（拡張正規表現）。
SECRET_NAME_PATTERN='(^|_)(token|secret|password|api_key|private_key)(_|$)'

# (4) 片側専用として 2 層同期の対象外にする variable。
#     env 専用: provider の api_token（module へは渡さず provider ブロックが受ける）
#     stack 専用: env 側は main.tf の local で決めるため variable を持たない
LAYER_ONLY_ENV="cloudflare_api_token turso_api_token template_version"
LAYER_ONLY_STACK="cors_origins callback_base_url github_repository_id"

fail=0

err() {
  echo "ERROR: $*" >&2
  fail=1
}

# ── HCL 行の字句処理を担う共有 awk 関数 ────────────────────────────────────
# AWK_BLOCKS（.tf のブロック展開）と AWK_TFVARS_KEYS（tfvars のキー抽出）が
# 同じ字句解釈を使うため、両者の前に連結して awk へ渡す。
read -r -d '' AWK_HCL_LIB <<'AWK' || true
# 文字列リテラルを X、ブロックコメントを空白に置換し、行末コメントを除去する。
# cleaned にはコメントだけを除いた元の行を返し、属性値の抽出に使用する。
function sanitize(line,   out, original, i, c, nextc, inq, esc) {
  out = ""; original = ""; inq = 0; esc = 0
  for (i = 1; i <= length(line); i++) {
    c = substr(line, i, 1)
    nextc = substr(line, i + 1, 1)
    if (in_block_comment) {
      out = out " "; original = original " "
      if (c == "*" && nextc == "/") {
        out = out " "; original = original " "; i++
        in_block_comment = 0
      }
      continue
    }
    if (inq) {
      original = original c
      if (esc)       { esc = 0; out = out "X"; continue }
      if (c == "\\") { esc = 1; out = out "X"; continue }
      if (c == "\"")  { inq = 0; out = out "\""; continue }
      out = out "X"
    } else {
      if (c == "/" && nextc == "*") {
        out = out "  "; original = original "  "; i++
        in_block_comment = 1
        continue
      }
      if (c == "#" || (c == "/" && nextc == "/")) break
      out = out c; original = original c
      if (c == "\"") inq = 1
    }
  }
  cleaned = original
  return out
}
# 括弧の増減を数える。文字列は mask 済みの入力を渡すため、文字列内の括弧は
# 式の継続判定に影響しない。
function delimiter_delta(line,   delta, i, c) {
  delta = 0
  for (i = 1; i <= length(line); i++) {
    c = substr(line, i, 1)
    if (c == "(" || c == "{" || c == "[") delta++
    if (c == ")" || c == "}" || c == "]") delta--
  }
  return delta
}
AWK

# ── HCL のトップレベルブロックを TSV へ展開する awk プログラム ──────────────
# 出力: <kind>\t<name>\t<attr>\t<value>[\t<ネストブロックの出現番号>]
#   attr は属性名そのもの、宣言順は @order、ネストブロックの有無は @block:<名前>、
#   ネストブロック内の属性は @<ブロック名>:<属性名>（例: @validation:condition）。
#   同名のネストブロックは出現番号を持ち、属性を出現順に対応付ける。
# 文字列リテラルとブロックコメントは「同じ長さ」のマスクに置換してから解析する。
# heredoc は終端まで別状態で保持し、本文をコメント除去や深さ計算の対象にしない。
read -r -d '' AWK_BLOCKS <<'AWK' || true
# 比較用に式の空白を落とす。文字列リテラルの内側は原文のまま保持するため、
# `condition = (a && b)` と複数行版が同じ値になり、整形差だけの drift を報告しない。
function normalize_comparison_value(value,   normalized, i, c, inq, esc) {
  normalized = ""; inq = 0; esc = 0
  for (i = 1; i <= length(value); i++) {
    c = substr(value, i, 1)
    if (inq) {
      normalized = normalized c
      if (esc)       { esc = 0; continue }
      if (c == "\\") { esc = 1; continue }
      if (c == "\"") inq = 0
    } else if (c == "\"") {
      normalized = normalized c
      inq = 1
    } else if (c !~ /[[:space:]]/) {
      normalized = normalized c
    }
  }
  return normalized
}
# ネストブロックの出現番号をリセットする。トップレベルブロックの切り替わりで呼び、
# 前のブロックの validation 出現番号が次のブロックへ漏れないようにする。
function reset_block_occurrences(   b) {
  for (b in block_occurrence) delete block_occurrence[b]
}
# 属性 1 件を TSV 行として出力する。値のタブはエスケープし、ネストブロック由来の
# 属性は出現番号を 5 列目に付ける（同名ブロックの順序を呼び出し側で突合するため）。
function print_attr(attr, value, occurrence,   escaped) {
  # 2 層同期で比較する式は改行・インデントの違いを無視する。文字列リテラルと
  # heredoc はその内容を保持し、description / error_message は正規化しない。
  if ((attr == "type" || attr == "default" || attr == "@validation:condition") && value !~ /^<<-?/) {
    value = normalize_comparison_value(value)
  }
  escaped = value
  gsub(/\t/, "\\\\t", escaped)
  if (occurrence != "")
    print kind "\t" name "\t" attr "\t" escaped "\t" occurrence
  else
    print kind "\t" name "\t" attr "\t" escaped
}
# heredoc の開始行を判定し、終端マーカーと対象属性を状態として保持する。
# 開始できたら 1、`<<EOF` 以外の値（通常の式）なら 0 を返す。
function start_heredoc(attr, value, occurrence,   marker) {
  if (value !~ /^<<-?[^[:space:]]+[[:space:]]*$/) return 0
  heredoc_indented = (value ~ /^<<-/)
  marker = value
  sub(/^<<-?/, "", marker)
  sub(/[[:space:]]+$/, "", marker)
  heredoc_marker = marker
  heredoc_attr = attr
  heredoc_value = value
  heredoc_occurrence = occurrence
  return 1
}
{
  raw = $0

  # heredoc 本文の # / // / /* */ や brace はすべて文字列として扱う。
  # <<- の終端だけはインデントを許容する。
  if (heredoc_marker != "") {
    terminator = raw
    if (heredoc_indented) sub(/^[[:space:]]+/, "", terminator)
    sub(/[[:space:]]+$/, "", terminator)
    if (terminator == heredoc_marker) {
      print_attr(heredoc_attr, heredoc_value, heredoc_occurrence)
      heredoc_marker = ""
      heredoc_attr = ""
      heredoc_value = ""
      heredoc_occurrence = ""
      heredoc_indented = 0
    } else {
      heredoc_value = heredoc_value "\\n" raw
    }
    next
  }

  # block comment の状態を前行から引き継いでから、行末コメントを除去する。
  # コメント内の brace が深さ計算に影響しないよう、sanitize 後の行だけを解析する。
  m = sanitize(raw)
  raw = cleaned
  sub(/[[:space:]]+$/, "", raw)

  before = depth
  depth += gsub(/[{[]/, "&", m) - gsub(/[}\]]/, "&", m)

  # type / default / validation.condition が複数行の場合は、括弧が閉じるまで
  # 1 レコードへ直列化する。これにより object のメンバーなど内側の差分も拾う。
  if (continued_attr != "") {
    continuation = raw
    sub(/^[[:space:]]+/, "", continuation)
    continued_value = continued_value " " continuation
    continued_balance += delimiter_delta(m)
    if (continued_balance <= 0) {
      print_attr(continued_attr, continued_value, continued_occurrence)
      continued_attr = ""
      continued_value = ""
      continued_occurrence = ""
    }
    next
  }

  declaration = raw
  sub(/^[[:space:]]+/, "", declaration)
  if (before == 0 && declaration ~ /^(variable|output|module)[[:space:]]+"/) {
    kind = declaration; sub(/[[:space:]].*/, "", kind)
    name = declaration; sub(/^[a-z]+[[:space:]]+"/, "", name); sub(/".*/, "", name)
    blk = ""
    blk_occurrence = ""
    reset_block_occurrences()
    order++
    print kind "\t" name "\t@order\t" order
    next
  }

  if (before == 1 && kind != "") {
    if (raw ~ /^[[:space:]]+[a-z_][a-z0-9_]*[[:space:]]*\{/) {
      blk = raw
      sub(/^[[:space:]]+/, "", blk)
      sub(/[[:space:]]*\{.*/, "", blk)
      block_occurrence[blk]++
      blk_occurrence = block_occurrence[blk]
      print_attr("@block:" blk, "1", blk_occurrence)
      next
    }
    if (raw ~ /^[[:space:]]+[a-z_][a-z0-9_]*[[:space:]]*=/) {
      key = raw
      sub(/^[[:space:]]+/, "", key)
      sub(/[[:space:]]*=.*/, "", key)
      val = raw
      sub(/^[^=]*=[[:space:]]*/, "", val)
      masked_val = m
      sub(/^[^=]*=[[:space:]]*/, "", masked_val)
      if (start_heredoc(key, val, "")) next
      balance = delimiter_delta(masked_val)
      if ((key == "type" || key == "default") && balance > 0) {
        continued_attr = key
        continued_value = val
        continued_balance = balance
        continued_occurrence = ""
        next
      }
      print_attr(key, val, "")
      next
    }
  }

  # ネストブロック内（validation 等）の属性も拾う。中身を比較しないと
  # 「両層に validation はあるが condition が違う」を見逃す。
  if (before == 2 && kind != "" && blk != "" && raw ~ /^[[:space:]]+[a-z_][a-z0-9_]*[[:space:]]*=/) {
    key = raw
    sub(/^[[:space:]]+/, "", key)
    sub(/[[:space:]]*=.*/, "", key)
    val = raw
    sub(/^[^=]*=[[:space:]]*/, "", val)
    masked_val = m
    sub(/^[^=]*=[[:space:]]*/, "", masked_val)
    if (start_heredoc("@" blk ":" key, val, blk_occurrence)) next
    balance = delimiter_delta(masked_val)
    if (blk == "validation" && key == "condition" && balance > 0) {
      continued_attr = "@" blk ":" key
      continued_value = val
      continued_balance = balance
      continued_occurrence = blk_occurrence
      next
    }
    print_attr("@" blk ":" key, val, blk_occurrence)
    next
  }

  if (before >= 2 && depth <= 1) { blk = ""; blk_occurrence = "" }
  if (depth == 0) { kind = ""; blk = ""; blk_occurrence = "" }
}
AWK

blocks() { awk "$AWK_HCL_LIB$AWK_BLOCKS" "$1"; }

# ── terraform.tfvars のトップレベル代入キーを取り出す awk プログラム ────────
# map / object の複数行値の内側キーまで拾うと、宣言済み variable が無い名前として
# 誤検知する（`labels = {` の次行 `team = "platform"` を variable 扱いする）。
# 括弧の深さ 0 の行だけを対象にし、heredoc 本文も除外する（PR #615 で CodeRabbit が指摘）。
read -r -d '' AWK_TFVARS_KEYS <<'AWK' || true
{
  if (heredoc_marker != "") {
    body = $0
    sub(/^[[:space:]]*/, "", body)
    sub(/[[:space:]]*$/, "", body)
    if (body == heredoc_marker) heredoc_marker = ""
    next
  }
  masked = sanitize($0)
  if (depth == 0 && match(masked, /^[[:space:]]*[a-z_][a-z0-9_]*[[:space:]]*=/)) {
    key = substr(masked, RSTART, RLENGTH)
    sub(/^[[:space:]]*/, "", key)
    sub(/[[:space:]]*=$/, "", key)
    print key
  }
  if (match(masked, /<<-?[A-Za-z_][A-Za-z0-9_]*/)) {
    heredoc_marker = substr(masked, RSTART, RLENGTH)
    sub(/^<<-?/, "", heredoc_marker)
  }
  depth += delimiter_delta(masked)
  if (depth < 0) depth = 0
}
AWK

tfvars_keys() { awk "$AWK_HCL_LIB$AWK_TFVARS_KEYS" "$1"; }

# 指定ブロックの属性値を取り出す（無ければ空文字）。ネストブロックは出現番号も
# 直列化し、同名ブロックが複数ある場合の順序と属性の欠落を区別する。
attr_of() { awk -F'\t' -v k="$2" -v n="$3" -v a="$4" '$1==k && $2==n && $3==a {if ($5 != "") print $5 ":" $4; else print $4}' "$1"; }

# 指定ブロックに属性が「存在するか」。値で判定すると default = "" を未指定と
# 取り違えるため、レコードの有無で見る（PR #615 で CodeRabbit が指摘）。
has_attr() { awk -F'\t' -v k="$2" -v n="$3" -v a="$4" '$1==k && $2==n && $3==a {found=1} END {exit !found}' "$1"; }

in_list() {
  local needle="$1"
  shift
  local item
  for item in $*; do
    [ "$item" = "$needle" ] && return 0
  done
  return 1
}

# ── 全 .tf を TSV 化してキャッシュ（symlink は実体 1 回だけ見る） ────────────
TMP_DIR=$(mktemp -d)
trap 'rm -rf "$TMP_DIR"' EXIT

tf_files=$(find "$INFRA_DIR" -name '*.tf' -not -type l | sort)

for f in $tf_files; do
  blocks "$f" > "$TMP_DIR/$(echo "$f" | tr '/' '_').tsv"
done

tsv_of() { echo "$TMP_DIR/$(echo "$1" | tr '/' '_').tsv"; }

# ── (1)(2) description の必須・日本語 ──────────────────────────────────────
for f in $tf_files; do
  tsv=$(tsv_of "$f")
  while IFS=$'\t' read -r kind name _ _; do
    [ "$kind" = "variable" ] || [ "$kind" = "output" ] || continue
    desc=$(attr_of "$tsv" "$kind" "$name" description)
    if [ -z "$desc" ]; then
      err "$f: $kind \"$name\" に description がありません（.claude/rules/infra/opentofu.md）。"
      continue
    fi
    in_list "$name" "$DESC_ASCII_ALLOWLIST" && continue
    # 全角句読点・括弧を落としたうえで「日本語文字」が残るかを見る。
    # - 句読点を先に落とさないと "GCP project ID。" が末尾の 。 だけで素通りする
    # - 「非 ASCII」で判定すると Café / キリル文字 / 絵文字だけの description も
    #   通ってしまうため、日本語の範囲を明示的に見る
    # （どちらも PR #615 で CodeRabbit が検出）
    # ロケール未設定（C）の sed は bracket 表現をバイト単位で扱い、マルチバイト
    # 文字を壊す（[。、] が 0xE3 バイトごと消してしまう）。1 文字ずつ置換する。
    body=$(printf '%s' "$desc" | sed "$DESC_PUNCT_STRIP")
    if ! printf '%s' "$body" | LC_ALL=C grep -q "$JP_CHAR_CLASS"; then
      err "$f: $kind \"$name\" の description が日本語ではありません: $desc"
    fi
  done < <(awk -F'\t' '$3=="@order"' "$tsv")
done

# ── (3) 秘匿値 variable の sensitive ───────────────────────────────────────
for f in $tf_files; do
  tsv=$(tsv_of "$f")
  while IFS=$'\t' read -r _ name _ _; do
    echo "$name" | grep -qE "$SECRET_NAME_PATTERN" || continue
    sens=$(attr_of "$tsv" variable "$name" sensitive)
    if [ "$sens" != "true" ]; then
      err "$f: variable \"$name\" は秘匿値の命名だが sensitive = true がありません（.claude/rules/security.md）。"
    fi
  done < <(awk -F'\t' '$1=="variable" && $3=="@order"' "$tsv")
done

# ── (4) environments/shared ↔ devforge_stack の 2 層同期 ────────────────────
env_tsv=$(tsv_of "$ENV_VARS")
stack_tsv=$(tsv_of "$STACK_VARS")

env_names=$(awk -F'\t' '$1=="variable" && $3=="@order"' "$env_tsv" | cut -f2)
stack_names=$(awk -F'\t' '$1=="variable" && $3=="@order"' "$stack_tsv" | cut -f2)

for n in $env_names; do
  in_list "$n" "$stack_names" && continue
  in_list "$n" "$LAYER_ONLY_ENV" && continue
  err "$ENV_VARS: variable \"$n\" が $STACK_VARS に存在しません（片側専用なら LAYER_ONLY_ENV に追記）。"
done

for n in $stack_names; do
  in_list "$n" "$env_names" && continue
  in_list "$n" "$LAYER_ONLY_STACK" && continue
  err "$STACK_VARS: variable \"$n\" が $ENV_VARS に存在しません（片側専用なら LAYER_ONLY_STACK に追記）。"
done

for n in $env_names; do
  in_list "$n" "$stack_names" || continue
  for a in description type default sensitive "@block:validation" "@validation:condition" "@validation:error_message"; do
    ev=$(attr_of "$env_tsv" variable "$n" "$a")
    sv=$(attr_of "$stack_tsv" variable "$n" "$a")
    if [ "$ev" != "$sv" ]; then
      err "variable \"$n\" の $a が 2 層で不一致: $ENV_VARS=[${ev:-なし}] / $STACK_VARS=[${sv:-なし}]。"
    fi
  done
done

# 共通 variable の相対順序が両ファイルで一致するか
common_env=$(for n in $env_names; do in_list "$n" "$stack_names" && echo "$n"; done || true)
common_stack=$(for n in $stack_names; do in_list "$n" "$env_names" && echo "$n"; done || true)
if [ "$common_env" != "$common_stack" ]; then
  err "$ENV_VARS と $STACK_VARS で共通 variable の宣言順が一致しません（.claude/rules/infra/opentofu.md）。"
  echo "  shared: $(echo "$common_env" | tr '\n' ' ')" >&2
  echo "  stack : $(echo "$common_stack" | tr '\n' ' ')" >&2
fi

# ── (5) terraform.tfvars のキーがすべて宣言済みか ───────────────────────────
for tfvars in "$INFRA_DIR"/environments/*/terraform.tfvars; do
  [ -f "$tfvars" ] || continue
  while read -r key; do
    [ -n "$key" ] || continue
    in_list "$key" "$env_names" && continue
    err "$tfvars: キー \"$key\" に対応する variable が $ENV_VARS にありません。"
  done < <(tfvars_keys "$tfvars")
done

# ── (6) module 呼び出し ↔ 呼び出し先 variables.tf ───────────────────────────
for f in $tf_files; do
  tsv=$(tsv_of "$f")
  dir=$(dirname "$f")
  while IFS=$'\t' read -r _ mod _ _; do
    src=$(attr_of "$tsv" module "$mod" source)
    src=${src%\"}
    src=${src#\"}
    case "$src" in
      ./*|../*) ;;
      *) continue ;;  # レジストリ由来の module は対象外
    esac
    target="$dir/$src/variables.tf"
    if [ ! -f "$target" ]; then
      err "$f: module \"$mod\" の source \"$src\" に variables.tf がありません。"
      continue
    fi
    target_tsv=$(tsv_of "$(echo "$target" | sed 's#/\./#/#g')")
    [ -f "$target_tsv" ] || { blocks "$target" > "$TMP_DIR/mod_$mod.tsv"; target_tsv="$TMP_DIR/mod_$mod.tsv"; }

    declared=$(awk -F'\t' '$1=="variable" && $3=="@order"' "$target_tsv" | cut -f2)
    passed=$(awk -F'\t' -v m="$mod" '$1=="module" && $2==m && $3 !~ /^@/ && $3 != "source" && $3 != "depends_on" && $3 != "count" && $3 != "for_each" && $3 != "providers" {print $3}' "$tsv")

    for a in $passed; do
      in_list "$a" "$declared" && continue
      err "$f: module \"$mod\" に渡している \"$a\" が $target に宣言されていません。"
    done

    for d in $declared; do
      in_list "$d" "$passed" && continue
      if ! has_attr "$target_tsv" variable "$d" default; then
        err "$f: module \"$mod\" が必須 variable \"$d\" を受け取っていません（$target に default なし）。"
      fi
    done
  done < <(awk -F'\t' '$1=="module" && $3=="@order"' "$tsv")
done

# ── (7) shared 化した .tf の symlink 整合と .jscpd.json ignore ──────────────
JSCPD=".jscpd.json"
ENVS="dev stg prod"
# 環境固有で symlink にしない .tf（state backend は環境ごとに prefix が違う）
ENV_LOCAL_TF="backend.tf"

for shared in "$INFRA_DIR"/environments/shared/*.tf; do
  [ -f "$shared" ] || continue
  name=$(basename "$shared")
  for env in $ENVS; do
    path="$INFRA_DIR/environments/$env/$name"
    if [ ! -e "$path" ]; then
      err "$path が存在しません（$shared を shared 化したなら 3 環境すべてに symlink を張る）。"
      continue
    fi
    if [ ! -L "$path" ]; then
      err "$path が symlink ではありません（../shared/$name への symlink が正）。"
      continue
    fi
    link=$(readlink "$path")
    if [ "$link" != "../shared/$name" ]; then
      err "$path の symlink 先が \"$link\" です（../shared/$name が正）。"
      continue
    fi
    # -F は必須。パスの `.` を正規表現のワイルドカードとして扱うと、
    # `variablesXtf` のような誤ったエントリでも一致して素通りする（PR #615 で CodeRabbit が検出）。
    # 先頭は引用符で閉じない: 実エントリは `**/` 始まりの glob のため。
    if [ -f "$JSCPD" ] && ! grep -Fq "infra/environments/$env/$name\"" "$JSCPD"; then
      err "$path が $JSCPD の ignore にありません（symlink 経由の重複誤検知を防ぐため追記が必要）。"
    fi
  done
done

# 逆方向: 環境側に shared 対応の無い .tf が置かれていないか。
# 上の shared 起点のループは「shared にあるファイル」しか見ないため、
# 環境側だけに増えた実ファイルを検知できない（PR #615 で CodeRabbit が検出）。
for env in $ENVS; do
  for path in "$INFRA_DIR/environments/$env"/*.tf; do
    # -e は symlink を辿るため、リンク切れを拾えるよう -L も見る
    # （glob 未マッチのリテラルはどちらにも当たらず skip される）
    { [ -e "$path" ] || [ -L "$path" ]; } || continue
    name=$(basename "$path")
    in_list "$name" "$ENV_LOCAL_TF" && continue
    if [ ! -L "$path" ]; then
      err "$path が symlink ではありません（環境固有として許容するのは $ENV_LOCAL_TF のみ。shared 化して ../shared/$name への symlink にするか、ENV_LOCAL_TF に追記する）。"
      continue
    fi
    if [ ! -f "$INFRA_DIR/environments/shared/$name" ]; then
      err "$path の symlink 先 $INFRA_DIR/environments/shared/$name が存在しません。"
    fi
  done
done

if [ "$fail" -ne 0 ]; then
  echo "" >&2
  echo "infra lint に違反があります。上記を修正してください。" >&2
  exit 1
fi

echo "infra lint OK（description / sensitive / 2 層同期 / tfvars / module 引数 / symlink）"
