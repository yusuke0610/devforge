---
paths:
  - web/**
---

# Frontend アーキテクチャ (React 19 + Vite + TypeScript)

```
web/src/
├── main.tsx              # BrowserRouter + Redux Provider ラップ
├── App.tsx               # 認証ステート管理 + <AppRoutes />
├── App.module.css
├── styles.css / styles/  # グローバルスタイル
├── router/
│   ├── routes.tsx        # 全ルート定義（パス↔ページ対応表）
│   ├── guards.tsx        # PrivateRoute / PublicRoute（Outlet パターン。PrivateRoute は現在ルートで未使用で、認証必須ページを足すときに使う）
│   └── index.ts
├── pages/                # ルートのエントリーポイント（薄いラッパー）
│   ├── LoginPage.tsx / GitHubCallbackPage.tsx
│   ├── CareerPage.tsx
│   └── NotFoundPage.tsx
├── components/
│   ├── SidebarLayout.tsx        # サイドバー（職務経歴書ナビ + フッターのユーザーメニュー）+ 本文
│   ├── CareerUnsavedGuard.tsx   # 未保存の変更があるときの離脱確認
│   ├── LoadingOverlay.tsx       # 共通ローディング UI（position:fixed; z-index:100 でビューポート全体を覆う）
│   ├── ConfirmDialog.tsx        # 確認モーダル
│   ├── ErrorBoundary.tsx        # 例外境界
│   ├── UserMenu.tsx
│   ├── forms/                   # CareerResumeForm, ProjectModal, ResumeSourceTracePanel（原本ビュー）等
│   ├── auth/                    # LoginForm, LoginPromptModal（未ログイン時のログイン促進）
│   ├── icons/                   # アイコンコンポーネント（Eye, GitHubMark 等）
│   └── ui/                      # 汎用 UI（toast/（ToastProvider/useToast）, Skeleton, ModalShell 等）
├── hooks/
│   ├── useDocumentForm.ts       # フォーム CRUD の共通フック（loading / saving / error 管理）
│   ├── useMasterData.ts         # マスタデータのモジュールレベルキャッシュ
│   ├── usePdfActions.ts         # PDF ダウンロード/プレビュー
│   ├── useAuthSession.ts        # 認証セッション状態
│   ├── useTheme.ts
│   └── career/                  # useCareerDirty / useCareerExperienceMutators / useProjectModalForm / useProjectModalState / useImportPanelLayout / useResumeImportAssist 等
├── api/
│   ├── client.ts                # fetch ラッパー（Cookie 認証、401 ハンドリング）
│   └── *.ts                     # ドメイン別 API モジュール（auth, resumes, master-data, download）
├── store/                       # Redux Toolkit + redux-persist
│   ├── index.ts                 # store 構成
│   ├── persistConfig.ts
│   └── formCacheSlice.ts        # フォームキャッシュ
├── utils/
│   ├── appError.ts
│   ├── errorId.ts
│   ├── careerDraft.ts           # 未ログインのお試し入力を OAuth 往復の間だけ退避
│   ├── deepEqual.ts             # フォーム dirty 判定用の再帰等価比較（useCareerDirty が使う）
│   └── pdfjs.ts
├── constants/ + constants.ts    # 定数定義
├── formTypes.ts                 # フォームの型
├── formMappers.ts / payloadBuilders.ts  # フォーム入出力変換（API → フォーム / フォーム → API）
├── validation/careerValidation.ts  # フォームの入力検証（どの項目のエラーかを返す）
├── test/ + test-setup.ts        # vitest セットアップ
└── styles/
```

**ルーティング**: react-router-dom v7。`/login` は PublicRoute でガード。`/career` は認証有無の両対応（未ログインはお試し入力、保存時にログインを促す）。GitHub 連携ページ（`/github_link`）は ADR-0027 で撤去した。

**API への転送（Pages Functions）**: 本番では、`web/functions/` が `/api/*`・`/auth/*`・`/health` を Cloud Run へ転送する。転送するパスはファイルの置き場所で決まり、処理は `_proxy.ts` にまとめてある。`_redirects` は外部の URL へ転送できないため使わない。本番と同じ構成での確認は `make preview-web`（backend は別に起動しておく）。

**フォームパターン**: `useDocumentForm` フックが load/create/update/loading/saving を一元管理。各フォームはこのフックを使い、`LoadingOverlay` でデータ取得中の操作をブロックする。

**状態管理**: Redux Toolkit + redux-persist。`store/formCacheSlice` でフォームの一時保持を行う。ログアウト操作ではこのキャッシュを消して `/career` を作り直し、経歴書を残さない。セッション切れでは、編集中の内容を守るため残す（`useAuthSession`）。サーバ状態は各 API モジュール経由で取得し、コンポーネントローカルもしくはフックでキャッシュする方針。

**非同期タスク・通知は持たない**: タスクのポーリング（`useTaskPolling` / `useAsyncTaskPage`）と通知ベルは、GitHub 連携・ドラフト生成とともに ADR-0027 で撤去した。API はすべて同期で完結する。
