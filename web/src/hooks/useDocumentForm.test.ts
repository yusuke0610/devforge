import { renderHook, act, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import formCacheReducer, { clearCache, setCache } from "../store/formCacheSlice";
import { useDocumentForm, type UseDocumentFormOptions } from "./useDocumentForm";
import { ApiError } from "../utils/appError";

/** テスト用の Redux Store を生成するヘルパー */
function createTestStore() {
  return configureStore({
    reducer: { formCache: formCacheReducer },
  });
}

/** テスト用のフォーム状態型 */
type TestForm = { title: string };

/** テスト用のペイロード型 */
type TestPayload = { title: string };

/** テスト用のレスポンス型 */
type TestResponse = { id: string; title: string };

/** サーバーに経歴書がまだ無い（新規ユーザー）ときの応答 */
const notFound = new ApiError({ status: 404, message: "Not found" });

/** Provider ラッパーを生成するヘルパー */
function makeWrapper(store: ReturnType<typeof createTestStore>) {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return React.createElement(Provider, { store, children });
  };
}

describe("useDocumentForm", () => {
  const mockLoadLatest = vi.fn();
  const mockCreateDocument = vi.fn();
  const mockUpdateDocument = vi.fn();
  const mockBuildPayload = vi.fn();
  const mockMapResponseToForm = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    mockBuildPayload.mockImplementation((form: TestForm) => ({ title: form.title }));
    mockMapResponseToForm.mockImplementation((r: TestResponse): TestForm => ({
      title: r.title,
    }));
  });

  /**
   * テスト共通の setup 関数。各 it では `overrides` で差分だけ指定する。
   * 5 箇所でコピペされていた renderHook + props の標準セットを集約する。
   */
  function setup(
    overrides: Partial<UseDocumentFormOptions<TestForm, TestPayload, TestResponse>> = {},
    storeOverrides: { presetCache?: { form: TestForm; documentId: string | null } } = {},
    initialProps: { skipLoad?: boolean } = {},
  ) {
    const store = createTestStore();
    if (storeOverrides.presetCache) {
      store.dispatch(
        setCache({
          key: overrides.cacheKey ?? "career",
          form: storeOverrides.presetCache.form,
          documentId: storeOverrides.presetCache.documentId,
        }),
      );
    }
    const hook = renderHook(
      (props: { skipLoad?: boolean }) =>
        useDocumentForm<TestForm, TestPayload, TestResponse>({
          createInitialForm: () => ({ title: "" }),
          loadLatest: mockLoadLatest,
          createDocument: mockCreateDocument,
          updateDocument: mockUpdateDocument,
          buildPayload: mockBuildPayload,
          mapResponseToForm: mockMapResponseToForm,
          successMessage: "保存しました",
          ...overrides,
          ...props,
        }),
      { wrapper: makeWrapper(store), initialProps },
    );
    return { ...hook, store };
  }

  /** save() が API エラー（500）を返した場合、error メッセージが表示されること */
  it("save() で API エラーが発生した場合 error がセットされる", async () => {
    mockLoadLatest.mockRejectedValue(notFound);
    const { result } = setup();

    // ローディング完了を待つ
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    // createDocument が 500 エラーを返すように設定
    mockCreateDocument.mockRejectedValueOnce(new Error("サーバーエラーが発生しました"));

    await act(async () => {
      await result.current.save();
    });

    expect(result.current.error?.message).toBe("サーバーエラーが発生しました");
    expect(result.current.success).toBeNull();
  });

  /** save() が成功した場合、success メッセージが表示されること */
  it("save() が成功した場合 success がセットされる", async () => {
    mockLoadLatest.mockRejectedValue(notFound);
    mockCreateDocument.mockResolvedValueOnce({ id: "new-id", title: "テスト" });

    const { result } = setup();

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    await act(async () => {
      await result.current.save();
    });

    expect(result.current.success).toBe("保存しました");
    expect(result.current.error).toBeNull();
  });

  /** save() が 401 ApiError を受け取った場合、error メッセージがセットされること */
  it("save() で 401 ApiError が発生した場合 error メッセージがセットされる", async () => {
    mockLoadLatest.mockRejectedValue(notFound);
    mockCreateDocument.mockRejectedValueOnce(
      new ApiError({ code: "UNAUTHORIZED", message: "認証が必要です" }),
    );

    const { result } = setup();

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    await act(async () => {
      await result.current.save();
    });

    expect(result.current.error?.message).toBe("認証が必要です");
    expect(result.current.success).toBeNull();
  });

  /**
   * Redux キャッシュにデータがある場合、loadLatest を呼ばずに
   * キャッシュ値を初期 form として使うこと。
   * ページ遷移で戻ってきたときの再 fetch チラつき/二重 API 呼び出しを直接守るテスト。
   */
  it("Redux キャッシュ存在時は loadLatest を呼ばずキャッシュ値を form の初期値にする", async () => {
    const { result } = setup(
      { cacheKey: "career" },
      { presetCache: { form: { title: "cached title" }, documentId: "doc-cached" } },
    );

    // キャッシュがあるので最初から loading=false
    expect(result.current.loading).toBe(false);
    // loadLatest は呼ばれない（二重 fetch 防止）
    expect(mockLoadLatest).not.toHaveBeenCalled();
    // キャッシュ値が form の初期値になる
    expect(result.current.form).toEqual({ title: "cached title" });
    expect(result.current.documentId).toBe("doc-cached");
  });

  /**
   * skipLoad（匿名モード）では loadLatest を呼ばず、最初から loading=false で
   * 空フォームを起動すること。未ログインのお試し入力で 401 を無駄打ちしない契約を守る。
   */
  it("skipLoad=true のとき loadLatest を呼ばず loading=false で起動する", () => {
    const { result } = setup({ skipLoad: true });

    expect(result.current.loading).toBe(false);
    expect(mockLoadLatest).not.toHaveBeenCalled();
    expect(result.current.form).toEqual({ title: "" });
    expect(result.current.documentId).toBeNull();
  });

  /**
   * save(overrideForm) は現在の form state ではなく渡したフォームを保存すること。
   * ログイン後に退避ドラフトを state 反映を待たずに即保存するために使う。
   */
  it("save(overrideForm) は渡したフォームで保存し成功時 true を返す", async () => {
    mockLoadLatest.mockRejectedValue(notFound);
    mockCreateDocument.mockResolvedValueOnce({ id: "new-id", title: "ドラフト" });

    const { result } = setup();
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    let returned: boolean | undefined;
    await act(async () => {
      returned = await result.current.save({ title: "ドラフト" });
    });

    expect(returned).toBe(true);
    expect(mockBuildPayload).toHaveBeenLastCalledWith({ title: "ドラフト" });
    expect(mockCreateDocument).toHaveBeenCalledWith({ title: "ドラフト" });
    expect(result.current.success).toBe("保存しました");
  });

  it("API のエラーでは、対処方法とエラー ID も返す", async () => {
    mockLoadLatest.mockRejectedValue(notFound);
    mockCreateDocument.mockRejectedValueOnce(
      new ApiError({ status: 500, message: "失敗", action: "連絡してください", errorId: "err-1" }),
    );
    const { result } = setup();
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.save();
    });

    expect(result.current.error).toMatchObject({ action: "連絡してください", errorId: "err-1" });
  });

  /** save() 失敗時は false を返すこと（呼び出し側がドラフト破棄を判断するため）。 */
  it("save() 失敗時は false を返す", async () => {
    mockLoadLatest.mockRejectedValue(notFound);
    mockCreateDocument.mockRejectedValueOnce(new Error("失敗"));

    const { result } = setup();
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    let returned: boolean | undefined;
    await act(async () => {
      returned = await result.current.save();
    });

    expect(returned).toBe(false);
    expect(result.current.error?.message).toBe("失敗");
  });

  describe("保存の応答を待っている間の入力", () => {
    /** 応答を任意のタイミングで返せる updateDocument を用意し、読み込み済みの状態から始める。 */
    async function setupPendingSave() {
      let respond!: (response: TestResponse) => void;
      mockLoadLatest.mockResolvedValue({ id: "doc-1", title: "保存済み" });
      mockUpdateDocument.mockReturnValue(
        new Promise<TestResponse>((resolve) => {
          respond = resolve;
        }),
      );
      const hook = setup({ cacheKey: "career" });
      await waitFor(() => expect(hook.result.current.documentId).toBe("doc-1"));
      return { ...hook, respond: (response: TestResponse) => respond(response) };
    }

    it("保存した内容で上書きせずに残し、未保存の変更として扱う", async () => {
      const { result, store, respond } = await setupPendingSave();
      await act(async () => result.current.setForm({ title: "送信した内容" }));
      let saving!: Promise<boolean>;
      act(() => {
        saving = result.current.save();
      });

      await act(async () => result.current.setForm({ title: "待っている間の入力" }));
      await act(async () => {
        respond({ id: "doc-1", title: "送信した内容" });
        await saving;
      });

      const expected = {
        form: { title: "待っている間の入力" },
        baseline: { title: "送信した内容" },
        documentId: "doc-1",
      };
      expect(result.current).toMatchObject({ ...expected, saving: false, success: "保存しました" });
      expect(store.getState().formCache.career).toEqual(expected);
    });

    it("入力が無ければ、サーバーが整えた内容を画面に反映する", async () => {
      const { result, respond } = await setupPendingSave();
      let saving!: Promise<boolean>;
      act(() => {
        saving = result.current.save();
      });

      await act(async () => {
        respond({ id: "doc-1", title: "サーバーで整えた内容" });
        await saving;
      });

      expect(result.current.form).toEqual({ title: "サーバーで整えた内容" });
      expect(result.current.baseline).toEqual({ title: "サーバーで整えた内容" });
    });

    it("渡したフォームを画面にも入れただけなら、待っている間の入力とはみなさない", async () => {
      const { result, respond } = await setupPendingSave();
      const draft = { title: "ドラフト" };
      let saving!: Promise<boolean>;
      act(() => {
        result.current.setForm(draft);
        saving = result.current.save(draft);
      });

      await act(async () => {
        respond({ id: "doc-1", title: "サーバーで整えた内容" });
        await saving;
      });

      expect(result.current.form).toEqual({ title: "サーバーで整えた内容" });
    });
  });

  describe("渡したフォームを、画面に入れずに保存したとき", () => {
    /** 空フォームの新規ユーザーがドラフトの保存を始め、応答を待っている状態にする。 */
    async function setupPendingDraftSave() {
      let settle!: { resolve: (r: TestResponse) => void; reject: (e: Error) => void };
      mockLoadLatest.mockRejectedValue(notFound);
      mockCreateDocument.mockReturnValue(
        new Promise<TestResponse>((resolve, reject) => {
          settle = { resolve, reject };
        }),
      );
      const hook = setup({ cacheKey: "career" });
      await waitFor(() => expect(hook.result.current.loading).toBe(false));
      let saving!: Promise<boolean>;
      await act(async () => {
        saving = hook.result.current.save({ title: "ドラフト" });
      });
      return { ...hook, settle, saving };
    }

    it("待っている間の入力を、ドラフトへの追記として残す", async () => {
      const { result, store, settle, saving } = await setupPendingDraftSave();

      await act(async () => result.current.setForm((prev) => ({ title: `${prev.title}に追記` })));
      await act(async () => {
        settle.resolve({ id: "new-id", title: "ドラフト" });
        await saving;
      });

      expect(result.current.form).toEqual({ title: "ドラフトに追記" });
      expect(store.getState().formCache.career).toEqual({
        form: { title: "ドラフトに追記" },
        baseline: { title: "ドラフト" },
        documentId: "new-id",
      });
    });

    it("失敗しても、ドラフトと待っている間の入力を残す", async () => {
      const { result, settle, saving } = await setupPendingDraftSave();

      await act(async () => result.current.setForm((prev) => ({ title: `${prev.title}に追記` })));
      await act(async () => {
        settle.reject(new Error("失敗"));
        await saving;
      });

      expect(result.current.form).toEqual({ title: "ドラフトに追記" });
      expect(result.current.error?.message).toBe("失敗");
    });
  });

  describe("保存の応答より先に画面が閉じられたとき", () => {
    /** 入力を残して保存を始め、応答が返る前に画面を閉じる。 */
    async function setupClosedWhileSaving() {
      let respond!: (response: TestResponse) => void;
      mockLoadLatest.mockResolvedValue({ id: "doc-1", title: "保存済み" });
      mockUpdateDocument.mockReturnValue(
        new Promise<TestResponse>((resolve) => {
          respond = resolve;
        }),
      );
      const { result, store, unmount } = setup({ cacheKey: "career" });
      await waitFor(() => expect(result.current.documentId).toBe("doc-1"));
      let saving!: Promise<boolean>;
      act(() => {
        saving = result.current.save();
      });
      await act(async () => result.current.setForm({ title: "待っている間の入力" }));
      unmount();
      const finish = async () => {
        respond({ id: "doc-1", title: "保存した内容" });
        await saving;
      };
      return { store, finish };
    }

    it("ログアウト済みなら、消したキャッシュへ書き戻さない", async () => {
      const { store, finish } = await setupClosedWhileSaving();
      store.dispatch(clearCache("career"));

      await finish();

      expect(store.getState().formCache.career).toBeUndefined();
    });

    it("ログアウト後に始まった別の入力を上書きしない", async () => {
      const { store, finish } = await setupClosedWhileSaving();
      store.dispatch(clearCache("career"));
      store.dispatch(setCache({ key: "career", form: { title: "次の人" }, documentId: null }));

      await finish();

      expect(store.getState().formCache.career).toEqual({
        form: { title: "次の人" },
        baseline: null,
        documentId: null,
      });
    });

    it("別のページへ移っただけなら、保存の結果をキャッシュに反映する", async () => {
      const { store, finish } = await setupClosedWhileSaving();

      await finish();

      expect(store.getState().formCache.career).toEqual({
        form: { title: "待っている間の入力" },
        baseline: { title: "保存した内容" },
        documentId: "doc-1",
      });
    });
  });

  it("未登録（404）なら、空フォームを baseline にして編集を始められる", async () => {
    mockLoadLatest.mockRejectedValue(notFound);
    const { result } = setup();
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.baseline).toEqual({ title: "" });
    expect(result.current.loadError).toBeNull();
  });

  it("読み込みが終わる前に匿名モードになっても、読み込み中のまま止まらない", async () => {
    mockLoadLatest.mockReturnValue(new Promise(() => {}));
    const { result, rerender } = setup({}, {}, { skipLoad: false });
    expect(result.current.loading).toBe(true);

    rerender({ skipLoad: true });

    expect(result.current.loading).toBe(false);
  });

  describe("deleteDoc()", () => {
    const saved = { id: "doc-1", title: "保存済み" };

    it("空フォームを baseline にし、次の入力を未保存として扱えるようにする", async () => {
      mockLoadLatest.mockResolvedValue(saved);
      const { result, store } = setup({
        cacheKey: "career",
        deleteDocument: vi.fn().mockResolvedValue({ message: "削除しました" }),
      });
      await waitFor(() => expect(result.current.documentId).toBe("doc-1"));

      await act(() => result.current.deleteDoc());

      const empty = { form: { title: "" }, baseline: { title: "" }, documentId: null };
      expect(result.current).toMatchObject({ ...empty, success: "削除しました", deleting: false });
      // 離脱時の確認はキャッシュを見て判定する
      expect(store.getState().formCache.career).toEqual(empty);

      await act(async () => result.current.setForm({ title: "入力し直し" }));

      expect(store.getState().formCache.career).toEqual({ ...empty, form: { title: "入力し直し" } });
    });

    it("失敗したら、入力と保存済みの内容をどちらも残す", async () => {
      mockLoadLatest.mockResolvedValue(saved);
      const { result } = setup({
        deleteDocument: vi.fn().mockRejectedValue(new Error("削除できませんでした")),
      });
      await waitFor(() => expect(result.current.documentId).toBe("doc-1"));

      await act(() => result.current.deleteDoc());

      expect(result.current).toMatchObject({
        form: { title: "保存済み" },
        baseline: { title: "保存済み" },
        documentId: "doc-1",
        error: { message: "削除できませんでした" },
      });
    });
  });

  describe("404 以外で読み込みに失敗したとき", () => {
    const serverError = new ApiError({ status: 500, message: "サーバーエラーが発生しました。" });

    it.each([
      ["サーバー障害", serverError, "サーバーエラーが発生しました。"],
      ["通信断", new ApiError({ message: "サーバーに接続できません。" }), "サーバーに接続できません。"],
      ["Error 以外の例外", "unknown", "読み込みに失敗しました。"],
    ])("%s: 未登録とはみなさず、理由を返す", async (_name, error, message) => {
      mockLoadLatest.mockRejectedValue(error);
      const { result, store } = setup({ cacheKey: "career" });
      await waitFor(() => expect(result.current.loading).toBe(false));

      expect(result.current.loadError?.message).toBe(message);
      expect(result.current.baseline).toBeNull();
      // キャッシュに残すと、画面を開き直しても再読み込みされなくなる
      expect(store.getState().formCache.career).toBeUndefined();
    });

    it("既存データと重複して作成しないよう、保存を止める", async () => {
      mockLoadLatest.mockRejectedValue(serverError);
      const { result } = setup();
      await waitFor(() => expect(result.current.loading).toBe(false));

      let saved: boolean | undefined;
      await act(async () => {
        saved = await result.current.save();
      });

      expect(saved).toBe(false);
      expect(result.current.error?.message).toBe(serverError.message);
      expect(mockCreateDocument).not.toHaveBeenCalled();
    });

    it("読み込み中にセッションが切れて匿名モードになったら、エラーを残さない", async () => {
      mockLoadLatest.mockRejectedValue(new ApiError({ status: 401, message: "認証が必要です。" }));
      const { result, rerender } = setup({}, {}, { skipLoad: false });
      await waitFor(() => expect(result.current.loadError).not.toBeNull());

      rerender({ skipLoad: true });

      expect(result.current).toMatchObject({ loading: false, loadError: null });
    });

    it("reload() で読み込み直し、成功すれば編集できる状態に戻る", async () => {
      mockLoadLatest.mockRejectedValueOnce(serverError);
      mockLoadLatest.mockResolvedValueOnce({ id: "doc-1", title: "保存済み" });
      const { result } = setup();
      await waitFor(() => expect(result.current.loadError).not.toBeNull());

      act(() => result.current.reload());
      expect(result.current).toMatchObject({ loading: true, loadError: null });

      await waitFor(() => expect(result.current.loading).toBe(false));
      expect(result.current).toMatchObject({
        loadError: null,
        documentId: "doc-1",
        form: { title: "保存済み" },
        baseline: { title: "保存済み" },
      });
    });
  });
});
