import json
import logging
from typing import Any, Dict, List
from fastapi import APIRouter, Depends, HTTPException
from app.models.schemas import ExtractedQuestion, PaperAnalyzeRequest, PaperAnalyzeResponse
from app.services.llm_service import build_paper_analyze_prompt, generate_content
from app.utils.auth import get_authenticated_user_id
from app.utils.rate_limiter import check_rate_limit

logger = logging.getLogger("paper_analyzer")
router = APIRouter()

PAPER_ANALYZE_RESPONSE_SCHEMA: Dict[str, Any] = {
    "type": "ARRAY",
    "items": {
        "type": "OBJECT",
        "properties": {
            "question_text": {"type": "STRING"},
            "topic": {"type": "STRING"},
        },
        "required": ["question_text", "topic"],
    },
}


@router.post("/analyze", response_model=PaperAnalyzeResponse)
async def analyze_paper(
    payload: PaperAnalyzeRequest,
    user_id: str = Depends(get_authenticated_user_id),
):
    await check_rate_limit(user_id=user_id, scope="papers")
    prompt = build_paper_analyze_prompt(payload.syllabus_topics)

    parts: List[Dict[str, Any]] = []
    if payload.pdf_base64:
        parts.append({
            "inline_data": {
                "mime_type": "application/pdf",
                "data": payload.pdf_base64,
            }
        })
    if payload.paper_text:
        parts.append({"text": f"Paper Content:\n{payload.paper_text}"})
    parts.append({"text": prompt})

    try:
        data = await generate_content(
            parts,
            response_mime_type="application/json",
            response_schema=PAPER_ANALYZE_RESPONSE_SCHEMA,
            timeout=60.0,
        )
        candidates = data.get("candidates", [])
        raw_text = (
            candidates[0].get("content", {}).get("parts", [{}])[0].get("text", "[]")
            if candidates
            else "[]"
        )
        extracted = json.loads(raw_text)
        if not isinstance(extracted, list):
            extracted = []

        questions = [
            ExtractedQuestion(
                question_text=str(q.get("question_text", "")).strip(),
                topic=str(q.get("topic", "General")).strip() or "General",
            )
            for q in extracted
            if isinstance(q, dict) and str(q.get("question_text", "")).strip()
        ]

        topics_set = list({q.topic for q in questions})
        return PaperAnalyzeResponse(
            questions=questions,
            total_extracted=len(questions),
            matched_topics=topics_set,
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.error("Paper analysis error: %s", e)
        raise HTTPException(status_code=500, detail=f"Paper analysis error: {str(e)}")
