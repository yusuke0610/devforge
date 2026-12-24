import { maxLengthMessage } from "../constants/messages";
import type { CareerFormState } from "../formTypes";
import type { CareerFieldLocator, CareerValidationError } from "./careerValidation";
import textLimits from "./textLimits.json";

/** 文字数の上限と、エラーに出す項目名。 */
export type TextLimit = { label: string; max: number };

/**
 * 文字数に上限がある入力欄。上限の正本は backend の schemas/resume.py、項目名は messages.json で、
 * 一致は backend の test_resume_validation_sync.py が検証する。
 */
export const TEXT_LIMITS = textLimits;

/** 上限を超えていればエラーを返す。保存時に前後の空白は取り除かれるので数えない。 */
export function validateMaxLength(limit: TextLimit, value: string): string | null {
  // backend（Python）と同じ数え方にする。length は絵文字などを 2 文字と数える。
  const count = Array.from(value.trim()).length;
  return count > limit.max ? maxLengthMessage(limit.label, limit.max, count) : null;
}

/** 画面に出ている入力欄を上から順に調べ、最初に見つかった文字数超過を返す。 */
export function findTooLongText(state: CareerFormState): CareerValidationError | null {
  const { resume, experiences, clients, projects, technology_stacks, qualifications } = TEXT_LIMITS;
  const inputs: [TextLimit, string, CareerFieldLocator][] = [
    [resume.full_name, state.full_name, { kind: "full_name" }],
    [resume.email, state.email, { kind: "email" }],
    [resume.github_url, state.github_url, { kind: "github_url" }],
    [resume.career_summary, state.career_summary, { kind: "career_summary" }],
  ];

  state.experiences.forEach((exp, expIndex) => {
    const at = { kind: "experience", expIndex } as const;
    inputs.push(
      [experiences.company, exp.company, { ...at, field: "company" }],
      [
        experiences.business_description,
        exp.business_description,
        { ...at, field: "business_description" },
      ],
    );
    if (!exp.is_it_company) {
      inputs.push([experiences.description, exp.description, { ...at, field: "description" }]);
      return;
    }
    exp.clients.forEach((client, clientIndex) => {
      if (client.is_vacation) {
        inputs.push([
          clients.vacation_description,
          client.vacation_description,
          { kind: "vacation", expIndex, clientIndex, field: "description" },
        ]);
        return;
      }
      if (client.has_client) {
        inputs.push([
          clients.name,
          client.name,
          { kind: "client", expIndex, clientIndex, field: "name" },
        ]);
      }
      client.projects.forEach((proj, projIndex) => {
        const at = { kind: "project", expIndex, clientIndex, projIndex } as const;
        inputs.push(
          [projects.name, proj.name, { ...at, field: "name" }],
          [projects.role, proj.role, { ...at, field: "role" }],
          [projects.description, proj.description, { ...at, field: "description" }],
        );
        proj.technology_stacks.forEach((stack, stackIndex) => {
          const locator = { ...at, field: "technology_stack", stackIndex } as const;
          inputs.push([technology_stacks.name, stack.name, locator]);
        });
      });
    });
  });

  state.qualifications.forEach((q, index) => {
    inputs.push([qualifications.name, q.name, { kind: "qualification", index, field: "name" }]);
  });
  inputs.push([resume.self_pr, state.self_pr, { kind: "self_pr" }]);

  for (const [limit, value, locator] of inputs) {
    const message = validateMaxLength(limit, value);
    if (message) return { message, locator };
  }
  return null;
}
