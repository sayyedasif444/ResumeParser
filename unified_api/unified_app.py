import os
import json
import hashlib
import uuid
from io import BytesIO
from datetime import datetime
from typing import List, Optional, Dict, Any, Literal, Tuple

# Streamlit UI removed for API-only usage

# --------- File parsing deps ---------
try:
    from pypdf import PdfReader
except Exception:
    from PyPDF2 import PdfReader  # fallback

try:
    import docx2txt  # for .docx parsing
except Exception:
    docx2txt = None

# --------- CrewAI + LLM ---------
from crewai import Agent, Task, Crew, Process
try:
    from langchain_openai import ChatOpenAI  # requires OPENAI_API_KEY
except Exception:
    ChatOpenAI = None

# =============================
# App Meta
# =============================
__APP_TITLE__ = "Resume ↔ JD Analyzer + Interview Question Generator (Unified)"
__DEFAULT_MODEL_OPENAI__ = "gpt-4o-mini"

# =============================
# Pydantic Schemas (from your CLI project)
# =============================
from pydantic import BaseModel, Field, conint, confloat

class Evidence(BaseModel):
    doc: Literal["resume", "jd"]
    page: Optional[int] = None
    section: Optional[str] = None
    indices: Optional[Dict[str, int]] = None
    snippet: str

class ScoreWeighted(BaseModel):
    score: confloat(ge=0, le=100) = 0
    weight: confloat(ge=0, le=1) = 0.0

class RequirementCheck(BaseModel):
    requirement_id: str
    type: Literal["must", "nice"]
    matched: bool
    coverage_score: confloat(ge=0, le=100) = 0
    gap_note: Optional[str] = None
    confidence: confloat(ge=0, le=1) = 0.0
    evidence: List[Evidence] = []

class SkillItem(BaseModel):
    canonical_name: str
    matched: bool
    match_score: confloat(ge=0, le=100) = 0
    jd_weight: confloat(ge=0, le=1) = 0.0
    proficiency_inferred: Literal["beginner","intermediate","advanced","expert","unknown"] = "unknown"
    years_inferred: Optional[float] = None
    last_used_year: Optional[int] = None
    evidence: List[Evidence] = []

class SkillsSummary(BaseModel):
    jd_weighted_coverage_pct: confloat(ge=0, le=100) = 0
    missing_required_skills: List[str] = []
    extra_skills_from_resume: List[str] = []

class SkillsAlignment(BaseModel):
    summary: SkillsSummary
    skills: List[SkillItem]

class ResponsibilityAlignment(BaseModel):
    jd_responsibility: str
    covered: bool
    evidence: List[Evidence] = []

class ExperienceAlignment(BaseModel):
    years_required: Optional[float] = None
    relevant_years_found: Optional[float] = None
    seniority_inference: Optional[str] = None
    domain_fit_score: confloat(ge=0, le=100) = 0
    responsibility_alignment: List[ResponsibilityAlignment] = []

class EducationCerts(BaseModel):
    meets_min_education: Optional[bool] = None
    required_certs_missing: List[str] = []
    evidence: List[Evidence] = []

class KeywordCoverage(BaseModel):
    coverage_pct: confloat(ge=0, le=100) = 0
    missing_keywords: List[str] = []

class TimelinePosition(BaseModel):
    company: str
    title: str
    start: Optional[str] = None
    end: Optional[str] = None
    duration_months: Optional[float] = None

class Timeline(BaseModel):
    positions: List[TimelinePosition] = []
    gaps: List[Dict[str, Any]] = []

class LocAuth(BaseModel):
    location_match: Literal["match","relocation","remote_ok","mismatch","unknown"] = "unknown"
    work_authorization_match: Optional[bool] = None
    evidence: List[Evidence] = []

class CompensationAlignment(BaseModel):
    candidate_expectation: Optional[Dict[str, Any]] = None
    job_range: Optional[Dict[str, Any]] = None
    alignment: Literal["within_range","below_range","above_range","unknown"] = "unknown"

class RiskItem(BaseModel):
    code: Literal["job_hopping","short_tenures","unexplained_gaps","title_inflation","underqualification","overqualification","inconsistent_dates","plagiarism_suspected","resume_parser_error","other"] = "other"
    severity: conint(ge=1, le=5) = 2
    note: Optional[str] = None
    evidence: List[Evidence] = []

class Overall(BaseModel):
    fit_score: confloat(ge=0, le=100) = 0
    band: Literal["excellent","good","fair","poor"] = "poor"
    recommendation: Literal["advance","review","reject"] = "review"
    rationale: str

