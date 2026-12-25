/**
 * Frontend 完結のメッセージ定数 (Single Source of Truth)。
 *
 * ## 役割分担
 *
 * - **API 経由のエラー**: backend `backend/app/messages.json` を正本とし、
 *   `AppErrorResponse.message` をそのまま画面表示する。本ファイルでは扱わない。
 * - **frontend 完結のメッセージ**: backend を経由しない文言（フォームのバリデーション・
 *   catch ブロックの fallback・JSX に出すエラー表示など）は本ファイルに集約する。
 * - **画面ラベル**: 見出し・項目名・ボタンなどは JSX に直書きしてよい。文言をそろえたいものは
 *   `UI_MESSAGES` に置いてもよい。
 *
 * ## ルール
 *
 * - ts/tsx 内で `throw new Error("...")` `setError("...")` `toast.error("...")`
 *   などにユーザー向け日本語リテラルを直接書かない。必ず本ファイルの定数を参照する。
 * - 検知は ESLint (`no-restricted-syntax`) と `make lint-web-messages` で機械化されている。
 * - 詳細は `.claude/rules/web/messages.md` 参照。
 */

/** フォーム入力時の事前バリデーションメッセージ（validation/careerValidation.ts などで使用） */
export const VALIDATION_MESSAGES = {
  FULL_NAME_REQUIRED: "氏名を入力してください。",
  EMAIL_REQUIRED: "メールアドレスを入力してください。",
  EMAIL_INVALID: "メールアドレスの形式が正しくありません。",
  GITHUB_URL_INVALID: "GitHub の URL は https://github.com/ で始まる形式で入力してください。",
  CAREER_SUMMARY_REQUIRED: "職務要約を入力してください。",
  SELF_PR_REQUIRED: "自己PRを入力してください。",
  EXPERIENCE_REQUIRED_FIELDS: "職務経歴は会社名、事業内容、開始年月を入力してください。",
  EXPERIENCE_END_DATE_REQUIRED: "職務経歴の離職年月を入力するか、在職を選択してください。",
  EXPERIENCE_DESCRIPTION_REQUIRED: "非IT企業の職務経歴は詳細を入力してください。",
  VACATION_START_DATE_REQUIRED: "休暇の開始年月を入力してください。",
  VACATION_END_DATE_REQUIRED: "休暇の終了年月を入力するか、継続中を選択してください。",
  PROJECT_START_DATE_REQUIRED: "プロジェクトの開始年月を入力してください。",
  PROJECT_END_DATE_REQUIRED: "プロジェクトの終了年月を入力するか、参画中を選択してください。",
  TEAM_MEMBER_REQUIRED_FIELDS: "体制は役割と人数を両方入力してください。",
  TEAM_MEMBER_COUNT_INVALID: "体制の人数には、実際の人数を 0 以上の整数で入力してください。",
  YEAR_MONTH_INVALID: "年月は YYYY-MM の形式で入力してください。",
  DATE_RANGE_INVALID: "開始日は終了日より前に設定してください。",
  QUALIFICATION_REQUIRED_FIELDS: "資格は取得日と名称を両方入力してください。",
} as const;

/**
 * 文字数の上限を超えたときのエラー。今の文字数も示し、どれだけ減らせばよいか分かるようにする。
 * 入力モーダルの文字数（`charCountLabel`）は空白と記号を除いた数なので、数え方の違いも書く。
 */
export function maxLengthMessage(label: string, max: number, current: number): string {
  return `${label}は${max}文字以内で入力してください（空白・記号を含めて現在${current}文字）。`;
}

/** ネットワーク / API クライアント層の fallback メッセージ */
export const NETWORK_MESSAGES = {
  CONNECTION_FAILED: "サーバーに接続できません。ネットワーク接続を確認してください。",
  AUTH_REQUIRED: "認証が必要です。再度ログインしてください。",
  SERVER_ERROR: "サーバーエラーが発生しました。しばらくしてから再度お試しください。",
  REQUEST_FAILED: "リクエストの処理に失敗しました。",
} as const;

/** catch ブロック / toAppError fallback などで使う「失敗時の汎用文言」 */
export const FALLBACK_MESSAGES = {
  PDF_DOWNLOAD: "PDFダウンロード中に不明なエラーが発生しました。",
  MARKDOWN_DOWNLOAD: "Markdownダウンロードに失敗しました。",
  PREVIEW: "プレビューに失敗しました。",
  LOAD: "読み込みに失敗しました。",
  SAVE: "保存中に不明なエラーが発生しました。",
  DELETE: "削除中に不明なエラーが発生しました。",
  DOWNLOAD: "ダウンロードに失敗しました",
  PREVIEW_FETCH: "プレビューの取得に失敗しました",
  AUTH_CHECK: "ログイン状態の確認に失敗しました。",
  LOGOUT:
    "ログアウトを完了できませんでした。時間をおいて画面を再読み込みし、もう一度ログアウトしてください。",
  GITHUB_LOGIN_START: "GitHub ログインを開始できませんでした。もう一度お試しください。",
} as const;

