---
paths:
  - web/**
---

# Frontend アーキテクチャ (React 19 + Vite + TypeScript)

ファイル一覧は `git ls-files web/src` で確認する。ここには、コードを読んだだけでは分かりにくい置き場所の決まりだけを書く。

| 置き場所 | 決まり |
|---|---|
| `router/routes.tsx` | 全ルートの定義。`guards.tsx` の `PrivateRoute` は現在未使用で、認証必須ページを足すときに使う |
| `pages/` | ルートの入口。薄いラッパーに保つ |
| `components/ui/` / `hooks/` / `utils/` | 画面に依存しない共通部品。経歴書専用のフックは `hooks/career/` |
| `api/` | `client.ts` が Cookie 認証と 401 を処理する。型は生成物の `generated.ts` を `types.ts` 経由で使う |
| `formMappers.ts` / `payloadBuilders.ts` / `validation/` | API → フォーム / フォーム → API / 入力検証 |
| `utils/careerDraft.ts` | 未ログインのお試し入力を、OAuth の往復の間だけ退避する |
| `constants/messages.ts` | web で完結するメッセージの正本 |

**ルーティング**: react-router-dom v7。`/login` は PublicRoute でガード。`/career` は認証有無の両対応（未ログインはお試し入力、保存時にログインを促す）。GitHub 連携ページ（`/github_link`）は ADR-0027 で撤去した。

**API への転送（Pages Functions）**: 本番では、`web/functions/` が `/api/*`・`/auth/*`・`/health` を Cloud Run へ転送する。転送するパスはファイルの置き場所で決まり、処理は `_proxy.ts` にまとめてある。`_redirects` は外部の URL へ転送できないため使わない。本番と同じ構成での確認は `make preview-web`（backend は別に起動しておく）。

**フォームパターン**: `useDocumentForm` フックが load/create/update/loading/saving を一元管理。各フォームはこのフックを使い、`LoadingOverlay` でデータ取得中の操作をブロックする。

**状態管理**: Redux Toolkit + redux-persist。`store/formCacheSlice` でフォームの一時保持を行う。ログアウト操作ではこのキャッシュを消して `/career` を作り直し、経歴書を残さない。セッション切れでは、編集中の内容を守るため残す（`useAuthSession`）。サーバ状態は各 API モジュール経由で取得し、コンポーネントローカルもしくはフックでキャッシュする方針。

**非同期タスク・通知は持たない**: タスクのポーリング（`useTaskPolling` / `useAsyncTaskPage`）と通知ベルは、GitHub 連携・ドラフト生成とともに ADR-0027 で撤去した。API はすべて同期で完結する。
