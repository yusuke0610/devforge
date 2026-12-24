import { LOGIN_ERROR_MESSAGES } from "../constants/messages";

/** GitHub から戻った後にログインが失敗した理由。 */
export type LoginErrorCode = keyof typeof LOGIN_ERROR_MESSAGES;

/** 失敗の理由をログイン画面へ渡すときの、URL のパラメータ名。 */
export const LOGIN_ERROR_PARAM = "github_error";

function isLoginErrorCode(value: string): value is LoginErrorCode {
  return Object.keys(LOGIN_ERROR_MESSAGES).includes(value);
}

/** 失敗の理由を付けた、ログイン画面のパスを返す。 */
export function loginErrorPath(code: LoginErrorCode): string {
  return `/login?${LOGIN_ERROR_PARAM}=${code}`;
}

/**
 * URL に付いた失敗の理由を、画面に出す文言にする。
 * URL は誰でも作れるため、決まった値以外は表示せず null を返す。
 */
export function loginErrorMessage(params: URLSearchParams): string | null {
  const code = params.get(LOGIN_ERROR_PARAM);
  return code !== null && isLoginErrorCode(code) ? LOGIN_ERROR_MESSAGES[code] : null;
}
