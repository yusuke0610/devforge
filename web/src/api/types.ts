/**
 * OpenAPI 生成型（`generated.ts`）を backend のクラス名のまま 1:1 で再エクスポートする薄い層。
 *
 * 呼び出し側は `components["schemas"][...]` を直書きせず、ここで定義した再エクスポート名を import する。
 * これは FE 独自名ではなく生成物の機械的ミラーであり、二重管理にはならない（ADR-0007）。
 * backend の Pydantic schema が DTO の Single Source of Truth。型を増やす場合はここに 1 行追加する。
 */
import type { components } from "./generated";

type Schemas = components["schemas"];

// ── 認証（auth.py）────────────────────────────────────────────────────────

/** GitHub OAuth 認可 URL と CSRF 検証用 state。backend `schemas/auth.py:GitHubLoginUrlResponse`。 */
export type GitHubLoginUrlResponse = Schemas["GitHubLoginUrlResponse"];

/** 認証トークン応答（ログインユーザー情報）。backend `schemas/auth.py:TokenResponse`。 */
export type TokenResponse = Schemas["TokenResponse"];

// ── 職務経歴書（resume.py）────────────────────────────────────────────────
// 入出力兼用 schema のため openapi-typescript が -Input / -Output に分裂する（ADR-0007 論点A）。
// 両者は構造的に同一（差は nested の参照先のみ）なので、読み取り側の -Output を canonical とする。
// 送信ペイロードは ResumeCreate（== ResumeBase、Experience-Input ベース）を使う。

/** 職務経歴のレスポンス。backend `schemas/resume.py:ResumeResponse`。 */
export type ResumeResponse = Schemas["ResumeResponse"];

/** 職務経歴の作成/更新ペイロード。backend `schemas/resume.py:ResumeCreate`（ResumeBase 同形）。 */
export type ResumeCreate = Schemas["ResumeCreate"];

/** 職歴（1 社分）。backend `schemas/resume.py:Experience`。 */
export type Experience = Schemas["Experience"];

/** 取引先/常駐先（休暇エントリ含む）。backend `schemas/resume.py:Client`。 */
export type Client = Schemas["Client"];

/** プロジェクト（案件）。backend `schemas/resume.py:Project`。 */
export type Project = Schemas["Project"];

/** プロジェクト体制。backend `schemas/resume.py:ProjectTeam`。 */
export type ProjectTeam = Schemas["ProjectTeam"];

/** プロジェクト在籍期間。backend `schemas/resume.py:ProjectPeriod`。 */
export type ProjectPeriod = Schemas["ProjectPeriod"];

/** 体制の役割ごとの人数。backend `schemas/resume.py:TeamMember`。 */
export type TeamMember = Schemas["TeamMember"];

/** 技術スタック項目。backend `schemas/resume.py:TechnologyStackItem`。 */
export type TechnologyStackItem = Schemas["TechnologyStackItem"];

/** 技術スタックのカテゴリ（Literal union）。backend `TechnologyStackItem.category` 由来。 */
export type TechnologyStackCategory = Schemas["TechnologyStackItem"]["category"];

/** 資本金の単位（Literal union）。backend `Experience.capital_unit` 由来。 */
export type CapitalUnit = Schemas["Experience"]["capital_unit"];

/** 資格項目。backend `schemas/resume.py:ResumeQualificationItem`。 */
export type ResumeQualificationItem = Schemas["ResumeQualificationItem"];

// ── マスタデータ（master_data.py）─────────────────────────────────────────

/** マスタ項目（資格など）。backend `schemas/master_data.py:MasterItem`。 */
export type MasterItem = Schemas["MasterItem"];

/** 技術スタックマスタ項目。backend `schemas/master_data.py:TechStackMasterItem`。 */
export type TechStackMasterItem = Schemas["TechStackMasterItem"];

// ── Agent（agent.py / ADR-0010）──────────────────────────────────────────

/** PDF 経歴書の抽出結果。backend `schemas/agent.py:ResumeImportResponse`（ADR-0024）。 */
export type ResumeImportResponse = Schemas["ResumeImportResponse"];
