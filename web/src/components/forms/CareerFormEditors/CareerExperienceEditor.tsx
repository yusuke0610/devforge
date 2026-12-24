import { CAPITAL_UNITS } from "../../../constants";
import type {
  CareerExperienceFieldKey,
  CareerExperienceForm,
  CareerProjectForm,
  ClientMutationHandlers,
} from "../../../formTypes";
import type { ExperienceDirty } from "../../../hooks/career/useCareerDirty";
import { useFocusOnMatch } from "../../../hooks/useFocusOnMatch";
import { validateDateRange, type CareerFieldLocator } from "../../../validation/careerValidation";
import { TEXT_LIMITS } from "../../../validation/textLimits";
import { UI_MESSAGES } from "../../../constants/messages";
import shared from "../../../styles/shared.module.css";
import styles from "../CareerResumeForm.module.css";
import { Collapsible } from "../../ui/Collapsible";
import { DeleteIconButton } from "../../ui/DeleteIconButton";
import { DirtyDot } from "../../ui/DirtyDot";
import { MaxLengthError } from "../../ui/MaxLengthError";
import { PlusIcon } from "../../icons/PlusIcon";
import { ClientEditor } from "./ClientEditor";

/**
 * CareerExperienceEditor のプロパティ型。
 * 取引先（client）配下のハンドラ群は ClientEditor へ素通しするため
 * ClientMutationHandlers で ClientEditor と共有する。
 */
type CareerExperienceEditorProps = ClientMutationHandlers & {
  /** 編集対象の職務経歴データ */
  exp: CareerExperienceForm;
  /** この職務経歴のインデックス */
  expIndex: number;
  /** フィールド変更ハンドラ */
  onUpdateExperienceField: (
    index: number,
    key: CareerExperienceFieldKey,
    value: string | boolean,
  ) => void;
  /** 取引先追加ハンドラ */
  onAddClient: (expIndex: number) => void;
  /** 職務経歴削除ハンドラ */
  onRemoveExperience: (index: number) => void;
  /** プロジェクトサマリーテキストを生成する関数 */
  projectSummary: (proj: CareerProjectForm) => string;
  /** この経歴の dirty 情報。未指定なら 🔴 表示なし。 */
  dirty?: ExperienceDirty;
  /** バリデーション失敗フィールドの位置情報（フォーカス・赤枠・折りたたみ展開用） */
  focusLocator?: CareerFieldLocator | null;
  /** フォーカス発火の nonce（折りたたみ自動展開の再発火鍵） */
  focusNonce?: number;
};

/**
 * 職務経歴の1件分の編集UIを表示するコンポーネント。
 * CareerResumeForm から職務経歴セクションのロジックを抽出したもの。
 */
