from datetime import datetime
from html import escape as _html_escape
from pathlib import Path

import markdown
import weasyprint
from markdown.inlinepatterns import SubstituteTagInlineProcessor
from weasyprint.urls import URLFetcher, URLFetcherResponse

from ....core.date_utils import JST
from ...shared.resume_format import CATEGORY_LABELS, group_stacks_by_category
from ...shared.resume_format import attr as _a

_CSS_PATH = Path(__file__).resolve().parent.parent / "templates" / "resume.css"
_FONT_PATH = (
    Path(__file__).resolve().parent.parent.parent.parent / "fonts" / "NotoSansJP-Regular.ttf"
)


def _esc(text: str) -> str:
    """HTMLエスケープのショートカット"""
    return _html_escape(str(text))


class _BundledFontFetcher(URLFetcher):
    """同梱フォント以外の取得をすべて拒否する。

    WeasyPrint は既定で file:// や http:// を取得する。利用者の入力を含む HTML を描画するため、
    制限しないとサーバー内のファイルの埋め込みや、内部ネットワークへのリクエストに使われる。
    """

    def fetch(self, url: str, headers: dict | None = None) -> URLFetcherResponse:
        # 前方一致や scheme での判定は `../` や別ファイルを許すため、完全一致だけを通す。
        if url != _FONT_PATH.as_uri():
            raise ValueError("PDF 生成で許可していない URL の取得を拒否しました")
        return super().fetch(url, headers)


def _md(text: str) -> str:
    """Markdown テキストを HTML に変換する。入力に含まれる HTML タグは文字として出力する。"""
    # Markdown インスタンスは変換中の状態を持つため、スレッド間で共有せず毎回作る。
    md = markdown.Markdown(extensions=["tables"])
    md.preprocessors.deregister("html_block")
    md.inlinePatterns.deregister("html")
    # 表のセル内で改行する手段は <br> しか無いため、これだけは改行として残す。
    br_tag = SubstituteTagInlineProcessor(r"(?i:<br\s*/?>)", "br")
    md.inlinePatterns.register(br_tag, "br_tag", 90)
    return md.convert(str(text))


def _format_period(start: str, end: str, is_current: bool) -> str:
    """1 期間をフォーマットする。在籍中は end を "" で受ける契約。"""
    s = start.replace("-", " 年 ") + " 月" if "-" in start else start
    if is_current:
        return f"{s}〜現在"
    e = end.replace("-", " 年 ") + " 月" if "-" in end else end
    return f"{s}〜{e}"


def _format_periods(periods: list) -> str:
    """複数期間を「、」区切りで連結してフォーマットする（Project 用）。"""
    parts: list[str] = []
    for p in periods:
        start = _a(p, "start_date")
        if not start:
            continue
        end = _a(p, "end_date", "")
        is_current = _a(p, "is_current", False)
        parts.append(_format_period(start, end, is_current))
    return "、".join(parts)


def _format_team(project) -> str:
    """体制の人数情報を「7名（PM：1名、SE：6名）」形式の1行文字列にする。無ければ空文字を返す。"""
    team = _a(project, "team", {})
    total = _a(team, "total")
    total_text = f"{_esc(total)}名" if total else ""
    members = _a(team, "members", [])
    member_strs = [
        f"{_esc(_a(m, 'role'))}：{_esc(_a(m, 'count', 0))}名" for m in members if _a(m, "role")
    ]
    member_text = f"（{'、'.join(member_strs)}）" if member_strs else ""
    return f"{total_text}{member_text}"


