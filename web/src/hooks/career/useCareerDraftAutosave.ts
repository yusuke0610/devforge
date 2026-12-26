import { useEffect, useRef } from "react";
import type { Dispatch, SetStateAction } from "react";

import type { CareerFormState } from "../../formTypes";
import { clearCareerDraft, loadCareerDraft, saveCareerDraft } from "../../utils/careerDraft";

type UseCareerDraftAutosaveOptions = {
  isAuthenticated: boolean;
  /** 経歴書を読み込めていない（読み込み中・失敗）か。 */
  loadPending: boolean;
  form: CareerFormState;
  setForm: Dispatch<SetStateAction<CareerFormState>>;
};

/**
 * 未ログインの間、入力内容を常に sessionStorage に退避し続けるフック。
 *
 * これによりプレビュー/ダウンロード/連携メニューなど任意のログイン導線を踏んでも
 * 入力が失われず、ログイン往復後に復元できる（復元は useCareerDraftRestore）。
 * 氏名が空のうちは意味のあるドラフトでないため退避しない
 * （空ドラフトでログイン後に自動保存が空振りするのを防ぐ）。
 *
 * 経歴書を読み込めないままセッションが切れると、ドラフトはまだフォームへ渡っていない。
 * 空のフォームを見て消してしまわないよう、先にドラフトをフォームへ戻す。
 */
export function useCareerDraftAutosave({
  isAuthenticated,
  loadPending,
  form,
  setForm,
}: UseCareerDraftAutosaveOptions): void {
  const draftPendingRef = useRef(false);

  useEffect(() => {
    if (isAuthenticated) {
      draftPendingRef.current = loadPending;
      return;
    }
    if (draftPendingRef.current) {
      draftPendingRef.current = false;
      const draft = loadCareerDraft();
      if (draft) {
        setForm(draft);
        return;
      }
    }
    if (form.full_name.trim()) {
      saveCareerDraft(form);
    } else {
      clearCareerDraft();
    }
  }, [isAuthenticated, loadPending, form, setForm]);
}
