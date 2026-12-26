import { useState } from "react";

import { initiateGitHubLogin } from "../api";
import { useToast } from "../components/ui/toast";
import { FALLBACK_MESSAGES } from "../constants/messages";
import { isApiError, toAppError } from "../utils/appError";
import { logger } from "../utils/logger";

/**
 * GitHub ログインを開始する。成功すると GitHub の画面へ移る。
 * 開始できなかったときは、理由をトーストで知らせてもう一度押せる状態に戻す。
 */
export function useGitHubLogin() {
  const { showError } = useToast();
  /** GitHub の画面へ移る途中か。 */
  const [redirecting, setRedirecting] = useState(false);

  const login = async () => {
    setRedirecting(true);
    try {
      await initiateGitHubLogin(window.location.origin);
    } catch (error) {
      logger.warn("GitHub ログインを開始できませんでした", error);
      showError(isApiError(error) ? toAppError(error, error.message) : FALLBACK_MESSAGES.GITHUB_LOGIN_START);
      setRedirecting(false);
    }
  };

  return { redirecting, login };
}
