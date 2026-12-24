import { test, expect, type Page } from "@playwright/test";
import { setupAuth, waitForAuthenticatedLayout } from "./helpers/auth";
import { buildResume, mockResumeApi } from "./helpers/mocks";

/**
 * 職務経歴書の未保存マーク（🔴）E2E。
 *
 * シナリオ:
 * 1. 職務経歴書を開く → 🔴 なし
 * 2. 氏名を編集 → 氏名横と保存ボタン横に 🔴
 * 3. 保存（PUT /api/resumes/{id}）→ baseline 更新で 🔴 が全消失
 */

const EXPERIENCE = {
  company: "株式会社A",
  business_description: "受託開発",
  start_date: "2020-04",
  end_date: null,
  is_current: true,
  employee_count: "100",
  capital: "1",
  clients: [] as unknown[],
};

/** 保存済みの経歴書を開ける状態にし、更新（PUT）は送られた内容をそのまま返す。 */
async function setupResumeApi(page: Page) {
  const resume = buildResume({ experiences: [EXPERIENCE] });
  await mockResumeApi(page, resume);
  await page.route("**/api/resumes/resume-1", async (route) => {
    if (route.request().method() !== "PUT") return route.fallback();
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ...resume, ...route.request().postDataJSON() }),
    });
  });
}

test.describe("職務経歴書 未保存マーク", () => {
  test.beforeEach(async ({ page }) => {
    await setupAuth(page);
    await setupResumeApi(page);
  });

  test("ProjectModal でフィールドを編集すると即時にフォームへ反映され 🔴 が出る", async ({ page }) => {
    // 経歴書を、案件を 1 件持つものに差し替える
    const project = {
      name: "既存プロジェクト",
      start_date: "2021-04",
      end_date: "2022-03",
      is_current: false,
      role: "Eng",
      description: "",
      team: { total: "5", members: [] },
      technology_stacks: [],
      phases: [],
    };
    const client = { name: "クライアントA", has_client: true, projects: [project] };
    await mockResumeApi(
      page,
      buildResume({ experiences: [{ ...EXPERIENCE, clients: [client] }] }),
    );

    await page.goto("/career");
    await waitForAuthenticatedLayout(page);

    // 初期状態: dirty なし
    await expect(page.getByTestId("dirty-dot")).toHaveCount(0);

    // プロジェクト「編集」ボタンを押す（自己PR/職務要約の編集ボタンと区別するため完全一致）
    await page.getByRole("button", { name: "編集", exact: true }).click();

    // モーダル内のプロジェクト名を変更（入力は即時にフォームへ反映される）
    const projectNameInput = page.getByPlaceholder("例: エネルギー業界 IoT Web API アプリ新規開発");
    await projectNameInput.fill("既存プロジェクト改");

    // 即時反映により、モーダル背後のフォーム側に未保存マーク 🔴 が現れる
    // （即時保存化に伴いモーダル内には 🔴 を出さない設計）
    await expect(page.getByTestId("dirty-dot").first()).toBeVisible();
  });

  test("新規ユーザー（DB データなし）で氏名を編集すると 🔴 が表示される", async ({ page }) => {
    // 初回ログインで職務経歴データがないユーザー（loadLatest が 404）を再現
    await mockResumeApi(page, null);

    await page.goto("/career");
    await waitForAuthenticatedLayout(page);

    // 初期状態: baseline が初期空フォームに確定するため、編集前は 🔴 なし
    await expect(page.getByTestId("dirty-dot")).toHaveCount(0);

    // 氏名を入力 → 初期空フォーム ("") と比較して dirty に
    await page.getByPlaceholder("例: 山田 太郎").fill("テスト 太郎");
    await expect(page.getByTestId("dirty-dot").first()).toBeVisible();
  });

  test("新規ユーザー（DB データなし）でフォーム編集しても React の setState 警告が出ない", async ({
    page,
  }) => {
    // /api/resumes/latest を 404 にして「初回ログインで職務経歴データがないユーザー」を再現する
    await mockResumeApi(page, null);

    // コンソール警告/エラーを収集する
    const consoleIssues: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "warning" || msg.type() === "error") {
        consoleIssues.push(`[${msg.type()}] ${msg.text()}`);
      }
    });

    await page.goto("/career");
    await waitForAuthenticatedLayout(page);

    // 何文字か入力して setForm を複数回トリガーする
    const nameInput = page.getByPlaceholder("例: 山田 太郎");
    await nameInput.fill("テスト 太郎");

    // microtask の dispatch が消化されるまで少し待つ
    await page.waitForTimeout(100);

    // 「Cannot update a component while rendering a different component」警告が無いこと
    const setStateWarnings = consoleIssues.filter((m) => m.includes("Cannot update a component"));
    expect(setStateWarnings, setStateWarnings.join("\n")).toEqual([]);
  });

  test("削除してから入力し直すと 🔴 が出て、閉じる前に確認される", async ({ page }) => {
    await page.route("**/api/resumes", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ message: "職務経歴書を削除しました。" }),
      }),
    );
    await page.goto("/career");
    await waitForAuthenticatedLayout(page);

    await page.getByRole("button", { name: "データを削除" }).click();
    await page.getByRole("button", { name: "削除する" }).click();
    const nameInput = page.getByPlaceholder("例: 山田 太郎");
    await expect(nameInput).toHaveValue("");
    await expect(page.getByTestId("dirty-dot")).toHaveCount(0);

    await nameInput.fill("佐藤 花子");
    await expect(page.getByTestId("dirty-dot").first()).toBeVisible();

    const dialogPromise = page.waitForEvent("dialog");
    await page.close({ runBeforeUnload: true });
    const dialog = await dialogPromise;
    expect(dialog.type()).toBe("beforeunload");
    await dialog.accept();
  });

  test("編集 → 🔴 表示 → 保存で消える", async ({ page }) => {
    await page.goto("/career");
    await waitForAuthenticatedLayout(page);

    // 1. 初期状態: 🔴 は出ていない
    await expect(page.getByTestId("dirty-dot")).toHaveCount(0);

    // 2. 氏名を編集
    const nameInput = page.getByPlaceholder("例: 山田 太郎");
    await nameInput.fill("佐藤 花子");

    // 🔴 が氏名 label 横に現れる
    await expect(page.getByTestId("dirty-dot").first()).toBeVisible();
    const dirtyCountAfterEdit = await page.getByTestId("dirty-dot").count();
    expect(dirtyCountAfterEdit).toBeGreaterThanOrEqual(1);

    // 3. 保存ボタン → そのまま保存され 🔴 が全消失
    await page.getByRole("button", { name: /更新する|保存する/ }).click();
    await expect(page.getByTestId("dirty-dot")).toHaveCount(0);
  });
});
