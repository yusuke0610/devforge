---
paths:
  - web/**
  - backend/app/messages.json
  - backend/app/core/errors.py
---

# メッセージ管理ルール (web)

ts/tsx で**エラーや通知のメッセージをリテラルで直接書かない**。
必ず Single Source of Truth から取得すること。

見出し・項目名・ボタンなどの**画面ラベルは JSX に直書きしてよい**（下記「画面ラベル」）。

## SSoT の責務分離

| メッセージの種類 | 正本 | 取得経路 |
|---|---|---|
| **API 経由のエラー** (backend → web) | `backend/app/messages.json` | `AppErrorResponse.message` を `api/client.ts:buildApiError` 経由でそのまま表示 |
| **API レスポンスに message が無い時の補完** | `web/src/constants/errorMessages.ts` (`ERROR_CONFIG`) | `ErrorCode` を引いて補完（既存実装） |
| **web 完結のメッセージ** | `web/src/constants/messages.ts` | import して定数参照 |

`messages.json` から web 用 TS 定数を build-time 生成する仕組みは**入っていない**。
`ERROR_CONFIG` は `backend/app/core/errors.py:ErrorCode` enum と**手動同期**する設計（型エラーで漏れを検出）。

## web 完結のメッセージとは

backend を経由しない以下のような文言:

- **フォームの事前バリデーション**: `validation/careerValidation.ts` の「氏名を入力してください」など
- **catch ブロックの fallback メッセージ**: `e instanceof Error ? e.message : "..."` の `...` 部分
- **ネットワーク層の fallback**: `api/client.ts` で 5xx / fetch 例外時に出す文言
- **JSX に出すエラー表示**: `ErrorBoundary` のタイトルなど
- **開発者向け内部エラー**: `import_id が未設定です` のような状態管理エラー

これらは `web/src/constants/messages.ts` に集約する。カテゴリ別の定数:

- `VALIDATION_MESSAGES` — 入力バリデーション
- `NETWORK_MESSAGES` — ネットワーク / API クライアント層
- `FALLBACK_MESSAGES` — catch fallback / toAppError fallback
- `LOGIN_ERROR_MESSAGES` — GitHub から戻った後のログイン失敗（URL に付ける値 → 文言）
- `UI_MESSAGES` — JSX に出すエラー表示・確認文と、文言をそろえたい画面ラベル
- `INTERNAL_MESSAGES` — 開発者向け内部エラー（現在は該当する文言が無いため未定義。必要になったら新設する）
- `downloadFailureMessage(filename)` — 動的パラメータが必要なケースは関数

## 画面ラベル

見出し・項目名・ボタン・選択肢・`placeholder`・`aria-label` などは、JSX に直書きしてよい。
その場でしか使わない文言まで定数にすると、画面の構造と文言が離れて読みにくくなるため。

- 文言をそろえたいラベル（`aria-label` と `title` の両方に使う、テストから参照するなど）は `UI_MESSAGES` に置いてもよい
- すでに `UI_MESSAGES` にあるラベルは、直書きに戻さなくてよい
- 迷ったら「何が起きたか・これから何が起きるか」を伝える文かどうかで分ける。伝える文（エラー・通知・確認ダイアログの本文）は `messages.ts`、部品の名前や入力例はラベル

## 新規メッセージ追加の手順

### API 経由のエラー（backend が発火）

1. `backend/app/messages.json` の `error.<category>` にキー追加
2. backend で `get_error("category.key", **kwargs)` または `raise_app_error(code=...)` で使う
3. web 側はとくに変更不要（`AppErrorResponse.message` が自動的に画面に出る）

### web 完結のメッセージ

1. `web/src/constants/messages.ts` の適切なカテゴリに定数追加
2. 使用箇所で import して参照
3. リテラルを書かない

## やってはいけないこと（再発防止対象）

以下は **ESLint または `make lint-web-messages` で自動検知され CI で fail する**:

```ts
// ✗ ESLint で error
throw new Error("入力してください");
throw new Error(`${field} を入力してください`);

// ✗ make lint-web-messages で error
setError("失敗しました");
setErrorMessage("不正な値です");
setAccountError("取得に失敗");
toast.error("エラー");
alert("確認してください");
```

正しい書き方:

```ts
import { VALIDATION_MESSAGES, FALLBACK_MESSAGES } from "../constants/messages";

throw new Error(VALIDATION_MESSAGES.FULL_NAME_REQUIRED);
setError(FALLBACK_MESSAGES.SAVE);
```

## 例外: 検知から外れているもの

以下はリテラルを書いても検知されない（許容するが推奨しない）:

- 英語の開発者向けメッセージ (`throw new Error("invariant violated")`)
- `console.error` / `console.warn`（UI に表示されないログ用途）
- テストファイル (`*.test.*`, `test/**`)
- `constants/messages.ts` 自身

## 検証

```bash
make lint-web                # ESLint（no-restricted-syntax 含む）
make lint-web-messages       # grep ベースの追加チェック
```

両方を pass させることが「テスト OK」条件の前提（`.claude/rules/web/test.md` 参照）。

## 参考

- `web/src/constants/messages.ts` — web 完結メッセージの SSoT
- `web/src/constants/errorCodes.ts` / `errorMessages.ts` — backend ErrorCode 連携
- `backend/app/messages.json` — backend のメッセージ正本
- `backend/app/core/errors.py` — ErrorCode enum
- `scripts/lint-web-messages.sh` — grep ベースの検知スクリプト
- `web/eslint.config.js` — no-restricted-syntax ルール定義
