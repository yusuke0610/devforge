import { describe, it, expect } from "vitest";

import {
  blankCareerClient,
  blankCareerExperience,
  blankCareerProject,
  blankCareerProjectPeriod,
  blankCareerTechnologyStack,
  blankTeamMember,
} from "../constants";
import { VALIDATION_MESSAGES } from "../constants/messages";
import type {
  CareerClientForm,
  CareerExperienceForm,
  CareerProjectForm,
  CareerProjectPeriodForm,
  TeamMemberForm,
} from "../formTypes";
import {
  baseState,
  blankClient,
  blankExperience,
  blankPeriod,
  blankProject,
} from "../test/factories/careerForm";
import cases from "../test/fixtures/resumeValidationCases.json";
import {
  clientIncluded,
  experienceIncluded,
  hasAnyText,
  projectIncluded,
  validateCareerForm,
  validateDateRange,
} from "./careerValidation";

// ── validateDateRange ────────────────────────────────────────────

describe("validateDateRange", () => {
  it("開始日が終了日より後の場合にエラーメッセージが返される", () => {
    const error = validateDateRange("2024-06", "2024-01", false);
    expect(error).not.toBeNull();
    expect(error).toContain("開始日");
  });

  it("開始日と終了日が同じ場合はエラーにならない", () => {
    expect(validateDateRange("2024-01", "2024-01", false)).toBeNull();
  });

  it("開始日が終了日より前の場合はエラーにならない", () => {
    expect(validateDateRange("2024-01", "2024-12", false)).toBeNull();
  });

  it("is_current が true の場合は終了日が不正でもエラーにならない", () => {
    expect(validateDateRange("2024-06", "2024-01", true)).toBeNull();
  });

  it("開始日または終了日が空の場合はエラーにならない", () => {
    expect(validateDateRange("", "2024-01", false)).toBeNull();
    expect(validateDateRange("2024-01", "", false)).toBeNull();
  });
});

// ── hasAnyText ──────────────────────────────────────────────────

describe("hasAnyText", () => {
  it("すべて空 / null / undefined / 空白のみなら false を返す", () => {
    expect(hasAnyText([])).toBe(false);
    expect(hasAnyText([""])).toBe(false);
    expect(hasAnyText([null, undefined])).toBe(false);
    expect(hasAnyText(["   ", "\t", "\n"])).toBe(false);
  });

  it("1 つでも非空白文字を含めば true を返す", () => {
    expect(hasAnyText(["", " x "])).toBe(true);
    expect(hasAnyText([null, "a"])).toBe(true);
    expect(hasAnyText(["foo"])).toBe(true);
  });
});

// ── 入力途中の行を黙って捨てない ──────────────────────────────────

describe("validateCareerForm (入力途中の行)", () => {
  it("会社名などが空のまま案件だけ入力した経歴は、会社名のエラーになる", () => {
    const project = { ...blankCareerProject, name: "基幹システム刷新" };
    const experience = {
      ...blankCareerExperience,
      clients: [{ ...blankCareerClient, projects: [project] }],
    };
    expect(validateCareerForm(baseState({ experiences: [experience] }))?.locator).toEqual({
      kind: "experience",
      expIndex: 0,
      field: "company",
    });
  });
});

describe("validateCareerForm (体制の役割と人数)", () => {
  const withMembers = (members: TeamMemberForm[]) =>
    baseState({
      experiences: [
        blankExperience({
          clients: [
            blankClient({ projects: [blankProject({ team: { total: "", members } })] }),
          ],
        }),
      ],
    });
  const at = { kind: "project", expIndex: 0, clientIndex: 0, projIndex: 0, field: "team_member" };

  it.each([
    { missing: "人数", member: { role: "PM", count: " " }, input: "count" },
    { missing: "役割", member: { role: "", count: "3" }, input: "role" },
  ])("$missing が空の行は、その欄のエラーになる", ({ member, input }) => {
    const state = withMembers([{ role: "SE", count: "2" }, member]);
    expect(validateCareerForm(state)).toEqual({
      message: "体制は役割と人数を両方入力してください。",
      locator: { ...at, memberIndex: 1, input },
    });
  });

  // 使える人数の範囲は backend と同じ入力例で確かめる
  it.each(cases.team_member_count)("人数 %j", ({ value, valid }) => {
    const state = withMembers([
      { role: "SE", count: "2" },
      { role: "PM", count: String(value) },
    ]);
    expect(validateCareerForm(state)).toEqual(
      valid
        ? null
        : {
            message: VALIDATION_MESSAGES.TEAM_MEMBER_COUNT_INVALID,
            locator: { ...at, memberIndex: 1, input: "count" },
          },
    );
  });

  it("両方入力した行（0 名を含む）と、何も入力していない行はエラーにしない", () => {
    const state = withMembers([{ role: "SE", count: "0" }, blankTeamMember]);
    expect(validateCareerForm(state)).toBeNull();
  });
});

