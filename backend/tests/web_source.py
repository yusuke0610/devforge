"""web 側の定義を読むための補助。backend と web の定義の一致を検証するテストが使う。"""

from pathlib import Path


def read_web_source(relative_path: str) -> str:
    """``web/`` からの相対パスで指定したファイルの中身を返す。

    mutmut がテストを ``backend/mutants/tests/`` へコピーして実行する際は
    本ファイルの深さが 1 段増えるため、固定段数の ``parents[N]`` では
    リポジトリルートを特定できない（ADR-0017）。祖先を遡って探す。
    """
    for candidate in Path(__file__).resolve().parents:
        target = candidate / "web" / relative_path
        if target.exists():
            return target.read_text(encoding="utf-8")
    raise FileNotFoundError(f"祖先ディレクトリに見つからない: web/{relative_path}")