class CategoryScores(BaseModel):
    skills_match: ScoreWeighted = ScoreWeighted()
    experience_alignment: ScoreWeighted = ScoreWeighted()
    requirements_match: ScoreWeighted = ScoreWeighted()
    education_certifications: ScoreWeighted = ScoreWeighted()
    keyword_coverage: ScoreWeighted = ScoreWeighted()
    location_work_auth: ScoreWeighted = ScoreWeighted()
    compensation_alignment: ScoreWeighted = ScoreWeighted()

class Analysis(BaseModel):
    overall: Overall
    category_scores: CategoryScores
    requirements_coverage: List[RequirementCheck]
    skills_alignment: SkillsAlignment
    experience_alignment: Optional[ExperienceAlignment] = None
    education_certifications: Optional[EducationCerts] = None
    keyword_coverage: Optional[KeywordCoverage] = None
    timeline: Optional[Timeline] = None
    location_work_auth_alignment: Optional[LocAuth] = None
    compensation_alignment: Optional[CompensationAlignment] = None
    risks: List[RiskItem] = []
    followups: List[Dict[str, str]] = []
    fairness_checks: Optional[Dict[str, Any]] = None
    provenance: List[Evidence] = []
    scoring_version: Optional[str] = None
    notes_to_human_reviewer: Optional[str] = None

class DocumentRef(BaseModel):
    doc_id: str
    source_uri: Optional[str] = None
    file_name: Optional[str] = None
    file_hash: Optional[str] = None
    language: Optional[str] = "en"
    pages: Optional[int] = None

class CandidateProfile(BaseModel):
    name: Optional[str] = None
    contact: Optional[Dict[str, Any]] = None
    current_title: Optional[str] = None
    current_company: Optional[str] = None
    total_experience_years: Optional[float] = None
    seniority_inferred: Optional[str] = None
    work_authorization: Optional[str] = None
    notice_period_days: Optional[int] = None
    availability_date: Optional[str] = None
    education: List[Dict[str, Any]] = []
    certifications: List[Dict[str, Any]] = []
    compensation_expectation: Optional[Dict[str, Any]] = None

class SkillRequirement(BaseModel):
    canonical_name: str
    aliases: List[str] = []
    weight: confloat(ge=0, le=1) = 0.0
    proficiency_required: Literal["beginner","intermediate","advanced","expert","unspecified"] = "unspecified"
    min_years: Optional[float] = None
    recency_max_years: Optional[float] = None

class Requirement(BaseModel):
    id: str
    text: str
    type: Literal["must","nice"] = "must"

class JobProfile(BaseModel):
    job_id: str
    title: str
    level: Optional[str] = None
    location: Optional[str] = None
    employment_type: Optional[Literal["full-time","part-time","contract","internship","other"]] = None
    work_mode: Optional[Literal["onsite","hybrid","remote","flex"]] = None
    visa_sponsorship: Optional[bool] = None
    salary_range: Optional[Dict[str, Any]] = None
    requirements_must: List[Requirement] = []
    requirements_nice: List[Requirement] = []
    skill_requirements: List[SkillRequirement] = []

class EngineMeta(BaseModel):
    name: str
    version: str
    model: Optional[str] = None
    latency_ms: Optional[float] = None

class Thresholds(BaseModel):
    advance_min_score: Optional[float] = 80
    auto_reject_below: Optional[float] = 50

class Meta(BaseModel):
    analysis_id: str
    generated_at: str
    engine: EngineMeta
    thresholds: Optional[Thresholds] = Thresholds()

class FinalAnalysis(BaseModel):
    schema_version: str = "1.0.0"
    meta: Meta
    documents: Dict[str, DocumentRef]
    candidate_profile: CandidateProfile
    job_profile: JobProfile
    analysis: Analysis
    custom_fields: Dict[str, Any] = {}

# =============================
# Helpers
# =============================

def make_llm(model: str):
    if ChatOpenAI is None:
        raise RuntimeError("langchain-openai not installed. Add 'langchain-openai' to requirements.txt")
    if not os.getenv("OPENAI_API_KEY"):
        raise RuntimeError("OPENAI_API_KEY not set in environment.")
    return ChatOpenAI(model=model, temperature=0.2)


def sha256_bytes(b: bytes) -> str:
    return "sha256:" + hashlib.sha256(b).hexdigest()


