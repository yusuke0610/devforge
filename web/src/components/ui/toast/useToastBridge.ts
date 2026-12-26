import { useEffect, useRef } from "react";

import type { AppErrorState } from "../../../utils/appError";
import { useToast, type ToastVariant } from "./toastContext";

/**
 * 文字列メッセージの state を監視し、非 null になるたびトーストを出す表示層ブリッジ。
 *
 * 各フック（useDocumentForm / usePdfActions 等）は error / success を state として保持する。
 * 本ブリッジはそれをトーストへ橋渡しするだけの薄いアダプタで、
 * フック側を Provider に依存させずユニットテスト可能なまま保つ。
 *
 * - React StrictMode による effect 二重実行や、同一文言が連続するケースでの二重表示を ref でガードする。
 * - message が空（null / undefined / 空文字）に戻ったら ref をリセットし、
 *   同じ文言が再び現れたときに再表示できるようにする。
 */
export function useMessageToast(
  message: string | null | undefined,
  variant: ToastVariant,
): void {
  const { showSuccess, showError } = useToast();
  const lastShownRef = useRef<string | null>(null);

  useEffect(() => {
    if (!message) {
      lastShownRef.current = null;
      return;
    }
    if (message === lastShownRef.current) return;
    lastShownRef.current = message;
    if (variant === "success") {
      showSuccess(message);
    } else {
      showError(message);
    }
  }, [message, variant, showSuccess, showError]);
}

/**
 * {@link AppErrorState} の state を監視し、新しいエラーが現れるたびエラートーストを出すブリッジ。
 * 失敗のたびに新しいオブジェクトになるため、同じエラーかどうかは参照で判断する。
 */
export function useAppErrorToast(error: AppErrorState | null | undefined): void {
  const { showError } = useToast();
  const lastShownRef = useRef<AppErrorState | null>(null);

  useEffect(() => {
    if (!error || error === lastShownRef.current) return;
    lastShownRef.current = error;
    showError(error);
  }, [error, showError]);
}
