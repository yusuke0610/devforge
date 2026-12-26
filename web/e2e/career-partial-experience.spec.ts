import { test, expect } from "@playwright/test";
import { setupAuth, waitForAuthenticatedLayout } from "./helpers/auth";
import { buildResume, mockResumeApi } from "./helpers/mocks";

/**
 * 入力途中の職務経歴を保存しようとしたときの E2E。
 * 会社名などが空のまま案件だけを入力すると、保存成功と表示されながら案件が消えていた不具合の再発防止。
 */
test("会社名が空のまま案件だけ入力して保存すると、エラーを出し、案件は消えない", async ({ page }) => {
  await setupAuth(page);
  await mockResumeApi(page, buildResume());
  let updateCount = 0;
  await page.route("**/api/resumes/resume-1", (route) => {
    updateCount += 1;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ...buildResume(), ...route.request().postDataJSON() }),
    });
  });

  await page.goto("/career");
  await waitForAuthenticatedLayout(page);
  await page.getByRole("button", { name: "プロジェクトを追加" }).click();
  const modal = page.getByRole("dialog");
  await modal.getByLabel("プロジェクト名").fill("基幹システム刷新");
  await page.keyboard.press("Escape");
  await expect(modal).toBeHidden();

  await page.getByRole("button", { name: "更新する" }).click();

  await expect(page.getByText("職務経歴は会社名、事業内容、開始年月を入力してください。")).toBeVisible();
  await expect(page.getByLabel("会社名")).toBeFocused();
  await expect(page.getByText("基幹システム刷新")).toBeVisible();
  expect(updateCount).toBe(0);
});

test("体制の役割だけを選んで保存すると、モーダルを開いて人数の欄を示す", async ({ page }) => {
  await setupAuth(page);
  await mockResumeApi(page, buildResume());

  await page.goto("/career");
  await waitForAuthenticatedLayout(page);
  await page.getByLabel("会社名").fill("株式会社テスト");
  await page.getByLabel("事業内容").fill("受託開発");
  await page.getByLabel("開始").fill("2020-04");
  await page.getByLabel("在職の有無").selectOption("current");
  await page.getByRole("button", { name: "プロジェクトを追加" }).click();
  const modal = page.getByRole("dialog");
  await modal.getByLabel("開始").fill("2020-04");
  await modal.getByLabel("参画状況").selectOption("current");
  await modal.getByRole("button", { name: "+ 役割を追加" }).click();
  await modal.getByLabel("1 件目の役割").selectOption({ index: 1 });
  await page.keyboard.press("Escape");
  await expect(modal).toBeHidden();

  await page.getByRole("button", { name: "更新する" }).click();

  const error = modal.getByText("体制は役割と人数を両方入力してください。");
  await expect(modal.getByLabel("1 件目の人数")).toBeFocused();
  await expect(error).toBeVisible();

  await modal.getByLabel("1 件目の人数").fill("2");
  await expect(error).toBeHidden();
});

test("プロジェクトの開始年月が空のまま保存すると、モーダルの中で理由を示す", async ({ page }) => {
  await setupAuth(page);
  await mockResumeApi(page, buildResume());

  await page.goto("/career");
  await waitForAuthenticatedLayout(page);
  await page.getByLabel("会社名").fill("株式会社テスト");
  await page.getByLabel("事業内容").fill("受託開発");
  await page.getByLabel("開始").fill("2020-04");
  await page.getByLabel("在職の有無").selectOption("current");
  await page.getByRole("button", { name: "プロジェクトを追加" }).click();
  const modal = page.getByRole("dialog");
  await modal.getByLabel("プロジェクト名").fill("基幹システム刷新");
  await page.keyboard.press("Escape");
  await expect(modal).toBeHidden();

  await page.getByRole("button", { name: "更新する" }).click();

  const error = modal.getByText("プロジェクトの開始年月を入力してください。");
  await expect(modal.getByLabel("開始")).toBeFocused();
  await expect(error).toBeVisible();

  await modal.getByLabel("開始").fill("2020-04");
  await expect(error).toBeHidden();
});