def sha256_file(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(8192), b""):
            h.update(chunk)
    return "sha256:" + h.hexdigest()


def read_any_text(file: BytesIO, name: str) -> Tuple[str, Optional[int]]:
    """Return (text, pages). Supports .pdf, .docx, .txt"""
    name_lower = name.lower()
    if name_lower.endswith(".pdf"):
        reader = PdfReader(file)
        pages = len(reader.pages)
        txt = "\n".join((page.extract_text() or "") for page in reader.pages)
        return txt, pages
    if name_lower.endswith(".docx"):
        if docx2txt is None:
            raise RuntimeError("docx2txt not installed. Add 'docx2txt' to requirements.txt")
        # BytesIO isn't supported directly by docx2txt, so save to tmp
        tmp_path = f"/tmp/{uuid.uuid4().hex}.docx"
        with open(tmp_path, "wb") as f:
            f.write(file.read())
        text = docx2txt.process(tmp_path) or ""
        os.remove(tmp_path)
        return text, None
    # fallback plain text
    return file.read().decode("utf-8", errors="ignore"), None


def safe_json_loads(raw: str) -> Dict[str, Any]:
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        fixed = (
            raw.replace("'", '"')
               .replace(",}\n", "}\n")
               .replace(",]", "]")
        )
        return json.loads(fixed)


def band_for(score: float) -> str:
    if score >= 90: return "excellent"
    if score >= 75: return "good"
    if score >= 60: return "fair"
    return "poor"


def recommendation_for(score: float, thresholds: Thresholds) -> str:
    if thresholds and score < (thresholds.auto_reject_below or 0): return "reject"
    if thresholds and score >= (thresholds.advance_min_score or 80): return "advance"
    return "review"

# =============================
# Crew Blocks: Analysis (from CLI project)
# =============================

def build_analysis_agents(llm):
    extractor = Agent(
        role="Resume & JD Extractor",
        goal="Extract structured profiles from resume/JD, clean and precise.",
        backstory=(
            "You parse job descriptions and resumes into normalized fields. "
            "Never infer protected attributes. Prefer explicit evidence."
        ),
        verbose=False,
        allow_delegation=False,
        llm=llm,
    )

    scorer = Agent(
        role="Match Scorer",
        goal="Compute requirement coverage, skill alignment, category scores and recommendation with evidence.",
        backstory=(
            "You are fair and explainable. Use only job-related signals. "
            "Cite snippets as evidence. Be deterministic and numeric."
        ),
        verbose=False,
        allow_delegation=False,
        llm=llm,
    )
    return extractor, scorer


