import { describe, it, expect } from "vitest";

import {
  buildCareerPayload,
  hasAnyText,
  validateCareerForm,
  validateDateRange,
  type CareerClientForm,
  type CareerExperienceForm,
  type CareerFormState,
  type CareerProjectForm,
  type CareerProjectPeriodForm,
} from "./payloadBuilders";

// ── 共通 fixture ────────────────────────────────────────────────

const blankPeriod = (overrides: Partial<CareerProjectPeriodForm> = {}): CareerProjectPeriodForm => ({
  start_date: "2024-01",
  end_date: "2024-06",
  is_current: false,
  ...overrides,
});

const blankProject = (overrides: Partial<CareerProjectForm> = {}): CareerProjectForm => ({
  name: "P",
  periods: [blankPeriod()],
  role: "",
  description: "",
  team: { total: "", members: [] },
  technology_stacks: [],
  phases: [],
  ...overrides,
});

const blankClient = (overrides: Partial<CareerClientForm> = {}): CareerClientForm => ({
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

const blankExperience = (overrides: Partial<CareerExperienceForm> = {}): CareerExperienceForm => ({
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

const baseState = (overrides: Partial<CareerFormState> = {}): CareerFormState => ({
  full_name: "山田 太郎",
  email: "yamada@example.com",
  github_url: "",
  career_summary: "要約",
  self_pr: "自己PR",
  experiences: [],
  qualifications: [],
  ...overrides,
});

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

// ── buildCareerPayload: 基本 ───────────────────────────────────

describe("buildCareerPayload (basic validation)", () => {
  it("氏名が空ならエラー", () => {
    expect(() => buildCareerPayload(baseState({ full_name: "  " }))).toThrow(/氏名/);
  });

  it("職務要約が空ならエラー", () => {
    expect(() => buildCareerPayload(baseState({ career_summary: "" }))).toThrow(/職務要約/);
  });

  it("自己PR が空ならエラー", () => {
    expect(() => buildCareerPayload(baseState({ self_pr: "" }))).toThrow(/自己PR/);
  });

  it("メールが空ならエラー", () => {
    expect(() => buildCareerPayload(baseState({ email: "  " }))).toThrow(/メールアドレス/);
  });

  it("メール形式が不正ならエラー", () => {
    expect(() => buildCareerPayload(baseState({ email: "not-an-email" }))).toThrow(/メールアドレス/);
  });

  it("GitHub URL が github.com 以外ならエラー", () => {
    expect(() => buildCareerPayload(baseState({ github_url: "https://gitlab.com/x" }))).toThrow(
      /GitHub/,
    );
  });

  it("GitHub URL は任意（空なら通る）", () => {
    const payload = buildCareerPayload(baseState({ github_url: "" }));
    expect(payload.github_url).toBe("");
  });

  it("必須項目が揃えば experiences/qualifications 空でも payload を返す", () => {
    const payload = buildCareerPayload(baseState());
    expect(payload.full_name).toBe("山田 太郎");
    expect(payload.email).toBe("yamada@example.com");
    expect(payload.experiences).toEqual([]);
    expect(payload.qualifications).toEqual([]);
  });

  it("前後の空白は trim される", () => {
    const payload = buildCareerPayload(
      baseState({
        full_name: "  山田  ",
        email: "  yamada@example.com  ",
        github_url: "  https://github.com/yamada  ",
        career_summary: " 要約 ",
        self_pr: " PR ",
      }),
    );
    expect(payload.full_name).toBe("山田");
    expect(payload.email).toBe("yamada@example.com");
    expect(payload.github_url).toBe("https://github.com/yamada");
    expect(payload.career_summary).toBe("要約");
    expect(payload.self_pr).toBe("PR");
  });
});

// ── experiences の境界 ────────────────────────────────────────

describe("buildCareerPayload (experiences)", () => {
  it("is_current=true の experience は end_date が空文字に正規化される", () => {
    const payload = buildCareerPayload(
      baseState({
        experiences: [blankExperience({ is_current: true, end_date: "2024-12" })],
      }),
    );
    expect(payload.experiences?.[0].end_date).toBe("");
    expect(payload.experiences?.[0].is_current).toBe(true);
  });

  it("is_current=false で end_date 空ならエラー", () => {
    expect(() =>
      buildCareerPayload(
        baseState({
          experiences: [blankExperience({ is_current: false, end_date: "  " })],
        }),
      ),
    ).toThrow(/離職年月/);
  });

  it("start_date より end_date が前ならエラー", () => {
    expect(() =>
      buildCareerPayload(
        baseState({
          experiences: [blankExperience({ start_date: "2024-06", end_date: "2024-01" })],
        }),
      ),
    ).toThrow(/開始日/);
  });

  it("会社名や事業内容が空ならエラー", () => {
    expect(() =>
      buildCareerPayload(
        baseState({
          experiences: [blankExperience({ company: "", business_description: "" })],
        }),
      ),
    ).toThrow(/会社名/);
  });

  it("capital_unit が payload にそのまま引き継がれる", () => {
    const payload = buildCareerPayload(
      baseState({
        experiences: [blankExperience({ capital: "5", capital_unit: "百万円" })],
      }),
    );
    expect(payload.experiences?.[0].capital).toBe("5");
    expect(payload.experiences?.[0].capital_unit).toBe("百万円");
  });

  it("空欄だけの experience は filter で除外され、エラーにならない", () => {
    const payload = buildCareerPayload(
      baseState({
        experiences: [
          blankExperience({
            company: "",
            business_description: "",
            start_date: "",
            end_date: "",
          }),
        ],
      }),
    );
    expect(payload.experiences).toEqual([]);
  });
});

// ── projects / clients / team の境界 ─────────────────────────

describe("buildCareerPayload (projects/clients/team)", () => {
  it("project の period.is_current=true なら end_date が空文字に正規化される", () => {
    const payload = buildCareerPayload(
      baseState({
        experiences: [
          blankExperience({
            clients: [
              blankClient({
                name: "顧客A",
                has_client: true,
                projects: [
                  blankProject({
                    periods: [blankPeriod({ is_current: true, end_date: "2024-12" })],
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    );
    const period = payload.experiences?.[0].clients?.[0].projects?.[0].periods?.[0];
    expect(period?.end_date).toBe("");
    expect(period?.is_current).toBe(true);
  });

  it("内容のある project で期間の開始年月が空ならエラー", () => {
    expect(() =>
      buildCareerPayload(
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
      ),
    ).toThrow(/プロジェクトの開始年月/);
  });

  it("内容のある project に period が 1 件も無いならエラー", () => {
    expect(() =>
      buildCareerPayload(
        baseState({
          experiences: [
            blankExperience({
              clients: [
                blankClient({
                  name: "顧客A",
                  has_client: true,
                  projects: [blankProject({ name: "P", description: "詳細", periods: [] })],
                }),
              ],
            }),
          ],
        }),
      ),
    ).toThrow(/プロジェクトの開始年月/);
  });

  it("project の period が is_current=false で終了年月が空ならエラー", () => {
    expect(() =>
      buildCareerPayload(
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
      ),
    ).toThrow(/プロジェクトの終了年月/);
  });

  it("client.has_client=false なら name が空文字に正規化される", () => {
    const payload = buildCareerPayload(
      baseState({
        experiences: [
          blankExperience({
            clients: [
              blankClient({
                name: "捨てられる",
                has_client: false,
                projects: [blankProject()],
              }),
            ],
          }),
        ],
      }),
    );
    expect(payload.experiences?.[0].clients?.[0].name).toBe("");
    expect(payload.experiences?.[0].clients?.[0].has_client).toBe(false);
  });

  it("client.has_client=true で name 空かつ projects が中身なしなら除外される", () => {
    const payload = buildCareerPayload(
      baseState({
        experiences: [
          blankExperience({
            clients: [
              blankClient({
                name: "",
                has_client: true,
                projects: [],
              }),
            ],
          }),
        ],
      }),
    );
    expect(payload.experiences?.[0].clients).toEqual([]);
  });

  it("team.members の空配列は payload でも空配列のまま", () => {
    const payload = buildCareerPayload(
      baseState({
        experiences: [
          blankExperience({
            clients: [
              blankClient({
                name: "C",
                has_client: true,
                projects: [blankProject({ team: { total: "3", members: [] } })],
              }),
            ],
          }),
        ],
      }),
    );
    expect(payload.experiences?.[0].clients?.[0].projects?.[0].team?.members).toEqual([]);
    expect(payload.experiences?.[0].clients?.[0].projects?.[0].team?.total).toBe("3");
  });

  it("team.members は role と count が両方 truthy のものだけ残り、count は number 化される", () => {
    const payload = buildCareerPayload(
      baseState({
        experiences: [
          blankExperience({
            clients: [
              blankClient({
                name: "C",
                has_client: true,
                projects: [
                  blankProject({
                    team: {
                      total: "",
                      members: [
                        { role: "PM", count: "1" },
                        { role: "", count: "2" }, // role 空 → 除外
                        { role: "SE", count: "" }, // count 空 → 除外
                        { role: "QA", count: "3" },
                      ],
                    },
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    );
    const members = payload.experiences?.[0].clients?.[0].projects?.[0].team?.members;
    expect(members).toEqual([
      { role: "PM", count: 1 },
      { role: "QA", count: 3 },
    ]);
  });

  it("technology_stacks は name が空のものを除外する", () => {
    const payload = buildCareerPayload(
      baseState({
        experiences: [
          blankExperience({
            clients: [
              blankClient({
                name: "C",
                has_client: true,
                projects: [
                  blankProject({
                    technology_stacks: [
                      { category: "language", name: "TypeScript" },
                      { category: "framework", name: "  " },
                      { category: "db", name: "PostgreSQL" },
                    ],
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    );
    const stacks = payload.experiences?.[0].clients?.[0].projects?.[0].technology_stacks;
    expect(stacks).toEqual([
      { category: "language", name: "TypeScript" },
      { category: "db", name: "PostgreSQL" },
    ]);
  });

  it("project の name が空で description に内容があればプロジェクトはペイロードに含まれる", () => {
    const payload = buildCareerPayload(
      baseState({
        experiences: [
          blankExperience({
            clients: [
              blankClient({
                name: "C",
                has_client: true,
                projects: [blankProject({ name: "", description: "開発の詳細" })],
              }),
            ],
          }),
        ],
      }),
    );
    const project = payload.experiences?.[0].clients?.[0].projects?.[0];
    expect(project?.name).toBe("");
    expect(project?.description).toBe("開発の詳細");
  });
});

// ── 非IT企業の経歴 ────────────────────────────────────────────

describe("buildCareerPayload (non-IT experience)", () => {
  it("非ITは clients が空配列になり description が trim 保持される", () => {
    const payload = buildCareerPayload(
      baseState({
        experiences: [
          blankExperience({
            is_it_company: false,
            description: "  店舗運営を担当  ",
            clients: [blankClient({ name: "捨てられる", projects: [blankProject()] })],
          }),
        ],
      }),
    );
    expect(payload.experiences?.[0].is_it_company).toBe(false);
    expect(payload.experiences?.[0].description).toBe("店舗運営を担当");
    expect(payload.experiences?.[0].clients).toEqual([]);
  });

  it("非ITで description が空ならエラー", () => {
    expect(() =>
      buildCareerPayload(
        baseState({
          experiences: [blankExperience({ is_it_company: false, description: "   " })],
        }),
      ),
    ).toThrow(/詳細/);
  });

  it("ITの場合 description は空文字に正規化され clients が残る", () => {
    const payload = buildCareerPayload(
      baseState({
        experiences: [
          blankExperience({
            is_it_company: true,
            description: "無視される",
            clients: [blankClient({ name: "顧客A", projects: [blankProject()] })],
          }),
        ],
      }),
    );
    expect(payload.experiences?.[0].description).toBe("");
    expect(payload.experiences?.[0].clients).toHaveLength(1);
  });
});

// ── 休暇エントリ ──────────────────────────────────────────────

describe("buildCareerPayload (vacation client)", () => {
  it("休暇は projects 空・name 空で vacation_* が trim 保持される", () => {
    const payload = buildCareerPayload(
      baseState({
        experiences: [
          blankExperience({
            clients: [
              blankClient({
                is_vacation: true,
                vacation_start_date: " 2020-04 ",
                vacation_end_date: " 2021-03 ",
                vacation_description: " 育児休暇 ",
              }),
            ],
          }),
        ],
      }),
    );
    const client = payload.experiences?.[0].clients?.[0];
    expect(client?.is_vacation).toBe(true);
    expect(client?.name).toBe("");
    expect(client?.projects).toEqual([]);
    expect(client?.vacation_start_date).toBe("2020-04");
    expect(client?.vacation_end_date).toBe("2021-03");
    expect(client?.vacation_description).toBe("育児休暇");
  });

  it("休暇が継続中なら vacation_end_date は空文字に正規化される", () => {
    const payload = buildCareerPayload(
      baseState({
        experiences: [
          blankExperience({
            clients: [
              blankClient({
                is_vacation: true,
                vacation_start_date: "2020-04",
                vacation_end_date: "2021-03",
                vacation_is_current: true,
                vacation_description: "育児休暇",
              }),
            ],
          }),
        ],
      }),
    );
    expect(payload.experiences?.[0].clients?.[0].vacation_end_date).toBe("");
  });

  it("休暇で開始年月が空ならエラー", () => {
    expect(() =>
      buildCareerPayload(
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
      ),
    ).toThrow(/休暇の開始年月/);
  });

  it("休暇で継続中でなく終了年月が空ならエラー", () => {
    expect(() =>
      buildCareerPayload(
        baseState({
          experiences: [
            blankExperience({
              clients: [
                blankClient({
                  is_vacation: true,
                  vacation_start_date: "2020-04",
                  vacation_end_date: "",
                  vacation_is_current: false,
                }),
              ],
            }),
          ],
        }),
      ),
    ).toThrow(/休暇の終了年月/);
  });

  it("休暇で終了年月が開始年月より前ならエラー", () => {
    expect(() =>
      buildCareerPayload(
        baseState({
          experiences: [
            blankExperience({
              clients: [
                blankClient({
                  is_vacation: true,
                  vacation_start_date: "2021-04",
                  vacation_end_date: "2020-03",
                }),
              ],
            }),
          ],
        }),
      ),
    ).toThrow(/開始日/);
  });

  it("中身が空の休暇エントリは除外される", () => {
    const payload = buildCareerPayload(
      baseState({
        experiences: [blankExperience({ clients: [blankClient({ is_vacation: true })] })],
      }),
    );
    expect(payload.experiences?.[0].clients).toEqual([]);
  });
});

// ── qualifications の境界 ────────────────────────────────────

describe("buildCareerPayload (qualifications)", () => {
  it("空欄の qualification は除外される", () => {
    const payload = buildCareerPayload(
      baseState({
        qualifications: [{ acquired_date: "", name: "" }],
      }),
    );
    expect(payload.qualifications).toEqual([]);
  });

  it("片方だけ埋まった qualification はエラー", () => {
    expect(() =>
      buildCareerPayload(
        baseState({
          qualifications: [{ acquired_date: "2024-01", name: "" }],
        }),
      ),
    ).toThrow(/資格/);
  });

  it("両方埋まった qualification は trim されて残る", () => {
    const payload = buildCareerPayload(
      baseState({
        qualifications: [{ acquired_date: " 2024-01 ", name: " 基本情報 " }],
      }),
    );
    expect(payload.qualifications).toEqual([{ acquired_date: "2024-01", name: "基本情報" }]);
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
