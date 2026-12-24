import { useGitHubLogin } from "../../hooks/useGitHubLogin";
import { GitHubMarkIcon } from "../icons/GitHubMarkIcon";
import { useMessageToast } from "../ui/toast";
import shared from "../../styles/shared.module.css";
import styles from "./LoginForm.module.css";

export function LoginForm({
  githubError,
}: {
  githubError?: string | null;
}) {
  const { redirecting, login } = useGitHubLogin();

  // OAuth 失敗などのログインエラーをトーストで通知する（手動クローズ）。
  useMessageToast(githubError, "error");

  return (
    <div className={shared.page}>
      <main className={shared.container}>
        {redirecting ? (
          <div className={styles.githubLoadingContainer}>
            <div className={styles.spinner} />
            <p>GitHub認証へリダイレクト中...</p>
          </div>
        ) : (
          <div className={styles.loginBox}>
            <h1 className={styles.loginTitle}>DevForge</h1>
            <div className={styles.loginActions}>
              <button
                type="button"
                className={styles.githubLogin}
                onClick={() => {
                  void login();
                }}
              >
                <GitHubMarkIcon className={styles.githubIcon} />
                GitHubでログイン
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