def run_analysis_pipeline(jd_text: str, resume_text: str, model: str) -> FinalAnalysis:
    llm = make_llm(model)
    extractor, scorer = build_analysis_agents(llm)

    # Document refs are synthetic here (uploads in-memory)
    resume_ref = DocumentRef(
        doc_id="resume_"+uuid.uuid4().hex[:6],
        file_name="resume",
        file_hash=sha256_bytes(resume_text.encode("utf-8")),
        language="en",
        pages=None
    )
    jd_ref = DocumentRef(
        doc_id="jd_"+uuid.uuid4().hex[:6],
        file_name="jd",
        file_hash=sha256_bytes(jd_text.encode("utf-8")),
        language="en",
        pages=None
    )

    extract_candidate = Task(
        description=(
            "From the RESUME text, extract a structured candidate profile.\n\n"
            "RESUME:\n<<<\n{resume}\n>>>\n\n"
            "Return ONLY the Pydantic model."
        ).format(resume=resume_text[:120000]),
        expected_output="A valid CandidateProfile object.",
        agent=extractor,
        output_pydantic=CandidateProfile,
    )

    extract_job = Task(
        description=(
            "From the JOB DESCRIPTION text, extract a structured job profile, including:\n"
            "- must & nice requirements with stable IDs (R1, R2, ...)\n"
            "- skill_requirements with sensible weights (sum ≈ 1.0)\n\n"
            "JOB DESCRIPTION:\n<<<\n{jd}\n>>>\n\n"
            "Return ONLY the Pydantic model."
        ).format(jd=jd_text[:120000]),
        expected_output="A valid JobProfile object.",
        agent=extractor,
        output_pydantic=JobProfile,
    )

    analyze_match = Task(
        description=(
            "Use the RESUME and JD to compute the final analysis JSON sections.\n"
            "Rules:\n"
            "1) Compute requirements_coverage for every JD requirement (must/nice) with evidence.\n"
            "2) skills_alignment: score each JD skill (match_score 0-100), fill summary coverage.\n"
            "3) category_scores: include weights; scores 0-100. Use evidence.\n"
            "4) overall.fit_score = weighted average of category_scores (normalize if weights sum != 1).\n"
            "5) Set fair followups; never use protected attributes.\n\n"
            "RESUME:\n<<<\n{resume}\n>>>\n\n"
            "JD:\n<<<\n{jd}\n>>>\n\n"
            "Use CandidateProfile and JobProfile from prior tasks for IDs, weights and requirements."
        ).format(resume=resume_text[:80000], jd=jd_text[:80000]),
        expected_output="A valid Analysis object with evidence snippets and numeric scores.",
        agent=scorer,
        context=[extract_candidate, extract_job],
        output_pydantic=Analysis,
    )

    crew = Crew(
        agents=[extractor, scorer],
        tasks=[extract_candidate, extract_job, analyze_match],
        process=Process.sequential,
        verbose=False,
    )

    start_ts = datetime.utcnow()
    result = crew.kickoff()

    thresholds = Thresholds(advance_min_score=80, auto_reject_below=50)

    analysis: Analysis = analyze_match.output.pydantic  # type: ignore

    weights = [
        analysis.category_scores.skills_match.weight,
        analysis.category_scores.experience_alignment.weight,
        analysis.category_scores.requirements_match.weight,
        analysis.category_scores.education_certifications.weight,
        analysis.category_scores.keyword_coverage.weight,
        analysis.category_scores.location_work_auth.weight,
        analysis.category_scores.compensation_alignment.weight,
    ]
    scores = [
        analysis.category_scores.skills_match.score,
        analysis.category_scores.experience_alignment.score,
        analysis.category_scores.requirements_match.score,
        analysis.category_scores.education_certifications.score,
        analysis.category_scores.keyword_coverage.score,
        analysis.category_scores.location_work_auth.score,
        analysis.category_scores.compensation_alignment.score,
    ]
    denom = sum(weights) if sum(weights) > 0 else 1.0
    fit_score = round(sum(s * w for s, w in zip(scores, weights)) / denom, 1)
    analysis.overall.fit_score = float(fit_score)
    analysis.overall.band = band_for(fit_score)
    analysis.overall.recommendation = recommendation_for(fit_score, thresholds)
    analysis.scoring_version = f"{start_ts.date()}.v1"

    meta = Meta(
        analysis_id="anl_"+uuid.uuid4().hex[:8],
        generated_at=start_ts.isoformat() + "Z",
        engine=EngineMeta(name="resume-screener", version="1.0.0", model=model),
        thresholds=thresholds
    )

    final = FinalAnalysis(
        schema_version="1.0.0",
        meta=meta,
        documents={"resume": resume_ref, "jd": jd_ref},
        candidate_profile=extract_candidate.output.pydantic,  # type: ignore
        job_profile=extract_job.output.pydantic,              # type: ignore
        analysis=analysis,
        custom_fields={}
    )
    return final

# =============================
# Crew Blocks: Interview Question Generator (from Streamlit project)
# =============================

