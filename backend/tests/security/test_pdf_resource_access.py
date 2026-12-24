"""職務経歴書 PDF の生成を踏み台にした、サーバー内ファイルの読み出しと SSRF の検証。

自由記述欄は Markdown として HTML に変換され、WeasyPrint がサーバー上で描画する。
WeasyPrint は既定で ``file://`` や ``http://`` を取得するため、次の 2 段で防ぐ。

1. 生 HTML を文字として扱い、``<a rel="attachment">`` 等の要素を作らせない
2. 同梱フォント以外の取得を拒否する（Markdown の画像記法など、1 を通る経路も止める）
"""

from __future__ import annotations

import io
import re
import threading
from collections.abc import Iterator
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from typing import cast

import pytest
from app.services.pdf.generators.resume_generator import (
    _FONT_PATH,
    _build_html,
    _BundledFontFetcher,
    build_resume_pdf,
)
from fastapi.testclient import TestClient
from PIL import Image
from pypdf import PdfReader
from pypdf.generic import DictionaryObject

from conftest import auth_header

from ._helpers import RESUME_PAYLOAD

#: 読み出されてはいけないファイルの中身として使う目印。
MARKER = b"DEVFORGE_PDF_PROBE_MARKER"


def _embedded_files(pdf_bytes: bytes) -> list[bytes]:
    """PDF に埋め込まれたファイル（文書の添付とページ上の添付注釈）の中身をすべて返す。"""
    reader = PdfReader(io.BytesIO(pdf_bytes))
    contents = [data for files in reader.attachments.values() for data in files]
    for page in reader.pages:
        for ref in page.get("/Annots") or []:
            annotation = ref.get_object()
            if annotation.get("/Subtype") == "/FileAttachment":
                contents.append(annotation["/FS"]["/EF"]["/F"].get_object().get_data())
    return contents


@pytest.fixture()
def internal_server() -> Iterator[tuple[str, list[str]]]:
    """内部サービス役の HTTP サーバー。URL と、届いたリクエストのパス一覧を返す。"""
    hits: list[str] = []

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            hits.append(self.path)
            self.send_response(200)
            self.end_headers()

        def log_message(self, format: str, *args: object) -> None:
            """テスト出力を汚さないよう、アクセスログを出さない。"""

    server = HTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{server.server_port}", hits
    finally:
        server.shutdown()
        server.server_close()
        thread.join()


class TestLocalFileDisclosure:
    """利用者の入力から、サーバー上のファイルを PDF に載せられない。"""

    @pytest.mark.parametrize(
        "template",
        [
            '<a rel="attachment" href="{uri}">x</a>',
            '<link rel="attachment" href="{uri}">',
        ],
    )
    def test_attachment_tag_does_not_embed_file(
        self, client: TestClient, tmp_path: Path, template: str
    ) -> None:
        marker = tmp_path / "marker.txt"
        marker.write_bytes(MARKER)
        headers = auth_header(client, "pdf-lfi")
        payload = {**RESUME_PAYLOAD, "career_summary": template.format(uri=marker.as_uri())}
        created = client.post("/api/resumes", json=payload, headers=headers)
        assert created.status_code == 201, created.text

        resp = client.get(f"/api/resumes/{created.json()['id']}/pdf", headers=headers)

        assert resp.status_code == 200
        assert resp.content.startswith(b"%PDF")
        assert _embedded_files(resp.content) == []

    def test_markdown_image_does_not_embed_local_image(self, tmp_path: Path) -> None:
        """Markdown の画像記法は生 HTML を使わずに取得を起こせるため、取得側で止める。"""
        image = tmp_path / "marker.png"
        Image.new("RGB", (8, 8), "red").save(image)

        pdf_bytes = build_resume_pdf({**RESUME_PAYLOAD, "self_pr": f"![x]({image.as_uri()})"})

        pages = PdfReader(io.BytesIO(pdf_bytes)).pages
        assert [img.name for page in pages for img in page.images] == []


class TestServerSideRequestForgery:
    """利用者の入力から、サーバーに HTTP リクエストを送らせられない。"""

    def test_markdown_image_does_not_reach_internal_http(
        self, internal_server: tuple[str, list[str]]
    ) -> None:
        base_url, hits = internal_server

        build_resume_pdf({**RESUME_PAYLOAD, "career_summary": f"![x]({base_url}/ssrf)"})

        assert hits == []


