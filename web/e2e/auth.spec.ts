import { test, expect, type Locator, type Page } from "@playwright/test";

import { setupAuth, waitForAuthenticatedLayout } from "./helpers/auth";
import { buildResume, mockGitHubLogin, mockResumeApi, mockSignedOut } from "./helpers/mocks";

/**
 * 認証フロー E2E テスト
 *
 * 動線方針: 未ログインでも職務経歴書を入力でき（お試し入力）、保存時にログインを促す。
 * `/career` はログイン強制せず、`/login` は明示ログイン・OAuth エラー着地用に残す。
 */

test.describe("未認証ユーザー（お試し入力）", () => {
  test("ルート / は /login ではなく職務経歴書のお試し入力画面を表示する", async ({ page }) => {
    await mockSignedOut(page);

    await page.goto("/");

    // /login へリダイレクトされず、職務経歴書フォームが表示される
    await expect(page.getByRole("heading", { name: "職務経歴書" })).toBeVisible();
    await expect(page).toHaveURL(/\/career/);
    // 氏名を入力できる（お試し入力）
    await page.getByPlaceholder("例: 山田 太郎").fill("山田太郎");
    await expect(page.getByPlaceholder("例: 山田 太郎")).toHaveValue("山田太郎");

    // サイドバー: ユーザーメニュー位置にログイントリガーが表示される
    await expect(page.getByRole("button", { name: "ログイン" })).toBeVisible();
  });

  test("未ログインでプレビューを押すとログイン促進モーダルが出る", async ({ page }) => {
    await mockSignedOut(page);

    await page.goto("/career");
    await page.getByRole("button", { name: "プレビュー" }).click();
    await expect(
      page.getByRole("heading", { name: "ログインして保存しましょう" }),
    ).toBeVisible();
  });

  test("未ログインで保存しようとするとログイン促進モーダルが出る", async ({ page }) => {
    await mockSignedOut(page);
    const loginRequestUrl = await mockGitHubLogin(page);

    await page.goto("/career");
    await page.getByPlaceholder("例: 山田 太郎").fill("山田太郎");
    await page.getByRole("button", { name: "保存する" }).click();

    // ログイン促進モーダルが表示される
    await expect(
      page.getByRole("heading", { name: "ログインして保存しましょう" }),
    ).toBeVisible();

    // 入力ドラフトが sessionStorage に退避される（ログイン往復で失わないため）
    expect(
      await page.evaluate(() => sessionStorage.getItem("career_draft")),
    ).toContain("山田太郎");

    // モーダルの GitHub ログインで OAuth 開始 URL が呼ばれる
    await page.getByRole("button", { name: "GitHubでログイン" }).click();
    await expect.poll(loginRequestUrl).not.toBeNull();
    expect(loginRequestUrl()).toContain("/auth/github/login-url");
    expect(loginRequestUrl()).toContain("return_to=");
  });

  test("退避ドラフトはログイン後に自動保存され失われない（新規ユーザー）", async ({ page }) => {
    // 認証済み（サイドバー付き）状態をセットアップ。
    await setupAuth(page);
    // 新規ユーザー（既存の経歴書なし）。未モックの /api/* が実 backend に届いて 401 が返ると
    // 匿名へ戻ってしまうため、画面が使う API をすべて塞ぐ。
    await mockResumeApi(page, null);
    // 自動保存の POST を捕捉する。
    let createdName: string | null = null;
    await page.route("**/api/resumes", (route) => {
      if (route.request().method() === "POST") {
        createdName = route.request().postDataJSON()?.full_name ?? null;
        return route.fulfill({
          status: 201,
          contentType: "application/json",
          body: JSON.stringify(buildResume({ id: "new-resume-id", full_name: createdName ?? "" })),
        });
      }
      return route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
    });

    // ログイン往復から復帰した状態を再現するため、アプリ起動前にドラフトを sessionStorage へ仕込む。
    await page.addInitScript(() => {
      sessionStorage.setItem(
        "career_draft",
        JSON.stringify({
          full_name: "山田太郎",
          email: "yamada@example.com",
          github_url: "",
          career_summary: "テスト要約",
          self_pr: "テスト自己PR",
          experiences: [
            {
              company: "株式会社テスト",
              business_description: "受託開発",
              start_date: "2020-04",
              end_date: null,
              is_current: true,
              is_it_company: true,
              description: "",
              employee_count: "100",
              capital: "1",
              capital_unit: "万円",
              clients: [],
            },
          ],
          qualifications: [],
        }),
      );
    });

    await page.goto("/career");
    await waitForAuthenticatedLayout(page);
    // サイドバーのナビゲーション（認証済みレイアウト専用）が出ていることを確認する。
    await expect(page.getByRole("link", { name: "職務経歴書" })).toBeVisible();

    // 退避ドラフトが自動保存（POST）され、入力した氏名が送られる。
    await expect.poll(() => createdName).toBe("山田太郎");
    // フォームにも氏名が反映され、入力は失われていない。
    await expect(page.getByPlaceholder("例: 山田 太郎")).toHaveValue("山田太郎");
    // 退避領域は消費後に破棄される。
    await expect
      .poll(() => page.evaluate(() => sessionStorage.getItem("career_draft")))
      .toBeNull();
  });
});

