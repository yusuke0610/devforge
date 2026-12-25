from typing import Any

from ...shared.resume_format import CATEGORY_LABELS, group_stacks_by_category
from ...shared.resume_format import attr as _a
from ..templates import resume_template as tpl
from ..utils.markdown_utils import block_field_lines, field_line, format_period


def _header_lines(payload: dict[str, Any]) -> list[str]:
    """表題・氏名・連絡先を組み立てる。"""
    lines = [tpl.TITLE, ""]
    full_name = payload.get("full_name", "")
    if full_name:
        lines.append(field_line("氏名", full_name))
    # 連絡先（メールは必須・GitHub URL は任意。値があるときだけ行を出す）
    email = payload.get("email", "")
    if email:
        lines.append(field_line("email", email))
    github_url = payload.get("github_url", "")
    if github_url:
        # github URL は Markdown リンク記法でハイパーリンク化する（GitHub/各種ビューアで
        # 青・下線のリンク表示になる）。href は schema で https://github.com/ 始まりに検証済み。
        lines.append(field_line("github", f"[{github_url}]({github_url})"))
    lines.append("")
    return lines


def _section_lines(title: str, body: list[str]) -> list[str]:
    """見出しと本文からなる節を組み立てる。"""
    return [title, "", *body, ""]


def _team_text(team: Any) -> str:
    """体制を「6名（PM:1 / SE:5）」の形にする。全体人数が無ければ内訳だけ、どちらも無ければ空文字。"""
    total = _a(team, "total")
    members = " / ".join(
        f"{_a(m, 'role')}:{_a(m, 'count', 0)}" for m in _a(team, "members", []) if _a(m, "role")
    )
    if not total:
        return members
    return f"{total}名（{members}）" if members else f"{total}名"


def _project_lines(project: Any) -> list[str]:
    """プロジェクト1件分を組み立てる。"""
    lines: list[str] = []
    name = _a(project, "name")
    if name:
        lines.extend([f"##### {name}", ""])
    periods = "、".join(
        format_period(_a(p, "start_date"), _a(p, "end_date", ""), _a(p, "is_current", False))
        for p in _a(project, "periods", [])
        if _a(p, "start_date")
    )
    stacks = " / ".join(
        f"{CATEGORY_LABELS.get(category, category)}: {', '.join(names)}"
        for category, names in group_stacks_by_category(
            _a(project, "technology_stacks", [])
        ).items()
    )
    # 詳細（自由記述）は構造化情報（期間/担当/体制/工程）の後に出す。
    # PDF 側で構造化情報を見出しに集約し description を本文に置いた構成と揃える。
    fields = [
        ("期間", periods),
        ("担当", _a(project, "role")),
        ("体制", _team_text(_a(project, "team", {}))),
        ("工程", ", ".join(_a(project, "phases", []))),
    ]
    lines.extend(field_line(label, value) for label, value in fields if value)
    description = _a(project, "description")
    if description:
        lines.extend(block_field_lines("詳細", description))
    if stacks:
        lines.append(field_line("スキルセット", stacks))
    lines.append("")
    return lines


def _vacation_lines(client: Any) -> list[str]:
    """休暇1件分を組み立てる。"""
    period = format_period(
        _a(client, "vacation_start_date"),
        _a(client, "vacation_end_date", ""),
        _a(client, "vacation_is_current", False),
    )
    lines = ["#### 休暇", "", field_line("期間", period)]
    detail = _a(client, "vacation_description")
    if detail:
        lines.extend(block_field_lines("詳細", detail))
    lines.append("")
    return lines


def _client_lines(client: Any) -> list[str]:
    """取引先1件分（休暇、または案件名とプロジェクト）を組み立てる。"""
    if _a(client, "is_vacation", False):
        return _vacation_lines(client)
    lines: list[str] = []
    name = _a(client, "name")
    if name:
        lines.extend([f"#### {name}", ""])
    for project in _a(client, "projects", []):
        lines.extend(_project_lines(project))
    return lines


def _experience_lines(experience: Any) -> list[str]:
    """職歴1件分を組み立てる。"""
    period = format_period(
        _a(experience, "start_date"),
        _a(experience, "end_date"),
        _a(experience, "is_current", False),
    )
    lines = [f"### {_a(experience, 'company')}", "", field_line("期間", period)]
    business = _a(experience, "business_description")
    if business:
        lines.append(field_line("事業内容", business))
    employee_count = _a(experience, "employee_count")
    if employee_count:
        lines.append(field_line("従業員数", f"{employee_count}名"))
    capital = _a(experience, "capital")
    if capital:
        capital_unit = _a(experience, "capital_unit", "千万円")
        lines.append(field_line("資本金", f"{capital}{capital_unit}"))
    lines.append("")

    if _a(experience, "is_it_company", True):
        for client in _a(experience, "clients", []):
            lines.extend(_client_lines(client))
        return lines

    # 非IT企業: 取引先/プロジェクトの代わりに詳細を出力
    detail = _a(experience, "description")
    if detail:
        lines.extend(block_field_lines("詳細", detail))
    return lines


def build_resume_markdown(payload: dict[str, Any]) -> str:
    """職務経歴書データから Markdown 文字列を生成する。値の無い節は出力しない。"""
    lines = _header_lines(payload)

    qualifications = [
        f"- {_a(q, 'name')} ({_a(q, 'acquired_date')}取得)"
        for q in payload.get("qualifications", [])
    ]
    if qualifications:
        lines.extend(_section_lines(tpl.SECTION_QUALIFICATIONS, qualifications))

    career_summary = payload.get("career_summary", "")
    if career_summary:
        lines.extend(_section_lines(tpl.SECTION_CAREER_SUMMARY, [career_summary]))

    experiences = payload.get("experiences", [])
    if experiences:
        lines.extend([tpl.SECTION_EXPERIENCES, ""])
        for experience in experiences:
            lines.extend(_experience_lines(experience))

    self_pr = payload.get("self_pr", "")
    if self_pr:
        lines.extend(_section_lines(tpl.SECTION_SELF_PR, [self_pr]))

    return "\n".join(lines)
