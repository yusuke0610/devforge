import type { CareerFieldLocator } from "../../../validation/careerValidation";
import { TEXT_LIMITS } from "../../../validation/textLimits";
import { useFocusOnMatch } from "../../../hooks/useFocusOnMatch";
import { UI_MESSAGES } from "../../../constants/messages";
import shared from "../../../styles/shared.module.css";
import { DirtyDot } from "../../ui/DirtyDot";
import { MaxLengthError } from "../../ui/MaxLengthError";
import { Skeleton } from "../../ui/Skeleton";
import { MarkdownFieldTrigger } from "../MarkdownFieldTrigger";

/** CareerBasicInfoSection のプロパティ型 */
type Props = {
  /** 氏名 */
  fullName: string;
  /** メールアドレス（必須） */
  email: string;
  /** GitHub アカウント URL（任意） */
  githubUrl: string;
  /** 職務要約（Markdown） */
  careerSummary: string;
  /** ローディング中（Skeleton 表示） */
  loading: boolean;
  /** フィールド変更ハンドラ */
  onChange: (key: "full_name" | "email" | "github_url" | "career_summary", value: string) => void;
  /** 職務要約の入力モーダルを開く */
  onEditCareerSummary: () => void;
  /** 氏名フィールドが未保存か */
  fullNameDirty?: boolean;
  /** メールフィールドが未保存か */
  emailDirty?: boolean;
  /** GitHub URL フィールドが未保存か */
  githubUrlDirty?: boolean;
  /** 職務要約フィールドが未保存か */
  careerSummaryDirty?: boolean;
  /** バリデーション失敗フィールドの位置情報（フォーカス・赤枠用） */
  focusLocator?: CareerFieldLocator | null;
};

/**
 * 職務経歴書の「基本情報」セクション。氏名と職務要約を表示する。
 * 職務要約は入力欄がノイズになるため専用モーダルに逃がし、ここではプレビュー + 編集ボタンを置く。
 * CareerResumeForm の JSX をセクション単位で読みやすくするための切り出し。
 */
export function CareerBasicInfoSection({
  fullName,
  email,
  githubUrl,
  careerSummary,
  loading,
  onChange,
  onEditCareerSummary,
  fullNameDirty = false,
  emailDirty = false,
  githubUrlDirty = false,
  careerSummaryDirty = false,
  focusLocator = null,
}: Props) {
  const fullNameInvalid = focusLocator?.kind === "full_name";
  const emailInvalid = focusLocator?.kind === "email";
  const githubUrlInvalid = focusLocator?.kind === "github_url";
  const careerSummaryInvalid = focusLocator?.kind === "career_summary";
  const fullNameRef = useFocusOnMatch<HTMLInputElement>(fullNameInvalid);
  const emailRef = useFocusOnMatch<HTMLInputElement>(emailInvalid);
  const githubUrlRef = useFocusOnMatch<HTMLInputElement>(githubUrlInvalid);

  return (
    <section className={shared.section}>
      <label>
        <span className={shared.labelText}>
          氏名<span className={shared.requiredBadge}>必須</span>
          <DirtyDot visible={fullNameDirty} />
        </span>
        {loading ? (
          <Skeleton height="38px" />
        ) : (
          <input
            ref={fullNameRef}
            type="text"
            value={fullName}
            onChange={(e) => onChange("full_name", e.target.value)}
            placeholder="例: 山田 太郎"
            required
            aria-invalid={fullNameInvalid || undefined}
          />
        )}
        <MaxLengthError limit={TEXT_LIMITS.resume.full_name} value={fullName} />
      </label>
      <label>
        <span className={shared.labelText}>
          メールアドレス<span className={shared.requiredBadge}>必須</span>
          <DirtyDot visible={emailDirty} />
        </span>
        {loading ? (
          <Skeleton height="38px" />
        ) : (
          <input
            ref={emailRef}
            type="email"
            value={email}
            onChange={(e) => onChange("email", e.target.value)}
            placeholder="例: user@example.com"
            required
            aria-invalid={emailInvalid || undefined}
          />
        )}
        <MaxLengthError limit={TEXT_LIMITS.resume.email} value={email} />
      </label>
      <label>
        <span className={shared.labelText}>
          GitHub URL
          <DirtyDot visible={githubUrlDirty} />
        </span>
        {loading ? (
          <Skeleton height="38px" />
        ) : (
          <input
            ref={githubUrlRef}
            type="url"
            value={githubUrl}
            onChange={(e) => onChange("github_url", e.target.value)}
            placeholder="例: https://github.com/yourname"
            aria-invalid={githubUrlInvalid || undefined}
          />
        )}
        <MaxLengthError limit={TEXT_LIMITS.resume.github_url} value={githubUrl} />
      </label>
      <MarkdownFieldTrigger
        label={UI_MESSAGES.FIELD_CAREER_SUMMARY}
        value={careerSummary}
        loading={loading}
        dirty={careerSummaryDirty}
        invalid={careerSummaryInvalid}
        onEdit={onEditCareerSummary}
      />
    </section>
  );
}
