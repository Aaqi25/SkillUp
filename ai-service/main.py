"""
SkillUp AI - Dedicated AI Microservice (Python + FastAPI)
Handles non-deterministic AI capabilities only (Architectural Rule 5):
- Personalized skill-gap coaching narratives
- Learning roadmap contextual coaching
- Interactive AI career mentor responses
- Adaptive reassessment question generation (~30% hybrid quota)

Zero Trust Service-to-Service Security:
- Protected by constant-time X-Service-Token verification.
- Never exposed to student browsers directly.
- Swagger/OpenAPI docs disabled in production.
- GEMINI_API_KEY stays strictly server-side.
"""

from fastapi import FastAPI, Depends, Header, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any
from dotenv import load_dotenv
import hmac
import json
import os
import re

load_dotenv()

ENVIRONMENT = os.getenv("ENVIRONMENT", os.getenv("NODE_ENV", "development")).lower()
IS_PROD = ENVIRONMENT == "production"
AI_SERVICE_TOKEN = os.getenv("AI_SERVICE_TOKEN", "").strip()
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip()

allowed_origins_raw = os.getenv("ALLOWED_ORIGINS", "")
ALLOWED_ORIGINS = [o.strip() for o in allowed_origins_raw.split(",") if o.strip()]

app = FastAPI(
    title="SkillUp AI - Dedicated AI Service",
    version="1.1.0",
    description="Protected FastAPI service interfacing with Gemini for non-deterministic coaching and adaptive question generation.",
    docs_url=None if IS_PROD else "/docs",
    redoc_url=None if IS_PROD else "/redoc",
    openapi_url=None if IS_PROD else "/openapi.json",
)

if ALLOWED_ORIGINS:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=ALLOWED_ORIGINS,
        allow_credentials=False,
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type", "X-Service-Token"],
    )


def verify_service_token(x_service_token: Optional[str] = Header(default=None, alias="X-Service-Token")) -> None:
    """
    Enforces Zero Trust service-to-service authentication between Express and FastAPI.
    In production, AI_SERVICE_TOKEN is mandatory and fail-closed.
    """
    if IS_PROD and not AI_SERVICE_TOKEN:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Service authentication is not configured.",
        )
    if AI_SERVICE_TOKEN:
        if not x_service_token or not hmac.compare_digest(x_service_token.strip(), AI_SERVICE_TOKEN):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Unauthorized service request.",
            )


def _call_gemini(prompt: str) -> Optional[str]:
    """
    Invokes Gemini API server-side if GEMINI_API_KEY is configured.
    Returns None on missing key or transient failure so callers can safely fall back.
    """
    if not GEMINI_API_KEY:
        return None
    try:
        from google import genai
        client = genai.Client(api_key=GEMINI_API_KEY)
        response = client.models.generate_content(
            model=GEMINI_MODEL,
            contents=prompt,
        )
        text = getattr(response, "text", None)
        return text.strip() if isinstance(text, str) and text.strip() else None
    except Exception:
        return None


def _extract_json_object(raw: str) -> Optional[Dict[str, Any]]:
    match = re.search(r"\{[\s\S]*\}", raw)
    if not match:
        return None
    try:
        parsed = json.loads(match.group(0))
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        return None


class QuestionGenerationRequest(BaseModel):
    skill_name: str = Field(..., min_length=1, max_length=120)
    difficulty: str = Field(default="medium", pattern="^(easy|medium|hard)$")
    topic_context: Optional[str] = Field(default=None, max_length=500)


class GeneratedQuestionResponse(BaseModel):
    question_text: str
    options: List[str]
    correct_option_index: int
    explanation: str
    source: str = "ai_generated"


class GapExplanationRequest(BaseModel):
    student_name: str = Field(..., min_length=1, max_length=120)
    career_title: str = Field(..., min_length=1, max_length=120)
    top_gaps: List[Dict[str, Any]] = Field(default_factory=list, max_length=10)


class ExplanationResponse(BaseModel):
    personalized_summary: str
    recommended_focus_order: List[str]
    source: str = "ai_service"