test.describe("ログイン画面", () => {
  test("/login の GitHubでログインボタンを押すと /auth/github/login-url が呼ばれる", async ({
    page,
  }) => {
    await mockSignedOut(page);
    const loginRequestUrl = await mockGitHubLogin(page);

    await page.goto("/login");
    await page.getByRole("button", { name: "GitHubでログイン" }).click();
    await expect.poll(loginRequestUrl).not.toBeNull();
    expect(loginRequestUrl()).toContain("/auth/github/login-url");
    expect(loginRequestUrl()).toContain("return_to=");
  });

  test("GitHub の画面で取り消して戻ると、完了しなかったことを日本語で伝える", async ({ page }) => {
    await mockSignedOut(page);

    await page.goto("/github/callback?error=access_denied&state=mock-state");

    await expect(page.getByRole("alert")).toContainText("GitHub ログインが完了しませんでした");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("URL に書かれた任意の文字列は表示しない", async ({ page }) => {
    await mockSignedOut(page);

    await page.goto("/login?github_error=evil-message");

    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("button", { name: "GitHubでログイン" })).toBeVisible();
    await expect(page.getByText("evil-message")).toHaveCount(0);
  });
});

test.describe("ログインを開始できなかったとき", () => {
  const message = "リクエストが多すぎます。しばらくしてからお試しください。";

  test.beforeEach(async ({ page }) => {
    await mockSignedOut(page);
    await page.route("**/auth/github/login-url*", (route) =>
      route.fulfill({
        status: 429,
        contentType: "application/json",
        body: JSON.stringify({ code: "RATE_LIMITED", message }),
      }),
    );
  });

  /** 理由が出て、閉じた後にもう一度ログインを押せることを確かめる。 */
  async function expectFailureThenRetry(page: Page, loginButton: Locator) {
    await expect(page.getByRole("alert")).toContainText(message);
    await page.getByRole("button", { name: "通知を閉じる" }).click();
    await expect(page.getByRole("alert")).toHaveCount(0);

    await loginButton.click();
    await expect(page.getByRole("alert")).toContainText(message);
  }

  test("ログイン画面", async ({ page }) => {
    await page.goto("/login");
    const loginButton = page.getByRole("button", { name: "GitHubでログイン" });
    await loginButton.click();

    await expectFailureThenRetry(page, loginButton);
  });

  test("ログインを促すモーダル", async ({ page }) => {
    await page.goto("/career");
    await page.getByRole("button", { name: "プレビュー" }).click();
    const loginButton = page.getByRole("dialog").getByRole("button", { name: "GitHubでログイン" });
    await loginButton.click();

    await expectFailureThenRetry(page, loginButton);
  });
});
