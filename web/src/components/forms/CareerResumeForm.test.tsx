import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { configureStore } from "@reduxjs/toolkit";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

import { CareerResumeForm } from "./CareerResumeForm";
import { LoginPromptContext } from "../auth/loginPromptContext";
import { ToastProvider } from "../ui/toast";
import { createInitialCareerForm } from "../../formMappers";
import formCacheReducer from "../../store/formCacheSlice";
import { loadCareerDraft, saveCareerDraft } from "../../utils/careerDraft";
import { AUTH_PROMPT_MESSAGES, UI_MESSAGES, VALIDATION_MESSAGES } from "../../constants/messages";

// 原本ビューは react-pdf / pdf.js を遅延ロードするため、フォームの単体テストではスタブに差し替える。
vi.mock("./ResumeSourceTracePanel", () => ({
  ResumeSourceTracePanel: () => <div data-testid="source-panel-stub" />,
}));

// マスタデータ取得は実 fetch を避けて空配列を返す（匿名分岐の検証には不要なため）。
vi.mock("../../api/master-data", () => ({
  getQualifications: vi.fn().mockResolvedValue([]),
  getTechnologyStacks: vi.fn().mockResolvedValue([]),
}));

/** formCache だけを持つ最小ストアを作る。 */
function makeStore() {
  return configureStore({
    reducer: { formCache: formCacheReducer },
  });
}

/** CareerResumeForm を描画し、requestLogin スパイとセッション切れの操作を返す。 */
function renderForm({ isAuthenticated }: { isAuthenticated: boolean }) {
  const requestLogin = vi.fn();
  const store = makeStore();
  const ui = (authenticated: boolean) => (
    <Provider store={store}>
      <MemoryRouter>
        <LoginPromptContext.Provider value={requestLogin}>
          <ToastProvider>
            <CareerResumeForm isAuthenticated={authenticated} />
          </ToastProvider>
        </LoginPromptContext.Provider>
      </MemoryRouter>
    </Provider>
  );
  const { rerender } = render(ui(isAuthenticated));
  /** セッション切れ（同じ画面のまま未ログインへ切り替わる）を再現する。 */
  const expireSession = () => rerender(ui(false));
  return { requestLogin, expireSession };
}

describe("CareerResumeForm（未ログインの保存導線）", () => {
  beforeEach(() => {
    // ドラフト退避（sessionStorage）がテスト間で漏れないようにする。
    window.sessionStorage.clear();
  });

  /** 保存ボタンはマスタデータ取得が終わるまで非活性なので、活性化を待ってから返す。 */
  async function waitForEnabledSaveButton(): Promise<HTMLElement> {
    const button = screen.getByRole("button", { name: UI_MESSAGES.FORM_SAVE });
    await waitFor(() => expect(button).toBeEnabled());
    return button;
  }

  it("氏名が空のまま保存すると、ログインを促さず氏名必須エラーを表示する", async () => {
    const { requestLogin } = renderForm({ isAuthenticated: false });

    fireEvent.click(await waitForEnabledSaveButton());

    expect(screen.getByText(VALIDATION_MESSAGES.FULL_NAME_REQUIRED)).toBeInTheDocument();
    expect(requestLogin).not.toHaveBeenCalled();
  });

  it("氏名を入力して保存すると、バリデーションを通してログイン促進を呼ぶ", async () => {
    const { requestLogin } = renderForm({ isAuthenticated: false });

    const saveButton = await waitForEnabledSaveButton();
    // 氏名入力はプレースホルダ文言ではなくラベル（ロール + アクセシブル名）で特定する。
    fireEvent.change(screen.getByRole("textbox", { name: /氏名/ }), {
      target: { value: "山田 太郎" },
    });
    fireEvent.click(saveButton);

    expect(requestLogin).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(VALIDATION_MESSAGES.FULL_NAME_REQUIRED)).not.toBeInTheDocument();
  });
});

describe("CareerResumeForm（読み込みの失敗）", () => {
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

  beforeEach(() => window.sessionStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  it("空のフォームを出さずに再読み込みを促し、退避した入力も失わない", async () => {
    const resume = {
      id: "resume-1",
      full_name: "山田 太郎",
      email: "yamada@example.com",
      github_url: "",
      career_summary: "",
      self_pr: "",
      experiences: [],
      qualifications: [],
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        json(500, { code: "INTERNAL_ERROR", message: "障害が発生しています。", error_id: "err-1" }),
      )
      .mockResolvedValueOnce(json(200, resume));
    vi.stubGlobal("fetch", fetchMock);
    // ログイン前に入力した内容。読み込みに失敗した時点で新規保存に使ってはいけない。
    saveCareerDraft({ ...createInitialCareerForm(), full_name: "ログイン前の入力" });

    renderForm({ isAuthenticated: true });

    expect(await screen.findByRole("alert")).toHaveTextContent("障害が発生しています。");
    expect(screen.getByRole("alert")).toHaveTextContent("err-1");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: UI_MESSAGES.FORM_SAVE })).not.toBeInTheDocument();
    expect(loadCareerDraft()?.full_name).toBe("ログイン前の入力");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: UI_MESSAGES.RELOAD }));

    // 既存の経歴書がある場合の通常の流れ（下書きを復元して通知する）に合流する。
    expect(await screen.findByText(AUTH_PROMPT_MESSAGES.DRAFT_RESTORED)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /氏名/ })).toHaveValue("ログイン前の入力");
    expect(screen.getByRole("button", { name: UI_MESSAGES.FORM_UPDATE })).toBeInTheDocument();
  });

  it("読み込めないままセッションが切れても、ログイン前の入力をフォームに戻して残す", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(json(500, { code: "INTERNAL_ERROR", message: "障害が発生しています。" })),
    );
    saveCareerDraft({ ...createInitialCareerForm(), full_name: "ログイン前の入力" });
    const { expireSession } = renderForm({ isAuthenticated: true });
    await screen.findByRole("alert");

    expireSession();

    expect(await screen.findByRole("textbox", { name: /氏名/ })).toHaveValue("ログイン前の入力");
    expect(loadCareerDraft()?.full_name).toBe("ログイン前の入力");
  });

  it("読み込みの途中でセッションが切れても、ログイン前の入力を失わない", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
    saveCareerDraft({ ...createInitialCareerForm(), full_name: "ログイン前の入力" });
    const { expireSession } = renderForm({ isAuthenticated: true });

    expireSession();

    expect(loadCareerDraft()?.full_name).toBe("ログイン前の入力");
  });
});
