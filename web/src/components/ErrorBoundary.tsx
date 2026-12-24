import { Component, type ErrorInfo, type ReactNode } from "react";

import { UI_MESSAGES } from "../constants/messages";
import { generateErrorId } from "../utils/errorId";
import { logger } from "../utils/logger";
import styles from "./ErrorBoundary.module.css";

type Props = { children: ReactNode };
/** 画面に出すエラー ID。失敗していない間は null */
type State = { errorId: string | null };

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { errorId: null };

  static getDerivedStateFromError(): State {
    return { errorId: generateErrorId() };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    logger.error(
      `ErrorBoundary がレンダリングエラーを捕捉しました (errorId=${this.state.errorId})`,
      error,
      info.componentStack,
    );
  }

  render() {
    const { errorId } = this.state;
    if (errorId !== null) {
      return (
        <div className={styles.root}>
          <div className={styles.card}>
            <p className={styles.eyebrow}>Application Error</p>
            <h1 className={styles.title}>{UI_MESSAGES.ERROR_BOUNDARY_TITLE}</h1>
            <p className={styles.description}>{UI_MESSAGES.ERROR_BOUNDARY_BODY}</p>
            <div className={styles.actions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => window.location.assign("/career")}
              >
                ホームに戻る
              </button>
              <button
                type="button"
                className={styles.primaryButton}
                onClick={() => window.location.reload()}
              >
                ページを再読み込み
              </button>
            </div>
            <p className={styles.description}>エラーID: {errorId}</p>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
