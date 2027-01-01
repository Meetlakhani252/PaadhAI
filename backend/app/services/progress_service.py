import json
import logging
from typing import Any, Dict, Optional

from app.database import get_user_db_connection
from app.services.llm_service import build_grade_answer_prompt, generate_content

logger = logging.getLogger("progress_service")

GRADE_RESPONSE_SCHEMA: Dict[str, Any] = {
    "type": "OBJECT",
    "properties": {
        "topic": {"type": "STRING"},
        "grade": {
            "type": "STRING",
            "enum": ["correct", "partial", "wrong"],
        },
        "feedback": {"type": "STRING"},
    },
    "required": ["topic", "grade", "feedback"],
}


async def grade_student_answer(
    question: str,
    answer: str,
    suggested_topic: Optional[str] = None,
) -> Dict[str, Any]:
    """Uses centralized Gemini structured output (responseSchema) to grade a check answer."""
    prompt = build_grade_answer_prompt(
        question=question,
        answer=answer,
        suggested_topic=suggested_topic,
    )

    try:
        data = await generate_content(
            [{"text": prompt}],
            response_mime_type="application/json",
            response_schema=GRADE_RESPONSE_SCHEMA,
            timeout=30.0,
        )
        candidates = data.get("candidates", [])
        if candidates:
            raw_text = candidates[0].get("content", {}).get("parts", [{}])[0].get("text", "{}")
            parsed = json.loads(raw_text)
            raw_grade = str(parsed.get("grade", "partial")).lower().strip()
            grade = raw_grade if raw_grade in {"correct", "partial", "wrong"} else "partial"
            topic = str(parsed.get("topic") or suggested_topic or "General Concepts").strip()
            feedback = str(parsed.get("feedback") or "").strip()
            return {
                "topic": topic,
                "grade": grade,
                "feedback": feedback,
            }
    except Exception as e:
        logger.warning("Structured grading failed: %s", e)

    return {
        "topic": suggested_topic or "General Concepts",
        "grade": "partial",
        "feedback": "Answer evaluated and recorded.",
    }


async def update_student_mastery(
    user_id: str,
    topic: str,
    grade: str,
) -> int:
    """
    Updates student_progress.mastery_score in Neon PostgreSQL:
    - correct: +15 points (starts at 15 if new)
    - partial: +5 points (starts at 5 if new)
    - wrong: -5 points (starts at 0 if new)
    Score is bounded between 0 and 100.
    """
    if grade == "correct":
        initial_score = 15
        delta_score = 15
    elif grade == "partial":
        initial_score = 5
        delta_score = 5
    else:  # "wrong"
        initial_score = 0
        delta_score = -5

    async with get_user_db_connection(user_id) as conn:
        new_score = await conn.fetchval(
            """
            INSERT INTO student_progress (user_id, topic, mastery_score, last_revised)
            VALUES ($1, $2, $3, now())
            ON CONFLICT (user_id, topic)
            DO UPDATE SET
                mastery_score = GREATEST(0, LEAST(100, student_progress.mastery_score + $4)),
                last_revised = now()
            RETURNING mastery_score
            """,
            user_id,
            topic,
            initial_score,
            delta_score,
        )
    return int(new_score)


async def grade_and_record_progress(
    user_id: str,
    question: str,
    answer: str,
    topic: Optional[str] = None,
) -> Dict[str, Any]:
    """Evaluates the check answer via Gemini and updates student_progress."""
    eval_result = await grade_student_answer(question=question, answer=answer, suggested_topic=topic)
    final_topic = eval_result["topic"]
    grade = eval_result["grade"]
    feedback = eval_result["feedback"]

    new_mastery = await update_student_mastery(user_id=user_id, topic=final_topic, grade=grade)

    return {
        "topic": final_topic,
        "grade": grade,
        "feedback": feedback,
        "mastery_score": new_mastery,
    }
