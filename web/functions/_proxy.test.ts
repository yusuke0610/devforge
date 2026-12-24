// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onRequest as api } from "./api/[[path]]";
import { onRequest as auth } from "./auth/[[path]]";
import { onRequest as health } from "./health";

const SITE = "https://devforge.pages.dev";
const env = { CLOUD_RUN_URL: "https://api.example.run.app/", INTERNAL_SECRET: "s3cret" };

const fetchMock = vi.fn<typeof fetch>();

/** 転送先へ送ったリクエストを取り出す。 */
function sentRequest(): Request {
  return fetchMock.mock.calls[0][0] as Request;
}

beforeEach(() => {
  fetchMock.mockResolvedValue(new Response("ok"));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

describe("Cloud Run への転送", () => {
  it.each([
    [api, "/api/resumes?q=1"],
    [auth, "/auth/me"],
    [health, "/health"],
  ])("パスとクエリを保って転送する（%#）", async (onRequest, path) => {
    await onRequest({ request: new Request(SITE + path), env });

    expect(sentRequest().url).toBe(`https://api.example.run.app${path}`);
  });

  it("メソッド・本文・Cookie をそのまま渡す", async () => {
    const request = new Request(`${SITE}/api/resumes`, {
      method: "POST",
      body: '{"a":1}',
      headers: { cookie: "session=x", "content-type": "application/json" },
    });

    await api({ request, env });

    const sent = sentRequest();
    expect(sent.method).toBe("POST");
    expect(sent.headers.get("cookie")).toBe("session=x");
    expect(await sent.text()).toBe('{"a":1}');
  });

  it("秘密値と利用者の IP を付け、送信者が書いた同名のヘッダーは上書きする", async () => {
    const request = new Request(`${SITE}/api/resumes`, {
      headers: {
        "CF-Connecting-IP": "203.0.113.1",
        "X-Client-IP": "198.51.100.1",
        "X-Internal-Secret": "forged",
      },
    });

    await api({ request, env });

    expect(sentRequest().headers.get("X-Internal-Secret")).toBe("s3cret");
    expect(sentRequest().headers.get("X-Client-IP")).toBe("203.0.113.1");
  });

  it("利用者の IP が分からないときは、送信者が書いた値を残さない", async () => {
    const request = new Request(`${SITE}/api/resumes`, {
      headers: { "X-Client-IP": "198.51.100.1" },
    });

    await api({ request, env });

    expect(sentRequest().headers.get("X-Client-IP")).toBeFalsy();
  });

  it("パスに別のホスト名を書かれても、転送先は変わらない", async () => {
    await api({ request: new Request(`${SITE}//evil.example/api/x`), env });

    expect(new URL(sentRequest().url).origin).toBe("https://api.example.run.app");
  });

  it("リダイレクトは追わず、応答をそのまま返す", async () => {
    const upstream = new Response(null, { status: 307, headers: { location: "/login" } });
    fetchMock.mockResolvedValue(upstream);

    const response = await api({ request: new Request(`${SITE}/auth/x`), env });

    expect(response).toBe(upstream);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ redirect: "manual" });
  });

  it("CLOUD_RUN_URL が未設定なら、転送せずに失敗する", async () => {
    const request = new Request(`${SITE}/api/resumes`);

    await expect(api({ request, env: { INTERNAL_SECRET: "s3cret" } })).rejects.toThrow(
      "CLOUD_RUN_URL",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