export function CareerExperienceEditor({
  exp,
  expIndex,
  onUpdateExperienceField,
  onUpdateClientField,
  onUpdateClientHasClient,
  onUpdateClientIsVacation,
  onUpdateClientVacationIsCurrent,
  onAddClient,
  onRemoveClient,
  onRemoveProject,
  onOpenProjectModal,
  onRemoveExperience,
  projectSummary,
  dirty,
  focusLocator = null,
  focusNonce = 0,
}: CareerExperienceEditorProps) {
  const fieldDirty = dirty?.fields;
  const periodError = validateDateRange(exp.start_date, exp.end_date, exp.is_current);

  /** この経歴の指定フィールドがバリデーション失敗対象か */
  const expField = (field: "company" | "business_description" | "start_date" | "end_date" | "description") =>
    focusLocator?.kind === "experience" &&
    focusLocator.expIndex === expIndex &&
    focusLocator.field === field;

  const companyRef = useFocusOnMatch<HTMLInputElement>(expField("company"));
  const businessRef = useFocusOnMatch<HTMLInputElement>(expField("business_description"));
  const startDateRef = useFocusOnMatch<HTMLInputElement>(expField("start_date"));
  const endDateRef = useFocusOnMatch<HTMLInputElement>(expField("end_date"));
  const descriptionRef = useFocusOnMatch<HTMLTextAreaElement>(expField("description"));

  // この経歴を対象とするエラー（配下の取引先・休暇・プロジェクトを含む）なら折りたたみを開く。
  const targetsThisExp =
    focusLocator !== null && "expIndex" in focusLocator && focusLocator.expIndex === expIndex;
  const forceOpenKey = targetsThisExp ? focusNonce : null;

  return (
    <div className={shared.entry}>
      <Collapsible
        variant="entry"
        forceOpenKey={forceOpenKey}
        title={
          <>
            {exp.company || "(会社名未入力)"}
            <DirtyDot visible={Boolean(dirty?.any)} />
          </>
        }
        headerActions={
          <DeleteIconButton
            label={UI_MESSAGES.RESUME_DELETE_EXPERIENCE}
            onClick={() => onRemoveExperience(expIndex)}
          />
        }
      >
        {/* 会社名:事業内容:IT企業 ≒ 4.5:5:内容幅 で配置（狭い幅では折り返して縦積み） */}
        <div className={styles.companyFields}>
          <label>
            {/* グローバル CSS で label { display: grid } のため、テキストと DirtyDot を span で
              束ねないと別々の行になる。span で 1 グリッド行に束ねることでラベル右側に並べる。 */}
            <span className={shared.labelText}>
              会社名
              <span className={shared.requiredBadge}>必須</span>
              <DirtyDot visible={Boolean(fieldDirty?.company)} />
            </span>
            <input
              ref={companyRef}
              type="text"
              value={exp.company}
              onChange={(e) => onUpdateExperienceField(expIndex, "company", e.target.value)}
              aria-invalid={expField("company") || undefined}
            />
            <MaxLengthError limit={TEXT_LIMITS.experiences.company} value={exp.company} />
          </label>
          <label>
            <span className={shared.labelText}>
              事業内容
              <span className={shared.requiredBadge}>必須</span>
              <DirtyDot visible={Boolean(fieldDirty?.business_description)} />
            </span>
            <input
              ref={businessRef}
              type="text"
              value={exp.business_description}
              onChange={(e) =>
                onUpdateExperienceField(expIndex, "business_description", e.target.value)
              }
              placeholder="例: SES事業、受託開発"
              aria-invalid={expField("business_description") || undefined}
            />
            <MaxLengthError
              limit={TEXT_LIMITS.experiences.business_description}
              value={exp.business_description}
            />
          </label>
          {/* IT企業かどうか（非ITは案件を持たず詳細のみ）。会社名・事業内容と同じ行に配置し、
              行の下端揃え（companyFields の align-items: flex-end）で入力欄と高さを合わせる。 */}
          <label>
            <span className={styles.companyTypeToggle}>
              <input
                type="checkbox"
                checked={exp.is_it_company}
                onChange={(e) =>
                  onUpdateExperienceField(expIndex, "is_it_company", e.target.checked)
                }
              />
              <span>
                IT企業
                <DirtyDot visible={Boolean(fieldDirty?.is_it_company)} />
              </span>
            </span>
          </label>
        </div>

        <div className={shared.inline}>
          <label>
            <span className={shared.labelText}>
              開始
              <span className={shared.requiredBadge}>必須</span>
              <DirtyDot visible={Boolean(fieldDirty?.start_date)} />
            </span>
            <input
              ref={startDateRef}
              type="month"
              value={exp.start_date}
              onChange={(e) => onUpdateExperienceField(expIndex, "start_date", e.target.value)}
              aria-invalid={expField("start_date") || undefined}
            />
          </label>
          <label>
            <span>
              在職の有無
              <DirtyDot visible={Boolean(fieldDirty?.is_current)} />
            </span>
            <select
              value={exp.is_current ? "current" : "ended"}
              onChange={(e) =>
                onUpdateExperienceField(expIndex, "is_current", e.target.value === "current")
              }
            >
              <option value="ended">離職</option>
              <option value="current">在職</option>
            </select>
          </label>
          {!exp.is_current && (
            <label>
              <span className={shared.labelText}>
                離職年月
                <span className={shared.requiredBadge}>必須</span>
                <DirtyDot visible={Boolean(fieldDirty?.end_date)} />
              </span>
              <input
                ref={endDateRef}
                type="month"
                value={exp.end_date}
                onChange={(e) => onUpdateExperienceField(expIndex, "end_date", e.target.value)}
                aria-invalid={expField("end_date") || undefined}
              />
            </label>
          )}
        </div>
        {periodError && (
          <p className={shared.error} style={{ fontSize: "0.85rem" }}>
            {periodError}
          </p>
        )}

        <div className={shared.inline}>
          <label>
            <span>
              従業員数
              <DirtyDot visible={Boolean(fieldDirty?.employee_count)} />
            </span>
            <div className={styles.inputWithUnit}>
              <input
                type="number"
                min="0"
                step="1"
                value={exp.employee_count}
                onChange={(e) =>
                  onUpdateExperienceField(expIndex, "employee_count", e.target.value)
                }
                placeholder="例: 300"
              />
              <span className={styles.unit}>名</span>
            </div>
          </label>
          <label>
            <span>
              資本金
              <DirtyDot visible={Boolean(fieldDirty?.capital || fieldDirty?.capital_unit)} />
            </span>
            <div className={styles.inputWithUnit}>
              <input
                type="number"
                min="0"
                value={exp.capital}
                onChange={(e) => onUpdateExperienceField(expIndex, "capital", e.target.value)}
                placeholder="例: 5"
              />
              <select
                className={styles.unitSelect}
                value={exp.capital_unit}
                onChange={(e) => onUpdateExperienceField(expIndex, "capital_unit", e.target.value)}
                aria-label="資本金の単位"
              >
                {CAPITAL_UNITS.map((unit) => (
                  <option key={unit} value={unit}>
                    {unit}
                  </option>
                ))}
              </select>
            </div>
          </label>
        </div>

        {!exp.is_it_company && (
          <div className={styles.stackSection}>
            <label>
              <span className={shared.labelText}>
                詳細
                <span className={shared.requiredBadge}>必須</span>
                <DirtyDot visible={Boolean(fieldDirty?.description)} />
              </span>
              <textarea
                ref={descriptionRef}
                value={exp.description}
                onChange={(e) =>
                  onUpdateExperienceField(expIndex, "description", e.target.value)
                }
                rows={6}
                placeholder="例: 店舗運営・在庫管理・スタッフ教育を担当…"
                aria-invalid={expField("description") || undefined}
              />
              <MaxLengthError limit={TEXT_LIMITS.experiences.description} value={exp.description} />
            </label>
          </div>
        )}

        {exp.is_it_company && (
          <div className={styles.stackSection}>
            <h3>案件情報</h3>
            {exp.clients.map((client, clientIndex) => (
              <ClientEditor
                key={`client-${expIndex}-${clientIndex}`}
                client={client}
                expIndex={expIndex}
                clientIndex={clientIndex}
                dirty={dirty?.clients?.[clientIndex]}
                onUpdateClientField={onUpdateClientField}
                onUpdateClientHasClient={onUpdateClientHasClient}
                onUpdateClientIsVacation={onUpdateClientIsVacation}
                onUpdateClientVacationIsCurrent={onUpdateClientVacationIsCurrent}
                onRemoveProject={onRemoveProject}
                onOpenProjectModal={onOpenProjectModal}
                onRemoveClient={onRemoveClient}
                projectSummary={projectSummary}
                focusLocator={focusLocator}
              />
            ))}
            <button
              type="button"
              className={`ghost ${styles.addButton}`}
              onClick={() => onAddClient(expIndex)}
            >
              <PlusIcon />
              取引先を追加
            </button>
          </div>
        )}
      </Collapsible>
    </div>
  );
}