class TestBundledFontFetcher:
    """取得の制限を単体で固定する（HTML の無害化が破られても、ここで止まる）。"""

    @pytest.mark.parametrize(
        "url",
        [
            "file:///etc/hostname",
            f"{_FONT_PATH.parent.as_uri()}/../main.py",
            f"{_FONT_PATH.as_uri()}/../../main.py",
            "http://127.0.0.1/",
            "https://example.com/x.png",
            "ftp://127.0.0.1/x",
            "data:text/plain,x",
        ],
    )
    def test_rejects_everything_but_bundled_font(self, url: str) -> None:
        with pytest.raises(ValueError, match="許可していない"):
            _BundledFontFetcher().fetch(url)

    def test_bundled_font_is_embedded_in_pdf(self) -> None:
        """制限が強すぎてフォントまで拒否すると、日本語が別の書体や豆腐になる。"""
        pdf_bytes = build_resume_pdf(RESUME_PAYLOAD)

        pages = PdfReader(io.BytesIO(pdf_bytes)).pages
        resources = [cast(DictionaryObject, page["/Resources"]) for page in pages]
        fonts = {
            font.get_object()["/BaseFont"]
            for resource in resources
            for font in cast(DictionaryObject, resource["/Font"]).values()
        }
        assert fonts
        assert all("Noto-Sans-JP" in name or "NotoSansJP" in name for name in fonts), fonts


class TestRawHtmlIsInert:
    """利用者の入力に含まれる HTML タグは、要素にならず文字として出力される。"""

    def test_every_markdown_field_escapes_raw_html(self) -> None:
        # 行頭のタグ（ブロック）と文中のタグ（インライン）は、Markdown 側の処理経路が異なる。
        evil = '<style>@import "http://127.0.0.1/";</style>\n\n文中の <img src="x"> タグ'
        payload = {
            **RESUME_PAYLOAD,
            "career_summary": evil,
            "self_pr": evil,
            "experiences": [
                {"company": "A", "is_it_company": False, "description": evil},
                {
                    "company": "B",
                    "clients": [
                        {"name": "休暇", "is_vacation": True, "vacation_description": evil},
                        {"name": "C", "projects": [{"name": "P", "description": evil}]},
                    ],
                },
            ],
        }

        html = _build_html(payload)

        assert "<style" not in html
        assert "<img" not in html
        assert html.count("&lt;style&gt;") == 5
        assert html.count("&lt;img src=") == 5

    def test_date_fields_escape_raw_html(self) -> None:
        """日付は DB の変換で形式が保証されるが、生成側でも HTML として解釈させない。"""
        payload = {
            **RESUME_PAYLOAD,
            "experiences": [
                {
                    "company": "A",
                    "clients": [
                        {
                            "name": "C",
                            "projects": [
                                {
                                    "name": "P",
                                    "periods": [{"start_date": "<img>", "end_date": "<img>-1"}],
                                }
                            ],
                        }
                    ],
                }
            ],
            "qualifications": [
                {"name": "Q1", "acquired_date": "<img>-04"},
                {"name": "Q2", "acquired_date": "2020-<img>"},
            ],
        }

        html = _build_html(payload)

        assert "<img" not in html
        # 日付ごと消えても上の確認は通るため、エスケープした値が出力に残ることも確かめる。
        assert "&lt;img&gt;〜&lt;img&gt; 年 1 月" in html
        assert "&lt;img&gt;年4月取得" in html
        assert "2020年&lt;img&gt;月取得" in html

    def test_markdown_syntax_and_line_break_still_render(self) -> None:
        """無害化の副作用で、通常の Markdown と表のセル内改行 ``<br>`` を壊さない。"""
        text = (
            "**太字** と `a < b`\n\n- 項目\n\n> 引用\n\n"
            "| 列 |\n|---|\n| 1<br>2<br/>3<BR>4 |\n\n[リンク](https://example.com)"
        )

        html = _build_html({**RESUME_PAYLOAD, "career_summary": text})

        assert "<strong>太字</strong>" in html
        assert "<code>a &lt; b</code>" in html
        assert "<li>項目</li>" in html
        assert "<blockquote>" in html
        # <br> の表記と直後の空白は描画に影響しないため、差を許容する。
        assert re.search(r"<td>1<br ?/?>\s*2<br ?/?>\s*3<br ?/?>\s*4</td>", html, re.IGNORECASE)
        assert '<a href="https://example.com">リンク</a>' in html
