"""マスタデータの Pydantic スキーマ。

FE 同期: web の型は本モジュールから生成する（ADR-0007）。変更したら ``make codegen-types`` を
実行し、``web/src/api/generated.ts`` を同じ PR でコミットすること。
"""

from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from .shared import TechnologyStackCategory


class MasterItem(BaseModel):
    """マスタデータ共通レスポンス（資格など）。"""

    id: UUID
    name: str
    sort_order: int

    model_config = ConfigDict(from_attributes=True)


class MasterItemCreate(BaseModel):
    """マスタデータ共通の作成リクエスト（資格など）。"""

    name: str = Field(min_length=1, max_length=200)
    sort_order: int = Field(default=0)


class MasterItemUpdate(BaseModel):
    """マスタデータ共通の更新リクエスト（資格など）。"""

    name: str = Field(min_length=1, max_length=200)
    sort_order: int = Field(default=0)


class TechStackMasterItem(BaseModel):
    """技術スタックマスタのレスポンス。"""

    id: UUID
    # 想定外のカテゴリの行が 1 件あるだけで一覧全体が失敗しないよう、応答では種類を絞らない。
    category: str
    name: str
    sort_order: int

    model_config = ConfigDict(from_attributes=True)


class TechStackMasterCreate(BaseModel):
    """技術スタックマスタの作成リクエスト。"""

    category: TechnologyStackCategory
    name: str = Field(min_length=1, max_length=200)
    sort_order: int = Field(default=0)


class TechStackMasterUpdate(BaseModel):
    """技術スタックマスタの更新リクエスト。"""

    category: TechnologyStackCategory
    name: str = Field(min_length=1, max_length=200)
    sort_order: int = Field(default=0)
