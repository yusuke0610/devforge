import type {
  CareerClientForm,
  CareerProjectForm,
  ClientMutationHandlers,
} from "../../../formTypes";
import type { ClientDirty } from "../../../hooks/career/useCareerDirty";
import { useFocusOnMatch } from "../../../hooks/useFocusOnMatch";
import { validateDateRange, type CareerFieldLocator } from "../../../validation/careerValidation";
import { TEXT_LIMITS } from "../../../validation/textLimits";
import { UI_MESSAGES } from "../../../constants/messages";
import shared from "../../../styles/shared.module.css";
import styles from "../CareerResumeForm.module.css";
import { DeleteIconButton } from "../../ui/DeleteIconButton";
import { DirtyDot } from "../../ui/DirtyDot";
import { MaxLengthError } from "../../ui/MaxLengthError";
import { PlusIcon } from "../../icons/PlusIcon";

/** ClientEditor のプロパティ型（取引先配下のハンドラ群は ClientMutationHandlers で共有） */
type ClientEditorProps = ClientMutationHandlers & {
  /** 編集対象の取引先データ */
  client: CareerClientForm;
  /** 親となる職務経歴のインデックス */
  expIndex: number;
  /** この取引先のインデックス */
  clientIndex: number;
  /** この取引先の dirty 情報。未指定なら 🔴 表示なし。 */
  dirty?: ClientDirty;
  /** バリデーション失敗フィールドの位置情報（案件名・休暇のフォーカス・赤枠用） */
  focusLocator?: CareerFieldLocator | null;
};

/** プロジェクトの期間を 1 行にまとめる（複数の期間は「、」区切り）。 */
function formatProjectPeriods(project: CareerProjectForm): string {
  return project.periods
    .map((period) => {
      const end = period.is_current ? "現在" : period.end_date;
      return [period.start_date, end].filter(Boolean).join(" 〜 ");
    })
    .filter(Boolean)
    .join("、");
}

/**
 * IT企業の職務経歴に紐づく取引先1件分の編集UIを表示するコンポーネント。
 * 休暇ブロックとプロジェクト一覧の分岐を担う。
 * CareerExperienceEditor から取引先セクションを抽出したもの。
 */