def _build_project_html(project) -> str:
    """プロジェクト1件分のHTMLを組み立てる。"""
    # 左列の見出し（3行構成: 期間/プロジェクト名、役割/体制、工程）。
    # 旧実装はテーブル上に独立ヘッダーを置きつつ左列見出しを「業務内容」としていたが、
    # 同じ情報が上下に重複していたため、構造化情報を左列見出しセルへ集約する。
    name = _a(project, "name")
    periods = _a(project, "periods", [])
    role = _a(project, "role")
    phases = _a(project, "phases", [])

    # 1行目: 期間 ／ プロジェクト名
    line1_parts: list[str] = []
    period_str = _format_periods(periods)
    if period_str:
        line1_parts.append(_esc(period_str))
    if name:
        line1_parts.append(_esc(name))
    line1 = "　／　".join(line1_parts) if line1_parts else ""

    # 2行目: 役割（体制の人数情報を「、体制：…」として役割の右側に併記する）
    team_text = _format_team(project)
    role_part = f"役割：{_esc(role)}" if role else ""
    team_part = f"体制：{team_text}" if team_text else ""
    line2 = "、".join(p for p in [role_part, team_part] if p)

    # 3行目: 工程
    line3 = ""
    if phases:
        joined = "／".join(_esc(p) for p in phases)
        line3 = f"工程：{joined}"

    # 左列の見出しセルの内容。構造化情報が1つも無い疎データのプロジェクトでは、
    # 見出しが空の灰色ボックスにならないよう従来通り「業務内容」の文字を出す。
    info_lines = [ln for ln in [line1, line2, line3] if ln]
    info_header = "<br/>".join(info_lines) if info_lines else "業務内容"

    # 左カラム本文: 業務内容（自由記述）
    left_parts: list[str] = []
    description = _a(project, "description")
    if description:
        left_parts.append(_md(description))
    left_content = "".join(left_parts) if left_parts else "-"

    # 右カラム: スキルセット（技術スタックのカテゴリ別表示）
    stacks = _a(project, "technology_stacks", [])
    grouped = group_stacks_by_category(stacks)
    right_parts: list[str] = []
    for cat, names in grouped.items():
        label = CATEGORY_LABELS.get(cat, cat)
        right_parts.append(
            f"<strong>【{_esc(label)}】</strong><br/>" f"{_esc(', '.join(names))}",
        )
    right_content = "<br/>".join(right_parts) if right_parts else "-"

    # 体制は表のカラムではなく役割行に併記する（line2 で処理済み）。
    # 左列見出しに構造化情報（info_header）を入れ、独立ヘッダーは廃止した。
    # 見出し行は thead ではなく tbody の先頭行に置く。thead だと WeasyPrint が
    # ページ跨ぎ時に各ページ先頭で見出しを繰り返してしまうため、tbody 内の通常行に
    # することで見出しは 1 回だけ表示し、長い詳細はページ境界で見切れる挙動にする。
    return (
        '<div class="project">'
        '<table class="project-table">'
        f'<tbody><tr><th class="proj-info">{info_header}</th>'
        f"<th>スキルセット</th></tr>"
        f'<tr><td class="desc">{left_content}</td>'
        f'<td class="env">{right_content}</td></tr></tbody>'
        f"</table></div>"
    )


def _build_vacation_html(client) -> str:
    """休暇エントリ1件分のHTMLを組み立てる（期間 + 詳細）。"""
    start = _a(client, "vacation_start_date")
    if start:
        period = _format_period(
            start,
            _a(client, "vacation_end_date", ""),
            _a(client, "vacation_is_current", False),
        )
        header = f"休暇　{_esc(period)}"
    else:
        header = "休暇"
    description = _a(client, "vacation_description")
    body = _md(description) if description else "-"
    return (
        '<div class="vacation">'
        f'<div class="vacation-header">{header}</div>'
        f'<div class="vacation-body">{body}</div>'
        f"</div>"
    )


def _build_header_html(resume: dict) -> list[str]:
    """表題・氏名・連絡先・記載日を組み立てる。"""
    parts = [
        "<h1>職 務 経 歴 書</h1>",
        f'<div class="meta">氏名　{_esc(resume.get("full_name") or "")}</div>',
    ]
    # 連絡先（メールは必須・GitHub URL は任意。値があるときだけ行を出す）
    email = resume.get("email") or ""
    if email:
        parts.append(f'<div class="meta">email　{_esc(email)}</div>')
    github_url = resume.get("github_url") or ""
    if github_url:
        # github URL はハイパーリンク表示（青・下線）にする。href は schema で
        # https://github.com/ 始まりに検証済みのため安全。
        esc_url = _esc(github_url)
        parts.append(
            '<div class="meta">github　'
            f'<a class="meta-link" href="{esc_url}">{esc_url}</a></div>',
        )
    today = datetime.now(JST)
    parts.append(f'<div class="meta">記載日　{today.year}年{today.month}月{today.day}日</div>')
    return parts


def _build_text_section_html(title: str, text: str) -> list[str]:
    """見出しと、Markdown で書かれた本文からなる節（職務要約・自己PR）を組み立てる。"""
    return [f"<h2>■{title}</h2>", f'<div class="body-text">{_md(text)}</div>']


