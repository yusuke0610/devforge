"""AnthropicClient / OllamaClient の単体テスト（ADR-0023 で Haiku + Ollama 構成に縮退）。

SDK は AsyncMock でモックし、実 API は呼ばない。検証項目:
- API キー未設定で LLMError
- スキーマが各プロバイダの構造化出力パラメータに渡る
- 実トークン使用量が LLMResult に乗る
- プロバイダ例外が LLMError にラップされる
- 空応答・想定外応答が LLMError に倒れる
- output_schema.to_portable_schema が maxLength / maxItems を除去する

本リポジトリは pytest-asyncio を使わないため、コルーチンは asyncio.run で駆動する。
"""

import asyncio
import json
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import httpx
import pytest
from app.services.agent.llm.base import LLMError
from app.services.agent.output_schema import to_portable_schema
from app.services.agent.resume_import.output_schema import build_import_output_schema

# ---- to_portable_schema ----


def test_to_portable_schema_strips_constraints() -> None:
    """maxLength / maxItems が再帰的に除去され、構造（型・必須キー）は保たれる（実強制はパース側）。"""
    schema = build_import_output_schema()
    portable = to_portable_schema(schema)
    serialized = json.dumps(portable)
    assert "maxLength" not in serialized
    assert "maxItems" not in serialized
    assert portable["required"] == schema["required"]
    assert portable["properties"]["experiences"]["type"] == "array"
    # 既定では additionalProperties を残す（drop_additional_properties=False）
    assert portable["additionalProperties"] is False


def test_to_portable_schema_drops_additional_properties_when_requested() -> None:
    """drop_additional_properties=True のときは additionalProperties も除去する。"""
    portable = to_portable_schema(build_import_output_schema(), drop_additional_properties=True)
    assert "additionalProperties" not in json.dumps(portable)


def test_to_portable_schema_does_not_mutate_input() -> None:
    """元スキーマを破壊しない（Anthropic 経路は元スキーマをそのまま使うため）。"""
    schema = build_import_output_schema()
    before = json.dumps(schema, sort_keys=True)
    to_portable_schema(schema, drop_additional_properties=True)
    assert json.dumps(schema, sort_keys=True) == before


# ---- base ヘルパ（LLMError 契約の SSoT） ----


def test_require_api_key_passes_through_and_raises() -> None:
    """非空はそのまま返し、空は label 付きで LLMError。"""
    from app.services.agent.llm.base import require_api_key

    assert require_api_key("k", "ANTHROPIC_API_KEY") == "k"
    with pytest.raises(LLMError, match="OPENAI_API_KEY が設定されていません"):
        require_api_key("", "OPENAI_API_KEY")


def test_wrap_api_error_formats_message_with_type_name() -> None:
    """provider 名と例外型名を含む LLMError を返す（raise はしない / 値を含めない）。"""
    from app.services.agent.llm.base import wrap_api_error

    err = wrap_api_error("Google", ValueError("secret-token"))
    assert isinstance(err, LLMError)
    assert str(err) == "Google API error: ValueError"
    assert "secret-token" not in str(err)


def test_require_text_passes_through_and_raises() -> None:
    """非空はそのまま返し、空 / None は LLMError（空応答ガード）。"""
    from app.services.agent.llm.base import require_text

    assert require_text("OpenAI", "hi") == "hi"
    with pytest.raises(LLMError, match="空の応答"):
        require_text("OpenAI", None)
    with pytest.raises(LLMError, match="空の応答"):
        require_text("Google", "")


# ---- AnthropicClient ----


def _patch_anthropic(monkeypatch, *, response=None, error=None) -> MagicMock:
    """anthropic.AsyncAnthropicVertex をモックし、messages.create を差し替える。"""
    from app.services.agent.llm import anthropic_client

    # Vertex 化（ADR-0015）後はキーではなく GCP プロジェクト + ロケーションで初期化する
    monkeypatch.setattr(
        anthropic_client.settings, "get_gcp_project_id", lambda: "test-project"
    )
    monkeypatch.setattr(
        anthropic_client.settings,
        "get_vertex_anthropic_location",
        lambda: "asia-southeast1",
    )
    create = AsyncMock(side_effect=error) if error else AsyncMock(return_value=response)
    fake_client = MagicMock()
    fake_client.messages.create = create
    monkeypatch.setattr(
        anthropic_client, "AsyncAnthropicVertex", lambda **kwargs: fake_client
    )
    return create


def test_anthropic_client_returns_text_and_usage(monkeypatch) -> None:
    """tool_use ブロックの input を JSON 文字列化し、実トークン使用量を返す。"""
    from app.services.agent.llm.anthropic_client import AnthropicClient

    block = SimpleNamespace(
        type="tool_use", input={"message": "ok", "operations": [], "suggestions": []}
    )
    response = SimpleNamespace(
        content=[block],
        stop_reason="tool_use",
        usage=SimpleNamespace(input_tokens=110, output_tokens=22),
    )
    _patch_anthropic(monkeypatch, response=response)
    client = AnthropicClient()
    result = asyncio.run(
        client.generate("sys", [{"role": "user", "content": "hi"}],
                        build_import_output_schema(), "claude-haiku-4-5")
    )
    assert result.input_tokens == 110
    assert result.output_tokens == 22
    # text は tool input の再シリアライズ JSON（履歴契約を維持）
    assert json.loads(result.text) == block.input


