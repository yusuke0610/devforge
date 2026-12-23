import { UI_MESSAGES } from "../../../constants/messages";
import shared from "../../../styles/shared.module.css";

type Props = {
  /** 読み込みに失敗した理由。 */
  message: string;
  onReload: () => void;
};

/**
 * 職務経歴書を読み込めなかったときに、フォームの代わりに表示する。
 * 空のフォームを出すと「データが消えた」ように見え、重複した新規作成も招くため。
 */
export function CareerLoadError({ message, onReload }: Props) {
  return (
    <>
      <div className={shared.pageHeader}>
        <h1>{UI_MESSAGES.CAREER_RESUME_TITLE}</h1>
      </div>
      <div className={shared.pageBody}>
        <section className={shared.section} role="alert">
          <h2>{UI_MESSAGES.RESUME_LOAD_FAILED}</h2>
          <p>{message}</p>
          <button type="button" className="primary" onClick={onReload}>
            {UI_MESSAGES.RELOAD}
          </button>
        </section>
      </div>
    </>
  );
}