/**
 * GitHub から戻った後にログインが失敗したときの文言。
 * キーは、ログイン画面の URL に付ける値（`utils/loginError.ts`）。
 */
export const LOGIN_ERROR_MESSAGES = {
  /** GitHub の画面で取り消した場合もここに入る。 */
  invalid_callback: "GitHub ログインが完了しませんでした。もう一度お試しください。",
  state_mismatch: "ログインの開始を確認できませんでした。もう一度ログインしてください。",
  authentication_failed: "GitHub ログインに失敗しました。もう一度お試しください。",
} as const;

/**
 * 操作成功時にユーザーへ表示する文言（frontend 完結）。
 * backend を経由しない「保存しました」「連携しました」等の success トーストに使う。
 */
export const SUCCESS_MESSAGES = {
  CAREER_SAVED: "職務経歴書を保存しました。PDF出力できます。",
  CAREER_PDF_DOWNLOADED: "職務経歴書PDFをダウンロードしました。",
} as const;

/**
 * 未ログインお試し入力からログインへ誘導する動線の文言。
 * 職務経歴書を未ログインで入力 → 保存時にログインを促すモーダル / 匿名ヘッダーで使う。
 */
export const AUTH_PROMPT_MESSAGES = {
  /** ログイン促進モーダルの見出し。 */
  TITLE: "ログインして保存しましょう",
  /** ログインで得られる価値の説明。 */
  DESCRIPTION: "ログインすると職務経歴書を保存でき、PDF出力やいつでも編集ができます。",
  /** 入力内容が失われない旨の安心メッセージ。 */
  DRAFT_KEPT: "入力した内容は保持されます。",
  /** GitHub ログインボタン（モーダル）。 */
  GITHUB_LOGIN: "GitHubでログイン",
  /** モーダルを閉じて入力に戻るボタン。 */
  LATER: "あとで",
  /** GitHub へリダイレクト中の表示。 */
  REDIRECTING: "GitHub認証へリダイレクト中...",
  /** 未認証サイドバーのフッターに置くログイン CTA（モーダルとの重複表記を避けて短縮形）。 */
  SIDEBAR_LOGIN: "ログイン",
  /** ログイン後、既存の職務経歴書がある場合にドラフトを復元したことを伝える。 */
  DRAFT_RESTORED: "入力内容を復元しました。保存すると既存の職務経歴書を更新します。",
} as const;