def _build_company_info(experience) -> str:
    """事業内容・資本金・従業員数を 1 行にまとめる。値の無い項目は、事業内容を除いて出さない。"""
    info = [f"事業内容：{_esc(_a(experience, 'business_description'))}"]
    capital = _a(experience, "capital")
    if capital:
        info.append(f"資本金：{_esc(capital)}{_esc(_a(experience, 'capital_unit', '千万円'))}")
    employee_count = _a(experience, "employee_count")
    if employee_count:
        info.append(f"従業員数：{_esc(employee_count)}名")
    return "　".join(info)


def _build_client_html(client) -> list[str]:
    """取引先1件分（休暇、または案件名とプロジェクト）を組み立てる。"""
    if _a(client, "is_vacation", False):
        return [_build_vacation_html(client)]
    parts: list[str] = []
    name = _a(client, "name")
    if name:
        parts.append(f'<div class="client-name">案件名：{_esc(name)}</div>')
    parts.extend(_build_project_html(project) for project in _a(client, "projects", []))
    return parts


def _build_experience_html(experience) -> list[str]:
    """職歴1件分を組み立てる。"""
    period = _format_period(
        _a(experience, "start_date"),
        _a(experience, "end_date", ""),
        _a(experience, "is_current", False),
    )
    parts = [
        '<div class="company">',
        f'<div class="company-header">{_esc(period)}　{_esc(_a(experience, "company"))}</div>',
        f'<div class="company-info">{_build_company_info(experience)}</div>',
        '<div class="company-body">',
    ]
    if _a(experience, "is_it_company", True):
        for client in _a(experience, "clients", []):
            parts.extend(_build_client_html(client))
    else:
        # 非IT企業: 取引先/プロジェクトの代わりに詳細を表示
        detail = _a(experience, "description")
        parts.append(f'<div class="company-detail">{_md(detail)}</div>' if detail else "<p>-</p>")
    parts.append("</div></div>")
    return parts


def _build_qualification_html(qualification) -> str:
    """資格1件分の行を組み立てる。取得年月（YYYY-MM）は「YYYY年M月取得」と表示する。"""
    year, _, month = _a(qualification, "acquired_date").partition("-")
    acquired = f"{year}年{month.lstrip('0')}月取得"
    return f"<tr><td>{_esc(_a(qualification, 'name'))}</td><td>{_esc(acquired)}</td></tr>"


def _build_html(resume: dict) -> str:
    """職務経歴書データからHTML文字列を組み立てる。"""
    parts = _build_header_html(resume)
    parts.extend(_build_text_section_html("職務要約", resume.get("career_summary", "")))

    parts.append("<h2>■職務経歴</h2>")
    experiences = resume.get("experiences", [])
    if not experiences:
        parts.append("<p>-</p>")
    for experience in experiences:
        parts.extend(_build_experience_html(experience))

    parts.append("<h2>■資格</h2>")
    qualifications = resume.get("qualifications", [])
    if qualifications:
        parts.append('<table class="qual-table">')
        parts.extend(_build_qualification_html(q) for q in qualifications)
        parts.append("</table>")
    else:
        parts.append("<p>-</p>")

    parts.extend(_build_text_section_html("自己PR", resume.get("self_pr", "")))
    return "\n".join(parts)


def _load_css() -> str:
    """resume.css を読み込み、{{ font_path }} を実フォントの URI に置換する（PDF 生成用）。"""
    css_text = _CSS_PATH.read_text(encoding="utf-8")
    return css_text.replace("{{ font_path }}", _FONT_PATH.as_uri())


def build_resume_pdf(resume: dict) -> bytes:
    """職務経歴書データからPDFバイト列を生成する"""
    html_body = _build_html(resume)

    # CSSテンプレートを読み込み、フォントパスを埋め込む
    css_text = _load_css()

    full_html = (
        "<!DOCTYPE html>"
        '<html lang="ja"><head>'
        '<meta charset="utf-8">'
        f"<style>{css_text}</style>"
        f"</head><body>{html_body}</body></html>"
    )

    # target 未指定の write_pdf は bytes を返す（None は出力先を渡したときのみ）。
    html = weasyprint.HTML(string=full_html, url_fetcher=_BundledFontFetcher())
    pdf_bytes = html.write_pdf()
    if pdf_bytes is None:
        raise RuntimeError("PDF の生成に失敗しました")
    return pdf_bytes
