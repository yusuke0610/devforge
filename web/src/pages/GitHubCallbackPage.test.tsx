import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GITHUB_OAUTH_STATE_STORAGE_KEY } from "../api/auth";
import { loginErrorPath } from "../utils/loginError";
import GitHubCallbackPage from "./GitHubCallbackPage";

const handleGitHubCallback = vi.fn();
vi.mock("../api/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/auth")>()),
  handleGitHubCallback: (...args: unknown[]) => handleGitHubCallback(...args),
}));

function CurrentPath() {
  const { pathname, search } = useLocation();
  return <p data-testid="path">{pathname + search}</p>;
}

describe("GitHubCallbackPage", () => {
  const onLoginSuccess = vi.fn();
  const user = { username: "octocat", is_github_user: true };

  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.setItem(GITHUB_OAUTH_STATE_STORAGE_KEY, "state-1");
  });

  /** GitHub から戻った画面を開き、最後に移動した先を返す。 */
  async function openCallback(query: string) {
    render(
      <MemoryRouter initialEntries={[`/github/callback${query}`]}>
        <Routes>
          <Route
            path="/github/callback"
            element={<GitHubCallbackPage onLoginSuccess={onLoginSuccess} />}
          />
          <Route path="*" element={<CurrentPath />} />
        </Routes>
      </MemoryRouter>,
    );
    return (await screen.findByTestId("path")).textContent;
  }

  it("ログインできたら経歴書の画面へ移る", async () => {
    handleGitHubCallback.mockResolvedValue(user);

    expect(await openCallback("?code=code-1&state=state-1")).toBe("/career");
    expect(handleGitHubCallback).toHaveBeenCalledWith("code-1", "state-1");
    await waitFor(() => expect(onLoginSuccess).toHaveBeenCalledWith(user));
  });

  it("GitHub の画面で取り消したら、完了しなかったことをログイン画面に伝える", async () => {
    expect(await openCallback("?error=access_denied&state=state-1")).toBe(
      loginErrorPath("invalid_callback"),
    );
    expect(handleGitHubCallback).not.toHaveBeenCalled();
  });

  it("自分が始めたログインでなければ、認証に進まない", async () => {
    expect(await openCallback("?code=code-1&state=other")).toBe(loginErrorPath("state_mismatch"));
    expect(handleGitHubCallback).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(GITHUB_OAUTH_STATE_STORAGE_KEY)).toBeNull();
  });

  it("認証に失敗したら、失敗したことをログイン画面に伝える", async () => {
    handleGitHubCallback.mockRejectedValue(new Error("失敗"));

    expect(await openCallback("?code=code-1&state=state-1")).toBe(
      loginErrorPath("authentication_failed"),
    );
    expect(onLoginSuccess).not.toHaveBeenCalled();
  });
});
