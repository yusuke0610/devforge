/**
 * MSW リクエストハンドラー定義。
 * テストデータに機密情報（氏名・住所・トークン等）を含めないこと。
 */
import { http, HttpResponse } from "msw";

/** 正常系: 認証済みユーザー */
const authMe = http.get("*/auth/me", () =>
  HttpResponse.json({ username: "test-user-001", is_github_user: true }),
);

/** デフォルトハンドラー */
export const handlers = [authMe];

/** エラーシナリオ用（server.use() でオーバーライドして使う） */
export const errorHandlers = {
  /** 認証エラー: 401 */
  unauthorized: http.get("*/auth/me", () =>
    HttpResponse.json({ detail: "Unauthorized" }, { status: 401 }),
  ),
};
