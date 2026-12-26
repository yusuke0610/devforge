from typing import Any, TypeVar

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

T = TypeVar("T")


class DocumentAlreadyExistsError(Exception):
    """1 ユーザー 1 件のドキュメントが既に存在する。"""


class MasterItemAlreadyExistsError(Exception):
    """同じ名前のマスタが既に登録されている。"""


class SingleUserDocumentRepository:
    """1ユーザー1件のドキュメント用共通リポジトリ。"""

    _model: type
    _loader_options: tuple[Any, ...] = ()

    def __init__(self, db, user_id: str):
        self.db = db
        self.user_id = user_id

    def _statement(self):
        statement = select(self._model).where(self._model.user_id == self.user_id)
        for option in self._loader_options:
            statement = statement.options(option)
        return statement

    def get_current(self) -> Any:
        return self.db.scalar(self._statement())

    def get_by_id(self, entity_id: str) -> Any:
        statement = self._statement().where(self._model.id == entity_id)
        return self.db.scalar(statement)

    def create(self, payload: dict[str, Any]) -> Any:
        if self.get_current():
            raise DocumentAlreadyExistsError
        entity = self._model(user_id=self.user_id)
        self._apply_payload(entity, payload)
        self.db.add(entity)
        try:
            self.db.commit()
        except IntegrityError as exc:
            self.db.rollback()
            # 存在確認の後に、別のリクエストが作成を終えていた場合だけ「既に存在する」とみなす。
            if self.get_current() is None:
                raise
            raise DocumentAlreadyExistsError from exc
        return self.get_by_id(entity.id)

    def update(self, entity: Any, payload: dict[str, Any]) -> Any:
        self._apply_payload(entity, payload)
        # 子テーブルだけの変更では onupdate が働かないため、明示的に進める。
        entity.updated_at = func.now()
        self.db.commit()
        return self.get_by_id(entity.id)

    def delete(self) -> bool:
        """ドキュメントを削除する。CASCADE により子テーブルも削除される。"""
        entity = self.get_current()
        if not entity:
            return False
        self.db.delete(entity)
        self.db.commit()
        return True

    def _apply_payload(self, entity: Any, payload: dict[str, Any]) -> None:
        raise NotImplementedError


class BaseMasterRepository:
    """マスタデータ（資格など）の共通リポジトリ。"""

    _model: type

    def __init__(self, db):
        self.db = db

    def list_all(self) -> list:
        """マスタ一覧を取得する。"""
        statement = select(self._model).order_by(self._model.sort_order, self._model.name)
        return list(self.db.scalars(statement).all())

    def create(self, name: str, sort_order: int = 0):
        """マスタを作成する。"""
        item = self._model(name=name, sort_order=sort_order)
        self.db.add(item)
        return self._save(item)

    def update(self, item_id: str, name: str, sort_order: int = 0):
        """マスタを更新する。"""
        item = self.db.scalar(select(self._model).where(self._model.id == item_id))
        if not item:
            return None
        item.name = name
        item.sort_order = sort_order
        return self._save(item)

    def _save(self, item: Any) -> Any:
        """変更を確定する。同じ名前が登録済みなら MasterItemAlreadyExistsError を送出する。"""
        try:
            self.db.commit()
        except IntegrityError as exc:
            self.db.rollback()
            # 必須項目の欠落など、重複以外の制約違反は不具合なので隠さない。
            if "UNIQUE constraint failed" not in str(exc.orig):
                raise
            raise MasterItemAlreadyExistsError from exc
        self.db.refresh(item)
        return item

    def delete(self, item_id: str) -> bool:
        """マスタを削除する。"""
        item = self.db.scalar(select(self._model).where(self._model.id == item_id))
        if not item:
            return False
        self.db.delete(item)
        self.db.commit()
        return True

    def seed_if_empty(self, items: list[dict]) -> None:
        """テーブルが空の場合のみ一括投入する。"""
        count = self.db.scalar(select(func.count()).select_from(self._model))
        if count:
            return
        for item in items:
            self.db.add(self._model(**item))
        self.db.commit()
