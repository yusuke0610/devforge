import { defineConfig, devices } from "@playwright/test";

// devshell は WeasyPrint 用に Nix のライブラリを LD_LIBRARY_PATH へ入れる。ブラウザは Nix の外にあり、
// OS の glibc が Nix より古いと、それを読み込んで起動できないため、ブラウザには渡さない。
const browserEnv = { ...process.env };
delete browserEnv.LD_LIBRARY_PATH;

/**
 * Playwright E2E テスト設定。
 * バックエンドは page.route() でモックするため起動不要。
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  expect: { timeout: 5_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // リトライで通ったテストも CI では失敗扱いにし、不安定さを見逃さない（リトライは trace の採取に使う）。
  failOnFlakyTests: !!process.env.CI,
  workers: process.env.CI ? 1 : undefined,
  // CI では失敗の調査用に HTML レポート（playwright-report/、trace 込み）も出力し、test.yml が保存する。
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",

  use: {
    baseURL: "http://localhost:5173",
    trace: "on-first-retry",
    launchOptions: { env: browserEnv },
  },

  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],

  webServer: {
    command: "npm run dev",
    url: "http://localhost:5173",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
