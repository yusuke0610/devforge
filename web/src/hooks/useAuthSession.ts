import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";

import { getCurrentUser, logout, setOnUnauthorized } from "../api";
import { FALLBACK_MESSAGES } from "../constants/messages";
import type { AuthUser } from "../router";
import { useAppDispatch } from "../store";
import { clearCache } from "../store/formCacheSlice";
import { logger } from "../utils/logger";
import { LOGIN_ERROR_PARAM, loginErrorMessage } from "../utils/loginError";

// 認証チェック不要なパス（未認証が正常な画面）
const PUBLIC_PATHS = new Set(["/", "/login", "/github/callback"]);

const AUTH_USER_STORAGE_KEY = "auth_user";

/** 前回のログイン状態を復元する。無い・壊れている場合は未ログインとして扱う。 */
function loadStoredUser(): AuthUser | null {
  const saved = sessionStorage.getItem(AUTH_USER_STORAGE_KEY);
  if (!saved) return null;
  try {
    return JSON.parse(saved) as AuthUser;
  } catch {
    // 例外のメッセージには保存内容の一部が入るため、ログには渡さない
    logger.warn("保存済みのログイン状態を読み取れませんでした");
    return null;
  }
}

/**
 * アプリケーション全体の認証セッションを管理するカスタムフック。
 *
 * 責務:
 * - sessionStorage との同期（ページリロード時の復元）
 * - 401 を捕捉してログアウト状態へ遷移する onUnauthorized 登録
 * - URL クエリの ``github_error`` を画面に出す文言にし、フックの利用者に渡す
 * - 初回マウント時に /auth/me で現在のユーザーを復元
 * - ログアウト直後の race condition 防止（``justLoggedOut`` フラグ）
 * - ログアウト操作時に経歴書の内容を画面に残さない（セッション切れでは、編集中の内容を守るため残す）
 *
 * App.tsx を wiring のみに痩せさせ、認証ライフサイクルを単独でテスト可能にする。
 */
export function useAuthSession() {
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useAppDispatch();

  const [user, setUser] = useState<AuthUser | null>(loadStoredUser);
  const [authLoading, setAuthLoading] = useState(
    user === null && !PUBLIC_PATHS.has(location.pathname),
  );
  const [githubError, setGithubError] = useState<string | null>(null);
  /** ログアウトに失敗し、サーバー側にセッションが残っていることを伝える文言。 */
  const [logoutError, setLogoutError] = useState<string | null>(null);
  /** ログアウト操作の回数。経歴書の画面の key に使い、入力欄が持つ内容ごと作り直す。 */
  const [logoutCount, setLogoutCount] = useState(0);

  // ログアウト直後の /auth/me 呼び出しを防ぐフラグ。
  // setUser(null) 前にセットし、effect が pathname より先に発火してもスキップできるようにする。
  const justLoggedOut = useRef(false);
  // ログアウトの処理中か。この間に届いた 401 で先に未ログインへ切り替えると、
  // 入力欄に残る経歴書が下書きとして退避されるため、切り替えは handleLogout に任せる。
  const loggingOut = useRef(false);

  /** ログイン中のユーザーを確定し、再読み込みしても復元できるように保存する。 */
  const handleLoginSuccess = useCallback(
    (response: { username: string; is_github_user: boolean }) => {
      const authUser: AuthUser = {
        username: response.username,
        isGitHubUser: response.is_github_user,
      };
      sessionStorage.setItem(AUTH_USER_STORAGE_KEY, JSON.stringify(authUser));
      setUser(authUser);
    },
    [],
  );

  useEffect(() => {
    setOnUnauthorized(() => {
      if (loggingOut.current) return;
      sessionStorage.removeItem(AUTH_USER_STORAGE_KEY);
      justLoggedOut.current = true;
      setUser(null);
    });
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.has(LOGIN_ERROR_PARAM)) {
      setGithubError(loginErrorMessage(params));
      // ``github_error`` のみ取り除き、それ以外の query は残す。
      params.delete(LOGIN_ERROR_PARAM);
      const remaining = params.toString();
      navigate(
        `${location.pathname}${remaining ? `?${remaining}` : ""}`,
        { replace: true },
      );
    }
  }, [location.search, location.pathname, navigate]);

  useEffect(() => {
    let active = true;

    if (user || PUBLIC_PATHS.has(location.pathname) || justLoggedOut.current) {
      justLoggedOut.current = false;
      setAuthLoading(false);
      return () => {
        active = false;
      };
    }

    // 公開パス → 保護パス遷移などで authLoading が false のまま
    // 復元処理に入るとルートガードが先に走ってしまうため、
    // 非同期復元前に必ず true に上げる。
    setAuthLoading(true);

    (async () => {
      try {
        const currentUser = await getCurrentUser();
        if (!active || !currentUser) return;
        handleLoginSuccess(currentUser);
      } catch (error) {
        // 401（未ログイン）は getCurrentUser 内部で null 応答として処理済みのため、
        // ここに到達するのはネットワーク断・5xx 等の異常系のみ。ログを残す。
        if (!active) return;
        logger.warn("セッション復元（/auth/me）に失敗しました", error);
      } finally {
        if (active) {
          setAuthLoading(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [user, location.pathname, handleLoginSuccess]);

  const handleLogout = async () => {
    loggingOut.current = true;
    setLogoutError(null);
    try {
      await logout();
    } catch (error) {
      // サーバ側ログアウトが失敗してもクライアント側のクリアは必ず実行する。
      // ただしセッションは残っているので、ログアウトできたと誤解させないよう失敗を伝える。
      logger.warn("logout API 呼び出しに失敗しました（クライアント側はクリアします）", error);
      setLogoutError(FALLBACK_MESSAGES.LOGOUT);
    } finally {
      loggingOut.current = false;
      sessionStorage.removeItem(AUTH_USER_STORAGE_KEY);
      justLoggedOut.current = true;
      dispatch(clearCache("career"));
      setLogoutCount((n) => n + 1);
      setUser(null);
    }
  };

  return {
    user,
    authLoading,
    githubError,
    logoutError,
    logoutCount,
    handleLogout,
    handleLoginSuccess,
  };
}