// 項目ごとに「それだけを変えた」入力例。フォームの型に項目を足してここに書き忘れると、型エラーになる。
const PROJECT_INPUTS: Record<keyof CareerProjectForm, Partial<CareerProjectForm>> = {
  name: { name: "基幹システム刷新" },
  periods: { periods: [{ start_date: "", end_date: "", is_current: true }] },
  role: { role: "SE" },
  description: { description: "設計を担当" },
  team: { team: { total: "", members: [{ role: "", count: "3" }] } },
  technology_stacks: { technology_stacks: [{ category: "language", name: "TypeScript" }] },
  phases: { phases: ["要件定義"] },
};

const CLIENT_INPUTS: Record<
  // 休暇の欄は休暇に切り替えたときだけ出るので、切り替え（is_vacation）の時点で対象になる。
  "name" | "has_client" | "projects" | "is_vacation",
  Partial<CareerClientForm>
> = {
  name: { name: "〇〇社" },
  has_client: { has_client: false },
  projects: { projects: [{ ...blankCareerProject, role: "SE" }] },
  is_vacation: { is_vacation: true },
};

describe("clientIncluded", () => {
  it("初期状態のままなら対象にしない", () => {
    expect(clientIncluded(blankCareerClient)).toBe(false);
  });

  it.each(Object.entries(CLIENT_INPUTS))("%s だけを変えても対象にする", (_field, input) => {
    expect(clientIncluded({ ...blankCareerClient, ...input })).toBe(true);
  });

  it("休暇をやめたあとに残った休暇の入力は、画面に出ないので対象にしない", () => {
    const client = { ...blankCareerClient, vacation_description: "育児休暇" };
    expect(clientIncluded(client)).toBe(false);
  });
});

const EXPERIENCE_INPUTS: Record<
  // 詳細は非 IT 企業に切り替えたときだけ出る欄なので、切り替え（is_it_company）の時点で対象になる。
  Exclude<keyof CareerExperienceForm, "description">,
  Partial<CareerExperienceForm>
> = {
  company: { company: "株式会社テスト" },
  business_description: { business_description: "受託開発" },
  start_date: { start_date: "2020-04" },
  end_date: { end_date: "2024-03" },
  is_current: { is_current: true },
  employee_count: { employee_count: "300" },
  capital: { capital: "5" },
  capital_unit: { capital_unit: "億円" },
  is_it_company: { is_it_company: false },
  clients: { clients: [{ ...blankCareerClient, name: "〇〇社" }] },
};

describe("experienceIncluded", () => {
  it("初期状態のままなら対象にしない（空欄だけの古い下書きも同じ）", () => {
    expect(experienceIncluded(blankCareerExperience)).toBe(false);
    const oldDraft = { ...blankCareerExperience, company: " ", end_date: null, clients: [] };
    expect(experienceIncluded(oldDraft as unknown as CareerExperienceForm)).toBe(false);
  });

  it.each(Object.entries(EXPERIENCE_INPUTS))("%s だけを変えても対象にする", (_field, input) => {
    expect(experienceIncluded({ ...blankCareerExperience, ...input })).toBe(true);
  });
});

describe("projectIncluded", () => {
  it("初期状態のままなら対象にしない", () => {
    expect(projectIncluded(blankCareerProject)).toBe(false);
  });

  it("空の行を追加しただけなら対象にしない", () => {
    const project = {
      ...blankCareerProject,
      periods: [...blankCareerProject.periods, blankCareerProjectPeriod],
      team: { total: "", members: [blankTeamMember] },
      technology_stacks: [...blankCareerProject.technology_stacks, blankCareerTechnologyStack],
    };
    expect(projectIncluded(project)).toBe(false);
  });

  it.each(Object.entries(PROJECT_INPUTS))("%s だけを変えても対象にする", (_field, input) => {
    expect(projectIncluded({ ...blankCareerProject, ...input })).toBe(true);
  });
});

// ── validateCareerForm: locator 付き検証 ─────────────────────────

