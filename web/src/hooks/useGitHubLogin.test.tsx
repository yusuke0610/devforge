import { act, renderHook, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ToastProvider } from "../components/ui/toast";
import { FALLBACK_MESSAGES } from "../constants/messages";
import { ApiError } from "../utils/appError";
import { useGitHubLogin } from "./useGitHubLogin";

const initiateGitHubLogin = vi.fn<(returnTo: string) => Promise<void>>();
vi.mock("../api", () => ({
  initiateGitHubLogin: (returnTo: string) => initiateGitHubLogin(returnTo),
}));

describe("useGitHubLogin", () => {
  beforeEach(() => vi.clearAllMocks());

  const setup = () => renderHook(() => useGitHubLogin(), { wrapper: ToastProvider });

  it("今のオリジンを戻り先にして開始し、GitHub へ移るまで移動中のままにする", async () => {
    initiateGitHubLogin.mockResolvedValue(undefined);
    const { result } = setup();
    expect(result.current.redirecting).toBe(false);

    await act(() => result.current.login());

    expect(initiateGitHubLogin).toHaveBeenCalledWith(window.location.origin);
    expect(result.current.redirecting).toBe(true);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each([
    ["API のエラーは、その理由", new ApiError({ message: "リクエストが多すぎます。" }), "リクエストが多すぎます。"],
    ["想定外の例外は、決まった文言", new TypeError("x is undefined"), FALLBACK_MESSAGES.GITHUB_LOGIN_START],
  ])("開始に失敗したら知らせて、もう一度押せる状態に戻す（%s）", async (_name, error, message) => {
    initiateGitHubLogin.mockRejectedValue(error);
    const { result } = setup();

    await act(() => result.current.login());
    expect(screen.getByRole("alert")).toHaveTextContent(message);
    expect(result.current.redirecting).toBe(false);

    // 続けて同じ理由で失敗しても、押すたびに知らせる
    await act(() => result.current.login());
    expect(screen.getAllByRole("alert")).toHaveLength(2);
  });

  it("サーバーのエラーでは、問い合わせに使うエラー ID も表示する", async () => {
    initiateGitHubLogin.mockRejectedValue(new ApiError({ message: "失敗しました。", errorId: "err-1" }));
    const { result } = setup();

    await act(() => result.current.login());

    expect(screen.getByRole("alert")).toHaveTextContent("err-1");
  });
});
