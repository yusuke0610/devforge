import type { Page } from "@playwright/test";

import { mockSignedIn } from "./mocks";

/** 認証済み状態をセットアップする。ほかの API のモックより先に呼ぶ。 */
export async function setupAuth(page: Page) {
  await mockSignedIn(page);
}

/**
 * 認証済みレイアウトが表示され、ローディング状態が終了するまで待機する。
 */
export async function waitForAuthenticatedLayout(page: Page) {
  // サイドバータイトルが表示されるまで待つ
  await page.waitForSelector("text=DevForge", { timeout: 10_000 });
  // LoadingOverlay が消えるまで待つ（position:fixed でサイドバーを覆う可能性がある）
  await page.waitForSelector("[class*='loadingOverlay']", {
    state: "hidden",
    timeout: 10_000,
  });
}