class RoadmapCoachingRequest(BaseModel):
    student_name: str = Field(..., min_length=1, max_length=120)
    career_title: str = Field(..., min_length=1, max_length=120)
    readiness_score: float = Field(..., ge=0, le=100)
    phases: List[Dict[str, Any]] = Field(default_factory=list, max_length=10)
    top_gaps: List[str] = Field(default_factory=list, max_length=10)


class RoadmapCoachingResponse(BaseModel):
    narrative: str
    focus_areas: List[str]
    strategic_advice: List[str]
    estimated_weeks_to_readiness: int
    source: str = "ai_service"


class MentorChatRequest(BaseModel):
    student_name: str = Field(..., min_length=1, max_length=120)
    career_title: str = Field(..., min_length=1, max_length=120)
    current_gaps: List[str] = Field(default_factory=list, max_length=10)
    readiness_score: float = Field(..., ge=0, le=100)
    user_question: str = Field(..., min_length=1, max_length=1000)


class MentorChatResponse(BaseModel):
    reply: str
    suggested_actions: List[str]
    source: str = "ai_service"


@app.get("/health")
def health_check():
    return {
        "status": "healthy",
        "service": "SkillUp AI Python/FastAPI Service",
        "version": "1.1.0",
        "gemini_configured": bool(GEMINI_API_KEY),
        "service_auth_enforced": bool(AI_SERVICE_TOKEN) or IS_PROD,
    }


@app.post(
    "/api/ai/questions/generate",
    response_model=GeneratedQuestionResponse,
    dependencies=[Depends(verify_service_token)],
)
async def generate_question(req: QuestionGenerationRequest):
    """
    Generates dynamic assessment questions for reassessment (hybrid 30% quota).
    """
    prompt = (
        f"Generate one multiple-choice technical assessment question for '{req.skill_name}' "
        f"at '{req.difficulty}' difficulty. Context: {req.topic_context or 'Software engineering competency'}. "
        "Return ONLY valid JSON with exact keys: "
        '{"question_text": string, "options": [4 distinct option strings], '
        '"correct_option_index": integer 0-3, "explanation": string}.'
    )
    raw = _call_gemini(prompt)
    if raw:
        parsed = _extract_json_object(raw)
        if (
            parsed
            and isinstance(parsed.get("question_text"), str)
            and len(parsed["question_text"].strip()) >= 10
            and isinstance(parsed.get("options"), list)
            and len(parsed["options"]) == 4
            and all(isinstance(o, str) and len(o.strip()) > 0 for o in parsed["options"])
            and isinstance(parsed.get("correct_option_index"), int)
            and 0 <= parsed["correct_option_index"] <= 3
            and isinstance(parsed.get("explanation"), str)
            and len(parsed["explanation"].strip()) > 0
        ):
            return GeneratedQuestionResponse(
                question_text=parsed["question_text"].strip(),
                options=[o.strip() for o in parsed["options"]],
                correct_option_index=parsed["correct_option_index"],
                explanation=parsed["explanation"].strip(),
                source="ai_generated",
            )

    return GeneratedQuestionResponse(
        question_text=f"In {req.skill_name}, what design pattern best enforces single responsibility across modular service layers?",
        options=[
            "Separating business services from controller endpoints and persistence models",
            "Embedding all database queries directly inside route handlers",
            "Sharing global mutable state objects across all active user sessions",
            "Bypassing input validation in backend layers",
        ],
        correct_option_index=0,
        explanation="Decoupling domain services from controller routing and persistence enables testability and independent evolution.",
        source="ai_generated",
    )


@app.post(
    "/api/ai/coaching/explain-gap",
    response_model=ExplanationResponse,
    dependencies=[Depends(verify_service_token)],
)
async def explain_skill_gap(req: GapExplanationRequest):
    """
    Produces non-deterministic coaching summaries and encouragement.
    Deterministic math is handled strictly by the Node backend.
    """
    gap_skills = [str(g.get("skill_name", "core skills")) for g in req.top_gaps if g]
    primary = gap_skills[0] if gap_skills else "core skills"

    prompt = (
        f"You are an encouraging engineering career coach at SkillUp AI. Write a concise 2-3 sentence "
        f"personalized coaching note for student {req.student_name} targeting {req.career_title}. "
        f"Top skill gaps: {', '.join(gap_skills[:3]) or 'core fundamentals'}. Plain text only."
    )
    ai_text = _call_gemini(prompt)
    focus_summary = ai_text or (
        f"Hi {req.student_name}! You have a solid foundation for {req.career_title}. "
        f"Your highest-leverage growth area right now is {primary}, "
        "which will rapidly close your readiness gap."
    )
    return ExplanationResponse(
        personalized_summary=focus_summary,
        recommended_focus_order=gap_skills,
        source="ai_service",
    )


