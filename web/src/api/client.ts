import { isErrorCode } from "../constants/errorCodes";
import { ERROR_CONFIG } from "../constants/errorMessages";
import { NETWORK_MESSAGES } from "../constants/messages";
import { ApiError } from "../utils/appError";
import { generateErrorId } from "../utils/errorId";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "";

let _onUnauthorized: (() => void) | null = null;

export function setOnUnauthorized(callback: () => void): void {
  _onUnauthorized = callback;
}

/** Cookie から CSRF トークンを取得する。 */
function getCsrfToken(): string {
  const match = document.cookie.match(/csrf_token=([^;]+)/);
  return match ? match[1] : "";
}

/** 状態変更メソッド（POST/PUT/DELETE/PATCH）なら CSRF トークンをヘッダーに付与する。 */
function applyCsrfHeader(headers: Record<string, string>, method: string): void {
  if (["POST", "PUT", "DELETE", "PATCH"].includes(method.toUpperCase())) {
    headers["X-CSRF-Token"] = getCsrfToken();
  }
}

/** 進行中のリフレッシュ処理。複数の 401 は同じ Promise を待ち合わせる。 */
let _refreshPromise: Promise<boolean> | null = null;

/** リフレッシュトークンでアクセストークンを再発行する。成功したら true を返す。 */
async function _tryRefresh(): Promise<boolean> {
  if (_refreshPromise) {
    return _refreshPromise;
  }

  _refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: "POST",
        credentials: "include",
      });
      return res.ok;
    } catch {
      return false;
    } finally {
      _refreshPromise = null;
    }
  })();

  return _refreshPromise;
}

/** Cookie と CSRF トークンを付けて 1 回だけ送信する。通信できなければ ApiError を投げる。 */
async function send(path: string, options: RequestInit): Promise<Response> {
  const headers: Record<string, string> = {
    ...((options.headers as Record<string, string>) ?? {}),
  };
  applyCsrfHeader(headers, options.method ?? "GET");
  try {
    return await fetch(`${API_BASE_URL}${path}`, { ...options, headers, credentials: "include" });
  } catch {
    throw new ApiError({
      code: "INTERNAL_ERROR",
      message: NETWORK_MESSAGES.CONNECTION_FAILED,
    });
  }
}

/**
 * 認証が必要な API への fetch。401 ならトークンを更新して 1 回だけ再試行する。
 * 更新できなかった場合は 401 の Response をそのまま返し、扱いは呼び出し元が決める。
 */
export async function fetchWithAuth(path: string, options: RequestInit = {}): Promise<Response> {
  const response = await send(path, options);
  if (response.status === 401 && (await _tryRefresh())) {
    return send(path, options);
  }
  return response;
}

type ErrorResponseBody = {
  code?: string;
  message?: string;
  action?: string | null;
  retry_after?: number | null;
  error_id?: string | null;
  detail?: unknown;
};

async function getErrorBody(response: Response): Promise<ErrorResponseBody | null> {
  try {
    return (await response.json()) as ErrorResponseBody;
  } catch {
    return null;
  }
}

function getLegacyDetail(body: ErrorResponseBody | null): string | null {
  if (!body?.detail) return null;
  return typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
}

/**
 * 401 認証失敗時に共通で行う後処理。
 * onUnauthorized コールバックを発火し、AUTH_REQUIRED の ApiError を返す。
 */
function buildUnauthorizedError(): ApiError {
  _onUnauthorized?.();
  return new ApiError({
    status: 401,
    code: "AUTH_REQUIRED",
    message: NETWORK_MESSAGES.AUTH_REQUIRED,
    action: "ログインし直してください",
  });
}

function buildApiError(response: Response, body: ErrorResponseBody | null, fallbackMessage: string): ApiError {
  const code =
    body?.code ??
    (response.status === 401
      ? "AUTH_REQUIRED"
      : response.status === 429
        ? "RATE_LIMITED"
        : response.status >= 500
          ? "INTERNAL_ERROR"
          : "VALIDATION_ERROR");
  const message =
    body?.message ??
    getLegacyDetail(body) ??
    (isErrorCode(code) ? ERROR_CONFIG[code].message : undefined) ??
    fallbackMessage;

  return new ApiError({
    status: response.status,
    code,
    message,
    action: body?.action ?? null,
    retryAfter:
      typeof body?.retry_after === "number" ? body.retry_after : null,
    errorId:
      typeof body?.error_id === "string" && body.error_id
        ? body.error_id
        : generateErrorId(),
  });
}

/**
 * 失敗した Response を ApiError に変換する。backend の AppErrorResponse（code / message /
 * action / error_id）を保持し、認証エラーなら onUnauthorized で未ログインへ切り替える。
 */
export async function toApiError(response: Response, fallbackMessage: string): Promise<ApiError> {
  if (response.status === 401) {
    return buildUnauthorizedError();
  }
  const apiError = buildApiError(response, await getErrorBody(response), fallbackMessage);
  if (apiError.code === "AUTH_EXPIRED" || apiError.code === "AUTH_REQUIRED") {
    _onUnauthorized?.();
  }
  return apiError;
}

export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  // FormData（multipart アップロード）のときは Content-Type を指定しない。
  // ブラウザが boundary 付きの multipart/form-data を自動設定するため、明示すると壊れる。
  const isFormData =
    typeof FormData !== "undefined" && options.body instanceof FormData;
  const response = await fetchWithAuth(path, {
    ...options,
    headers: {
      ...(isFormData ? {} : { "Content-Type": "application/json" }),
      ...((options.headers as Record<string, string>) ?? {}),
    },
  });

  if (!response.ok) {
    throw await toApiError(
      response,
      response.status >= 500 ? NETWORK_MESSAGES.SERVER_ERROR : NETWORK_MESSAGES.REQUEST_FAILED,
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export { API_BASE_URL };
