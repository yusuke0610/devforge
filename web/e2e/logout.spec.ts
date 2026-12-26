import { expect, test, type Page } from "@playwright/test";

import { setupAuth, waitForAuthenticatedLayout } from "./helpers/auth";
import { buildResume, mockResumeApi, mockSignedOut } from "./helpers/mocks";

/** ログアウト・セッション切れのあとに、経歴書の内容を画面とブラウザーに残すかどうか。 */

const fullName = (page: Page) => page.getByPlaceholder("例: 山田 太郎");
const savedDraft = (page: Page) => page.evaluate(() => sessionStorage.getItem("career_draft"));

async function logout(page: Page, status = 204) {
  await page.route("**/auth/logout", (route) => route.fulfill({ status }));
  await page.getByRole("button", { name: "e2e-test-user" }).click();
  await page.getByRole("button", { name: "ログアウト" }).click();
  await expect(page.getByRole("button", { name: "ログイン" })).toBeVisible();
}

test("ログアウトすると、編集中の内容も含めて経歴書が残らない", async ({ page }) => {
  await setupAuth(page);
  await mockResumeApi(page, buildResume());
  await page.goto("/career");
  await waitForAuthenticatedLayout(page);
  await expect(fullName(page)).toHaveValue("山田 太郎");
  await fullName(page).fill("山田 次郎");

  await logout(page);

  await expect(fullName(page)).toHaveValue("");
  await expect(page.getByText("サマリー")).toHaveCount(0);
  expect(await savedDraft(page)).toBeNull();
});

test("セッションが切れただけなら、編集中の内容が残る", async ({ page }) => {
  await setupAuth(page);
  await mockResumeApi(page, buildResume());
  await page.goto("/career");
  await waitForAuthenticatedLayout(page);
  await fullName(page).fill("山田 次郎");
  for (const url of ["**/api/resumes/resume-1", "**/auth/refresh"]) {
    await page.route(url, (route) => route.fulfill({ status: 401 }));
  }

  await page.getByRole("button", { name: "更新する" }).click();

  await expect(page.getByRole("button", { name: "ログイン", exact: true })).toBeVisible();
  await expect(fullName(page)).toHaveValue("山田 次郎");
  expect(await savedDraft(page)).toContain("山田 次郎");

  // エラーの通知からログインし直しても、編集中の内容を持ち越す
  await page.getByRole("alert").getByRole("button", { name: "ログインし直す" }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect(await savedDraft(page)).toContain("山田 次郎");
});

test("経歴書を読み込めないままログアウトしたら、ログイン前の入力は残る", async ({ page }) => {
  await mockSignedOut(page);
  await mockResumeApi(page, null);
  await page.goto("/career");
  await fullName(page).fill("ログイン前の入力");

  await setupAuth(page);
  await mockResumeApi(page, null);
  await page.route("**/api/resumes/latest", (route) => route.fulfill({ status: 503 }));
  await page.goto("/career");
  await expect(page.getByRole("alert")).toBeVisible();

  await logout(page);

  await expect(fullName(page)).toHaveValue("ログイン前の入力");
});

test("ログアウトに失敗したら知らせ、再読み込みしてもう一度ログアウトできる", async ({ page }) => {
  await setupAuth(page);
  await mockResumeApi(page, buildResume());
  await page.goto("/career");
  await waitForAuthenticatedLayout(page);
  const error = page.getByText("ログアウトを完了できませんでした");

  await logout(page, 500);
  await expect(error).toBeVisible();
  await expect(fullName(page)).toHaveValue("");

  await page.reload();
  await waitForAuthenticatedLayout(page);
  await logout(page);
  await expect(error).toHaveCount(0);
});
