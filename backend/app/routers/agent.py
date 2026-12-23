"""DevForge Agent（LLM）エンドポイント（ADR-0010 の不変条件 / ADR-0027 で PDF 取り込みのみに縮小）。

外部 LLM API を呼ぶ高コスト endpoint のため rate limit を付与する。
LLM の結果はフロントの state にのみ適用され、DB は更新しない。
"""

import logging

from fastapi import APIRouter, Depends, File, Request, UploadFile
from sqlalchemy.orm import Session

from ..core.errors import ErrorCode, raise_app_error
from ..core.messages import get_error
from ..core.security.auth import get_current_user
from ..core.security.dependencies import limiter
from ..db import get_db
from ..models import User
from ..schemas.agent import ResumeImportResponse
from ..services.agent.llm.base import (
    AgentResponseParseError,
    LLMError,
    LLMOutputTruncatedError,
)
from ..services.agent.resume_import.import_service import run_resume_import
from ..services.agent.resume_import.text_extract import (
    PdfExtractionError,
    ScannedPdfError,
    extract_pdf_text,
)
from ._shared import enforce_agent_daily_limit

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/agent", tags=["agent"])


# 手持ち PDF 経歴書のアップロード上限（ADR-0024 / #527）。経歴書 PDF は通常数 MB 以内。
_MAX_PDF_UPLOAD_BYTES = 10 * 1024 * 1024


@router.post("/resume-import/pdf", response_model=ResumeImportResponse)
@limiter.limit("5/minute")
async def import_resume_pdf(
    request: Request,
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ResumeImportResponse:
    """手持ちの PDF 経歴書を構造化抽出し、フォーム注入用 payload を返す（ADR-0024）。

    テキスト埋め込み PDF のみ対応（スキャン PDF は 422 で案内）。抽出は Claude Haiku で
    行い、DB は更新しない（ADR-0010）。結果はフロントがフォーム state へ注入 → ユーザー
    確認 → 既存の保存 API を呼ぶ。abuse 防止は日次レート制限（#521 / ADR-0023）。
    """
    enforce_agent_daily_limit(db, user.id)

    data = await file.read()
    if len(data) > _MAX_PDF_UPLOAD_BYTES:
        raise_app_error(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message=get_error("agent.import_too_large"),
        )

    # テキスト抽出。非 PDF / 破損 / スキャン（テキスト非埋め込み）は明示的に 422 で倒す
    # （旧設計の空文字握りつぶしの再発防止 / ADR-0004→0008→0024）
    try:
        text = extract_pdf_text(data)
    except ScannedPdfError:
        raise_app_error(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message=get_error("agent.import_scanned_pdf"),
        )
    except PdfExtractionError:
        raise_app_error(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message=get_error("agent.import_invalid_pdf"),
        )

    # 構造化抽出（Claude Haiku 固定 / ADR-0023）。失敗契約は ADR-0010 の Agent エラー契約に従う
    try:
        result = await run_resume_import("haiku", text)
    except LLMOutputTruncatedError:
        # LLMError の派生のため先に判定する。再実行しても直らないので入力側の問題として伝える
        raise_app_error(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message=get_error("agent.import_output_truncated"),
        )
    except LLMError:
        raise_app_error(
            status_code=502,
            code=ErrorCode.AGENT_LLM_ERROR,
            message=get_error("agent.llm_failed"),
        )
    except AgentResponseParseError:
        raise_app_error(
            status_code=502,
            code=ErrorCode.AGENT_PARSE_ERROR,
            message=get_error("agent.parse_failed"),
        )
    return ResumeImportResponse.model_validate(result.payload)
