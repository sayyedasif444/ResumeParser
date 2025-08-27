import os
import base64
from typing import List, Optional, Dict, Any
from io import BytesIO

from fastapi import FastAPI, UploadFile, File, Form
from pydantic import BaseModel

from unified_app import run_analysis_pipeline, run_questions_pipeline, read_any_text

app = FastAPI(title="Unified API", version="1.0.0")

DEFAULT_MODEL = os.getenv("OPENAI_MODEL", "gpt-4o-mini")


def has_openai_key() -> bool:
    return bool(os.getenv("OPENAI_API_KEY"))


def mock_analysis(job_desc: str) -> Dict[str, Any]:
    return {
        "schema_version": "1.0.0",
        "meta": {
            "analysis_id": "mock-anl-0001",
            "generated_at": "",
            "engine": {"name": "resume-screener", "version": "mock", "model": "mock"},
            "thresholds": {"advance_min_score": 80, "auto_reject_below": 50}
        },
        "documents": {"resume": {"doc_id": "r-mock"}, "jd": {"doc_id": "j-mock"}},
        "candidate_profile": {"name": None},
        "job_profile": {"job_id": "mock", "title": job_desc[:80]},
        "analysis": {
            "overall": {"fit_score": 72.0, "band": "good", "recommendation": "review", "rationale": "mock"},
            "category_scores": {
                "skills_match": {"score": 70, "weight": 0.3},
                "experience_alignment": {"score": 75, "weight": 0.2},
                "requirements_match": {"score": 68, "weight": 0.2},
                "education_certifications": {"score": 80, "weight": 0.1},
                "keyword_coverage": {"score": 70, "weight": 0.1},
                "location_work_auth": {"score": 70, "weight": 0.05},
                "compensation_alignment": {"score": 70, "weight": 0.05}
            },
            "requirements_coverage": [],
            "skills_alignment": {"summary": {"jd_weighted_coverage_pct": 70, "missing_required_skills": [], "extra_skills_from_resume": []}, "skills": []},
            "risks": []
        },
        "custom_fields": {"mock": True}
    }


def mock_questions(job_desc: str, resume_json: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "overview": {"fit_summary": f"Mock questions for: {job_desc[:60]}", "risk_areas": [], "recommendation": "review"},
        "categories": [
            {"name": "Core Fundamentals", "questions": [
                {"question": "Explain event loop in JS", "difficulty": "medium", "targets": ["javascript"], "rationale": "core", "expected_signals": ["task queue"], "follow_ups": ["microtasks vs macrotasks"]}
            ]}
        ],
        "project_deep_dives": [],
        "behavioral": {"questions": [{"question": "Tell me about a challenging bug", "signal": "ownership"}]}
    }


class JsonFile(BaseModel):
    filename: str
    mimeType: str
    content: str  # base64


class AnalyzeJsonBody(BaseModel):
    jobDescription: str
    files: List[JsonFile]
    model: Optional[str] = DEFAULT_MODEL


class QuestionsJsonBody(BaseModel):
    jobDescription: str
    resumeJson: Dict[str, Any]
    model: Optional[str] = DEFAULT_MODEL


@app.get("/health")
async def health():
    return {"ok": True}


@app.post("/analyze")
async def analyze(
    jobDescription: str = Form(...),
    files: List[UploadFile] = File(default=[]),
    model: str = Form(default=DEFAULT_MODEL),
):
    if not files:
        return {"error": "no_files"}
    if not has_openai_key():
        return mock_analysis(jobDescription)
    f0 = files[0]
    content = await f0.read()
    resume_text, _ = read_any_text(BytesIO(content), f0.filename)
    final = run_analysis_pipeline(jobDescription, resume_text, model)
    return final.model_dump()


@app.post("/analyze-json")
async def analyze_json(payload: AnalyzeJsonBody):
    if not payload.files:
        return {"error": "no_files"}
    if not has_openai_key():
        return mock_analysis(payload.jobDescription)
    f0 = payload.files[0]
    resume_text, _ = read_any_text(BytesIO(base64.b64decode(f0.content)), f0.filename)
    final = run_analysis_pipeline(payload.jobDescription, resume_text, payload.model or DEFAULT_MODEL)
    return final.model_dump()


@app.post("/questions")
async def questions(payload: QuestionsJsonBody):
    if not has_openai_key():
        return mock_questions(payload.jobDescription, payload.resumeJson)
    out = run_questions_pipeline(payload.jobDescription, payload.resumeJson, payload.model or DEFAULT_MODEL)
    return out
