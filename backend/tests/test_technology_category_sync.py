"""技術カテゴリの定義が backend と web で一致することを検証するテスト。

表示名は PDF / Markdown（backend）と画面（web）が別々に持つ。片方だけ変えると、
同じ項目が画面と PDF で違う名前になるため、ずれを CI で検知する。
"""

import re
from typing import get_args

from app.db.seed import seed_master_data
from app.repositories import MTechnologyStackRepository
from app.schemas.shared import TechnologyStackCategory
from app.services.shared.resume_format import CATEGORY_LABELS

from web_source import read_web_source

# `careerTechnologyStackCategoryLabels: ... = { ... };` のブロックと、その中の `key: "表示名"`
_LABELS_BLOCK = re.compile(r"careerTechnologyStackCategoryLabels[^=]*=\s*\{(.*?)\};", re.DOTALL)
_LABEL = re.compile(r'(\w+):\s*"([^"]+)"')


def test_category_labels_match_web() -> None:
    """カテゴリの表示名が、PDF / Markdown と画面で一致すること。"""
    block = _LABELS_BLOCK.search(read_web_source("src/constants.ts"))
    assert block is not None, "web/src/constants.ts に表示名の定義が見つからない"
    assert dict(_LABEL.findall(block.group(1))) == CATEGORY_LABELS


def test_every_category_has_label() -> None:
    """API が受け付けるカテゴリすべてに表示名があること。"""
    assert set(get_args(TechnologyStackCategory)) == set(CATEGORY_LABELS)


def test_seed_uses_known_categories(db_session) -> None:
    """初期データは API の検証を通らないため、想定外のカテゴリが混ざっていないこと。"""
    seed_master_data(db_session)
    seeded = {item.category for item in MTechnologyStackRepository(db_session).list_all()}
    assert seeded <= set(get_args(TechnologyStackCategory))
