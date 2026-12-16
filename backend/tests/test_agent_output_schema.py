"""Agent（LLM）共通部品の単体テスト（ADR-0010 の制約責務分離 / ADR-0027 でチャット撤去後も存続）。

- ``SCOPE_FIELDS`` の文字数上限が保存契約（schemas/resume.py）と一致すること（drift 防止）
- ``build_tool_definition`` が tool use の定義形式を満たすこと
- ``llm/factory`` のプロバイダ分岐（未対応は fail fast / ローカル Ollama 上書き）
"""

import pytest
from annotated_types import MaxLen
from app.schemas.resume import Experience, Project, ResumeBase
from app.services.agent.llm.base import LLMError
from app.services.agent.output_schema import SCOPE_FIELDS, TOOL_NAME, build_tool_definition
from app.services.agent.resume_import.output_schema import build_import_output_schema


def _max_length(model: type, field: str) -> int:
    """model の field から MaxLen メタデータを取り出し、max_length 値を返す。"""
    for meta in model.model_fields[field].metadata:
        if isinstance(meta, MaxLen):
            return meta.max_length
    raise AssertionError(f"{model.__name__}.{field} に max_length が無い")


def test_scope_limits_match_resume_schema() -> None:
    """SCOPE_FIELDS の上限が保存契約（schemas/resume.py）の max_length と一致する（drift 防止）。"""
    assert SCOPE_FIELDS["career_summary"]["career_summary"] == _max_length(
        ResumeBase, "career_summary"
    )
    assert SCOPE_FIELDS["self_pr"]["self_pr"] == _max_length(ResumeBase, "self_pr")
    assert SCOPE_FIELDS["project"]["description"] == _max_length(Project, "description")
    assert SCOPE_FIELDS["project"]["role"] == _max_length(Project, "role")
    assert SCOPE_FIELDS["experience"]["business_description"] == _max_length(
        Experience, "business_description"
    )
    assert SCOPE_FIELDS["experience"]["description"] == _max_length(Experience, "description")


def test_build_tool_definition_wraps_schema() -> None:
    """tool 定義は name / description / input_schema を持ち、スキーマをそのまま包む。"""
    schema = build_import_output_schema()
    tool = build_tool_definition(schema)
    assert tool["name"] == TOOL_NAME
    assert tool["description"]
    assert tool["input_schema"] is schema


def test_factory_rejects_unknown_provider(monkeypatch) -> None:
    """未対応プロバイダ識別子は LLMError で fail fast。"""
    from app.services.agent.llm import factory

    monkeypatch.delenv("LLM_LOCAL_OLLAMA", raising=False)
    with pytest.raises(LLMError, match="未対応の LLM プロバイダ"):
        factory.get_llm_client("mistral")


def test_factory_local_ollama_override(monkeypatch) -> None:
    """LLM_LOCAL_OLLAMA 有効時は provider に関わらず OllamaClient を返す。"""
    from app.services.agent.llm import factory
    from app.services.agent.llm.ollama_client import OllamaClient

    monkeypatch.setenv("LLM_LOCAL_OLLAMA", "1")
    assert isinstance(factory.get_llm_client("anthropic"), OllamaClient)
    assert isinstance(factory.get_llm_client("google"), OllamaClient)
