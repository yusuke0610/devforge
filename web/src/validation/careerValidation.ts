import { VALIDATION_MESSAGES } from "../constants/messages";
import type {
  CareerClientForm,
  CareerExperienceForm,
  CareerFormState,
  CareerProjectForm,
  CareerProjectPeriodForm,
} from "../formTypes";
import { findTooLongText } from "./textLimits";

// 以下の規則の正本は backend の schemas/resume.py。画面でその場で知らせるために同じ規則を持つ。
// 変えるときは両方を直し、共通の入力例（test/fixtures/resumeValidationCases.json）も更新する。
/** 簡易メール形式。 */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** GitHub アカウント URL の接頭辞。値があるときだけ前方一致で検証する。 */
const GITHUB_URL_PREFIX = "https://github.com/";
/** 年月の形式（backend の YearMonth）。 */
const YEAR_MONTH_PATTERN = /^[1-9]\d{3}-(0[1-9]|1[0-2])$/;

/** プロジェクトのどの入力欄か。`ProjectModal` がフォーカスと赤枠に使う。 */
export type CareerProjectField =
  | { field: "name" | "role" | "description" }
  | { field: "start_date" | "end_date"; periodIndex: number }
  | { field: "technology_stack"; stackIndex: number };

/**
 * バリデーション失敗フィールドの位置情報。
 * すべて元の `CareerFormState` の index を指し、保存時のフォーカス・赤枠表示に使う。
 * プロジェクト配下（project）は `ProjectModal` を開いてから該当の入力欄をフォーカスするため、
 * exp/client/proj の各 index と、期間・スキルセットの行の index を保持する。
 */
export type CareerFieldLocator =
  | { kind: "full_name" }
  | { kind: "email" }
  | { kind: "github_url" }
  | { kind: "career_summary" }
  | { kind: "self_pr" }
  | {
      kind: "experience";
      expIndex: number;
      field: "company" | "business_description" | "start_date" | "end_date" | "description";
    }
  | { kind: "client"; expIndex: number; clientIndex: number; field: "name" }
  | {
      kind: "vacation";
      expIndex: number;
      clientIndex: number;
      field: "start_date" | "end_date" | "description";
    }
  | ({
      kind: "project";
      expIndex: number;
      clientIndex: number;
      projIndex: number;
    } & CareerProjectField)
  | { kind: "qualification"; index: number; field: "name" | "acquired_date" };

/** バリデーション結果。エラーが無ければ null。 */
export type CareerValidationError = {
  message: string;
  locator: CareerFieldLocator;
};

export function hasAnyText(values: Array<string | null | undefined>): boolean {
  return values.some((value) => Boolean(value?.trim()));
}

/** 終了日が開始日より前の場合にエラーメッセージを返す */
export function validateDateRange(
  startDate: string,
  endDate: string,
  isCurrent: boolean,
): string | null {
  if (isCurrent || !startDate || !endDate) return null;
  if (endDate < startDate) return VALIDATION_MESSAGES.DATE_RANGE_INVALID;
  return null;
}

/**
 * 期間の必須・形式・前後関係を検証し、最初のエラーを該当フィールド付きで返す。
 * 職務経歴・休暇・プロジェクトで共通の規則。必須エラーの文言だけが対象ごとに違う。
 */
function validatePeriodFields(
  period: { start: string; end: string; isCurrent: boolean },
  requiredMessages: { start: string; end: string },
): { field: "start_date" | "end_date"; message: string } | null {
  const start = period.start.trim();
  if (!start) return { field: "start_date", message: requiredMessages.start };
  if (!YEAR_MONTH_PATTERN.test(start)) {
    return { field: "start_date", message: VALIDATION_MESSAGES.YEAR_MONTH_INVALID };
  }
  // 継続中の終了年月には触れない（古い下書きには null が残っていることがある）。
  if (period.isCurrent) return null;
  const end = period.end.trim();
  if (!end) return { field: "end_date", message: requiredMessages.end };
  if (!YEAR_MONTH_PATTERN.test(end)) {
    return { field: "end_date", message: VALIDATION_MESSAGES.YEAR_MONTH_INVALID };
  }
  const rangeError = validateDateRange(start, end, false);
  return rangeError ? { field: "end_date", message: rangeError } : null;
}

