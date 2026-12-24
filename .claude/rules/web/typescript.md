---
paths:
  - web/**
---

# TypeScript/React コーディング規約

- ESLint / Prettier の設定に従うこと
- リントは `make lint-web`、テストは `make test-web` を使う（Nix devshell 経由で解決される）
- 個別スクリプトを叩きたい場合は `nix develop --command bash -c "cd web && npm run <script>"` を使う。生シェルでの `cd web && npm ...` は AI エージェントでは禁止
- 重複検知 / DRY ポリシーは `.claude/rules/common/duplication.md` を参照（抽出先は `src/hooks/` `src/utils/` `src/components/ui/`）

## E2E テスト（Playwright）

E2E テストは `web/e2e/` に配置する。

### 実行タイミング
新しいページ・ルート・認証フロー・ナビゲーション・レイアウトコンポーネントを追加・変更した場合は必ず実行すること（Makefile に E2E ターゲットは無いため nix wrap で叩く）:
```bash
nix develop --command bash -c "cd web && npm run test:e2e"
```

### ルートモックの注意点（重要）

API のモックは `e2e/helpers/mocks.ts` にまとめてある。新しいモックもまずそこに置き、spec に `page.route` を直接書くのは、そのテストだけの応答が要るときに限る。

Playwright のルートハンドラーは **LIFO（後登録優先）**。登録順序を必ず守ること:

1. **最初**に `setupAuth`（ログイン済み）か `mockSignedOut`（未ログイン）を呼ぶ。ここで、モックしていない API を捕まえるキャッチオールも登録される
2. **後から**、画面が使う API のモックを登録する

```typescript
// 正しい登録順序
await setupAuth(page);                                                  // ① 認証状態とキャッチオール（最初）
await mockResumeApi(page, null);                                        // ② 画面が使う API
await page.route("**/api/resumes", (route) => route.fulfill({ ... }));  // ③ そのテストだけの応答（最後）
```

**モックしていない API が呼ばれたテストは失敗する。** 表示された API のモックを足すこと。

API は画面と同じオリジンへ送られ、Vite の proxy が backend へ転送する。そのため、`http://localhost:8000/**` のようなホスト名での指定は一致しない。`**/api/**` は Vite が配る `src/api/*.ts` にも一致し、画面を読み込めなくなる。広く捕まえるときは、キャッチオール（`e2e/helpers/mocks.ts` の `failOnUnmockedApi`）のように、パスの先頭で見分ける。

### LoadingOverlay への対処

`LoadingOverlay` は `position: fixed; inset: 0; z-index: 100` でビューポート全体（サイドバーを含む）を覆う。E2E テストで要素がクリックできない場合はオーバーレイが残っている可能性がある。`waitForAuthenticatedLayout()` を必ず呼び出すこと:

```typescript
import { waitForAuthenticatedLayout } from "./helpers/auth";

await page.goto("/career");
await waitForAuthenticatedLayout(page);  // LoadingOverlay が消えるまで待機
```
