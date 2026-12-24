import { describe, it, expect } from "vitest";

import { maxLengthMessage } from "../constants/messages";
import type {
  CareerClientForm,
  CareerExperienceForm,
  CareerFormState,
  CareerProjectForm,
} from "../formTypes";
import {
  baseState,
  blankClient,
  blankExperience,
  blankProject,
} from "../test/factories/careerForm";
import { validateCareerForm, type CareerFieldLocator } from "./careerValidation";
import { validateMaxLength } from "./textLimits";
import textLimits from "./textLimits.json";

// 移動先の番号を取り違えていないか分かるよう、どの明細も 2 件目を検証する。
const PROJECT_AT = { kind: "project", expIndex: 1, clientIndex: 1, projIndex: 1 } as const;
const withExperience = (overrides: Partial<CareerExperienceForm>) =>
  baseState({ experiences: [blankExperience(), blankExperience(overrides)] });
const withClient = (overrides: Partial<CareerClientForm>) =>
  withExperience({ clients: [blankClient({ name: "〇〇社" }), blankClient(overrides)] });
const withProject = (overrides: Partial<CareerProjectForm>) =>
  withClient({ projects: [blankProject(), blankProject(overrides)] });

const LIMIT = { label: "自己PR", max: 3 };

describe("validateMaxLength", () => {
  it("上限ちょうどならエラーにしない", () => {
    expect(validateMaxLength(LIMIT, "あいう")).toBeNull();
  });

  it("上限を超えたら、項目名・上限・今の文字数を示す", () => {
    expect(validateMaxLength(LIMIT, "あいうえ")).toBe(
      "自己PRは3文字以内で入力してください（空白・記号を含めて現在4文字）。",
    );
  });

  it("保存時に取り除かれる前後の空白は数えない", () => {
    expect(validateMaxLength(LIMIT, "  あいう\n")).toBeNull();
  });

  it("絵文字や一部の漢字も、backend と同じく 1 文字と数える", () => {
    expect(validateMaxLength(LIMIT, "😀𠮷あ")).toBeNull();
  });
});

/** 文字数の上限がある入力欄ごとの、入力の仕方と移動先。 */
const FIELDS: Record<string, { input: (text: string) => CareerFormState; locator: CareerFieldLocator }> = {
  "resume.full_name": {
    input: (text) => baseState({ full_name: text }),
    locator: { kind: "full_name" },
  },
  "resume.email": {
    input: (text) => baseState({ email: `a@b.${text.slice(4)}` }),
    locator: { kind: "email" },
  },
  "resume.github_url": {
    input: (text) => baseState({ github_url: `https://github.com/${text.slice(19)}` }),
    locator: { kind: "github_url" },
  },
  "resume.career_summary": {
    input: (text) => baseState({ career_summary: text }),
    locator: { kind: "career_summary" },
  },
  "resume.self_pr": {
    input: (text) => baseState({ self_pr: text }),
    locator: { kind: "self_pr" },
  },
  "experiences.company": {
    input: (text) => withExperience({ company: text }),
    locator: { kind: "experience", expIndex: 1, field: "company" },
  },
  "experiences.business_description": {
    input: (text) => withExperience({ business_description: text }),
    locator: { kind: "experience", expIndex: 1, field: "business_description" },
  },
  "experiences.description": {
    input: (text) => withExperience({ is_it_company: false, description: text }),
    locator: { kind: "experience", expIndex: 1, field: "description" },
  },
  "clients.name": {
    input: (text) => withClient({ name: text }),
    locator: { kind: "client", expIndex: 1, clientIndex: 1, field: "name" },
  },
  "clients.vacation_description": {
    input: (text) =>
      withClient({
        is_vacation: true,
        vacation_start_date: "2024-01",
        vacation_is_current: true,
        vacation_description: text,
      }),
    locator: { kind: "vacation", expIndex: 1, clientIndex: 1, field: "description" },
  },
  "projects.name": {
    input: (text) => withProject({ name: text }),
    locator: { ...PROJECT_AT, field: "name" },
  },
  "projects.role": {
    input: (text) => withProject({ role: text }),
    locator: { ...PROJECT_AT, field: "role" },
  },
  "projects.description": {
    input: (text) => withProject({ description: text }),
    locator: { ...PROJECT_AT, field: "description" },
  },
  "technology_stacks.name": {
    input: (text) =>
      withProject({
        technology_stacks: [
          { category: "language", name: "TypeScript" },
          { category: "db", name: text },
        ],
      }),
    locator: { ...PROJECT_AT, field: "technology_stack", stackIndex: 1 },
  },
  "qualifications.name": {
    input: (text) =>
      baseState({
        qualifications: [
          { acquired_date: "2020-04", name: "基本情報" },
          { acquired_date: "2021-04", name: text },
        ],
      }),
    locator: { kind: "qualification", index: 1, field: "name" },
  },
};

describe("validateCareerForm (文字数の上限)", () => {
  const limits = Object.entries(textLimits).flatMap(([section, fields]) =>
    Object.entries(fields).map(([name, limit]) => ({ key: `${section}.${name}`, ...limit })),
  );

  it.each(limits)("$key は $max 文字まで。超えたら該当の欄を示す", ({ key, label, max }) => {
    const { input, locator } = FIELDS[key];
    expect(validateCareerForm(input("a".repeat(max)))).toBeNull();
    expect(validateCareerForm(input("a".repeat(max + 1)))).toEqual({
      message: maxLengthMessage(label, max, max + 1),
      locator,
    });
  });

  it("画面に出ず保存もしない欄は検証しない", () => {
    const tooLong = "a".repeat(5000);
    const project = blankProject({ description: tooLong });
    const states = [
      withExperience({ description: tooLong }),
      withExperience({
        is_it_company: false,
        description: "店舗運営",
        clients: [blankClient({ name: tooLong, projects: [project] })],
      }),
      withClient({ name: "〇〇社", vacation_description: tooLong }),
      withClient({ has_client: false, name: tooLong }),
      withClient({
        is_vacation: true,
        vacation_start_date: "2024-01",
        vacation_is_current: true,
        name: tooLong,
        projects: [project],
      }),
    ];
    expect(states.map(validateCareerForm)).toEqual(states.map(() => null));
  });

  it("複数の欄が超えていたら、画面の上にある欄から示す", () => {
    const state = withExperience({ company: "a".repeat(121) });
    expect(validateCareerForm({ ...state, self_pr: "a".repeat(2001) })?.locator).toEqual({
      kind: "experience",
      expIndex: 1,
      field: "company",
    });
  });
});
