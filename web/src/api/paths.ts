/**
 * バックエンド API パスの SSoT 定数定義。
 *
 * ## 目的
 *
 * - `/api/...` のリテラル文字列が複数のモジュールに散在する SSoT 違反を解消する
 * - backend の router prefix を変更したときに、frontend 側で 404 を起こす前に
 *   静的に検出できるようにする
 *
 * ## 運用ルール
 *
 * - 新規エンドポイントを追加する場合、まず backend `app/routers/*` に `@router.<method>("/...")`
 *   を追加し、その後本ファイルに定数を追加する
 * - パス変更時は本ファイルだけ更新すれば api/*.ts 全体が追従する
 * - 動的パスは関数として export する（例: `resumes.byId(id)`）
 *
 * ## 関連
 *
 * - backend router 定義: `backend/app/routers/*`
 * - 旧来のリテラル参照: `frontend/src/api/*.ts`（本定数経由に置換済み）
 */

export const PATHS = {
  auth: {
    githubCallback: "/auth/github/callback",
    me: "/auth/me",
    githubLoginUrl: "/auth/github/login-url",
    logout: "/auth/logout",
  },
  agent: {
    resumeImportPdf: "/api/agent/resume-import/pdf",
  },
  resumes: {
    base: "/api/resumes",
    latest: "/api/resumes/latest",
    byId: (id: string) => `/api/resumes/${id}`,
    pdf: (id: string) => `/api/resumes/${id}/pdf`,
    markdown: (id: string) => `/api/resumes/${id}/markdown`,
  },
  masterData: {
    qualification: "/api/master-data/qualification",
    technologyStack: "/api/master-data/technology-stack",
  },
} as const;
