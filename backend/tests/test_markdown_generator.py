import markdown
import pytest
from app.services.markdown.generators.resume_generator import build_resume_markdown


def _payload(capital: str, capital_unit: str | None) -> dict:
    exp: dict = {
        "company": "Example株式会社",
        "business_description": "SES事業",
        "start_date": "2021-04",
        "end_date": "2024-03",
        "is_current": False,
        "capital": capital,
        "clients": [],
    }
    if capital_unit is not None:
        exp["capital_unit"] = capital_unit
    return {
        "full_name": "山田 太郎",
        "career_summary": "職務要約",
        "self_pr": "自己PR",
        "qualifications": [],
        "experiences": [exp],
    }


def test_capital_unit_reflected_in_markdown() -> None:
    md = build_resume_markdown(_payload("5", "百万円"))
    assert "5百万円" in md
    assert "千万円" not in md


def test_capital_unit_defaults_to_sen_man_when_missing() -> None:
    # capital_unit を持たない旧データは後方互換で「千万円」表示になる。
    md = build_resume_markdown(_payload("5", None))
    assert "5千万円" in md


def test_contact_fields_rendered_when_present() -> None:
    md = build_resume_markdown(
        {
            "full_name": "山田 太郎",
            "email": "yamada@example.com",
            "github_url": "https://github.com/yamada",
            "career_summary": "職務要約",
            "self_pr": "自己PR",
            "qualifications": [],
            "experiences": [],
        }
    )
    assert "yamada@example.com" in md
    # ラベルは email / github（小文字）。
    assert "**email:**" in md
    assert "**github:**" in md
    # github URL は Markdown リンク記法でハイパーリンク化する。
    assert "[https://github.com/yamada](https://github.com/yamada)" in md


def test_contact_fields_omitted_when_empty() -> None:
    # github URL は任意。空なら github 行を出さない（email は必須運用だが空入力にも耐える）。
    md = build_resume_markdown(
        {
            "full_name": "山田 太郎",
            "email": "yamada@example.com",
            "github_url": "",
            "career_summary": "職務要約",
            "self_pr": "自己PR",
            "qualifications": [],
            "experiences": [],
        }
    )
    assert "**github:**" not in md


def _it_experience() -> dict:
    return {
        "company": "Example株式会社",
        "business_description": "SES事業",
        "start_date": "2019-04",
        "end_date": "2024-03",
        "is_current": False,
        "is_it_company": True,
        "clients": [
            {
                "name": "顧客A",
                "has_client": True,
                "is_vacation": False,
                "projects": [
                    {
                        "name": "API開発",
                        "periods": [
                            {"start_date": "2021-04", "end_date": "2024-03", "is_current": False}
                        ],
                        "role": "SE",
                        "description": "性能改善を担当",
                        "technology_stacks": [{"category": "language", "name": "Python"}],
                    }
                ],
            }
        ],
    }


def test_non_it_experience_renders_description_without_project_table() -> None:
    """非IT経歴は詳細を出力し、取引先/プロジェクト見出しを出さない。"""
    payload = {
        "full_name": "佐藤 花子",
        "career_summary": "要約",
        "self_pr": "自己PR",
        "qualifications": [],
        "experiences": [
            {
                "company": "〇〇商事",
                "business_description": "小売業",
                "start_date": "2016-04",
                "end_date": "2019-03",
                "is_current": False,
                "is_it_company": False,
                "description": "店舗運営・在庫管理を担当",
                "clients": [],
            }
        ],
    }

    md = build_resume_markdown(payload)

    assert "店舗運営・在庫管理を担当" in md
    # 非IT経歴では取引先見出し（####）やプロジェクト見出し（#####）を出さない。
    assert "####" not in md


