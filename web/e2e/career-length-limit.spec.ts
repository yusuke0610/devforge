import { test, expect, type Page } from "@playwright/test";
import { setupAuth, waitForAuthenticatedLayout } from "./helpers/auth";
import { buildResume, mockResumeApi } from "./helpers/mocks";

/**
 * 文字数の上限を超えて保存しようとしたときの E2E。
 * 「入力内容を確認してください。」としか出ず、どの項目を直せばよいか分からなかった不具合の再発防止。
 */
async function openCareerForm(page: Page, saved = buildResume()) {
  await setupAuth(page);
  await mockResumeApi(page, saved);
  const updates: unknown[] = [];
  await page.route("**/api/resumes/resume-1", (route) => {
    updates.push(route.request().postDataJSON());
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ...saved, ...route.request().postDataJSON() }),
    });
  });
  await page.goto("/career");
  await waitForAuthenticatedLayout(page);
  return updates;
}

test("自己PRが上限を超えると、項目と上限を示して入力欄を開き、直せば保存できる", async ({ page }) => {
  const updates = await openCareerForm(page);
  await page.getByRole("button", { name: "自己PR" }).click();
  const modal = page.getByRole("dialog");
  await modal.getByRole("textbox").fill("あ".repeat(2001));
  await page.keyboard.press("Escape");
  await expect(modal).toBeHidden();

  await page.getByRole("button", { name: "更新する" }).click();

  const message = "自己PRは2000文字以内で入力してください（空白・記号を含めて現在2001文字）。";
  await expect(modal.getByText(message)).toBeVisible();
  await expect(modal.getByRole("textbox")).toBeFocused();
  expect(updates).toHaveLength(0);

  await modal.getByRole("textbox").fill("あ".repeat(2000));
  await expect(modal.getByText(message)).toBeHidden();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "更新する" }).click();
  await expect.poll(() => updates).toHaveLength(1);
});

test("プロジェクトの項目が上限を超えると、そのプロジェクトを開いて入力欄を示す", async ({ page }) => {
  const updates = await openCareerForm(
    page,
    buildResume({
      experiences: [
        {
          company: "サンプル株式会社",
          business_description: "受託開発",
          start_date: "2020-04",
          end_date: null,
          is_current: true,
          employee_count: "",
          capital: "",
          is_it_company: true,
          description: "",
          clients: [],
        },
      ],
    }),
  );
  await page.getByRole("button", { name: "プロジェクトを追加" }).click();
  const modal = page.getByRole("dialog");
  await modal.getByLabel("開始").fill("2020-04");
  await modal.getByLabel("参画状況").selectOption({ label: "参画中" });
  await modal.getByLabel("役割").first().fill("あ".repeat(201));
  await page.keyboard.press("Escape");
  await expect(modal).toBeHidden();

  await page.getByRole("button", { name: "更新する" }).click();

  await expect(
    modal.getByText("プロジェクトの役割は200文字以内で入力してください（空白・記号を含めて現在201文字）。"),
  ).toBeVisible();
  await expect(modal.getByLabel("役割").first()).toBeFocused();
  expect(updates).toHaveLength(0);
});
