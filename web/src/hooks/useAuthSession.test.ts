import { renderHook, act, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { Provider } from "react-redux";
import { MemoryRouter, useLocation } from "react-router-dom";
import { configureStore } from "@reduxjs/toolkit";

import { FALLBACK_MESSAGES, LOGIN_ERROR_MESSAGES } from "../constants/messages";
import formCacheReducer, { setCache } from "../store/formCacheSlice";
import { useAuthSession } from "./useAuthSession";

/** ../api 全体をモック */
vi.mock("../api", () => ({
  getCurrentUser: vi.fn(),
  logout: vi.fn(),
  setOnUnauthorized: vi.fn(),
}));

/** formCache だけを持つ最小ストアを作る。 */
function makeStore() {
  return configureStore({ reducer: { formCache: formCacheReducer } });
}

/** ストアと MemoryRouter でラップする wrapper を生成する */
function makeWrapper(initialPath: string, store = makeStore()) {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return React.createElement(Provider, {
      store,
      children: React.createElement(MemoryRouter, { initialEntries: [initialPath] }, children),
    });
  };
}

describe("useAuthSession", () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let api: Record<string, any>;

  beforeEach(async () => {
    vi.clearAllMocks();
    sessionStorage.clear();
    api = await import("../api");
  });

  /** sessionStorage に保存された user が初期値として復元されること */
  it("sessionStorage に user があれば初期値として復元する", () => {
    sessionStorage.setItem(
      "auth_user",
      JSON.stringify({ username: "saved-user", isGitHubUser: true }),
    );

    const { result } = renderHook(() => useAuthSession(), {
      wrapper: makeWrapper("/career"),
    });

    expect(result.current.user).toEqual({ username: "saved-user", isGitHubUser: true });
    // 既に user があるので getCurrentUser は呼ばれない
    expect(api.getCurrentUser).not.toHaveBeenCalled();
  });

  /** 公開パス（/login）では user=null でも authLoading=false が初期値であること */
  it("公開パスでは user=null でも authLoading=false で getCurrentUser を呼ばない", async () => {
    const { result } = renderHook(() => useAuthSession(), {
      wrapper: makeWrapper("/login"),
    });

    await waitFor(() => {
      expect(result.current.authLoading).toBe(false);
    });
    expect(api.getCurrentUser).not.toHaveBeenCalled();
  });

  /** URL は誰でも作れるため、決まった値だけを文言に変えて渡すこと */
  it.each([
    ["state_mismatch", LOGIN_ERROR_MESSAGES.state_mismatch],
    ["偽の案内", null],
  ])("URL の github_error=%s を、画面に出す文言に変える", async (code, message) => {
    const { result } = renderHook(
      () => ({ session: useAuthSession(), search: useLocation().search }),
      { wrapper: makeWrapper(`/login?github_error=${code}&tab=1`) },
    );

    await waitFor(() => expect(result.current.search).toBe("?tab=1"));
    expect(result.current.session.githubError).toBe(message);
  });

  /** 保護パスで user=null なら getCurrentUser でセッション復元を試みる */
  it("保護パスで user=null なら getCurrentUser を呼んでセッション復元する", async () => {
    api.getCurrentUser.mockResolvedValue({
      username: "fetched-user",
      is_github_user: false,
    });

    const { result } = renderHook(() => useAuthSession(), {
      wrapper: makeWrapper("/career"),
    });

    await waitFor(() => {
      expect(result.current.user).toEqual({
        username: "fetched-user",
        isGitHubUser: false,
      });
    });

    // sessionStorage にも書き戻されること
    const stored = sessionStorage.getItem("auth_user");
    expect(stored).toBeTruthy();
    const parsed = JSON.parse(stored as string);
    expect(parsed).toEqual({ username: "fetched-user", isGitHubUser: false });
  });

  /**
   * handleLogout 後は justLoggedOut ref が立ち、後続の effect で getCurrentUser を呼ばないこと。
   * 「ログアウト直後にセッション復元が走って一瞬ログイン状態が復活する」race を直接守る。
   */
  it("handleLogout 後に getCurrentUser が呼ばれない（race 防止）", async () => {
    sessionStorage.setItem(
      "auth_user",
      JSON.stringify({ username: "active-user", isGitHubUser: true }),
    );
    api.logout.mockResolvedValue(undefined);
    api.getCurrentUser.mockResolvedValue({
      username: "should-not-be-restored",
      is_github_user: true,
    });

    const { result } = renderHook(() => useAuthSession(), {
      wrapper: makeWrapper("/career"),
    });

    await waitFor(() => {
      expect(result.current.user).not.toBeNull();
    });

    await act(async () => {
      await result.current.handleLogout();
    });

    // user は null に
    expect(result.current.user).toBeNull();
    // sessionStorage もクリア
    expect(sessionStorage.getItem("auth_user")).toBeNull();
    // ログアウト後の effect で getCurrentUser が走らないこと（race 防止）
    await waitFor(() => {
      expect(result.current.authLoading).toBe(false);
    });
    expect(api.getCurrentUser).not.toHaveBeenCalled();
  });

  /** サーバー側にセッションが残っているのに、ログアウトできたと誤解させないこと */
  it("ログアウトに失敗したらエラーを返し、次に成功したら消す", async () => {
    api.logout.mockRejectedValueOnce(new Error("failed")).mockResolvedValueOnce(undefined);
    const { result } = renderHook(() => useAuthSession(), { wrapper: makeWrapper("/career") });

    await act(() => result.current.handleLogout());
    expect(result.current.logoutError).toBe(FALLBACK_MESSAGES.LOGOUT);

    await act(() => result.current.handleLogout());
    expect(result.current.logoutError).toBeNull();
  });

  describe("経歴書の後始末", () => {
    /** ログイン済みで、経歴書のキャッシュがある状態にする。 */
    function setupWithResume() {
      sessionStorage.setItem(
        "auth_user",
        JSON.stringify({ username: "active-user", isGitHubUser: true }),
      );
      const store = makeStore();
      store.dispatch(setCache({ key: "career", form: { full_name: "山田太郎" }, documentId: "r1" }));
      const hook = renderHook(() => useAuthSession(), { wrapper: makeWrapper("/career", store) });
      const expireSession = api.setOnUnauthorized.mock.calls[0][0] as () => void;
      return { store, expireSession, ...hook };
    }

    it.each([
      ["成功", () => Promise.resolve()],
      ["失敗", () => Promise.reject(new Error("サーバーに接続できません"))],
    ])("ログアウトの API が%sしても、キャッシュを消して画面を作り直させる", async (_name, respond) => {
      api.logout.mockImplementation(respond);
      const { result, store } = setupWithResume();
      const before = result.current.logoutCount;

      await act(() => result.current.handleLogout());

      expect(store.getState().formCache.career).toBeUndefined();
      expect(result.current.logoutCount).toBe(before + 1);
    });

    it("ログアウトの処理中に別の API が 401 を返しても、画面を作り直すまでログイン中のままにする", async () => {
      let finishLogout!: () => void;
      api.logout.mockReturnValue(new Promise<void>((resolve) => (finishLogout = resolve)));
      const { result, expireSession } = setupWithResume();
      const before = result.current.logoutCount;

      let loggedOut!: Promise<void>;
      act(() => {
        loggedOut = result.current.handleLogout();
      });
      act(() => expireSession());

      // 先に未ログインへ切り替わると、入力欄に残る経歴書が下書きとして退避されてしまう
      expect(result.current.user).not.toBeNull();

      await act(async () => {
        finishLogout();
        await loggedOut;
      });
      expect(result.current.user).toBeNull();
      expect(result.current.logoutCount).toBe(before + 1);
    });

    it("セッションが切れただけなら、編集中の内容を失わないよう何も消さない", () => {
      const { result, store, expireSession } = setupWithResume();
      const before = result.current.logoutCount;

      act(() => expireSession());

      expect(result.current.user).toBeNull();
      expect(store.getState().formCache.career).toBeDefined();
      expect(result.current.logoutCount).toBe(before);
    });
  });

  /** handleLoginSuccess で user state と sessionStorage が両方更新されること */
  it("handleLoginSuccess で user と sessionStorage が更新される", async () => {
    const { result } = renderHook(() => useAuthSession(), {
      wrapper: makeWrapper("/login"),
    });

    await waitFor(() => {
      expect(result.current.authLoading).toBe(false);
    });

    act(() => {
      result.current.handleLoginSuccess({
        username: "new-user",
        is_github_user: true,
      });
    });

    expect(result.current.user).toEqual({ username: "new-user", isGitHubUser: true });
    const stored = JSON.parse(sessionStorage.getItem("auth_user") as string);
    expect(stored).toEqual({ username: "new-user", isGitHubUser: true });
  });
});