def test_vacation_client_renders_period_and_detail() -> None:
    """休暇エントリは期間と詳細を出力する。"""
    exp = _it_experience()
    exp["clients"] = [
        {
            "is_vacation": True,
            "vacation_start_date": "2020-04",
            "vacation_end_date": "2021-03",
            "vacation_is_current": False,
            "vacation_description": "育児休暇を取得",
        }
    ]
    payload = {
        "full_name": "佐藤 花子",
        "career_summary": "要約",
        "self_pr": "自己PR",
        "qualifications": [],
        "experiences": [exp],
    }

    md = build_resume_markdown(payload)

    assert "#### 休暇" in md
    assert "2020-04 - 2021-03" in md
    assert "育児休暇を取得" in md


def test_it_experience_renders_projects_unchanged() -> None:
    """既存のIT経路は取引先・プロジェクトを従来どおり出力する。"""
    payload = {
        "full_name": "山田 太郎",
        "career_summary": "要約",
        "self_pr": "自己PR",
        "qualifications": [],
        "experiences": [_it_experience()],
    }

    md = build_resume_markdown(payload)

    assert "#### 顧客A" in md
    assert "##### API開発" in md
    assert "性能改善を担当" in md


def test_project_description_rendered_after_structured_fields() -> None:
    """詳細（description）は構造化情報（担当/体制/工程）の後に出力される
    （PDF 側で構造化情報を見出しへ集約し description を本文に置いた構成と揃える）。"""
    exp = _it_experience()
    exp["clients"][0]["projects"][0]["phases"] = ["開発", "総合テスト"]
    payload = {
        "full_name": "山田 太郎",
        "career_summary": "要約",
        "self_pr": "自己PR",
        "qualifications": [],
        "experiences": [exp],
    }

    md = build_resume_markdown(payload)

    # 工程・担当（構造化情報）の後に詳細（description）が来る
    assert md.index("担当") < md.index("性能改善を担当")
    assert md.index("工程") < md.index("性能改善を担当")


@pytest.mark.parametrize(
    ("team", "expected"),
    [
        (
            {"total": "5", "members": [{"role": "PM", "count": 1}, {"role": "SE", "count": 4}]},
            "**体制:** 5名（PM:1 / SE:4）",
        ),
        ({"total": "5", "members": []}, "**体制:** 5名"),
        ({"total": "", "members": [{"role": "SE", "count": 4}]}, "**体制:** SE:4"),
    ],
)
def test_team_rendered_with_total_and_members(team: dict, expected: str) -> None:
    """体制は、全体人数と役割ごとの人数のうち、入力されているものだけを出力する。"""
    exp = _it_experience()
    exp["clients"][0]["projects"][0]["team"] = team
    payload = {**_payload("", None), "experiences": [exp]}

    assert expected in build_resume_markdown(payload).split("\n")


def test_team_omitted_when_empty() -> None:
    """体制が未入力なら、体制の行を出さない。"""
    exp = _it_experience()
    exp["clients"][0]["projects"][0]["team"] = {"total": "", "members": []}
    payload = {**_payload("", None), "experiences": [exp]}

    assert "体制" not in build_resume_markdown(payload)


def _experience_with_detail(kind: str, detail: str) -> dict:
    """詳細を書ける 3 種類（プロジェクト・休暇・非 IT 企業）の職歴を組み立てる。"""
    exp = _it_experience()
    if kind == "project":
        exp["clients"][0]["projects"][0]["description"] = detail
    elif kind == "vacation":
        exp["clients"] = [
            {
                "is_vacation": True,
                "vacation_start_date": "2020-04",
                "vacation_end_date": "2021-03",
                "vacation_description": detail,
            }
        ]
    else:
        exp.update(is_it_company=False, description=detail, clients=[])
    return exp


@pytest.mark.parametrize("kind", ["project", "vacation", "non_it"])
def test_detail_keeps_markdown_structure(kind: str) -> None:
    """詳細に書いた箇条書きが、ラベルや前後の項目とつながらず、箇条書きのまま表示される。"""
    payload = {**_payload("", None), "experiences": [_experience_with_detail(kind, "- 設計\n- 実装")]}

    html = markdown.markdown(build_resume_markdown(payload))

    assert "<p><strong>詳細:</strong></p>\n<ul>\n<li>設計</li>\n<li>実装</li>\n</ul>" in html
