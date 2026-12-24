"""経歴書を保存する前の並べ替え（services/shared/resume_order.py）のテスト。"""

import copy

from app.services.shared.resume_order import sort_resume_payload

from conftest import auth_header, make_resume_payload


def _project(name: str, *periods: tuple[str, str]) -> dict:
    """案件を作る。終了年月が空の期間は参画中とみなす。"""
    return {
        "name": name,
        "periods": [
            {"start_date": start, "end_date": end, "is_current": not end} for start, end in periods
        ],
    }


def _payload(*projects: dict) -> dict:
    experience = {"start_date": "2010-04", "end_date": "", "clients": [{"projects": [*projects]}]}
    return {"experiences": [experience], "qualifications": []}


def _project_names(payload: dict) -> list[str]:
    return [p["name"] for p in payload["experiences"][0]["clients"][0]["projects"]]


def test_projects_sorted_by_latest_end_date():
    """案件は終了年月の新しい順に並ぶ。期間が複数あるときは一番新しい終了年月で比べる。"""
    result = sort_resume_payload(
        _payload(
            _project("開始だけ新しい", ("2018-01", "2019-01")),
            _project("途中で離れて戻った", ("2010-01", "2011-01"), ("2012-01", "2023-01")),
        )
    )
    assert _project_names(result) == ["途中で離れて戻った", "開始だけ新しい"]


def test_current_projects_come_first():
    """参画中の期間を 1 つでも持つ案件は、終了済みの案件より先に並ぶ。参画中どうしは開始の新しい順。"""
    result = sort_resume_payload(
        _payload(
            _project("終了済み", ("2020-01", "2024-12")),
            _project("参画中・古い開始", ("2015-01", "")),
            _project("参画中・新しい開始", ("2012-01", "2013-01"), ("2016-01", "")),
        )
    )
    assert _project_names(result) == ["参画中・新しい開始", "参画中・古い開始", "終了済み"]


def test_projects_with_same_end_date_sorted_by_latest_start_date():
    """終了年月が同じ案件は、一番新しい開始年月で比べて新しい順に並ぶ。"""
    result = sort_resume_payload(
        _payload(
            _project("開始が古い", ("2019-01", "2023-01")),
            _project("2 回目の開始が新しい", ("2010-01", "2011-01"), ("2021-01", "2023-01")),
        )
    )
    assert _project_names(result) == ["2 回目の開始が新しい", "開始が古い"]


def test_projects_without_period_come_last():
    """期間が未入力の案件は末尾に並ぶ。"""
    result = sort_resume_payload(
        _payload(_project("期間なし"), _project("期間あり", ("1990-01", "1991-01")))
    )
    assert _project_names(result) == ["期間あり", "期間なし"]


def test_experiences_newest_first_and_qualifications_oldest_first():
    """職歴は期間の新しい順、資格は取得年月の古い順に並ぶ。"""
    result = sort_resume_payload(
        {
            "experiences": [
                {"company": "前職", "start_date": "2010-04", "end_date": "2015-03", "clients": []},
                {"company": "現職", "start_date": "2015-04", "end_date": "", "clients": []},
            ],
            "qualifications": [
                {"name": "新しい資格", "acquired_date": "2020-04"},
                {"name": "古い資格", "acquired_date": "2018-10"},
            ],
        }
    )
    assert [e["company"] for e in result["experiences"]] == ["現職", "前職"]
    assert [q["name"] for q in result["qualifications"]] == ["古い資格", "新しい資格"]


def test_clients_keep_input_order_and_input_is_not_modified():
    """取引先は入力順のまま。引数の payload は書き換えない。"""
    payload = _payload(_project("古い", ("2010-01", "2011-01")), _project("新しい", ("2020-01", "")))
    payload["experiences"][0]["clients"].append({"name": "2 社目", "projects": []})
    before = copy.deepcopy(payload)

    result = sort_resume_payload(payload)

    assert payload == before
    assert [c.get("name") for c in result["experiences"][0]["clients"]] == [None, "2 社目"]
    assert _project_names(result) == ["新しい", "古い"]


def test_projects_are_sorted_on_create_and_update(client):
    """新規保存と更新のどちらでも、案件が並べ替えられて保存される。"""
    older = _project("古い案件", ("2010-01", "2011-01"))
    newer = _project("新しい案件", ("2020-01", "2021-01"))
    newest = _project("参画中の案件", ("2022-01", ""))
    headers = auth_header(client, "orderuser")
    payload = make_resume_payload()

    def save(method: str, path: str, *projects: dict) -> dict:
        payload["experiences"][0]["clients"][0]["projects"] = [*projects]
        response = getattr(client, method)(path, json=payload, headers=headers)
        assert response.is_success, response.text
        return client.get("/api/resumes/latest", headers=headers).json()

    created = save("post", "/api/resumes", older, newer)
    assert _project_names(created) == ["新しい案件", "古い案件"]

    updated = save("put", f"/api/resumes/{created['id']}", older, newest, newer)
    assert _project_names(updated) == ["参画中の案件", "新しい案件", "古い案件"]
