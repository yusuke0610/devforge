import { renderHook } from "@testing-library/react";
import { describe, it, expect } from "vitest";

import {
  blankCareerClient,
  blankCareerExperience,
  blankResumeQualification,
} from "../../constants";
import { buildSampleCareerForm } from "../../test/factories/careerForm";
import { useCareerDirty } from "./useCareerDirty";

/** 標準的なフォーム初期状態を作るヘルパ */
const buildForm = buildSampleCareerForm;

describe("useCareerDirty", () => {
  it("baseline が null の場合はすべて false を返す（未ロード）", () => {
    const form = buildForm();
    const { result } = renderHook(() => useCareerDirty(form, null));
    expect(result.current.any).toBe(false);
    expect(result.current.experiencesAny).toBe(false);
    expect(result.current.qualificationsAny).toBe(false);
    // 配下クライアントとプロジェクトも form と同じ shape を保ち、各 any は false
    expect(result.current.experiences[0].clients[0].projects).toHaveLength(
      form.experiences[0].clients[0].projects.length,
    );
    expect(result.current.experiences[0].clients[0].projects[0].any).toBe(false);
  });

  it("form と baseline が同一なら dirty なし", () => {
    const form = buildForm();
    const baseline = buildForm();
    const { result } = renderHook(() => useCareerDirty(form, baseline));
    expect(result.current.any).toBe(false);
    expect(result.current.full_name).toBe(false);
    expect(result.current.experiences[0].any).toBe(false);
    expect(result.current.qualifications[0].self).toBe(false);
  });

  it("単一フィールド（氏名）の変更で full_name と any が true になる", () => {
    const baseline = buildForm();
    const form = buildForm({ full_name: "佐藤 花子" });
    const { result } = renderHook(() => useCareerDirty(form, baseline));
    expect(result.current.full_name).toBe(true);
    expect(result.current.any).toBe(true);
    // 他は false のまま
    expect(result.current.career_summary).toBe(false);
    expect(result.current.experiencesAny).toBe(false);
  });

  it("経歴配下のプロジェクトを変更すると experience / experiencesAny / overall が伝播する", () => {
    const baseline = buildForm();
    const form = buildForm();
    form.experiences[0].clients[0].projects[0].name = "プロジェクトY";

    const { result } = renderHook(() => useCareerDirty(form, baseline));
    expect(result.current.any).toBe(true);
    expect(result.current.experiencesAny).toBe(true);
    expect(result.current.experiences[0].any).toBe(true);
    expect(result.current.experiences[0].clients[0].any).toBe(true);
    expect(result.current.experiences[0].clients[0].projects[0].any).toBe(true);
    // experience 直下フィールド自体は変えていないので self は false
    expect(result.current.experiences[0].self).toBe(false);
    expect(result.current.experiences[0].fields.company).toBe(false);
  });

  it("経歴を新規追加した場合、新規要素は dirty で集約も dirty", () => {
    const baseline = buildForm();
    const form = buildForm();
    form.experiences = [...form.experiences, { ...blankCareerExperience }];

    const { result } = renderHook(() => useCareerDirty(form, baseline));
    expect(result.current.any).toBe(true);
    expect(result.current.experiencesAny).toBe(true);
    expect(result.current.experiences[1].any).toBe(true);
    expect(result.current.experiences[1].self).toBe(true);
  });

  it("経歴を削除した場合、experiencesAny が true（要素数が baseline と異なる）", () => {
    const baseline = buildForm();
    baseline.experiences = [
      ...baseline.experiences,
      { ...blankCareerExperience, company: "株式会社B" },
    ];
    const form = buildForm();
    // form は経歴1件のみ、baseline は2件

    const { result } = renderHook(() => useCareerDirty(form, baseline));
    expect(result.current.any).toBe(true);
    expect(result.current.experiencesAny).toBe(true);
  });

  it("資格名を変更すると qualifications[i].self と qualificationsAny が true", () => {
    const baseline = buildForm();
    const form = buildForm();
    form.qualifications[0].name = "応用情報";

    const { result } = renderHook(() => useCareerDirty(form, baseline));
    expect(result.current.qualificationsAny).toBe(true);
    expect(result.current.qualifications[0].self).toBe(true);
    expect(result.current.qualifications[0].fields.name).toBe(true);
    expect(result.current.qualifications[0].fields.acquired_date).toBe(false);
    expect(result.current.any).toBe(true);
    // 経歴側は影響しない
    expect(result.current.experiencesAny).toBe(false);
  });

  it("経歴の company だけ変更すると、当該 experience の fields.company と self / any が立つ", () => {
    const baseline = buildForm();
    const form = buildForm();
    form.experiences[0].company = "株式会社Z";

    const { result } = renderHook(() => useCareerDirty(form, baseline));
    expect(result.current.experiences[0].fields.company).toBe(true);
    expect(result.current.experiences[0].self).toBe(true);
    expect(result.current.experiences[0].any).toBe(true);
    expect(result.current.experiencesAny).toBe(true);
    // 配下プロジェクトは触れていないので false のまま
    expect(result.current.experiences[0].clients[0].projects[0].any).toBe(false);
  });

  // 項目名はフォームの初期値から取る。項目を足したときに、判定への追加漏れをここで検出する。
  const keysExcept = <T extends object>(value: T, ...nested: (keyof T)[]) =>
    (Object.keys(value) as (keyof T)[]).filter((key) => !nested.includes(key)) as string[];
  const changed = (value: unknown) => (typeof value === "boolean" ? !value : `${value}変更`);
  const change = (target: object, key: string) => {
    const record = target as Record<string, unknown>;
    record[key] = changed(record[key]);
  };

  it.each(keysExcept(buildForm(), "experiences", "qualifications"))(
    "基本情報の %s だけを変えると、その項目だけが未保存になる",
    (key) => {
      const form = buildForm();
      const unchanged = renderHook(() => useCareerDirty(form, buildForm())).result.current;
      change(form, key);

      const { result } = renderHook(() => useCareerDirty(form, buildForm()));
      expect(result.current).toEqual({ ...unchanged, any: true, [key]: true });
    },
  );

  it.each(keysExcept(blankCareerExperience, "clients"))(
    "経歴の %s だけを変えると、その項目だけが未保存になる",
    (key) => {
      const form = buildForm();
      change(form.experiences[0], key);

      const { result } = renderHook(() => useCareerDirty(form, buildForm()));
      const { fields, self, any, clients } = result.current.experiences[0];
      expect(Object.entries(fields).filter(([, dirty]) => dirty)).toEqual([[key, true]]);
      expect({ self, any, client: clients[0].any }).toEqual({ self: true, any: true, client: false });
    },
  );

  it.each(keysExcept(blankCareerClient, "projects"))(
    "取引先の %s だけを変えると、取引先とその経歴が未保存になる",
    (key) => {
      const form = buildForm();
      change(form.experiences[0].clients[0], key);

      const { result } = renderHook(() => useCareerDirty(form, buildForm()));
      const experience = result.current.experiences[0];
      expect(experience.clients[0]).toEqual({ any: true, self: true, projects: [{ any: false }] });
      expect({ self: experience.self, any: experience.any }).toEqual({ self: false, any: true });
    },
  );

  it.each(keysExcept(blankResumeQualification))(
    "資格の %s だけを変えると、その項目だけが未保存になる",
    (key) => {
      const form = buildForm();
      change(form.qualifications[0], key);

      const { result } = renderHook(() => useCareerDirty(form, buildForm()));
      const { fields, self } = result.current.qualifications[0];
      expect(Object.entries(fields).filter(([, dirty]) => dirty)).toEqual([[key, true]]);
      expect(self).toBe(true);
    },
  );

  it("追加した経歴・資格は、配下も含めてすべて未保存になる", () => {
    const form = buildForm();
    form.experiences.push(buildForm().experiences[0]);
    form.qualifications.push({ ...blankResumeQualification });

    const { result } = renderHook(() => useCareerDirty(form, buildForm()));
    const added = result.current.experiences[1];
    expect(Object.values(added.fields)).not.toContain(false);
    expect(added.clients).toEqual([{ any: true, self: true, projects: [{ any: true }] }]);
    expect(result.current.qualifications[1]).toEqual({
      self: true,
      fields: { name: true, acquired_date: true },
    });
    expect(result.current.qualificationsAny).toBe(true);
  });

  it("取引先・プロジェクト・資格を削除すると、親の集約が未保存になる", () => {
    const withoutProject = buildForm();
    withoutProject.experiences[0].clients[0].projects = [];
    const project = renderHook(() => useCareerDirty(withoutProject, buildForm())).result.current;
    expect(project.experiences[0].clients[0]).toEqual({ any: true, self: false, projects: [] });

    const withoutClient = buildForm();
    withoutClient.experiences[0].clients = [];
    const client = renderHook(() => useCareerDirty(withoutClient, buildForm())).result.current;
    expect(client.experiences[0].any).toBe(true);
    expect(client.experiences[0].self).toBe(false);

    const noQualification = buildForm({ qualifications: [] });
    const { result } = renderHook(() => useCareerDirty(noQualification, buildForm()));
    expect(result.current.qualificationsAny).toBe(true);
    expect(result.current.any).toBe(true);
  });
});
