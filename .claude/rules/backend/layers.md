---
paths:
  - backend/**
---

# Backend 層の境界ルール

`backend/architecture.md` が「何があるか」を示すのに対し、このファイルは「各層で何を書いてはいけないか」の禁止事項を補完する。
層責務に関する再発防止ルールはこのファイルが正本。新しい負債を発見したら本ファイルの Bad/Good 例を更新すること（`CLAUDE.md`「失敗から学んだ知見」の索引表からはここを指している）。

## 層ごとの責務と禁止事項

| 層 | 書いてよいこと | 書いてはいけないこと |
|---|---|---|
| `routers/` | エンドポイント定義・`Depends` による依存性解決・`raise_app_error` / `HTTPException` への変換・rate limit デコレータ | 外部 API 呼び出し・`db.query(...)` 直書き・ビジネスロジック・`httpx` 等の通信ライブラリの直接 import |
| `services/` | ビジネスロジック・外部 API 呼び出し・ドメイン例外の定義と raise・トランザクション管理 | `HTTPException`（HTTP 知識を service に持ち込まない）・プレゼンテーション整形 |
| `repositories/` | ORM クエリ・CRUD・`db.commit()` / `db.rollback()` | ビジネスロジック（並び順の決定を含む）・`services/` の import・外部 API 呼び出し・HTTP 知識 |
| `models/` | テーブル定義・リレーション・制約・DB レベルの型変換（`format_year_month` 等） | ソート・フォーマット等の表示ロジック・`sort_utils` のような presentation 層ユーティリティの import |

## 禁止パターンと修正例

### パターン A — router への外部 API 例外処理の漏れ

```python
# Bad: router が外部 API を直接呼び、通信ライブラリの例外を自前で処理している
@router.post("/github/callback")
async def github_callback(payload: GitHubCallbackRequest, ...):
    try:
        async with httpx.AsyncClient() as client:
            response = await client.post("https://github.com/login/oauth/access_token", ...)
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, ...) from exc
```

```python
# Good: 通信と失敗の判定は service が担い、失敗をドメイン例外で表す
# services/auth/github_oauth.py
class GitHubUnavailableError(GitHubOAuthError):
    """GitHub と通信できない、または GitHub 側の障害で応答を解釈できない。"""

async def fetch_github_user(...) -> GitHubUser:
    ...  # httpx の例外は GitHubUnavailableError などに変換して raise する

# routers/auth/github_auth.py — ドメイン例外を HTTP エラーへ変換するだけ
try:
    github_user = await fetch_github_user(...)
except GitHubOAuthError as exc:
    _raise_oauth_failure(exc)
```

### パターン B — router 内への DB クエリ直書き

```python
# Bad: router が重複の確認と保存を直接実行している
@router.post("")
def create_resume(payload: ResumeCreate, db: Session = Depends(get_db), ...):
    if db.scalar(select(Resume).where(Resume.user_id == current_user.id)):
        raise HTTPException(status_code=409, ...)
    db.add(Resume(...))
    db.commit()
```

```python
# Good: 問い合わせと確定は repository が担い、router は例外を 409 に変換するだけ
# repositories/base.py
def create(self, payload: dict[str, Any]) -> Any:
    ...  # 既に存在すれば DocumentAlreadyExistsError を raise する

# routers/resumes.py
try:
    return repository.create(sort_resume_payload(payload.model_dump()))
except DocumentAlreadyExistsError as exc:
    raise HTTPException(status_code=409, ...) from exc
```

### パターン C — ORM model への表示ロジック混入

```python
# Bad: model が sort_utils を import し @property でソート済みリストを返す
# models/resume.py
from ..services.shared.sort_utils import sort_by_period_desc

class Resume(Base):
    @property
    def experiences(self) -> list["ResumeExperience"]:
        return sort_by_period_desc(list(self.experience_rows))
```

```python
# Good 案1: relationship に order_by を指定（DB レベルで解決できる場合）
# models/resume.py
experience_rows: Mapped[list["ResumeExperience"]] = relationship(
    back_populates="resume",
    cascade="all, delete-orphan",
    order_by="ResumeExperience.start_date.desc()",
)

# Good 案2: service 層でソート（動的な条件が必要な場合）
# services/shared/resume_order.py（既存）で並べ替えてから repository に渡す
```

## 例外変換の責務ルール

- 外部 API 固有例外（`GitHubUnavailableError` 等）は、発生する service のモジュール内で定義して raise する
- router では `raise_app_error(...)` か `HTTPException` への変換のみ行う
- service 層は `HTTPException` を import しない。HTTP ステータスコードを service に持ち込まない
- ドメイン例外クラスの定義場所: 例外を raise するモジュールと同じファイルに置く
