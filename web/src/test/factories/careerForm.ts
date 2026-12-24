/**
 * テスト用の標準的な職務経歴フォーム（CareerFormState）を生成するファクトリ。
 *
 * 以前は各テストがそれぞれ同型のサンプルを直書きしており、値が少しずつドリフトしていた
 * （一方だけ role / technology_stacks.name を持つ等）。
 * 正本をここへ集約し、各テストは overrides で必要な差分だけ与える。
 *
 * 毎回 structuredClone するため、呼び出し側で baseline / form を直接ミューテートしても
 * テスト間で参照が共有されない。
 */

import {
  blankCareerClient,
  blankCareerExperience,
  blankCareerProject,
  blankCareerTechnologyStack,
  blankResumeQualification,
} from "../../constants";
import type {
  CareerClientForm,
  CareerExperienceForm,
  CareerFormState,
  CareerProjectForm,
  CareerProjectPeriodForm,
} from "../../formTypes";

export function buildSampleCareerForm(
  overrides: Partial<CareerFormState> = {},
): CareerFormState {
  return structuredClone({
    full_name: "山田 太郎",
    email: "yamada@example.com",
    github_url: "",
    career_summary: "サマリー",
    self_pr: "自己PR",
    experiences: [
      {
        ...blankCareerExperience,
        company: "株式会社A",
        business_description: "受託開発",
        start_date: "2020-04",
        clients: [
          {
            ...blankCareerClient,
            projects: [
              {
                ...blankCareerProject,
                name: "プロジェクトX",
                role: "SE",
                technology_stacks: [{ ...blankCareerTechnologyStack, name: "TypeScript" }],
              },
            ],
          },
        ],
      },
    ],
    qualifications: [
      { ...blankResumeQualification, name: "基本情報", acquired_date: "2021-04-01" },
    ],
    ...overrides,
  });
}

// ── 検証・送信データのテストで、項目を 1 つずつ変えて使う最小の部品 ──

export const blankPeriod = (
  overrides: Partial<CareerProjectPeriodForm> = {},
): CareerProjectPeriodForm => ({
  start_date: "2024-01",
  end_date: "2024-06",
  is_current: false,
  ...overrides,
});

export const blankProject = (overrides: Partial<CareerProjectForm> = {}): CareerProjectForm => ({
  name: "P",
  periods: [blankPeriod()],
  role: "",
  description: "",
  team: { total: "", members: [] },
  technology_stacks: [],
  phases: [],
  ...overrides,
});

export const blankClient = (overrides: Partial<CareerClientForm> = {}): CareerClientForm => ({
  name: "",
  has_client: true,
  projects: [],
  is_vacation: false,
  vacation_start_date: "",
  vacation_end_date: "",
  vacation_is_current: false,
  vacation_description: "",
  ...overrides,
});

export const blankExperience = (overrides: Partial<CareerExperienceForm> = {}): CareerExperienceForm => ({
  company: "Acme",
  business_description: "Web",
  start_date: "2023-01",
  end_date: "2024-01",
  is_current: false,
  employee_count: "",
  capital: "",
  capital_unit: "千万円",
  is_it_company: true,
  description: "",
  clients: [],
  ...overrides,
});

export const baseState = (overrides: Partial<CareerFormState> = {}): CareerFormState => ({
  full_name: "山田 太郎",
  email: "yamada@example.com",
  github_url: "",
  career_summary: "要約",
  self_pr: "自己PR",
  experiences: [],
  qualifications: [],
  ...overrides,
});
