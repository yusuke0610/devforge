"""経歴書の明細の並び順を決める。repository は、ここで決めた順のまま保存する。"""

from typing import Any

from .sort_utils import sort_by_date_asc, sort_by_period_desc


def sort_resume_payload(payload: dict[str, Any]) -> dict[str, Any]:
    """経歴書の明細を保存する順に並べ替えた payload を返す（元の payload は変えない）。

    職歴と案件は期間の新しい順、資格は取得年月の古い順。取引先は入力順のまま。
    """
    experiences = sort_by_period_desc(
        payload["experiences"], start_key="start_date", end_key="end_date"
    )
    return {
        **payload,
        "experiences": [_sort_projects_in_experience(experience) for experience in experiences],
        "qualifications": sort_by_date_asc(payload["qualifications"], date_key="acquired_date"),
    }


def _sort_projects_in_experience(experience: dict[str, Any]) -> dict[str, Any]:
    clients = [
        {**client, "projects": _sort_projects(client["projects"])}
        for client in experience["clients"]
    ]
    return {**experience, "clients": clients}


def _sort_projects(projects: list[dict[str, Any]]) -> list[dict[str, Any]]:
    ranked = sort_by_period_desc([{**_overall_period(p), "project": p} for p in projects])
    return [item["project"] for item in ranked]


def _overall_period(project: dict[str, Any]) -> dict[str, str | None]:
    """案件が持つ複数の期間を、並べ替えに使う 1 つの期間にまとめる。

    開始は一番新しい開始年月。終了は、参画中の期間があれば None（先頭に並ぶ）、
    なければ一番新しい終了年月。年月は YYYY-MM なので文字列のまま大小を比べられる。
    """
    periods = project["periods"]
    if any(period["is_current"] for period in periods):
        end = None
    else:
        # 期間が無い案件は末尾に並べる
        end = max((period["end_date"] for period in periods), default="0001-01")
    return {
        "start_date_value": max((period["start_date"] for period in periods), default=None),
        "end_date_value": end,
    }