def build_questions_crew(jd_text: str, resume_dict: Dict[str, Any], model: str) -> Crew:
    llm = make_llm(model)

    jd_analyst = Agent(
        role="JD Analyst",
        goal=(
            "Extract crisp hiring signals from a job description: role summary, core responsibilities, must-have skills, "
            "nice-to-haves, seniority expectations, and typical interview focus areas."
        ),
        backstory=(
            "You are a seasoned technical recruiter and hiring manager who reads hundreds of JDs weekly and distills "
            "them into clear checklists and interview themes."
        ),
        verbose=False,
        llm=llm,
        allow_delegation=False,
    )

    resume_analyst = Agent(
        role="Resume Analyst",
        goal=(
            "Understand the candidate from a structured resume JSON: role fit, key skills, project history, measurable "
            "impact, depth on tools/frameworks, certifications, and potential gaps vs JD."
        ),
        backstory=(
            "You are an expert technical interviewer who quickly maps a candidate's background to a role's needs and "
            "identifies both strengths and blind spots."
        ),
        verbose=False,
        llm=llm,
        allow_delegation=False,
    )

    question_writer = Agent(
        role="Interview Question Generator",
        goal=(
            "Craft targeted interview questions that probe the JD themes, the candidate's specific projects, and the "
            "skills they claim—organized by category and difficulty, each with a brief rationale."
        ),
        backstory=(
            "You design fair, structured interviews. You tailor questions to a candidate's background, balancing "
            "fundamentals, practical scenarios, and project deep-dives."
        ),
        verbose=False,
        llm=llm,
        allow_delegation=False,
    )

    t1 = Task(
        description=(
            """
            Read the following Job Description (JD) and produce a compact analysis with:
            - Role summary (2-3 sentences)
            - Core responsibilities (bullets)
            - Must-have skills (bullets)
            - Nice-to-have skills (bullets)
            - Seniority signals (bullets)
            - Likely interview themes (bullets)
            Return valid JSON under keys: role_summary, responsibilities, must_have_skills, nice_to_have_skills,
            seniority_signals, interview_themes.

            JD Text:\n\n{jd_text}
            """
        ).format(jd_text=jd_text[:20000]),
        agent=jd_analyst,
        expected_output=(
            '{"role_summary":"...","responsibilities":["..."],"must_have_skills":["..."],'
            '"nice_to_have_skills":["..."],"seniority_signals":["..."],"interview_themes":["..."]}'
        ),
    )

    t2 = Task(
        description=(
            """
            Analyze the following resume JSON. Summarize candidate profile and map it to JD expectations. Include:
            - Candidate snapshot (title, experience, domains)
            - Key skills (group by category if possible)
            - Projects (for each: name, stack, problem, contribution, impact/metrics)
            - Gaps vs JD (bullets)
            Return valid JSON under keys: snapshot, skills, projects, gaps_vs_jd.

            Resume JSON:\n\n{resume_json}
            """
        ).format(resume_json=json.dumps(resume_dict, ensure_ascii=False)[:20000]),
        agent=resume_analyst,
        expected_output=(
            '{"snapshot":{"title":"..."},"skills":{"languages":["..."]},"projects":[{"name":"..."}],"gaps_vs_jd":["..."]}'
        ),
    )

    t3 = Task(
        description=(
            """
            Using the JD analysis and Resume analysis above, generate structured interview questions tailored to the
            candidate. Your output MUST be compact JSON with the following schema:

            {
              "overview": {"fit_summary": "string", "risk_areas": ["..."], "recommendation": "string"},
              "categories": [
                {
                  "name": "Core Fundamentals | Role Basics | System Design | Data | ML | FE | BE | DevOps | etc",
                  "questions": [
                    {
                      "question": "string",
                      "difficulty": "easy|medium|hard",
                      "targets": ["skill1","theme2"],
                      "rationale": "why this question",
                      "expected_signals": ["what good answers include"],
                      "follow_ups": ["progressive deeper prompts"]
                    }
                  ]
                }
              ],
              "project_deep_dives": [
                {
                  "project_name": "from resume",
                  "questions": [
                    {
                      "question": "string",
                      "angle": "design|tradeoffs|metrics|scaling|failures|ownership|optimizations",
                      "rationale": "what this explores",
                      "expected_signals": ["what good answers include"],
                      "follow_ups": ["progressively tougher angles"]
                    }
                  ]
                }
              ],
              "behavioral": {
                "questions": [
                  {"question": "string", "signal": "what it reveals"}
                ]
              }
            }

            Constraints:
            - MUST generate 10–20 questions per technical category.
            - At least 70% of technical questions should be intermediate or hard difficulty.
            - Project Deep Dives: For EACH resume project, generate 5–10 in-depth questions covering design, tradeoffs, scalability, failure handling, performance, metrics, and ownership.
            - Every question must include rationale, expected_signals, and follow-ups.
            - Prioritize JD must-haves, resume-listed skills, and candidate’s actual project stack/tech.
            - Keep JSON valid and <= 25k chars.
            """
        ),
        agent=question_writer,
        expected_output=(
            '{"overview": {"fit_summary": "..."}, "categories": [{"name": "Core Fundamentals", "questions": [{"question": "..."}]}]}'
        ),
    )

    return Crew(
        agents=[jd_analyst, resume_analyst, question_writer],
        tasks=[t1, t2, t3],
        process=Process.sequential,
        verbose=False,
    )


def run_questions_pipeline(jd_text: str, resume_json: Dict[str, Any], model: str) -> Dict[str, Any]:
    crew = build_questions_crew(jd_text, resume_json, model)
    result = crew.kickoff()
    if isinstance(result, dict):
        return result
    try:
        return json.loads(str(result))
    except Exception:
        return {"raw": str(result)}

## Streamlit UI removed. This module now only provides functions used by FastAPI.
