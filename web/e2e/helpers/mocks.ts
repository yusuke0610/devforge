import type { Page } from "@playwright/test";

/**
 * API のモック。
 *
 * Playwright のルートは後から登録したものが優先される。そのため、最初に `mockSignedIn`
 * （`setupAuth` が呼ぶ）か `mockSignedOut` を呼んで全 API を 404 にし、その後に個別の API を
 * 登録する。同じ API を登録し直すと、後の応答に変わる。
 */

const NOT_FOUND = { code: "NOT_FOUND", message: "not found" };

/** 指定した URL への応答を JSON で固定する。 */
async function mockJson(page: Page, url: string, body: unknown, status = 200) {
  await page.route(url, (route) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }),
  );
}

// backend への全リクエストを 404 にする（モックし忘れた API で LoadingOverlay が残るのを防ぐ）。
// 「/api/ を含む URL」で絞ると Vite が配る src/api/*.ts にも一致して壊れるため、ホスト名で絞る。
async function mockBackendNotFound(page: Page) {
  await mockJson(page, "http://localhost:8000/**", NOT_FOUND, 404);
}

/** ログイン済みにする。ほかの API は 404 になる。 */
export async function mockSignedIn(page: Page) {
  await mockBackendNotFound(page);
  await mockJson(page, "**/auth/me", { username: "e2e-test-user", is_github_user: true });
}

/** 未ログインにする。ほかの API は 404 になる。 */
export async function mockSignedOut(page: Page) {
  await mockBackendNotFound(page);
  await mockJson(page, "**/auth/me", { detail: "Unauthorized" }, 401);
}

/** GitHub ログインの開始をモックする。戻り値の関数は、開始 API が呼ばれた URL（未呼び出しなら null）を返す。 */
export async function mockGitHubLogin(page: Page): Promise<() => string | null> {
  let requestedUrl: string | null = null;
  await page.route("**/auth/github/login-url*", (route) => {
    requestedUrl = route.request().url();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        authorization_url: "http://localhost:5173/mock-github-oauth",
        state: "mock-state",
      }),
    });
  });
  await page.route("**/mock-github-oauth*", (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: "<html></html>" }),
  );
  return () => requestedUrl;
}

/** 保存済みの職務経歴書。変えたい項目だけ渡す。 */
export function buildResume(overrides: Record<string, unknown> = {}) {
  return {
    id: "resume-1",
    full_name: "山田 太郎",
    email: "yamada@example.com",
    github_url: "",
    career_summary: "サマリー",
    self_pr: "自己PR",
    experiences: [],
    qualifications: [],
    ...overrides,
  };
}

/** 職務経歴書の画面が使う API をモックする。`resume` が null なら未登録（404）にする。 */
export async function mockResumeApi(page: Page, resume: ReturnType<typeof buildResume> | null) {
  await mockJson(page, "**/api/master-data/qualification", []);
  await mockJson(page, "**/api/master-data/technology-stack", []);
  await mockJson(page, "**/api/resumes/latest", resume ?? NOT_FOUND, resume ? 200 : 404);
}
