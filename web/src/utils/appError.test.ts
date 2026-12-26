import { describe, expect, it } from "vitest";

import { ApiError, toAppError } from "./appError";

describe("toAppError", () => {
  it("API のエラーは、対処方法とサーバーのエラー ID を引き継ぐ", () => {
    const error = new ApiError({
      status: 503,
      code: "INTERNAL_ERROR",
      message: "障害が発生しています。",
      action: "システム管理者に連絡してください",
      errorId: "err-1",
    });

    expect(toAppError(error, "保存に失敗しました。")).toEqual({
      code: "INTERNAL_ERROR",
      message: "障害が発生しています。",
      action: "システム管理者に連絡してください",
      errorId: "err-1",
    });
  });

  it("サーバーがエラー ID を返していなければ、ログに無い ID を作らない", () => {
    expect(toAppError(new ApiError({ message: "接続できません。" }), "失敗").errorId).toBeNull();
  });

  it.each([
    ["画面側の入力チェックなどは、その文言だけ", new Error("氏名を入力してください。"), "氏名を入力してください。"],
    ["文言の無い例外は、決まった文言", new Error(""), "保存に失敗しました。"],
    ["Error 以外は、決まった文言", "unknown", "保存に失敗しました。"],
  ])("%sにする", (_name, error, message) => {
    expect(toAppError(error, "保存に失敗しました。")).toEqual({
      code: null,
      message,
      action: null,
      errorId: null,
    });
  });
});
