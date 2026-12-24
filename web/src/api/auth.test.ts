import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getCurrentUser } from "./auth";
import { setOnUnauthorized } from "./client";

const json = (status: number, body: unknown = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("api/auth getCurrentUser", () => {
  const onUnauthorized = vi.fn();
  const user = { username: "octocat", is_github_user: true };

  beforeEach(() => setOnUnauthorized(onUnauthorized));

  afterEach(() => {
    setOnUnauthorized(() => {});
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("アクセストークンの期限が切れていても、更新してログイン状態を復元する", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json(401))
      .mockResolvedValueOnce(json(200))
      .mockResolvedValueOnce(json(200, user));
    vi.stubGlobal("fetch", fetchMock);

    await expect(getCurrentUser()).resolves.toEqual(user);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(["/auth/me", "/auth/refresh", "/auth/me"]);
  });

  it("更新もできなければ未ログインとして null を返す", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => json(401)));

    await expect(getCurrentUser()).resolves.toBeNull();
    // 初回訪問でも通る経路なので、「セッションが切れた」とは扱わない
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it("サーバー障害は未ログインと区別して例外にする", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json(500)));

    await expect(getCurrentUser()).rejects.toThrow();
  });
});
