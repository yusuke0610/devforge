import type {
  Client,
  Experience,
  Project,
  ProjectPeriod,
  ProjectTeam,
  ResumeCreate,
  ResumeQualificationItem,
  TeamMember,
} from "./api/types";
import type {
  CareerClientForm,
  CareerExperienceForm,
  CareerFormState,
  CareerProjectForm,
  CareerProjectPeriodForm,
} from "./formTypes";
import {
  clientIncluded,
  experienceIncluded,
  hasAnyText,
  projectIncluded,
  validateCareerForm,
} from "./validation/careerValidation";

function buildTeam(team: CareerProjectForm["team"]): ProjectTeam {
  // 片方だけ入力した行は validateCareerForm がエラーにするので、ここで除くのは空の行だけ
  const members: TeamMember[] = team.members
    .filter((m) => hasAnyText([m.role, m.count]))
    .map((m) => ({ role: m.role.trim(), count: Number(m.count) }));
  return {
    total: team.total.trim(),
    members,
  };
}

function buildPeriod(p: CareerProjectPeriodForm): ProjectPeriod {
  return {
    start_date: p.start_date.trim(),
    end_date: p.is_current ? "" : p.end_date.trim(),
    is_current: p.is_current,
  };
}

function buildProject(proj: CareerProjectForm): Project {
  return {
    name: proj.name.trim(),
    periods: proj.periods.map(buildPeriod),
    role: proj.role.trim(),
    description: proj.description.trim(),
    team: buildTeam(proj.team),
    technology_stacks: proj.technology_stacks
      .map((stack) => ({
        category: stack.category,
        name: stack.name.trim(),
      }))
      .filter((stack) => Boolean(stack.name)),
    phases: proj.phases.filter((p) => Boolean(p)),
  };
}

function buildClient(client: CareerClientForm): Client {
  if (client.is_vacation) {
    return {
      name: "",
      has_client: client.has_client,
      projects: [],
      is_vacation: true,
      vacation_start_date: client.vacation_start_date.trim(),
      vacation_end_date: client.vacation_is_current ? "" : client.vacation_end_date.trim(),
      vacation_is_current: client.vacation_is_current,
      vacation_description: client.vacation_description.trim(),
    };
  }
  return {
    name: client.has_client ? client.name.trim() : "",
    has_client: client.has_client,
    projects: client.projects.filter(projectIncluded).map(buildProject),
    is_vacation: false,
    vacation_start_date: "",
    vacation_end_date: "",
    vacation_is_current: false,
    vacation_description: "",
  };
}

function buildExperience(exp: CareerExperienceForm): Experience {
  return {
    company: exp.company.trim(),
    business_description: exp.business_description.trim(),
    start_date: exp.start_date.trim(),
    end_date: exp.is_current ? "" : exp.end_date.trim(),
    is_current: exp.is_current,
    employee_count: exp.employee_count.trim(),
    capital: exp.capital.trim(),
    capital_unit: exp.capital_unit,
    is_it_company: exp.is_it_company,
    description: exp.is_it_company ? "" : exp.description.trim(),
    clients: exp.is_it_company ? exp.clients.filter(clientIncluded).map(buildClient) : [],
  };
}

export function buildCareerPayload(state: CareerFormState): ResumeCreate {
  // バリデーションは validateCareerForm に集約。失敗時は従来同様メッセージを throw する。
  const validation = validateCareerForm(state);
  if (validation) {
    throw new Error(validation.message);
  }

  const experiences: Experience[] = state.experiences
    .filter(experienceIncluded)
    .map(buildExperience);

  const qualifications: ResumeQualificationItem[] = state.qualifications
    .map((q) => ({
      acquired_date: q.acquired_date.trim(),
      name: q.name.trim(),
    }))
    .filter((q) => hasAnyText([q.acquired_date, q.name]));

  return {
    full_name: state.full_name.trim(),
    email: state.email.trim(),
    github_url: state.github_url.trim(),
    career_summary: state.career_summary.trim(),
    self_pr: state.self_pr.trim(),
    experiences,
    qualifications,
  };
}
