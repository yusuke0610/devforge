import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createInitialCareerForm } from "../../formMappers";
import type { CareerFormState } from "../../formTypes";
import { loadCareerDraft, saveCareerDraft } from "../../utils/careerDraft";
import { useCareerDraftAutosave } from "./useCareerDraftAutosave";

const formNamed = (full_name: string): CareerFormState => ({
  ...createInitialCareerForm(),
  full_name,
});

function setup(initial: { isAuthenticated: boolean; loadPending?: boolean; form: CareerFormState }) {
  const setForm = vi.fn();
  const { rerender } = renderHook(
    (props: { isAuthenticated: boolean; loadPending?: boolean; form: CareerFormState }) =>
      useCareerDraftAutosave({ loadPending: false, ...props, setForm }),
    { initialProps: initial },
  );
  return { setForm, rerender };
}

describe("useCareerDraftAutosave", () => {
  beforeEach(() => sessionStorage.clear());

  it("未ログインの間は、入力が変わるたびに退避する", () => {
    const { rerender } = setup({ isAuthenticated: false, form: formNamed("山田") });
    expect(loadCareerDraft()?.full_name).toBe("山田");

    rerender({ isAuthenticated: false, form: formNamed("山田太郎") });
    expect(loadCareerDraft()?.full_name).toBe("山田太郎");
  });

  it("氏名が空白だけになったら、退避した内容を消す", () => {
    const { rerender } = setup({ isAuthenticated: false, form: formNamed("山田") });

    rerender({ isAuthenticated: false, form: formNamed("  ") });

    expect(loadCareerDraft()).toBeNull();
  });

  it("ログイン中は、退避も消去もしない", () => {
    saveCareerDraft(formNamed("ログイン前の入力"));

    setup({ isAuthenticated: true, form: formNamed("ログイン後の入力") });

    expect(loadCareerDraft()?.full_name).toBe("ログイン前の入力");
  });

  it("読み込めないままセッションが切れたら、退避した内容をフォームに戻して残す", () => {
    const draft = formNamed("ログイン前の入力");
    saveCareerDraft(draft);
    const { setForm, rerender } = setup({
      isAuthenticated: true,
      loadPending: true,
      form: formNamed(""),
    });

    rerender({ isAuthenticated: false, form: formNamed("") });

    expect(setForm).toHaveBeenCalledExactlyOnceWith(draft);
    expect(loadCareerDraft()).toEqual(draft);

    // 戻したあとは、通常どおり入力を退避する
    rerender({ isAuthenticated: false, form: formNamed("続きの入力") });
    expect(loadCareerDraft()?.full_name).toBe("続きの入力");
    expect(setForm).toHaveBeenCalledTimes(1);
  });

  it("読み込めたあとにセッションが切れたら、古い退避ではなく今の入力を退避する", () => {
    const { setForm, rerender } = setup({
      isAuthenticated: true,
      loadPending: true,
      form: formNamed(""),
    });
    saveCareerDraft(formNamed("古い退避"));
    rerender({ isAuthenticated: true, form: formNamed("今の入力") });

    rerender({ isAuthenticated: false, form: formNamed("今の入力") });

    expect(setForm).not.toHaveBeenCalled();
    expect(loadCareerDraft()?.full_name).toBe("今の入力");
  });
});