describe("validateCareerForm (locator)", () => {
  it("問題が無ければ null を返す", () => {
    expect(validateCareerForm(baseState())).toBeNull();
  });

  it("氏名が空なら full_name locator", () => {
    const result = validateCareerForm(baseState({ full_name: " " }));
    expect(result?.locator).toEqual({ kind: "full_name" });
    expect(result?.message).toContain("氏名");
  });

  it("職務要約が空なら career_summary locator", () => {
    const result = validateCareerForm(baseState({ career_summary: "" }));
    expect(result?.locator).toEqual({ kind: "career_summary" });
  });

  it("自己PR が空なら self_pr locator", () => {
    const result = validateCareerForm(baseState({ self_pr: "" }));
    expect(result?.locator).toEqual({ kind: "self_pr" });
  });

  it("会社名が空なら該当 experience の company locator（元 index 保持）", () => {
    const result = validateCareerForm(
      baseState({
        experiences: [
          // 1 件目は空欄だけ（除外される）、2 件目で会社名のみ欠落させる。
          blankExperience({
            company: "",
            business_description: "",
            start_date: "",
            end_date: "",
          }),
          blankExperience({ company: "" }),
        ],
      }),
    );
    expect(result?.locator).toEqual({ kind: "experience", expIndex: 1, field: "company" });
  });

  it("離職年月が空なら experience の end_date locator", () => {
    const result = validateCareerForm(
      baseState({
        experiences: [blankExperience({ is_current: false, end_date: "  " })],
      }),
    );
    expect(result?.locator).toEqual({ kind: "experience", expIndex: 0, field: "end_date" });
  });

  it("非IT で詳細が空なら experience の description locator", () => {
    const result = validateCareerForm(
      baseState({
        experiences: [blankExperience({ is_it_company: false, description: "  " })],
      }),
    );
    expect(result?.locator).toEqual({ kind: "experience", expIndex: 0, field: "description" });
  });

  it("休暇の開始年月が空なら vacation の start_date locator", () => {
    const result = validateCareerForm(
      baseState({
        experiences: [
          blankExperience({
            clients: [
              blankClient({
                is_vacation: true,
                vacation_start_date: "",
                vacation_description: "育児休暇",
              }),
            ],
          }),
        ],
      }),
    );
    expect(result?.locator).toEqual({
      kind: "vacation",
      expIndex: 0,
      clientIndex: 0,
      field: "start_date",
    });
  });

  it("プロジェクト期間の開始年月が空なら project の start_date locator（各 index 保持）", () => {
    const result = validateCareerForm(
      baseState({
        experiences: [
          blankExperience({
            clients: [
              blankClient({
                name: "顧客A",
                has_client: true,
                projects: [blankProject({ periods: [blankPeriod({ start_date: "" })] })],
              }),
            ],
          }),
        ],
      }),
    );
    expect(result?.locator).toEqual({
      kind: "project",
      expIndex: 0,
      clientIndex: 0,
      projIndex: 0,
      periodIndex: 0,
      field: "start_date",
    });
  });

  it("プロジェクト期間の終了年月が空なら project の end_date locator", () => {
    const result = validateCareerForm(
      baseState({
        experiences: [
          blankExperience({
            clients: [
              blankClient({
                name: "顧客A",
                has_client: true,
                projects: [
                  blankProject({ periods: [blankPeriod({ is_current: false, end_date: "" })] }),
                ],
              }),
            ],
          }),
        ],
      }),
    );
    expect(result?.locator).toEqual({
      kind: "project",
      expIndex: 0,
      clientIndex: 0,
      projIndex: 0,
      periodIndex: 0,
      field: "end_date",
    });
  });

  // <input type="month"> は YYYY-MM 以外を空欄として表示するため、
  // 利用者が気付けるよう、送信前に該当欄を示す。
  describe("YYYY-MM 以外の年月", () => {
    const INVALID = ["2020年4月", "2021/04", "2021-4", "2021-13", "2021-00", "2020-04-01", "0999-01"];
    const formatError = (locator: object) => ({
      message: "年月は YYYY-MM の形式で入力してください。",
      locator,
    });

    it.each(INVALID)("職務経歴の開始年月 %s", (value) => {
      const state = baseState({ experiences: [blankExperience({ start_date: value })] });
      expect(validateCareerForm(state)).toEqual(
        formatError({ kind: "experience", expIndex: 0, field: "start_date" }),
      );
    });

    it("職務経歴の終了年月（在職中なら対象外）", () => {
      const invalidEnd = { end_date: "2024年1月" };
      expect(
        validateCareerForm(baseState({ experiences: [blankExperience(invalidEnd)] })),
      ).toEqual(formatError({ kind: "experience", expIndex: 0, field: "end_date" }));
      expect(
        validateCareerForm(
          baseState({ experiences: [blankExperience({ ...invalidEnd, is_current: true })] }),
        ),
      ).toBeNull();
    });

    it("在職中の終了年月は、null が残った古い下書きでも検証しない", () => {
      const legacy = blankExperience({ is_current: true, end_date: null as unknown as string });
      expect(validateCareerForm(baseState({ experiences: [legacy] }))).toBeNull();
    });

    it("休暇の期間", () => {
      const vacation = (overrides: Partial<CareerClientForm>) =>
        baseState({
          experiences: [
            blankExperience({
              clients: [
                blankClient({
                  is_vacation: true,
                  vacation_start_date: "2023-02",
                  vacation_end_date: "2023-03",
                  ...overrides,
                }),
              ],
            }),
          ],
        });
      const locator = { kind: "vacation", expIndex: 0, clientIndex: 0 };
      expect(validateCareerForm(vacation({ vacation_start_date: "2023/2" }))).toEqual(
        formatError({ ...locator, field: "start_date" }),
      );
      expect(validateCareerForm(vacation({ vacation_end_date: "2023/3" }))).toEqual(
        formatError({ ...locator, field: "end_date" }),
      );
    });

    it("プロジェクトの 2 件目の期間", () => {
      const project = (period: Partial<CareerProjectPeriodForm>) =>
        baseState({
          experiences: [
            blankExperience({
              clients: [
                blankClient({
                  projects: [blankProject({ periods: [blankPeriod(), blankPeriod(period)] })],
                }),
              ],
            }),
          ],
        });
      const locator = { kind: "project", expIndex: 0, clientIndex: 0, projIndex: 0, periodIndex: 1 };
      expect(validateCareerForm(project({ start_date: "2024.1" }))).toEqual(
        formatError({ ...locator, field: "start_date" }),
      );
      expect(validateCareerForm(project({ end_date: "2024.6" }))).toEqual(
        formatError({ ...locator, field: "end_date" }),
      );
    });

    it("資格の取得年月", () => {
      const state = baseState({ qualifications: [{ acquired_date: "2020年4月", name: "資格" }] });
      expect(validateCareerForm(state)).toEqual(
        formatError({ kind: "qualification", index: 0, field: "acquired_date" }),
      );
    });
  });

  it("資格の名称が空なら qualification の name locator", () => {
    const result = validateCareerForm(
      baseState({
        qualifications: [{ acquired_date: "2024-01", name: "" }],
      }),
    );
    expect(result?.locator).toEqual({ kind: "qualification", index: 0, field: "name" });
  });

  it("資格の取得日が空なら qualification の acquired_date locator", () => {
    const result = validateCareerForm(
      baseState({
        qualifications: [{ acquired_date: "", name: "基本情報" }],
      }),
    );
    expect(result?.locator).toEqual({ kind: "qualification", index: 0, field: "acquired_date" });
  });
});

