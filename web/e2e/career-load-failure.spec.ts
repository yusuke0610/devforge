import { expect, test } from "@playwright/test";

import { setupAuth, waitForAuthenticatedLayout } from "./helpers/auth";

/** 職務経歴書の読み込みに失敗したとき、空のフォームではなく再読み込みを案内すること。 */
test("読み込みに失敗したら再読み込みを案内し、回復後に保存済みの内容を表示する", async ({ page }) => {
  await setupAuth(page);
  await page.route("**/api/master-data/*", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "[]" }),
  );
  let available = false;
  await page.route("**/api/resumes/latest", (route) =>
    route.fulfill({
      status: available ? 200 : 503,
      contentType: "application/json",
      body: JSON.stringify(
        available
          ? {
              id: "resume-1",
              full_name: "山田 太郎",
              email: "yamada@example.com",
              github_url: "",
              career_summary: "",
              self_pr: "",
              experiences: [],
              qualifications: [],
            }
          : { code: "INTERNAL_ERROR", message: "サービスを一時的に利用できません。" },
      ),
    }),
  );

  await page.goto("/career");
  await waitForAuthenticatedLayout(page);
  await expect(page.getByRole("alert")).toContainText("サービスを一時的に利用できません。");
  await expect(page.getByPlaceholder("例: 山田 太郎")).toHaveCount(0);

  available = true;
  await page.getByRole("button", { name: "再読み込み" }).click();
  await expect(page.getByPlaceholder("例: 山田 太郎")).toHaveValue("山田 太郎");
});
