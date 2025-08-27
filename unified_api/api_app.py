# api_app.py
import os
import json
from fastapi import FastAPI, Form
from typing import Dict, Any

from unified_app import run_analysis_pipeline, run_questions_pipeline, safe_json_loads

app = FastAPI(
    title="Resume ↔ JD Analyzer API",
    description="Provides endpoints for fit analysis and interview question generation",
    version="1.0.0"
)

MODEL_DEFAULT = "gpt-4o-mini"


@app.post("/analyze")
async def analyze(
    jd_text: str = Form(...),
    resume_text: str = Form(...),
    model: str = Form(MODEL_DEFAULT)
) -> Dict[str, Any]:
    """
    Run fit analysis & scoring pipeline.
    - `jd_text`: Job description text
    - `resume_text`: Resume text (plain text or JSON-as-string)
    """
    final_obj = run_analysis_pipeline(jd_text, resume_text, model)
    return json.loads(final_obj.model_dump_json(by_alias=True))


@app.post("/questions")
async def questions(
    jd_text: str = Form(...),
    resume_json: str = Form(...),
    model: str = Form(MODEL_DEFAULT)
) -> Dict[str, Any]:
    """
    Generate interview questions.
    - `jd_text`: Job description text
    - `resume_json`: Resume as JSON string
    """
    resume_dict = safe_json_loads(resume_json)
    result = run_questions_pipeline(jd_text, resume_dict, model)
    return result


@app.post("/both")
async def both(
    jd_text: str = Form(...),
    resume_json: str = Form(...),
    model: str = Form(MODEL_DEFAULT)
) -> Dict[str, Any]:
    """
    Run both pipelines (analysis + questions) in one request.
    """
    resume_dict = safe_json_loads(resume_json)
    analysis = run_analysis_pipeline(jd_text, json.dumps(resume_dict), model)
    questions = run_questions_pipeline(jd_text, resume_dict, model)
    return {
        "analysis": json.loads(analysis.model_dump_json(by_alias=True)),
        "questions": questions
    }