// ── backend と同じ規則であること ─────────────────────────────────

/**
 * 同じ入力例を backend の tests/test_resume_validation_sync.py でも使う。
 * どちらかの規則だけを変えると、変えた側のテストが失敗する。
 */
describe("validateCareerForm (backend と共通の入力例)", () => {
  it.each(cases.email)("メールアドレス %j", ({ value, valid }) => {
    const result = validateCareerForm(baseState({ email: value }));
    expect(result?.locator ?? null).toEqual(valid ? null : { kind: "email" });
  });

  it.each(cases.github_url)("GitHub URL %j", ({ value, valid }) => {
    const result = validateCareerForm(baseState({ github_url: value }));
    expect(result?.locator ?? null).toEqual(valid ? null : { kind: "github_url" });
  });

  it.each(cases.period)("期間 %j", ({ start_date, end_date, is_current, valid }) => {
    const period = { start_date, end_date, is_current };
    const experience = blankExperience(period);
    const vacation = blankExperience({
      clients: [
        blankClient({
          is_vacation: true,
          vacation_start_date: start_date,
          vacation_end_date: end_date,
          vacation_is_current: is_current,
          vacation_description: "育児休業",
        }),
      ],
    });
    const project = blankExperience({
      clients: [blankClient({ projects: [blankProject({ periods: [blankPeriod(period)] })] })],
    });

    const kinds = [experience, vacation, project].map(
      (item) => validateCareerForm(baseState({ experiences: [item] }))?.locator.kind ?? null,
    );
    expect(kinds).toEqual(valid ? [null, null, null] : ["experience", "vacation", "project"]);
  });
});