def test_anthropic_client_missing_project_raises(monkeypatch) -> None:
    """GCP_PROJECT_ID 未設定は LLMError（Vertex 認証の前提が無い / ADR-0015）。"""
    from app.services.agent.llm import anthropic_client
    from app.services.agent.llm.anthropic_client import AnthropicClient

    monkeypatch.setattr(
        anthropic_client.settings, "get_gcp_project_id", lambda: ""
    )
    with pytest.raises(LLMError, match="GCP_PROJECT_ID"):
        AnthropicClient()


def test_anthropic_client_wraps_api_error(monkeypatch) -> None:
    """プロバイダ例外（タイムアウト等）は LLMError にラップされる。"""
    import anthropic
    from app.services.agent.llm.anthropic_client import AnthropicClient

    err = anthropic.APITimeoutError(request=httpx.Request("POST", "http://test"))
    _patch_anthropic(monkeypatch, error=err)
    client = AnthropicClient()
    with pytest.raises(LLMError, match="Anthropic API error"):
        asyncio.run(
            client.generate("s", [{"role": "user", "content": "x"}],
                            build_import_output_schema(), "claude-haiku-4-5")
        )


def test_anthropic_client_no_tool_use_block_raises(monkeypatch) -> None:
    """tool_use ブロックが無い応答は LLMError（回帰しやすい分岐）。"""
    from app.services.agent.llm.anthropic_client import AnthropicClient

    response = SimpleNamespace(
        content=[SimpleNamespace(type="text")],
        stop_reason="end_turn",
        usage=SimpleNamespace(input_tokens=10, output_tokens=0),
    )
    _patch_anthropic(monkeypatch, response=response)
    client = AnthropicClient()
    with pytest.raises(LLMError, match="tool_use"):
        asyncio.run(
            client.generate("s", [{"role": "user", "content": "x"}],
                            build_import_output_schema(), "claude-haiku-4-5")
        )


@pytest.mark.parametrize("stop_reason", ["max_tokens", "model_context_window_exceeded"])
def test_anthropic_client_truncated_output_raises(monkeypatch, stop_reason: str) -> None:
    """出力上限で途切れた応答は、読めた分があっても専用エラーにする。

    途切れた tool input は後半のフィールドが欠けた dict になり、そのまま返すと
    「職歴の無い経歴書」として正常に扱われてしまうため。
    """
    from app.services.agent.llm.anthropic_client import AnthropicClient
    from app.services.agent.llm.base import LLMOutputTruncatedError

    response = SimpleNamespace(
        content=[SimpleNamespace(type="tool_use", input={"full_name": "山田 太郎"})],
        stop_reason=stop_reason,
        usage=SimpleNamespace(input_tokens=110, output_tokens=16000),
    )
    _patch_anthropic(monkeypatch, response=response)
    client = AnthropicClient()
    with pytest.raises(LLMOutputTruncatedError):
        asyncio.run(
            client.generate("s", [{"role": "user", "content": "x"}],
                            build_import_output_schema(), "claude-haiku-4-5")
        )


def test_anthropic_client_bounds_total_wait(monkeypatch) -> None:
    """SDK 内部の再試行も含めた待ち時間に上限があり、超えたら LLMError になる。"""
    from app.services.agent.llm import anthropic_client
    from app.services.agent.llm.anthropic_client import AnthropicClient

    async def never_returns(**kwargs):
        await asyncio.Event().wait()

    create = _patch_anthropic(monkeypatch)
    create.side_effect = never_returns
    monkeypatch.setattr(anthropic_client, "_TIMEOUT_SECONDS", 0.01)
    client = AnthropicClient()

    async def run() -> None:
        # 上限が効かない場合にテストが止まらないよう、外側にも制限を置く
        async with asyncio.timeout(1):
            await client.generate("s", [{"role": "user", "content": "x"}],
                                  build_import_output_schema(), "claude-haiku-4-5")

    with pytest.raises(LLMError, match="Anthropic API error"):
        asyncio.run(run())


# ---- OllamaClient ----


class _FakeResponse:
    """httpx.Response の最小スタブ（raise_for_status / json のみ）。"""

    def __init__(self, json_data=None, *, status_error=None) -> None:
        self._json = json_data
        self._status_error = status_error

    def raise_for_status(self) -> None:
        if self._status_error is not None:
            raise self._status_error

    def json(self):
        if isinstance(self._json, Exception):
            raise self._json
        return self._json


class _FakeAsyncClient:
    """httpx.AsyncClient の async context manager スタブ。"""

    def __init__(self, *, response=None, post_error=None) -> None:
        self._response = response
        self._post_error = post_error

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args) -> bool:
        return False

    async def post(self, url, json=None):
        if self._post_error is not None:
            raise self._post_error
        return self._response


