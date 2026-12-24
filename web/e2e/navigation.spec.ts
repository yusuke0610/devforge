import { test, expect } from "@playwright/test";
import { setupAuth, waitForAuthenticatedLayout } from "./helpers/auth";
import { mockResumeApi } from "./helpers/mocks";

/**
 * サイドバーナビゲーション E2E テスト
 */

test.describe("認証済みユーザーのナビゲーション", () => {
  test.beforeEach(async ({ page }) => {
    await setupAuth(page);
    await mockResumeApi(page, null);
  });

  test("サイドバーが表示される", async ({ page }) => {
    await page.goto("/career");
    await waitForAuthenticatedLayout(page);

    // 部分一致で他要素と二重マッチしないよう exact 指定
    await expect(page.getByText("DevForge", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "職務経歴書" })).toBeVisible();
  });
});
