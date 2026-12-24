import { useMemo } from "react";

import type {
  CareerClientForm,
  CareerExperienceForm,
  CareerFormState,
  CareerProjectForm,
} from "../../payloadBuilders";
import type { ResumeQualificationItem } from "../../api/types";
import { isDeepEqual } from "../../utils/deepEqual";

type BasicField = Exclude<keyof CareerFormState, "experiences" | "qualifications">;
type ExperienceField = Exclude<keyof CareerExperienceForm, "clients">;
type ClientField = Exclude<keyof CareerClientForm, "projects">;
type QualificationField = keyof ResumeQualificationItem;

/**
 * 未保存を判定する項目の一覧。フォームの型に項目を足してここに書き忘れると、型エラーになる。
 */
const BASIC_FIELDS: Record<BasicField, true> = {
  full_name: true,
  email: true,
  github_url: true,
  career_summary: true,
  self_pr: true,
};
const EXPERIENCE_FIELDS: Record<ExperienceField, true> = {
  company: true,
  business_description: true,
  start_date: true,
  end_date: true,
  is_current: true,
  employee_count: true,
  capital: true,
  capital_unit: true,
  is_it_company: true,
  description: true,
};
const CLIENT_FIELDS: Record<ClientField, true> = {
  name: true,
  has_client: true,
  is_vacation: true,
  vacation_start_date: true,
  vacation_end_date: true,
  vacation_is_current: true,
  vacation_description: true,
};
const QUALIFICATION_FIELDS: Record<QualificationField, true> = {
  name: true,
  acquired_date: true,
};

/** プロジェクト単位の dirty 情報。`any` は配下含めた未保存有無。 */
export type ProjectDirty = {
  any: boolean;
};

/** クライアント単位の dirty 情報。 */
export type ClientDirty = {
  /** クライアント自身またはその配下プロジェクトのいずれかが未保存 */
  any: boolean;
  /** クライアント直下のフィールド（name / has_client 等）が未保存 */
  self: boolean;
  projects: ProjectDirty[];
};

/** 職務経歴1件分の dirty 情報。 */
export type ExperienceDirty = {
  /** 経歴自身または配下クライアント／プロジェクトのいずれかが未保存 */
  any: boolean;
  /** 経歴直下のフィールド（company 等）が未保存 */
  self: boolean;
  fields: Record<ExperienceField, boolean>;
  clients: ClientDirty[];
};

/** 資格1件分の dirty 情報。 */
export type QualificationDirty = {
  /** 資格行のいずれかのフィールドが未保存 */
  self: boolean;
  fields: Record<QualificationField, boolean>;
};

/** 職務経歴書全体の dirty マップ。 */
export type CareerDirtyMap = Record<BasicField, boolean> & {
  /** 全体で何か未保存があるか（保存ボタン横用） */
  any: boolean;
  experiences: ExperienceDirty[];
  /** 「職務経歴」h2 用集約 */
  experiencesAny: boolean;
  qualifications: QualificationDirty[];
  /** 「資格」h2 用集約 */
  qualificationsAny: boolean;
};

/** 項目ごとに保存済みの値と比べる。比べる相手が無い（追加された）ときは全項目を未保存とみなす。 */
function diffFields<K extends string>(
  fields: Record<K, true>,
  current: Record<K, unknown>,
  base: Record<K, unknown> | undefined,
): Record<K, boolean> {
  const names = Object.keys(fields) as K[];
  return Object.fromEntries(
    names.map((name) => [name, !base || current[name] !== base[name]]),
  ) as Record<K, boolean>;
}

const anyChanged = (fields: Record<string, boolean>) => Object.values(fields).some(Boolean);

function diffProject(
  current: CareerProjectForm,
  base: CareerProjectForm | undefined,
): ProjectDirty {
  return { any: !isDeepEqual(current, base) };
}

function diffClient(
  current: CareerClientForm,
  base: CareerClientForm | undefined,
): ClientDirty {
  const self = anyChanged(diffFields(CLIENT_FIELDS, current, base));
  const projects = current.projects.map((p, i) => diffProject(p, base?.projects[i]));
  const removedProjects = current.projects.length !== base?.projects.length;
  return { any: self || removedProjects || projects.some((p) => p.any), self, projects };
}

function diffExperience(
  current: CareerExperienceForm,
  base: CareerExperienceForm | undefined,
): ExperienceDirty {
  const fields = diffFields(EXPERIENCE_FIELDS, current, base);
  const self = anyChanged(fields);
  const clients = current.clients.map((c, i) => diffClient(c, base?.clients[i]));
  const removedClients = current.clients.length !== base?.clients.length;
  return { any: self || removedClients || clients.some((c) => c.any), self, fields, clients };
}

function diffQualification(
  current: ResumeQualificationItem,
  base: ResumeQualificationItem | undefined,
): QualificationDirty {
  const fields = diffFields(QUALIFICATION_FIELDS, current, base);
  return { self: anyChanged(fields), fields };
}

function diffCareer(current: CareerFormState, base: CareerFormState): CareerDirtyMap {
  const basic = diffFields(BASIC_FIELDS, current, base);

  const experiences = current.experiences.map((e, i) => diffExperience(e, base.experiences[i]));
  const removedExperiences = current.experiences.length !== base.experiences.length;
  const experiencesAny = removedExperiences || experiences.some((e) => e.any);

  const qualifications = current.qualifications.map((q, i) =>
    diffQualification(q, base.qualifications[i]),
  );
  const removedQualifications = current.qualifications.length !== base.qualifications.length;
  const qualificationsAny = removedQualifications || qualifications.some((q) => q.self);

  return {
    ...basic,
    any: anyChanged(basic) || experiencesAny || qualificationsAny,
    experiences,
    experiencesAny,
    qualifications,
    qualificationsAny,
  };
}

/**
 * 職務経歴書フォームの dirty マップを算出するフック。
 * baseline が null（未ロード）のときは form 自身と比べ、すべて false にして誤検出を避ける。
 */
export function useCareerDirty(
  form: CareerFormState,
  baseline: CareerFormState | null,
): CareerDirtyMap {
  return useMemo(() => diffCareer(form, baseline ?? form), [form, baseline]);
}