def _patch_ollama(monkeypatch, *, response=None, post_error=None) -> None:
    """settings と httpx.AsyncClient をモックする。"""
    from app.services.agent.llm import ollama_client

    monkeypatch.setattr(ollama_client.settings, "get_ollama_base_url", lambda: "http://x")
    monkeypatch.setattr(ollama_client.settings, "get_ollama_model", lambda: "llama3.2")
    monkeypatch.setattr(
        ollama_client.settings, "get_ollama_timeout_seconds", lambda: 1.0
    )
    monkeypatch.setattr(
        ollama_client.httpx,
        "AsyncClient",
        lambda **kwargs: _FakeAsyncClient(response=response, post_error=post_error),
    )


def test_ollama_client_returns_text_with_zero_usage(monkeypatch) -> None:
    """message.content を返し、トークン使用量は 0（ローカルは無料 / ADR-0012）。"""
    from app.services.agent.llm.ollama_client import OllamaClient

    fake = _FakeResponse({"message": {"content": '{"message":"ok"}'}})
    _patch_ollama(monkeypatch, response=fake)
    result = asyncio.run(
        OllamaClient().generate("sys", [{"role": "user", "content": "hi"}],
                                build_import_output_schema(), "ignored")
    )
    assert result.text == '{"message":"ok"}'
    assert result.input_tokens == 0
    assert result.output_tokens == 0


def test_ollama_client_sends_portable_schema(monkeypatch) -> None:
    """format には移植スキーマを渡す（llama.cpp の文法変換が maxLength / maxItems で
    失敗するため、これらは除去される）。"""
    import json as _json

    from app.services.agent.llm import ollama_client
    from app.services.agent.llm.ollama_client import OllamaClient

    captured: dict = {}

    class _CapturingClient:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args) -> bool:
            return False

        async def post(self, url, json=None):
            captured["payload"] = json
            return _FakeResponse({"message": {"content": '{"message":"ok"}'}})

    monkeypatch.setattr(ollama_client.settings, "get_ollama_base_url", lambda: "http://x")
    monkeypatch.setattr(ollama_client.settings, "get_ollama_model", lambda: "llama3.2")
    monkeypatch.setattr(ollama_client.settings, "get_ollama_timeout_seconds", lambda: 1.0)
    monkeypatch.setattr(
        ollama_client.httpx, "AsyncClient", lambda **kwargs: _CapturingClient()
    )

    asyncio.run(
        OllamaClient().generate(
            "sys", [{"role": "user", "content": "hi"}],
            build_import_output_schema(), "ignored"
        )
    )

    fmt = captured["payload"]["format"]
    serialized = _json.dumps(fmt)
    # 数値制約は文法変換を壊すため format に残ってはいけない
    assert "maxLength" not in serialized
    assert "maxItems" not in serialized
    # 構造（配列フィールド）は保たれる
    assert fmt["properties"]["experiences"]["type"] == "array"


def test_ollama_client_http_error_wrapped(monkeypatch) -> None:
    """httpx.HTTPError は LLMError にラップされる。"""
    from app.services.agent.llm.ollama_client import OllamaClient

    _patch_ollama(monkeypatch, post_error=httpx.HTTPError("boom"))
    with pytest.raises(LLMError, match="Ollama API error"):
        asyncio.run(
            OllamaClient().generate("s", [{"role": "user", "content": "x"}],
                                    build_import_output_schema(), "ignored")
        )


def test_ollama_client_non_dict_response_raises(monkeypatch) -> None:
    """dict 以外の応答（配列等）は LLMError（502 へ倒す）。"""
    from app.services.agent.llm.ollama_client import OllamaClient

    fake = _FakeResponse(["unexpected"])
    _patch_ollama(monkeypatch, response=fake)
    with pytest.raises(LLMError, match="想定外の形式"):
        asyncio.run(
            OllamaClient().generate("s", [{"role": "user", "content": "x"}],
                                    build_import_output_schema(), "ignored")
        )


def test_ollama_client_non_dict_message_raises(monkeypatch) -> None:
    """message が dict でない応答（エラー時の文字列等）は LLMError（502 へ倒す）。"""
    from app.services.agent.llm.ollama_client import OllamaClient

    fake = _FakeResponse({"message": "boom"})
    _patch_ollama(monkeypatch, response=fake)
    with pytest.raises(LLMError, match="想定外の形式"):
        asyncio.run(
            OllamaClient().generate("s", [{"role": "user", "content": "x"}],
                                    build_import_output_schema(), "ignored")
        )


def test_ollama_client_empty_content_raises(monkeypatch) -> None:
    """message.content が空の応答は LLMError（空応答ガード）。"""
    from app.services.agent.llm.ollama_client import OllamaClient

    fake = _FakeResponse({"message": {"content": ""}})
    _patch_ollama(monkeypatch, response=fake)
    with pytest.raises(LLMError, match="空の応答"):
        asyncio.run(
            OllamaClient().generate("s", [{"role": "user", "content": "x"}],
                                    build_import_output_schema(), "ignored")
        )