/** JSX に出すエラー表示・確認文（ErrorBoundary など）と、文言をそろえたい画面ラベル */
export const UI_MESSAGES = {
  ERROR_BOUNDARY_TITLE: "予期しないエラーが発生しました",
  ERROR_BOUNDARY_BODY:
    "ページの表示中に問題が発生しました。再読み込みするか、ホームへ戻ってください。",
  SIDEBAR_COLLAPSE: "サイドバーを閉じる",
  SIDEBAR_EXPAND: "サイドバーを開く",
  // 未認証フッターの ▲ チェブロン（ダークモード / Issue報告 / 著作権メニュー）の aria-label
  FOOTER_MENU: "メニュー",
  // サイドバーのナビゲーション項目
  NAV_CAREER: "職務経歴書",
  // ユーザーメニュー（フッター）
  DARK_MODE: "ダークモード",
  LOGOUT: "ログアウト",
  // 認証済みだがユーザー名が取得できない場合のフォールバック表示
  MENU_FALLBACK: "Menu",
  SOURCE_PANEL_COLLAPSE: "原本パネルを閉じる",
  SOURCE_PANEL_EXPAND: "原本パネルを開く",
  // 入力モーダルの × 閉じるボタン（aria-label）
  MODAL_CLOSE: "閉じる",
  // 入力モーダル化したフィールドが未入力のときのプレビュー表示
  FIELD_NOT_ENTERED: "未入力",
  // 入力モーダルへ逃がしたフィールドの表示名（モーダルタイトル / トリガラベル）
  FIELD_SELF_PR: "自己PR",
  FIELD_CAREER_SUMMARY: "職務要約",
  // プレビュー + 編集ボタン（トリガ）の「編集」ラベル
  EDIT: "編集",
  // トースト通知（右上に表示する成功/エラーの一時通知）
  TOAST_REGION_LABEL: "通知",
  TOAST_DISMISS: "通知を閉じる",
  TOAST_ERROR_ID_LABEL: "エラーID:",
  REPORT_ISSUE: "GitHub Issueに報告",
  OPENS_IN_NEW_TAB: "（新しいタブで開きます）",
  COPYRIGHT: "© 2026 DevForge",
  // 職務経歴書ページのタイトル見出し
  CAREER_RESUME_TITLE: "職務経歴書",
  // 職務経歴書を読み込めなかったときの表示
  RESUME_LOAD_FAILED: "職務経歴書を読み込めませんでした",
  RELOAD: "再読み込み",
  // 職務経歴書ヘッダーのアイコンボタン（aria-label / title 用）
  RESUME_PREVIEW: "プレビュー",
  RESUME_EXPORT_PDF: "PDF出力",
  RESUME_EXPORT_MARKDOWN: "Markdown出力",
  RESUME_DELETE_ALL: "データを削除",
  // 職務経歴書フォームの項目削除アイコン（aria-label / title 用）
  RESUME_DELETE_EXPERIENCE: "職務経歴を削除",
  RESUME_DELETE_CLIENT: "取引先を削除",
  RESUME_DELETE_VACATION: "休業を削除",
  RESUME_DELETE_PROJECT: "プロジェクトを削除",
  RESUME_DELETE_QUALIFICATION: "資格を削除",
  // 職務経歴書「データを削除」確認ダイアログ（ConfirmDialog の message / confirmLabel）
  RESUME_DELETE_CONFIRM:
    "職務経歴書のデータを全て削除します。この操作は取り消せません。本当に削除しますか？",
  RESUME_DELETE_CONFIRM_LABEL: "削除する",
  // 確認ダイアログ共通（ConfirmDialog のボタン文言）
  CONFIRM_DELETING: "削除中...",
  CONFIRM_CANCEL: "キャンセル",
  // ドキュメントフォームの保存ボタン文言（useDocumentForm の saveButtonText）
  FORM_SAVING: "保存中...",
  FORM_UPDATE: "更新する",
  FORM_SAVE: "保存する",
} as const;

/** 外部リンク URL（GitHub リポジトリ / Issue 報告先など）の SSoT */
export const EXTERNAL_LINKS = {
  ISSUE_REPORT: "https://github.com/yusuke0610/devforge/issues",
} as const;

/** ファイル取り込み補助（PDF / Markdown 原本上の選択 → 流し込み）UI の文言 */
export const IMPORT_ASSIST_MESSAGES = {
  TITLE: "ファイルから下書きを取り込む",
  HINT: "フォームの入力欄をクリックして選ぶ（緑枠）と、右の原本上で選択した文字がその欄に流し込まれます。テキスト欄は続けて選択で追記できます。",
  SELECT_FILE: "ファイルから取り込み",
  RENDERING: "ファイルを表示中...",
  /** 空状態のドロップゾーン文言（ドラッグ&ドロップ or クリックで選択）。 */
  DROPZONE: "PDF / Markdown をここにドラッグ＆ドロップ、またはクリックして選択。原本の文字を選ぶと入力欄へ流し込めます。",
  /** ドラッグ中にドロップゾーンへ重ねたときの文言。 */
  DROP_ACTIVE: "ここにドロップして読み込む",
  NO_TEXT:
    "このPDFから文字を選択できませんでした（スキャンPDFの可能性があります）。文字を選択できるPDFをお試しください。",
  RENDER_FAILED: "ファイルの表示に失敗しました。別のファイルをお試しください。",
  /** 対応していない拡張子/形式のファイルが選択された場合。 */
  UNSUPPORTED_TYPE: "対応していない形式です。PDFまたはMarkdown（.md）を選んでください。",
  /** ファイルサイズが上限を超えた場合（ブラウザのフリーズ/メモリ枯渇を防ぐためのガード）。 */
  TOO_LARGE: (limitMb: number) =>
    `ファイルサイズが大きすぎます（上限${limitMb}MB）。ページ数の少ないPDFや、軽量化したファイルをお試しください。`,
  NO_TARGET: "先にフォームの入力欄をクリックして、流し込み先を選んでください。",
  TAB_FALLBACK: "ファイル",
  ZOOM_IN: "拡大",
  ZOOM_OUT: "縮小",
} as const;

/** ダウンロード失敗時のメッセージにファイル名を付与する。 */
export function downloadFailureMessage(filename: string): string {
  return `${FALLBACK_MESSAGES.DOWNLOAD}: ${filename}`;
}


/** 入力モーダルの文字数カウント表示（空白を除いた文字数）。 */
export function charCountLabel(count: number): string {
  return `${count} 文字`;
}