/** periods 配列内にエラーがあれば最初のエラーメッセージを返す */
export function validatePeriods(periods: CareerProjectPeriodForm[]): string | null {
  for (const p of periods) {
    const err = validateDateRange(p.start_date, p.end_date, p.is_current);
    if (err) return err;
  }
  return null;
}

/**
 * payload に含める／バリデーション対象とする職務経歴かを判定する。
 * 会社名・事業内容・開始・終了のいずれかに入力があれば「内容あり」とみなす。
 * （end_date は在職中なら空として扱い、builder の正規化と基準を揃える）
 */
export function experienceIncluded(exp: CareerExperienceForm): boolean {
  const end = exp.is_current ? "" : exp.end_date;
  return hasAnyText([exp.company, exp.business_description, exp.start_date, end]);
}

/** payload に含める／バリデーション対象とするプロジェクトかを判定する。 */
export function projectIncluded(proj: CareerProjectForm): boolean {
  return hasAnyText([proj.name, proj.description]);
}

/**
 * payload に含める／バリデーション対象とする取引先かを判定する。
 * 休暇は期間・詳細のいずれかに入力があれば対象。通常取引先は
 * 「取引先なし」または呼称入力あり、または内容のあるプロジェクトを持つ場合に対象。
 */
export function clientIncluded(client: CareerClientForm): boolean {
  if (client.is_vacation) {
    const end = client.vacation_is_current ? "" : client.vacation_end_date;
    return hasAnyText([client.vacation_start_date, end, client.vacation_description]);
  }
  const name = client.has_client ? client.name : "";
  const hasProjects = client.projects.some(projectIncluded);
  return !client.has_client || Boolean(name.trim()) || hasProjects;
}

/**
 * 職務経歴フォームを走査し、最初に見つかった必須・形式・文字数のエラーを locator 付きで返す。
 * エラーが無ければ null。`buildCareerPayload` が投げていた検査をここに集約し、
 * 保存時のフォーカス・赤枠表示に使えるよう「どのフィールドか」を返す。
 *
 * 必須・形式を氏名 → 職務要約 → 自己PR → 職務経歴 → 資格の順に調べ、最後に文字数の上限を調べる。
 * index はすべて元フォームのもの。
 */
