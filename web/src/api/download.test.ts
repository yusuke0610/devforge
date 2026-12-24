import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setOnUnauthorized } from "./client";
import { downloadBlob, getBlobUrl } from "./download";

const pdf = () => new Response("%PDF", { status: 200 });
const json = (status: number, body: unknown = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const operations = [
  { name: "downloadBlob", run: () => downloadBlob("/api/resumes/1/pdf", "resume.pdf") },
  { name: "getBlobUrl", run: () => getBlobUrl("/api/resumes/1/pdf") },
];

describe.each(operations)("api/download $name", ({ run }) => {
  const onUnauthorized = vi.fn();
  const createObjectURL = vi.fn(() => "blob:resume");

  beforeEach(() => {
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    setOnUnauthorized(onUnauthorized);
  });

  afterEach(() => {
    setOnUnauthorized(() => {});
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it("アクセストークンの期限が切れていても、更新してから取得する", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json(401))
      .mockResolvedValueOnce(json(200))
      .mockResolvedValueOnce(pdf());
    vi.stubGlobal("fetch", fetchMock);

    await run();

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "/api/resumes/1/pdf",
      "/auth/refresh",
      "/api/resumes/1/pdf",
    ]);
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it("更新にも失敗したら、未ログインへ切り替えて認証エラーを返す", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => json(401)));

    await expect(run()).rejects.toMatchObject({ code: "AUTH_REQUIRED" });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it("backend のメッセージとエラー ID を保持する", async () => {
    const body = { code: "INTERNAL_ERROR", message: "PDF を生成できませんでした。", error_id: "err-1" };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json(500, body)));

    await expect(run()).rejects.toMatchObject({ message: body.message, errorId: "err-1" });
  });

  it("通信できないときは接続エラーを返す", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));

    await expect(run()).rejects.toThrow("サーバーに接続できません");
  });
});
