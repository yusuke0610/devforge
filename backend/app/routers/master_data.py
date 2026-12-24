from collections.abc import Callable, Iterator
from contextlib import contextmanager

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from ..core.messages import get_error
from ..core.security.dependencies import verify_admin_token
from ..db import get_db
from ..repositories import (
    BaseMasterRepository,
    MasterItemAlreadyExistsError,
    MQualificationRepository,
    MTechnologyStackRepository,
)
from ..schemas import (
    MasterItem,
    MasterItemCreate,
    MasterItemUpdate,
    TechStackMasterCreate,
    TechStackMasterItem,
    TechStackMasterUpdate,
)

router = APIRouter(prefix="/api/master-data", tags=["master-data"])


@contextmanager
def _duplicate_as_conflict(label: str) -> Iterator[None]:
    """同じ名前のマスタが登録済みなら 409 を返す。"""
    try:
        yield
    except MasterItemAlreadyExistsError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=get_error("master_data.already_exists", item=label),
        ) from exc


def _register_master_crud(
    path: str,
    repo_factory: Callable[[Session], BaseMasterRepository],
    label: str,
) -> None:
    """資格など共通パターンのマスタ CRUD エンドポイントを一括登録する。"""

    @router.get(f"/{path}", response_model=list[MasterItem])
    def list_items(db: Session = Depends(get_db)):
        return repo_factory(db).list_all()

    @router.post(
        f"/{path}",
        response_model=MasterItem,
        status_code=status.HTTP_201_CREATED,
    )
    def create_item(
        body: MasterItemCreate,
        db: Session = Depends(get_db),
        _: None = Depends(verify_admin_token),
    ):
        with _duplicate_as_conflict(label):
            return repo_factory(db).create(body.name, body.sort_order)

    @router.put(f"/{path}/{{item_id}}", response_model=MasterItem)
    def update_item(
        item_id: str,
        body: MasterItemUpdate,
        db: Session = Depends(get_db),
        _: None = Depends(verify_admin_token),
    ):
        with _duplicate_as_conflict(label):
            updated = repo_factory(db).update(item_id, body.name, body.sort_order)
        if not updated:
            raise HTTPException(
                status_code=404,
                detail=get_error("master_data.not_found", item=label),
            )
        return updated

    @router.delete(f"/{path}/{{item_id}}", status_code=status.HTTP_204_NO_CONTENT)
    def delete_item(
        item_id: str,
        db: Session = Depends(get_db),
        _: None = Depends(verify_admin_token),
    ):
        if not repo_factory(db).delete(item_id):
            raise HTTPException(
                status_code=404,
                detail=get_error("master_data.not_found", item=label),
            )

    # FastAPI の OpenAPI ドキュメント用にユニークな関数名を設定
    list_items.__name__ = f"list_{path}s"
    create_item.__name__ = f"create_{path}"
    update_item.__name__ = f"update_{path}"
    delete_item.__name__ = f"delete_{path}"


_register_master_crud("qualification", MQualificationRepository, "資格マスタ")


# --- 技術スタックマスタ（category フィールドがあるため個別定義） ---

_TECHNOLOGY_STACK_LABEL = "技術スタックマスタ"


@router.get("/technology-stack", response_model=list[TechStackMasterItem])
def list_technology_stacks(db: Session = Depends(get_db)):
    """技術スタックマスタ一覧を取得する（認証不要）。"""
    return MTechnologyStackRepository(db).list_all()


@router.post(
    "/technology-stack",
    response_model=TechStackMasterItem,
    status_code=status.HTTP_201_CREATED,
)
def create_technology_stack(
    body: TechStackMasterCreate,
    db: Session = Depends(get_db),
    _: None = Depends(verify_admin_token),
):
    """技術スタックマスタを新規作成する（admin認証必須）。"""
    with _duplicate_as_conflict(_TECHNOLOGY_STACK_LABEL):
        return MTechnologyStackRepository(db).create(body.category, body.name, body.sort_order)


@router.put("/technology-stack/{item_id}", response_model=TechStackMasterItem)
def update_technology_stack(
    item_id: str,
    body: TechStackMasterUpdate,
    db: Session = Depends(get_db),
    _: None = Depends(verify_admin_token),
):
    """技術スタックマスタを更新する（admin認証必須）。"""
    with _duplicate_as_conflict(_TECHNOLOGY_STACK_LABEL):
        updated = MTechnologyStackRepository(db).update(
            item_id, body.category, body.name, body.sort_order
        )
    if not updated:
        raise HTTPException(
            status_code=404,
            detail=get_error("master_data.not_found", item=_TECHNOLOGY_STACK_LABEL),
        )
    return updated


@router.delete("/technology-stack/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_technology_stack(
    item_id: str,
    db: Session = Depends(get_db),
    _: None = Depends(verify_admin_token),
):
    """技術スタックマスタを削除する（admin認証必須）。"""
    if not MTechnologyStackRepository(db).delete(item_id):
        raise HTTPException(
            status_code=404,
            detail=get_error("master_data.not_found", item=_TECHNOLOGY_STACK_LABEL),
        )
