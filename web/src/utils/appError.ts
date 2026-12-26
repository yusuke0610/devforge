type ApiErrorInit = {
  status?: number | null;
  code?: string;
  message: string;
  action?: string | null;
  errorId?: string | null;
};

export class ApiError extends Error {
  /** HTTP ステータス。通信できず応答が無い場合は null。 */
  status: number | null;
  code: string;
  action: string | null;
  /** サーバーのログと突き合わせる ID。サーバーが返さなかった場合は null。 */
  errorId: string | null;

  constructor({ status = null, code = "INTERNAL_ERROR", message, action = null, errorId = null }: ApiErrorInit) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.action = action;
    this.errorId = errorId;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

/** 利用者に見せるエラー。API 以外のエラー（入力チェックなど）は message だけを持つ。 */
export type AppErrorState = {
  code: string | null;
  message: string;
  action: string | null;
  errorId: string | null;
};

/** catch した値を、利用者に見せる形にする。文言が無いときは fallbackMessage を使う。 */
export function toAppError(error: unknown, fallbackMessage: string): AppErrorState {
  if (isApiError(error)) {
    const { code, message, action, errorId } = error;
    return { code, message, action, errorId };
  }
  const message = (error instanceof Error && error.message) || fallbackMessage;
  return { code: null, message, action: null, errorId: null };
}
