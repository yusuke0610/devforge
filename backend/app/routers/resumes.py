import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy.orm import Session

from ..core.messages import get_error, get_success
from ..core.security.auth import get_current_user
from ..core.security.dependencies import limiter
from ..db import get_db
from ..models import Resume, User
from ..repositories import DocumentAlreadyExistsError, ResumeRepository
from ..schemas import (
    ResumeCreate,
    ResumeResponse,
    ResumeUpdate,
)
from ..services.markdown.generators.resume_generator import (
    build_resume_markdown,
)
from ..services.pdf.generators.resume_generator import (
    build_resume_pdf,
)
from ..services.shared.resume_order import sort_resume_payload
from .download_utils import markdown_response, pdf_response

router = APIRouter(prefix="/api/resumes", tags=["resumes"])


def _resume_to_payload(resume: Resume) -> dict:
    """Resume ORM から PDF/Markdown 生成用 payload を組み立てる。"""
    return {
        "full_name": resume.full_name,
        "email": resume.email,
        "github_url": resume.github_url,
        "career_summary": resume.career_summary,
        "self_pr": resume.self_pr,
        "experiences": resume.experiences,
        "qualifications": resume.qualifications,
    }


def _resume_not_found() -> HTTPException:
    return HTTPException(
        status_code=404,
        detail=get_error("document.not_found", document="職務経歴書"),
    )


def _get_resume_or_404(repository: ResumeRepository, resume_id: uuid.UUID) -> Resume:
    """指定 ID の Resume を取得し、未存在なら 404 を上げる。"""
    resume = repository.get_by_id(str(resume_id))
    if not resume:
        raise _resume_not_found()
    return resume


@router.post("", response_model=ResumeResponse, status_code=201)
def create_resume(
    payload: ResumeCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ResumeResponse:
    repository = ResumeRepository(db, current_user.id)
    try:
        return repository.create(sort_resume_payload(payload.model_dump()))
    except DocumentAlreadyExistsError as exc:
        raise HTTPException(
            status_code=409,
            detail=get_error("document.already_exists", document="職務経歴書"),
        ) from exc


@router.get("/latest", response_model=ResumeResponse)
def get_latest_resume(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ResumeResponse:
    repository = ResumeRepository(db, current_user.id)
    resume = repository.get_current()
    if not resume:
        raise _resume_not_found()
    return resume


@router.get("/{resume_id}", response_model=ResumeResponse)
def get_resume(
    resume_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ResumeResponse:
    repository = ResumeRepository(db, current_user.id)
    return _get_resume_or_404(repository, resume_id)


@router.put("/{resume_id}", response_model=ResumeResponse)
def update_resume(
    resume_id: uuid.UUID,
    payload: ResumeUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ResumeResponse:
    repository = ResumeRepository(db, current_user.id)
    resume = _get_resume_or_404(repository, resume_id)
    return repository.update(resume, sort_resume_payload(payload.model_dump()))


@router.delete("")
def delete_resume(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> dict:
    repository = ResumeRepository(db, current_user.id)
    if not repository.delete():
        raise _resume_not_found()
    return {"message": get_success("document.deleted", document="職務経歴書")}


@router.get("/{resume_id}/pdf")
@limiter.limit("10/minute")
def download_resume_pdf(
    request: Request,
    resume_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Response:
    repository = ResumeRepository(db, current_user.id)
    resume = _get_resume_or_404(repository, resume_id)
    pdf_bytes = build_resume_pdf(_resume_to_payload(resume))
    return pdf_response(pdf_bytes, f"career-resume-{resume.id}.pdf")


@router.get("/{resume_id}/markdown")
def download_resume_markdown(
    resume_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Response:
    repository = ResumeRepository(db, current_user.id)
    resume = _get_resume_or_404(repository, resume_id)
    md_text = build_resume_markdown(_resume_to_payload(resume))
    return markdown_response(md_text, f"career-resume-{resume.id}.md")