@app.post(
    "/api/ai/coaching/roadmap",
    response_model=RoadmapCoachingResponse,
    dependencies=[Depends(verify_service_token)],
)
async def coach_roadmap(req: RoadmapCoachingRequest):
    """
    Generates personalized strategic coaching around a pre-computed deterministic roadmap.
    """
    estimated_weeks = max(2, int(-(-(100 - req.readiness_score) // 8)))
    top_gaps = req.top_gaps[:4]

    prompt = (
        f"You are a career mentor. Student {req.student_name} is at {req.readiness_score}% readiness for "
        f"{req.career_title}. Phases: {len(req.phases)}. Key gaps: {', '.join(top_gaps[:3]) or 'none'}. "
        "Return ONLY valid JSON: "
        '{"narrative": "2-3 sentence encouraging overview", "strategic_advice": ["tip 1", "tip 2", "tip 3"]}.'
    )
    raw = _call_gemini(prompt)
    parsed = _extract_json_object(raw) if raw else None

    if (
        parsed
        and isinstance(parsed.get("narrative"), str)
        and isinstance(parsed.get("strategic_advice"), list)
        and len(parsed["strategic_advice"]) >= 1
    ):
        return RoadmapCoachingResponse(
            narrative=parsed["narrative"].strip(),
            focus_areas=top_gaps,
            strategic_advice=[str(a).strip() for a in parsed["strategic_advice"][:4]],
            estimated_weeks_to_readiness=estimated_weeks,
            source="ai_service",
        )

    return RoadmapCoachingResponse(
        narrative=(
            f"Welcome to your personalized roadmap for {req.career_title}, {req.student_name}. "
            f"You are currently at {req.readiness_score}% readiness with {len(req.phases)} progressive phases "
            f"designed to close your priority gaps ({', '.join(top_gaps[:3]) or 'core skills'})."
        ),
        focus_areas=top_gaps,
        strategic_advice=[
            "Complete Phase 1 prerequisites before tackling dependent advanced topics.",
            "Spend 4-6 hours weekly on hands-on practical exercises to reinforce retention.",
            "Reassess every 2-3 completed milestones to validate skill growth.",
        ],
        estimated_weeks_to_readiness=estimated_weeks,
        source="ai_service",
    )


@app.post(
    "/api/ai/mentor/chat",
    response_model=MentorChatResponse,
    dependencies=[Depends(verify_service_token)],
)
async def mentor_chat(req: MentorChatRequest):
    """
    Interactive AI Career Mentor grounded in student's deterministic gaps and readiness score.
    """
    prompt = (
        f"You are SkillUp AI Career Mentor. Student: {req.student_name}. Target Career: {req.career_title}. "
        f"Readiness: {req.readiness_score}%. Current skill gaps: {', '.join(req.current_gaps[:4]) or 'none'}. "
        f"Student asks: {req.user_question}\n"
        "Answer concisely in 2-4 helpful, actionable sentences. Plain text only."
    )
    ai_reply = _call_gemini(prompt)
    if ai_reply:
        return MentorChatResponse(
            reply=ai_reply,
            suggested_actions=["View Roadmap", "Explore Learning Resources", "Take Reassessment"],
            source="ai_service",
        )

    primary_gap = req.current_gaps[0] if req.current_gaps else "core concepts"
    return MentorChatResponse(
        reply=(
            f"Great question, {req.student_name}! Given your {req.readiness_score}% readiness for {req.career_title}, "
            f"prioritize closing your gap in {primary_gap} through hands-on practice and then validate progress with a reassessment."
        ),
        suggested_actions=["View Roadmap", "Explore Learning Resources", "Take Reassessment"],
        source="ai_service",
    )


if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("PORT", "8000"))
    uvicorn.run(app, host="0.0.0.0", port=port)
