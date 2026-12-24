import { describe, expect, it } from "vitest";

import { LOGIN_ERROR_MESSAGES } from "../constants/messages";
import { loginErrorMessage, loginErrorPath, type LoginErrorCode } from "./loginError";

describe("loginError", () => {
  it.each(Object.keys(LOGIN_ERROR_MESSAGES) as LoginErrorCode[])(
    "%s: ログイン画面の URL に付けた値から、画面に出す文言を引ける",
    (code) => {
      const url = new URL(loginErrorPath(code), "https://example.com");

      expect(url.pathname).toBe("/login");
      expect(loginErrorMessage(url.searchParams)).toBe(LOGIN_ERROR_MESSAGES[code]);
    },
  );

  // URL は誰でも作れる。書かれた文字列をそのまま画面に出すと、偽の案内を表示させられる
  it.each(["https://evil.example へ連絡してください", "toString", ""])(
    "決まった値以外（%s）は表示しない",
    (value) => {
      expect(loginErrorMessage(new URLSearchParams({ github_error: value }))).toBeNull();
    },
  );

  it("失敗していなければ null を返す", () => {
    expect(loginErrorMessage(new URLSearchParams("tab=1"))).toBeNull();
  });
});