export function validateCareerForm(state: CareerFormState): CareerValidationError | null {
  if (!state.full_name.trim()) {
    return { message: VALIDATION_MESSAGES.FULL_NAME_REQUIRED, locator: { kind: "full_name" } };
  }
  const email = state.email.trim();
  if (!email) {
    return { message: VALIDATION_MESSAGES.EMAIL_REQUIRED, locator: { kind: "email" } };
  }
  if (!EMAIL_PATTERN.test(email)) {
    return { message: VALIDATION_MESSAGES.EMAIL_INVALID, locator: { kind: "email" } };
  }
  // GitHub URL は任意。入力があるときだけ形式を検証する。
  const githubUrl = state.github_url.trim();
  if (githubUrl && !githubUrl.startsWith(GITHUB_URL_PREFIX)) {
    return { message: VALIDATION_MESSAGES.GITHUB_URL_INVALID, locator: { kind: "github_url" } };
  }
  if (!state.career_summary.trim()) {
    return {
      message: VALIDATION_MESSAGES.CAREER_SUMMARY_REQUIRED,
      locator: { kind: "career_summary" },
    };
  }
  if (!state.self_pr.trim()) {
    return { message: VALIDATION_MESSAGES.SELF_PR_REQUIRED, locator: { kind: "self_pr" } };
  }

  for (let expIndex = 0; expIndex < state.experiences.length; expIndex += 1) {
    const exp = state.experiences[expIndex];
    // 空欄だけの経歴は payload から除外されるためバリデーション対象外。
    if (!experienceIncluded(exp)) continue;

    const company = exp.company.trim();
    const business = exp.business_description.trim();

    if (!company) {
      return {
        message: VALIDATION_MESSAGES.EXPERIENCE_REQUIRED_FIELDS,
        locator: { kind: "experience", expIndex, field: "company" },
      };
    }
    if (!business) {
      return {
        message: VALIDATION_MESSAGES.EXPERIENCE_REQUIRED_FIELDS,
        locator: { kind: "experience", expIndex, field: "business_description" },
      };
    }
    const periodError = validatePeriodFields(
      { start: exp.start_date, end: exp.end_date, isCurrent: exp.is_current },
      {
        start: VALIDATION_MESSAGES.EXPERIENCE_REQUIRED_FIELDS,
        end: VALIDATION_MESSAGES.EXPERIENCE_END_DATE_REQUIRED,
      },
    );
    if (periodError) {
      const { message, field } = periodError;
      return { message, locator: { kind: "experience", expIndex, field } };
    }

    if (!exp.is_it_company) {
      if (!exp.description.trim()) {
        return {
          message: VALIDATION_MESSAGES.EXPERIENCE_DESCRIPTION_REQUIRED,
          locator: { kind: "experience", expIndex, field: "description" },
        };
      }
      continue;
    }

    for (let clientIndex = 0; clientIndex < exp.clients.length; clientIndex += 1) {
      const client = exp.clients[clientIndex];
      if (!clientIncluded(client)) continue;

      if (client.is_vacation) {
        const vacationError = validatePeriodFields(
          {
            start: client.vacation_start_date,
            end: client.vacation_end_date,
            isCurrent: client.vacation_is_current,
          },
          {
            start: VALIDATION_MESSAGES.VACATION_START_DATE_REQUIRED,
            end: VALIDATION_MESSAGES.VACATION_END_DATE_REQUIRED,
          },
        );
        if (vacationError) {
          const { message, field } = vacationError;
          return { message, locator: { kind: "vacation", expIndex, clientIndex, field } };
        }
        continue;
      }

      for (let projIndex = 0; projIndex < client.projects.length; projIndex += 1) {
        const proj = client.projects[projIndex];
        if (!projectIncluded(proj)) continue;

        // 内容のあるプロジェクトは periods が 1 件以上あり、各期間の開始年月が必須。
        if (proj.periods.length === 0) {
          return {
            message: VALIDATION_MESSAGES.PROJECT_START_DATE_REQUIRED,
            locator: { kind: "project", expIndex, clientIndex, projIndex, periodIndex: 0, field: "start_date" },
          };
        }
        for (let periodIndex = 0; periodIndex < proj.periods.length; periodIndex += 1) {
          const period = proj.periods[periodIndex];
          const projectError = validatePeriodFields(
            { start: period.start_date, end: period.end_date, isCurrent: period.is_current },
            {
              start: VALIDATION_MESSAGES.PROJECT_START_DATE_REQUIRED,
              end: VALIDATION_MESSAGES.PROJECT_END_DATE_REQUIRED,
            },
          );
          if (projectError) {
            const { message, field } = projectError;
            return {
              message,
              locator: { kind: "project", expIndex, clientIndex, projIndex, periodIndex, field },
            };
          }
        }
      }
    }
  }

  for (let index = 0; index < state.qualifications.length; index += 1) {
    const q = state.qualifications[index];
    const acquired = q.acquired_date.trim();
    const name = q.name.trim();
    if (!hasAnyText([acquired, name])) continue;
    if (!acquired) {
      return {
        message: VALIDATION_MESSAGES.QUALIFICATION_REQUIRED_FIELDS,
        locator: { kind: "qualification", index, field: "acquired_date" },
      };
    }
    if (!YEAR_MONTH_PATTERN.test(acquired)) {
      return {
        message: VALIDATION_MESSAGES.YEAR_MONTH_INVALID,
        locator: { kind: "qualification", index, field: "acquired_date" },
      };
    }
    if (!name) {
      return {
        message: VALIDATION_MESSAGES.QUALIFICATION_REQUIRED_FIELDS,
        locator: { kind: "qualification", index, field: "name" },
      };
    }
  }

  return findTooLongText(state);
}
