import { useState } from "react";
import type { ReactNode } from "react";
import { NavLink, Outlet } from "react-router-dom";

import { initiateGitHubLogin } from "../api";
import type { AuthUser } from "../router/guards";
import type { Theme } from "../hooks/useTheme";
import { UI_MESSAGES } from "../constants/messages";
import { UserMenu } from "./UserMenu";
import shared from "../styles/shared.module.css";
import styles from "../App.module.css";

/**
 * サイドバー付きの共通レイアウト。認証状態に応じてフッターを出し分ける。
 *
 * - 認証済み (`user` 非 null): フッターにユーザーメニュー。
 *   レイアウトルートとして使う場合は `children` を渡さず `<Outlet />` を描画する。
 * - 未認証 (`user` === null): 職務経歴書のお試し入力のみ可能。フッターはユーザーメニュー（ログインモード）で、
 *   トリガーが「ログイン」、メニューにダークモード / ログイン / Issue報告 / 著作権表示を出す。
 */
export function SidebarLayout({
  user,
  theme,
  onToggleTheme,
  onLogout,
  children,
}: {
  user: AuthUser | null;
  theme: Theme;
  onToggleTheme: () => void;
  onLogout: () => void;
  children?: ReactNode;
}) {
  // サイドバーの折りたたみ状態。折りたたむと本文領域が全幅に広がる。
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const isAuthenticated = user !== null;

  const handleLogin = () => {
    void initiateGitHubLogin(window.location.origin);
  };

  return (
    <div className={shared.page}>
      <div
        className={`${styles.appLayout} ${sidebarCollapsed ? styles.sidebarCollapsed : ""}`}
      >
        {/* 折りたたみ中のみ表示する、サイドバーを再展開するための固定ボタン。 */}
        {sidebarCollapsed && (
          <button
            type="button"
            className={styles.sidebarOpenButton}
            aria-label={UI_MESSAGES.SIDEBAR_EXPAND}
            onClick={() => setSidebarCollapsed(false)}
          >
            »
          </button>
        )}
        <aside className={styles.sidebar} aria-hidden={sidebarCollapsed}>
          <div className={styles.sidebarHeader}>
            <p className={styles.sidebarTitle}>DevForge</p>
            <button
              type="button"
              className={styles.sidebarCollapseButton}
              aria-label={UI_MESSAGES.SIDEBAR_COLLAPSE}
              onClick={() => setSidebarCollapsed(true)}
            >
              «
            </button>
          </div>
          <nav className={styles.sidebarNav}>
            <NavLink
              to="/career"
              className={({ isActive }) =>
                `${styles.sidebarItem} ${isActive ? styles.active : ""}`
              }
            >
              {UI_MESSAGES.NAV_CAREER}
            </NavLink>
          </nav>
          <div className={styles.sidebarFooter}>
            <UserMenu
              isAuthenticated={isAuthenticated}
              username={user?.username ?? null}
              theme={theme}
              onToggleTheme={onToggleTheme}
              onLogout={onLogout}
              onLogin={handleLogin}
            />
          </div>
        </aside>

        <main className={styles.mainContent}>{children ?? <Outlet />}</main>
      </div>
    </div>
  );
}