export function ClientEditor({
  client,
  expIndex,
  clientIndex,
  dirty,
  onUpdateClientField,
  onUpdateClientHasClient,
  onUpdateClientIsVacation,
  onUpdateClientVacationIsCurrent,
  onRemoveProject,
  onOpenProjectModal,
  onRemoveClient,
  focusLocator = null,
}: ClientEditorProps) {
  const nameInvalid =
    focusLocator?.kind === "client" &&
    focusLocator.expIndex === expIndex &&
    focusLocator.clientIndex === clientIndex;
  const nameRef = useFocusOnMatch<HTMLInputElement>(nameInvalid);

  /** この取引先の休暇フィールドがバリデーション失敗対象か */
  const vacationField = (field: "start_date" | "end_date" | "description") =>
    focusLocator?.kind === "vacation" &&
    focusLocator.expIndex === expIndex &&
    focusLocator.clientIndex === clientIndex &&
    focusLocator.field === field;

  const vacationStartRef = useFocusOnMatch<HTMLInputElement>(vacationField("start_date"));
  const vacationEndRef = useFocusOnMatch<HTMLInputElement>(vacationField("end_date"));
  const vacationDescriptionRef = useFocusOnMatch<HTMLTextAreaElement>(vacationField("description"));
  const vacationPeriodError = validateDateRange(
    client.vacation_start_date,
    client.vacation_end_date,
    client.vacation_is_current,
  );

  return (
    <div className={shared.entry}>
      <div className={styles.clientHeader}>
        {!client.is_vacation && client.has_client && (
          <label className={styles.clientNameLabel}>
            <span>
              案件名
              <DirtyDot visible={Boolean(dirty?.self)} />
            </span>
            <input
              ref={nameRef}
              type="text"
              value={client.name}
              onChange={(e) => onUpdateClientField(expIndex, clientIndex, "name", e.target.value)}
              placeholder="例: 〇〇社（略称）"
              aria-invalid={nameInvalid || undefined}
            />
            <MaxLengthError limit={TEXT_LIMITS.clients.name} value={client.name} />
          </label>
        )}
        {!client.is_vacation && (
          <label className={styles.clientCheckbox}>
            <input
              type="checkbox"
              checked={!client.has_client}
              onChange={(e) => onUpdateClientHasClient(expIndex, clientIndex, !e.target.checked)}
            />
            {/* has_client=false で name 入力が消えた時にも未保存状態を可視化するため
              常時表示のチェックボックス側にも dot を出す。 */}
            <span>
              取引先なし
              <DirtyDot visible={Boolean(dirty?.self)} />
            </span>
          </label>
        )}
        <label className={styles.clientCheckbox}>
          <input
            type="checkbox"
            checked={client.is_vacation}
            onChange={(e) => onUpdateClientIsVacation(expIndex, clientIndex, e.target.checked)}
          />
          <span>
            休暇
            <DirtyDot visible={Boolean(dirty?.self)} />
          </span>
        </label>
        <DeleteIconButton
          label={client.is_vacation ? UI_MESSAGES.RESUME_DELETE_VACATION : UI_MESSAGES.RESUME_DELETE_CLIENT}
          onClick={() => onRemoveClient(expIndex, clientIndex)}
          className={styles.headerDelete}
        />
      </div>

      {client.is_vacation ? (
        /* 休暇: 期間 + 詳細 */
        <div className={styles.stackSection}>
          <div className={shared.inline}>
            <label>
              <span className={shared.labelText}>
                開始
                <span className={shared.requiredBadge}>必須</span>
              </span>
              <input
                ref={vacationStartRef}
                type="month"
                value={client.vacation_start_date}
                onChange={(e) =>
                  onUpdateClientField(expIndex, clientIndex, "vacation_start_date", e.target.value)
                }
                aria-invalid={vacationField("start_date") || undefined}
              />
            </label>
            <label>
              <span>継続の有無</span>
              <select
                value={client.vacation_is_current ? "current" : "ended"}
                onChange={(e) =>
                  onUpdateClientVacationIsCurrent(
                    expIndex,
                    clientIndex,
                    e.target.value === "current",
                  )
                }
              >
                <option value="ended">終了</option>
                <option value="current">継続中</option>
              </select>
            </label>
            {!client.vacation_is_current && (
              <label>
                <span className={shared.labelText}>
                  終了
                  <span className={shared.requiredBadge}>必須</span>
                </span>
                <input
                  ref={vacationEndRef}
                  type="month"
                  value={client.vacation_end_date}
                  onChange={(e) =>
                    onUpdateClientField(expIndex, clientIndex, "vacation_end_date", e.target.value)
                  }
                  aria-invalid={vacationField("end_date") || undefined}
                />
              </label>
            )}
          </div>
          {vacationPeriodError && (
            <p className={shared.error} style={{ fontSize: "0.85rem" }}>
              {vacationPeriodError}
            </p>
          )}
          <label>
            <span className={shared.labelText}>詳細</span>
            <textarea
              ref={vacationDescriptionRef}
              value={client.vacation_description}
              onChange={(e) =>
                onUpdateClientField(expIndex, clientIndex, "vacation_description", e.target.value)
              }
              rows={4}
              placeholder="例: 育児休暇を取得。期間中にProgateでJavaScriptを学習…"
              aria-invalid={vacationField("description") || undefined}
            />
            <MaxLengthError
              limit={TEXT_LIMITS.clients.vacation_description}
              value={client.vacation_description}
            />
          </label>
        </div>
      ) : (
        /* プロジェクト一覧（サマリー表示） */
        <div className={styles.stackSection}>
          <h3>プロジェクト</h3>
          {client.projects.map((proj, projIndex) => {
            const projDirty = dirty?.projects?.[projIndex];
            return (
              <div
                key={`proj-${expIndex}-${clientIndex}-${projIndex}`}
                className={styles.projectSummaryRow}
              >
                <span className={styles.projectName}>
                  {proj.name || "(未入力)"}
                  <DirtyDot visible={Boolean(projDirty?.any)} />
                </span>
                <span className={styles.projectPeriod}>{formatProjectPeriods(proj)}</span>
                <div className={styles.projectActions}>
                  <button
                    type="button"
                    onClick={() => onOpenProjectModal(expIndex, clientIndex, projIndex)}
                  >
                    編集
                  </button>
                  <DeleteIconButton
                    label={UI_MESSAGES.RESUME_DELETE_PROJECT}
                    onClick={() => onRemoveProject(expIndex, clientIndex, projIndex)}
                  />
                </div>
              </div>
            );
          })}
          <button
            type="button"
            className={`ghost ${styles.addButton}`}
            onClick={() => onOpenProjectModal(expIndex, clientIndex, null)}
          >
            <PlusIcon />
            プロジェクトを追加
          </button>
        </div>
      )}
    </div>
  );
}
