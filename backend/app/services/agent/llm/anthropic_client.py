"""Anthropic API クライアント（本番用。モデルは model_catalog.py で解決）。

認証は Vertex AI Model Garden（Cloud Run の SA → ADC）経由で、API キーは使わない
（ADR-0015）。Messages API のロジック（tool use 強制 / usage 抽出）は Vertex
クライアントでも共通のため `generate()` は据え置く。
"""

import asyncio
import json
import logging
from typing import Any, cast

import anthropic
from anthropic import AsyncAnthropicVertex  # pyright: ignore[reportPrivateImportUsage]

from ....core import settings
from ..output_schema import TOOL_NAME, build_tool_definition
from .base import (
    LLMClient,
    LLMError,
    LLMOutputTruncatedError,
    LLMResult,
    require_gcp_project,
    wrap_api_error,
)

logger = logging.getLogger(__name__)

# 1 回の応答で生成できる上限。経歴書全体の JSON を書き出すため、職歴が複数社にわたる長文でも
# 収まる値にする。超えた場合は途中で切れるので LLMOutputTruncatedError にする
_MAX_TOKENS = 16000
# generate() 1 回の待ち時間の上限（SDK 内部の再試行を含む）。出力契約違反時の再生成で最大 2 回
# 呼ばれるため、2 回分でも Cloud Run のリクエスト上限（既定 300 秒）に収まる値にする
_TIMEOUT_SECONDS = 110.0
# 出力が最後まで書かれなかったことを示す stop_reason（出力上限 / コンテキスト長の上限）
_TRUNCATED_STOP_REASONS = frozenset({"max_tokens", "model_context_window_exceeded"})
# 経歴書の抽出は事実忠実性が最優先のため低温度に固定する
_TEMPERATURE = 0.2


class AnthropicClient(LLMClient):
    """Anthropic Messages API を呼び出すクライアント。"""

    def __init__(self) -> None:
        """GCP プロジェクトを検証し、Vertex AI 経由の非同期クライアントを初期化する。"""
        project = require_gcp_project(settings.get_gcp_project_id())
        self._client = AsyncAnthropicVertex(
            project_id=project,
            region=settings.get_vertex_anthropic_location(),
            timeout=_TIMEOUT_SECONDS,
        )

    async def generate(
        self,
        system_prompt: str,
        messages: list[dict[str, str]],
        output_schema: dict,
        model_id: str,
    ) -> LLMResult:
        """tool use 強制で Anthropic API を呼び出し、tool input と実使用量を返す。

        Raises:
            LLMOutputTruncatedError: 出力が上限で途切れた。
            LLMError: タイムアウト・接続失敗・API エラー・tool_use 応答なし。
        """
        try:
            async with asyncio.timeout(_TIMEOUT_SECONDS):
                response = await self._client.messages.create(
                    model=model_id,
                    max_tokens=_MAX_TOKENS,
                    temperature=_TEMPERATURE,
                    system=system_prompt,
                    # 履歴契約の dict 形は SDK の MessageParam と互換だが静的には別型のため境界で cast。
                    messages=cast(Any, messages),
                    # tool use 強制で出力構造をスキーマに従わせる（JSON mode は使わない）。
                    # maxLength は API では強制されないため、上限超過は呼び出し側で破棄する
                    tools=[cast(Any, build_tool_definition(output_schema))],
                    tool_choice={"type": "tool", "name": TOOL_NAME},
                )
        except (
            TimeoutError,
            anthropic.APITimeoutError,
            anthropic.APIConnectionError,
            anthropic.APIStatusError,
        ) as exc:
            raise wrap_api_error("Anthropic", exc) from exc

        # 途切れた tool input は後半のフィールドが欠けた dict になり、検証を通ってしまう。
        # 「職歴の無い経歴書」として返さないよう、中身を見る前に判定する
        if response.stop_reason in _TRUNCATED_STOP_REASONS:
            logger.warning(
                "Anthropic API の出力が上限で途切れた: stop_reason=%s input_tokens=%d output_tokens=%d",
                response.stop_reason,
                response.usage.input_tokens,
                response.usage.output_tokens,
            )
            raise LLMOutputTruncatedError("Anthropic API の出力が上限で途切れました")

        block = next(
            (b for b in response.content if b.type == "tool_use"), None
        )
        if block is None:
            raise LLMError("Anthropic API が tool_use 応答を返しませんでした")
        # 履歴契約（前回応答を JSON 文字列で持ち回す）を維持するため再シリアライズして返す。
        # usage は観測用に実測値をそのまま返す
        return LLMResult(
            text=json.dumps(block.input, ensure_ascii=False),
            input_tokens=response.usage.input_tokens,
            output_tokens=response.usage.output_tokens,
        )
