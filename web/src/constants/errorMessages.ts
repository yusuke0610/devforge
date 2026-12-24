import type { ErrorCodeKey } from "./errorCodes";

type RecoveryAction = {
  label: string;
  fn: (() => void) | null;
};

/**
 * エラーコード → メッセージ + 回復アクションのマップ。
 *
 * キーは `web/src/constants/errorCodes.ts` の `ErrorCodeKey` で型縛り。
 * backend `backend/app/core/errors.py:ErrorCode` に新しいコードを追加した場合、
 * ERROR_CODES と本マップの両方に同時追加が必要（型エラーで漏れを検出）。
 */
export const ERROR_CONFIG: Record<
  ErrorCodeKey,
  {
    message: string;
    recovery: RecoveryAction | null;
  }
> = {
  AUTH_EXPIRED: {
    message: "セッションが切れました",
    recovery: { label: "ログインし直す", fn: () => window.location.assign("/login") },
  },
  AUTH_REQUIRED: {
    message: "認証が必要です",
    recovery: { label: "ログインし直す", fn: () => window.location.assign("/login") },
  },
  RATE_LIMITED: {
    message: "リクエストが集中しています",
    recovery: { label: "少し待って再試行", fn: null },
  },
  VALIDATION_ERROR: {
    message: "入力内容を確認してください",
    recovery: null,
  },
  INTERNAL_ERROR: {
    message: "予期しないエラーが発生しました",
    recovery: { label: "ページを再読み込み", fn: () => window.location.reload() },
  },
};
