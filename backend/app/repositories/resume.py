from typing import Any

from sqlalchemy.orm import selectinload

from ..core.date_utils import parse_year_month
from ..models import (
    Resume,
    ResumeClient,
    ResumeExperience,
    ResumeProject,
    ResumeProjectPeriod,
    ResumeProjectPhase,
    ResumeProjectTeamMember,
    ResumeProjectTechnologyStack,
    ResumeQualification,
)
from .base import SingleUserDocumentRepository


class ResumeRepository(SingleUserDocumentRepository):
    """経歴書の保存と取得。明細は payload の並び順のまま保存する（並べ替えは service 層が行う）。"""

    _model = Resume
    _loader_options = (
        selectinload(Resume.experience_rows).selectinload(ResumeExperience.client_rows),
        selectinload(Resume.experience_rows)
        .selectinload(ResumeExperience.client_rows)
        .selectinload(ResumeClient.project_rows)
        .selectinload(ResumeProject.period_rows),
        selectinload(Resume.experience_rows)
        .selectinload(ResumeExperience.client_rows)
        .selectinload(ResumeClient.project_rows)
        .selectinload(ResumeProject.team_member_rows),
        selectinload(Resume.experience_rows)
        .selectinload(ResumeExperience.client_rows)
        .selectinload(ResumeClient.project_rows)
        .selectinload(ResumeProject.technology_stack_rows),
        selectinload(Resume.experience_rows)
        .selectinload(ResumeExperience.client_rows)
        .selectinload(ResumeClient.project_rows)
        .selectinload(ResumeProject.phase_rows),
        selectinload(Resume.qualification_rows),
    )

    def _apply_payload(self, entity: Resume, payload: dict[str, Any]) -> None:
        entity.full_name = payload["full_name"]
        entity.email = payload["email"]
        entity.github_url = payload.get("github_url", "")
        entity.career_summary = payload["career_summary"]
        entity.self_pr = payload["self_pr"]
        entity.experience_rows = [
            self._build_experience_row(index, experience)
            for index, experience in enumerate(payload.get("experiences", []))
        ]
        entity.qualification_rows = [
            ResumeQualification(
                sort_order=index,
                acquired_date_value=parse_year_month(item["acquired_date"]),
                name=item["name"],
            )
            for index, item in enumerate(payload.get("qualifications", []))
        ]

    def _build_experience_row(self, index: int, payload: dict[str, Any]) -> ResumeExperience:
        return ResumeExperience(
            sort_order=index,
            company=payload["company"],
            business_description=payload["business_description"],
            start_date_value=parse_year_month(payload["start_date"]),
            end_date_value=(
                parse_year_month(payload["end_date"]) if payload.get("end_date") else None
            ),
            is_current=payload.get("is_current", False),
            employee_count=payload.get("employee_count", ""),
            capital=payload.get("capital", ""),
            capital_unit=payload.get("capital_unit", "千万円"),
            is_it_company=payload.get("is_it_company", True),
            description=payload.get("description", ""),
            client_rows=[
                self._build_client_row(client_index, client)
                for client_index, client in enumerate(payload.get("clients", []))
            ],
        )

    def _build_client_row(self, index: int, payload: dict[str, Any]) -> ResumeClient:
        vacation_start = payload.get("vacation_start_date") or ""
        vacation_end = payload.get("vacation_end_date") or ""
        return ResumeClient(
            sort_order=index,
            name=payload.get("name", ""),
            has_client=payload.get("has_client", True),
            is_vacation=payload.get("is_vacation", False),
            vacation_start_date_value=parse_year_month(vacation_start) if vacation_start else None,
            vacation_end_date_value=parse_year_month(vacation_end) if vacation_end else None,
            vacation_is_current=payload.get("vacation_is_current", False),
            vacation_description=payload.get("vacation_description", ""),
            project_rows=[
                self._build_project_row(project_index, project)
                for project_index, project in enumerate(payload.get("projects", []))
            ],
        )

    def _build_project_row(self, index: int, payload: dict[str, Any]) -> ResumeProject:
        team = payload.get("team", {})
        periods = list(payload.get("periods", []))
        return ResumeProject(
            sort_order=index,
            name=payload.get("name", ""),
            role=payload.get("role", ""),
            description=payload.get("description", ""),
            team_total=team.get("total", ""),
            period_rows=[
                ResumeProjectPeriod(
                    sort_order=period_index,
                    start_date_value=parse_year_month(period["start_date"]),
                    end_date_value=(
                        parse_year_month(period["end_date"]) if period.get("end_date") else None
                    ),
                    is_current=period.get("is_current", False),
                )
                for period_index, period in enumerate(periods)
            ],
            team_member_rows=[
                ResumeProjectTeamMember(
                    sort_order=member_index,
                    role=member["role"],
                    count=member["count"],
                )
                for member_index, member in enumerate(team.get("members", []))
            ],
            technology_stack_rows=[
                ResumeProjectTechnologyStack(
                    sort_order=stack_index,
                    category=stack["category"],
                    name=stack["name"],
                )
                for stack_index, stack in enumerate(payload.get("technology_stacks", []))
            ],
            phase_rows=[
                ResumeProjectPhase(sort_order=phase_index, name=phase)
                for phase_index, phase in enumerate(payload.get("phases", []))
            ],
        )
