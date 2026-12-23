/**
 * 自動生成ファイル — 手編集禁止。
 *
 * backend の FastAPI OpenAPI スキーマから openapi-typescript で生成される。
 * 再生成: `make codegen-types`（ADR-0007 参照）。
 * backend の Pydantic schema が DTO の Single Source of Truth であり、
 * このファイルはその機械的ミラー。直接編集しても次回生成で上書きされる。
 */
export interface paths {
    "/api/agent/resume-import/pdf": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Import Resume Pdf
         * @description 手持ちの PDF 経歴書を構造化抽出し、フォーム注入用 payload を返す（ADR-0024）。
         *
         *     テキスト埋め込み PDF のみ対応（スキャン PDF は 422 で案内）。抽出は Claude Haiku で
         *     行い、DB は更新しない（ADR-0010）。結果はフロントがフォーム state へ注入 → ユーザー
         *     確認 → 既存の保存 API を呼ぶ。abuse 防止は日次レート制限（#521 / ADR-0023）。
         */
        post: operations["import_resume_pdf_api_agent_resume_import_pdf_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/master-data/qualification": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Items */
        get: operations["list_items_api_master_data_qualification_get"];
        put?: never;
        /** Create Item */
        post: operations["create_item_api_master_data_qualification_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/master-data/qualification/{item_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Update Item */
        put: operations["update_item_api_master_data_qualification__item_id__put"];
        post?: never;
        /** Delete Item */
        delete: operations["delete_item_api_master_data_qualification__item_id__delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/master-data/technology-stack": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List Technology Stacks
         * @description 技術スタックマスタ一覧を取得する（認証不要）。
         */
        get: operations["list_technology_stacks_api_master_data_technology_stack_get"];
        put?: never;
        /**
         * Create Technology Stack
         * @description 技術スタックマスタを新規作成する（admin認証必須）。
         */
        post: operations["create_technology_stack_api_master_data_technology_stack_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/master-data/technology-stack/{item_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Update Technology Stack
         * @description 技術スタックマスタを更新する（admin認証必須）。
         */
        put: operations["update_technology_stack_api_master_data_technology_stack__item_id__put"];
        post?: never;
        /**
         * Delete Technology Stack
         * @description 技術スタックマスタを削除する（admin認証必須）。
         */
        delete: operations["delete_technology_stack_api_master_data_technology_stack__item_id__delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/resumes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Create Resume */
        post: operations["create_resume_api_resumes_post"];
        /** Delete Resume */
        delete: operations["delete_resume_api_resumes_delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/resumes/latest": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Latest Resume */
        get: operations["get_latest_resume_api_resumes_latest_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/resumes/{resume_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Resume */
        get: operations["get_resume_api_resumes__resume_id__get"];
        /** Update Resume */
        put: operations["update_resume_api_resumes__resume_id__put"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/resumes/{resume_id}/markdown": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Download Resume Markdown */
        get: operations["download_resume_markdown_api_resumes__resume_id__markdown_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/resumes/{resume_id}/pdf": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Download Resume Pdf */
        get: operations["download_resume_pdf_api_resumes__resume_id__pdf_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/github/callback": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Github Callback Redirect
         * @description GitHub OAuth コールバックを処理し、フロントエンドへリダイレクトする。
         *
         *     一部の CDN / リバースプロキシは 303 レスポンスの Set-Cookie を除去することがあるため、
         *     200 + HTML リダイレクトで Cookie を確実にセットする。
         *
         *     state は認可開始時に発行した HttpOnly Cookie とサーバー側で照合する（CSRF 対策）。
         *     照合失敗時はトークン交換に進まず、エラー付きでフロントへリダイレクトする。
         */
        get: operations["github_callback_redirect_auth_github_callback_get"];
        put?: never;
        /**
         * Github Callback
         * @description GitHub OAuth コードを受け取り、認証 Cookie を発行する。
         *
         *     state は認可開始時に発行した HttpOnly Cookie とサーバー側で照合する（CSRF 対策）。
         *     フロントの sessionStorage 照合に依存せず API 直叩きのログイン CSRF を防ぐ。
         *     redirect_uri は GitHub OAuth App の登録値 (`/github/callback`) と一致させる必要がある。
         */
        post: operations["github_callback_auth_github_callback_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/github/login": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Github Login
         * @description GitHub OAuth 認可 URL へリダイレクトする。
         */
        get: operations["github_login_auth_github_login_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/github/login-url": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Github Login Url
         * @description GitHub OAuth 認可 URL と state を返す。
         *
         *     state は HttpOnly Cookie に保存し、コールバックでサーバー側照合する（CSRF 対策の正本）。
         *     レスポンスの state はフロントの sessionStorage 照合（多層防御）にも併用する。
         */
        get: operations["github_login_url_auth_github_login_url_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/logout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Logout
         * @description ログアウト処理。DB の refresh_jti を無効化し Cookie を削除する。
         *     トークン解析が失敗した場合でも必ず Cookie を削除して 204 を返す。
         */
        post: operations["logout_auth_logout_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/me": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Me
         * @description 現在のログインユーザー情報を返す。
         */
        get: operations["me_auth_me_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/refresh": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Refresh
         * @description リフレッシュトークンで新しいアクセストークンを発行する。
         */
        post: operations["refresh_auth_refresh_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/health": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Healthcheck
         * @description ヘルスチェック。Uptime Check から呼ばれる。DB 接続も検証する。
         */
        get: operations["healthcheck_health_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        /** Body_import_resume_pdf_api_agent_resume_import_pdf_post */
        Body_import_resume_pdf_api_agent_resume_import_pdf_post: {
            /** File */
            file: string;
        };
        /**
         * Client
         * @description ユーザ（常駐先/クライアント企業）。
         *
         *     ``is_vacation=True`` の場合は取引先ではなく在籍中の休暇（育児/介護/留学等）を表し、
         *     name / projects の代わりに ``vacation_*`` 期間と詳細を保持する。
         */
        Client: {
            /**
             * Has Client
             * @default true
             */
            has_client: boolean;
            /**
             * Is Vacation
             * @default false
             */
            is_vacation: boolean;
            /**
             * Name
             * @default
             */
            name: string;
            /** Projects */
            projects?: components["schemas"]["Project"][];
            /**
             * Vacation Description
             * @default
             */
            vacation_description: string;
            /**
             * Vacation End Date
             * @default
             */
            vacation_end_date: string;
            /**
             * Vacation Is Current
             * @default false
             */
            vacation_is_current: boolean;
            /**
             * Vacation Start Date
             * @default
             */
            vacation_start_date: string;
        };
        /** Experience */
        Experience: {
            /** Business Description */
            business_description: string;
            /**
             * Capital
             * @default
             */
            capital: string;
            /**
             * Capital Unit
             * @default 千万円
             * @enum {string}
             */
            capital_unit: "万円" | "百万円" | "千万円" | "億円";
            /** Clients */
            clients?: components["schemas"]["Client"][];
            /** Company */
            company: string;
            /**
             * Description
             * @default
             */
            description: string;
            /**
             * Employee Count
             * @default
             */
            employee_count: string;
            /**
             * End Date
             * @default
             */
            end_date: string;
            /**
             * Is Current
             * @default false
             */
            is_current: boolean;
            /**
             * Is It Company
             * @default true
             */
            is_it_company: boolean;
            /**
             * Start Date
             * @default
             */
            start_date: string;
        };
        /** GitHubCallbackRequest */
        GitHubCallbackRequest: {
            /** Code */
            code: string;
            /** State */
            state: string;
        };
        /**
         * GitHubLoginUrlResponse
         * @description GitHub OAuth 認可 URL と CSRF 検証用 state を返すレスポンス。
         *
         *     state はサーバー側で HttpOnly Cookie に保存され、コールバックで照合される（正本）。
         *     レスポンスの state はフロントの sessionStorage 照合（多層防御）にも併用する。
         */
        GitHubLoginUrlResponse: {
            /** Authorization Url */
            authorization_url: string;
            /** State */
            state: string;
        };
        /** HTTPValidationError */
        HTTPValidationError: {
            /** Detail */
            detail?: components["schemas"]["ValidationError"][];
        };
        /**
         * MasterItem
         * @description マスタデータ共通レスポンス（資格など）。
         */
        MasterItem: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Name */
            name: string;
            /** Sort Order */
            sort_order: number;
        };
        /**
         * MasterItemCreate
         * @description マスタデータ共通の作成リクエスト（資格など）。
         */
        MasterItemCreate: {
            /** Name */
            name: string;
            /**
             * Sort Order
             * @default 0
             */
            sort_order: number;
        };
        /**
         * MasterItemUpdate
         * @description マスタデータ共通の更新リクエスト（資格など）。
         */
        MasterItemUpdate: {
            /** Name */
            name: string;
            /**
             * Sort Order
             * @default 0
             */
            sort_order: number;
        };
        /** Project */
        Project: {
            /**
             * Description
             * @default
             */
            description: string;
            /**
             * Name
             * @default
             */
            name: string;
            /** Periods */
            periods?: components["schemas"]["ProjectPeriod"][];
            /** Phases */
            phases?: string[];
            /**
             * Role
             * @default
             */
            role: string;
            team?: components["schemas"]["ProjectTeam"];
            /** Technology Stacks */
            technology_stacks?: components["schemas"]["TechnologyStackItem"][];
        };
        /**
         * ProjectPeriod
         * @description プロジェクトの在籍期間（1 案件に複数持てる）。
         */
        ProjectPeriod: {
            /**
             * End Date
             * @default
             */
            end_date: string;
            /**
             * Is Current
             * @default false
             */
            is_current: boolean;
            /**
             * Start Date
             * @default
             */
            start_date: string;
        };
        /**
         * ProjectTeam
         * @description プロジェクト体制（全体人数 + 役割別内訳）。
         */
        ProjectTeam: {
            /** Members */
            members?: components["schemas"]["TeamMember"][];
            /**
             * Total
             * @default
             */
            total: string;
        };
        /** ResumeCreate */
        ResumeCreate: {
            /** Career Summary */
            career_summary: string;
            /** Email */
            email: string;
            /** Experiences */
            experiences?: components["schemas"]["Experience"][];
            /** Full Name */
            full_name: string;
            /**
             * Github Url
             * @default
             */
            github_url: string;
            /** Qualifications */
            qualifications?: components["schemas"]["ResumeQualificationItem"][];
            /** Self Pr */
            self_pr: string;
        };
        /**
         * ResumeImportExperience
         * @description PDF から抽出した職歴 1 件（フラット / ADR-0024 v1）。
         *
         *     日付は YYYY-MM か空文字。``is_current=False`` で ``end_date`` が空なら、終了日を
         *     読み取れなかったことを表す。フォーム注入用のため全フィールド任意（欠落は空文字）。深いネスト（clients /
         *     projects / periods / technology_stacks）は v1 では抽出せず、ユーザーがフォームで追記する。
         */
        ResumeImportExperience: {
            /**
             * Business Description
             * @default
             */
            business_description: string;
            /**
             * Company
             * @default
             */
            company: string;
            /**
             * Description
             * @default
             */
            description: string;
            /**
             * End Date
             * @default
             */
            end_date: string;
            /**
             * Is Current
             * @default false
             */
            is_current: boolean;
            /**
             * Start Date
             * @default
             */
            start_date: string;
        };
        /**
         * ResumeImportResponse
         * @description 手持ち PDF 経歴書の抽出結果（ADR-0024）。
         *
         *     Resume 互換のフォーム注入用 payload。保存契約（schemas/resume.py の strict な
         *     バリデーション）とは分離し、抽出できた分だけを返す（全フィールド任意・欠落は空）。
         *     DB は更新せず、フロントがフォーム state へ注入 → ユーザー確認 → 既存の保存 API を呼ぶ。
         *     email 等の未抽出フィールドはフォームでユーザーが補完する。
         */
        ResumeImportResponse: {
            /**
             * Career Summary
             * @default
             */
            career_summary: string;
            /** Experiences */
            experiences?: components["schemas"]["ResumeImportExperience"][];
            /**
             * Full Name
             * @default
             */
            full_name: string;
            /**
             * Self Pr
             * @default
             */
            self_pr: string;
        };
        /** ResumeQualificationItem */
        ResumeQualificationItem: {
            /** Acquired Date */
            acquired_date: string;
            /** Name */
            name: string;
        };
        /** ResumeResponse */
        ResumeResponse: {
            /** Career Summary */
            career_summary: string;
            /** Created At */
            created_at: string;
            /** Email */
            email: string;
            /** Experiences */
            experiences?: components["schemas"]["Experience"][];
            /** Full Name */
            full_name: string;
            /**
             * Github Url
             * @default
             */
            github_url: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Qualifications */
            qualifications?: components["schemas"]["ResumeQualificationItem"][];
            /** Self Pr */
            self_pr: string;
            /** Updated At */
            updated_at: string;
        };
        /** ResumeUpdate */
        ResumeUpdate: {
            /** Career Summary */
            career_summary: string;
            /** Email */
            email: string;
            /** Experiences */
            experiences?: components["schemas"]["Experience"][];
            /** Full Name */
            full_name: string;
            /**
             * Github Url
             * @default
             */
            github_url: string;
            /** Qualifications */
            qualifications?: components["schemas"]["ResumeQualificationItem"][];
            /** Self Pr */
            self_pr: string;
        };
        /**
         * TeamMember
         * @description 体制の役割ごとの人数。
         */
        TeamMember: {
            /** Count */
            count: number;
            /** Role */
            role: string;
        };
        /**
         * TechStackMasterCreate
         * @description 技術スタックマスタの作成リクエスト。
         */
        TechStackMasterCreate: {
            /** Category */
            category: string;
            /** Name */
            name: string;
            /**
             * Sort Order
             * @default 0
             */
            sort_order: number;
        };
        /**
         * TechStackMasterItem
         * @description 技術スタックマスタのレスポンス。
         */
        TechStackMasterItem: {
            /** Category */
            category: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Name */
            name: string;
            /** Sort Order */
            sort_order: number;
        };
        /**
         * TechStackMasterUpdate
         * @description 技術スタックマスタの更新リクエスト。
         */
        TechStackMasterUpdate: {
            /** Category */
            category: string;
            /** Name */
            name: string;
            /**
             * Sort Order
             * @default 0
             */
            sort_order: number;
        };
        /** TechnologyStackItem */
        TechnologyStackItem: {
            /**
             * Category
             * @enum {string}
             */
            category: "language" | "framework" | "os" | "db" | "cloud_provider" | "container" | "iac" | "vcs" | "ci_cd" | "project_tool" | "monitoring" | "middleware" | "ai_agent";
            /** Name */
            name: string;
        };
        /** TokenResponse */
        TokenResponse: {
            /**
             * Is Github User
             * @default false
             */
            is_github_user: boolean;
            /** Username */
            username: string;
        };
        /** ValidationError */
        ValidationError: {
            /** Context */
            ctx?: Record<string, never>;
            /** Input */
            input?: unknown;
            /** Location */
            loc: (string | number)[];
            /** Message */
            msg: string;
            /** Error Type */
            type: string;
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    import_resume_pdf_api_agent_resume_import_pdf_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "multipart/form-data": components["schemas"]["Body_import_resume_pdf_api_agent_resume_import_pdf_post"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResumeImportResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    list_items_api_master_data_qualification_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MasterItem"][];
                };
            };
        };
    };
    create_item_api_master_data_qualification_post: {
        parameters: {
            query?: never;
            header?: {
                authorization?: string | null;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MasterItemCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MasterItem"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    update_item_api_master_data_qualification__item_id__put: {
        parameters: {
            query?: never;
            header?: {
                authorization?: string | null;
            };
            path: {
                item_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MasterItemUpdate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MasterItem"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    delete_item_api_master_data_qualification__item_id__delete: {
        parameters: {
            query?: never;
            header?: {
                authorization?: string | null;
            };
            path: {
                item_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    list_technology_stacks_api_master_data_technology_stack_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TechStackMasterItem"][];
                };
            };
        };
    };
    create_technology_stack_api_master_data_technology_stack_post: {
        parameters: {
            query?: never;
            header?: {
                authorization?: string | null;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TechStackMasterCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TechStackMasterItem"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    update_technology_stack_api_master_data_technology_stack__item_id__put: {
        parameters: {
            query?: never;
            header?: {
                authorization?: string | null;
            };
            path: {
                item_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TechStackMasterUpdate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TechStackMasterItem"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    delete_technology_stack_api_master_data_technology_stack__item_id__delete: {
        parameters: {
            query?: never;
            header?: {
                authorization?: string | null;
            };
            path: {
                item_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    create_resume_api_resumes_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ResumeCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResumeResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    delete_resume_api_resumes_delete: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        [key: string]: unknown;
                    };
                };
            };
        };
    };
    get_latest_resume_api_resumes_latest_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResumeResponse"];
                };
            };
        };
    };
    get_resume_api_resumes__resume_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                resume_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResumeResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    update_resume_api_resumes__resume_id__put: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                resume_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ResumeUpdate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResumeResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    download_resume_markdown_api_resumes__resume_id__markdown_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                resume_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": unknown;
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    download_resume_pdf_api_resumes__resume_id__pdf_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                resume_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": unknown;
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    github_callback_redirect_auth_github_callback_get: {
        parameters: {
            query?: {
                code?: string | null;
                state?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": unknown;
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    github_callback_auth_github_callback_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["GitHubCallbackRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TokenResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    github_login_auth_github_login_get: {
        parameters: {
            query?: {
                return_to?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": unknown;
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    github_login_url_auth_github_login_url_get: {
        parameters: {
            query?: {
                return_to?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GitHubLoginUrlResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    logout_auth_logout_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    me_auth_me_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TokenResponse"];
                };
            };
        };
    };
    refresh_auth_refresh_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TokenResponse"];
                };
            };
        };
    };
    healthcheck_health_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        [key: string]: string;
                    };
                };
            };
        };
    };
}
