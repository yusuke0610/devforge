"""リクエストスコープのコンテキスト変数。

リクエスト ID を、引数で渡し回さずにログへ付けるための ContextVar を定義する。
asyncio.create_task() の子タスクと同期エンドポイント（スレッドプール）には、値がそのまま引き継がれる。
loop.run_in_executor() や自前の Thread には引き継がれないため、copy_context().run(...) で渡すこと。

不正アクセス追跡のため client_ip / path / method もリクエストスコープで保持する。
これにより全ログエントリに自動的に攻撃元情報が付与される。
"""

from contextvars import ContextVar

request_id_var: ContextVar[str] = ContextVar("request_id", default="")
client_ip_var: ContextVar[str] = ContextVar("client_ip", default="")
request_path_var: ContextVar[str] = ContextVar("request_path", default="")
request_method_var: ContextVar[str] = ContextVar("request_method", default="")
