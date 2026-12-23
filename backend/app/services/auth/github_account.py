"""GitHub アカウントと DevForge のユーザーの対応付け。"""

import logging

from sqlalchemy.orm import Session

from ...core.logging_utils import log_event
from ...models import User
from ...repositories import UserRepository
from .github_oauth import GitHubUser


def resolve_github_account(db: Session, github_user: GitHubUser) -> User:
    """ログインした GitHub アカウントに対応するユーザーを返す。初回なら作成する。

    同じ人かどうかは GitHub の ID で判断する。ユーザー名は GitHub 側で変更でき、
    手放された名前を別の人が取得することもあるため、表示用としてログインのたびに更新する。
    """
    repo = UserRepository(db)
    user = repo.get_by_github_id(github_user.id)
    if user and user.username == github_user.login:
        return user

    # 同じ名前の別ユーザーが残っていれば、GitHub で名前を変えてから未ログインの人。
    # GitHub のユーザー名に使えない "#" を付けて空ける（次のログインで最新の名前に戻る）。
    previous_owner = repo.get_by_username(github_user.login)
    if previous_owner:
        repo.update_username(previous_owner, f"{previous_owner.username}#{previous_owner.id}")

    if user:
        repo.update_username(user, github_user.login)
        log_event(logging.INFO, "github_username_updated", user_id=user.id)
        return user

    user = repo.create_github_user(username=github_user.login, github_id=github_user.id)
    log_event(logging.INFO, "github_user_created", user_id=user.id)
    return user
