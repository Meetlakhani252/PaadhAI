import json
import logging
import re
from typing import Any, AsyncGenerator, Dict, List, Optional, Tuple
from app.database import get_user_db_connection
from app.services.llm_service import (
    TUTOR_ANSWER_SYSTEM_PROMPT,
    TUTOR_GENERATE_SYSTEM_PROMPT,
    stream_content,
)
from app.services.progress_service import grade_and_record_progress
from app.services.retrieval_service import retrieve

logger = logging.getLogger("tutor_service")

GENERATE_KEYWORDS = (
    "question bank",
    "questions",
    "quiz",
    "mcq",
    "flashcards",
    "summary",
    "summarize",
    "revision notes",
    "practice",
)

TOPIC_SWITCH_PREFIXES = (
    "what is ",
    "what are ",
    "explain ",
    "define ",
    "how does ",
    "how do ",
    "compare ",
    "difference between ",
    "tell me about ",
    "describe ",
    "which unit ",
    "how many ",
)


def is_generate_mode(message: str) -> bool:
    lowered = message.lower()
    return any(keyword in lowered for keyword in GENERATE_KEYWORDS)


def is_topic_change_message(
    user_message: str,
    pending_topic: Optional[str],
    retrieved_chunks: List[Dict[str, Any]],
) -> bool:
    """
    Returns True when the student's message is a new question / topic switch rather
    than an attempt to answer the pending check question.
    """
    cleaned = user_message.strip().lower()
    if not cleaned:
        return True

    # Explicit new question (starts with interrogative/command prefix or ends with '?')
    if cleaned.endswith("?") or any(cleaned.startswith(p) for p in TOPIC_SWITCH_PREFIXES):
        return True

    # If retrieval found chunks with a distinct section/document topic unrelated to pending_topic
    if pending_topic and retrieved_chunks:
        pending_norm = pending_topic.lower().strip()
        top_chunk = retrieved_chunks[0]
        top_heading = (top_chunk.get("section_heading") or "").lower().strip()
        if top_heading and pending_norm not in top_heading and top_heading not in pending_norm:
            # Only treat as topic switch if message is long/query-like, not a short answer
            if len(cleaned.split()) >= 8 and any(w in cleaned for w in ("unit", "chapter", "syllabus", "explain")):
                return True

    return False


def extract_check_question(answer_text: str) -> Tuple[bool, Optional[str]]:
    """
    Detects whether the assistant's response ends with an explicit check question
    (excluding refusals).
    """
    lowered = answer_text.lower()
    if "isn't in your study material" in lowered or "not in your study material" in lowered:
        return False, None

    # Split into sentences/lines and look for the final question
    lines = [ln.strip() for ln in answer_text.strip().splitlines() if ln.strip()]
    if not lines:
        return False, None

    tail = " ".join(lines[-3:])
    if "?" not in tail:
        return False, None

    sentences = re.split(r"(?<=[.!?])\s+", tail)
    question_sentences = [s.strip() for s in sentences if s.strip().endswith("?")]
    if not question_sentences:
        return False, None

    return True, question_sentences[-1]


async def save_tutor_messages(
    user_id: str,
    question: str,
    answer: str,
    source_chunk_ids: List[int],
    *,
    has_check_question: bool = False,
    check_question_text: Optional[str] = None,
    check_question_topic: Optional[str] = None,
) -> None:
    """Saves both user query and tutor answer with explicit check-question state."""
    try:
        async with get_user_db_connection(user_id) as conn:
            await conn.execute(
                """
                INSERT INTO tutor_messages (user_id, role, content, source_chunk_ids)
                VALUES ($1, 'user', $2, $3)
                """,
                user_id,
                question,
                source_chunk_ids,
            )
            await conn.execute(
                """
                INSERT INTO tutor_messages (
                    user_id,
                    role,
                    content,
                    source_chunk_ids,
                    has_check_question,
                    check_question_text,
                    check_question_topic,
                    check_question_answered
                )
                VALUES ($1, 'assistant', $2, $3, $4, $5, $6, FALSE)
                """,
                user_id,
                answer,
                source_chunk_ids,
                has_check_question,
                check_question_text,
                check_question_topic,
            )
        logger.info("Saved tutor conversation for user %s with %d source chunks", user_id, len(source_chunk_ids))
    except Exception as e:
        logger.error("Failed to save tutor messages: %s", e)


async def stream_tutor_response(
    user_id: str,
    question: str,
    k: int = 5,
) -> AsyncGenerator[str, None]:
    """Retrieves top-k hybrid chunks, streams Gemini response, and manages explicit check-question state."""
    generate_mode = is_generate_mode(question)
    retrieval_k = 15 if generate_mode else k
    system_prompt = TUTOR_GENERATE_SYSTEM_PROMPT if generate_mode else TUTOR_ANSWER_SYSTEM_PROMPT

    # 1. Retrieve top-k chunks
    chunks = await retrieve(user_id=user_id, question=question, k=retrieval_k)
    source_chunk_ids = [c["chunk_id"] for c in chunks]
    sources = [
        {
            "chunk_id": c["chunk_id"],
            "document_id": c["document_id"],
            "document_title": c["document_title"],
            "page_number": c.get("page_number"),
            "section_heading": c.get("section_heading"),
            "distance": c["distance"],
        }
        for c in chunks
    ]

    yield f"data: {json.dumps({'type': 'metadata', 'source_chunk_ids': source_chunk_ids, 'sources': sources})}\n\n"

    # 2. Evaluate pending check question using explicit state on tutor_messages (ANSWER mode only)
    if not generate_mode:
        try:
            async with get_user_db_connection(user_id) as conn:
                pending_msg = await conn.fetchrow(
                    """
                    SELECT id, content, has_check_question, check_question_text, check_question_topic, check_question_answered
                    FROM tutor_messages
                    WHERE user_id = $1 AND role = 'assistant'
                    ORDER BY id DESC
                    LIMIT 1
                    """,
                    user_id,
                )

            if (
                pending_msg
                and pending_msg["has_check_question"]
                and not pending_msg["check_question_answered"]
            ):
                pending_topic = pending_msg["check_question_topic"]
                if is_topic_change_message(question, pending_topic, chunks):
                    # Mark as answered/dismissed without lowering mastery on topic switch
                    async with get_user_db_connection(user_id) as conn:
                        await conn.execute(
                            "UPDATE tutor_messages SET check_question_answered = TRUE WHERE id = $1 AND user_id = $2",
                            pending_msg["id"],
                            user_id,
                        )
                else:
                    check_q = pending_msg["check_question_text"] or pending_msg["content"]
                    eval_result = await grade_and_record_progress(
                        user_id=user_id,
                        question=check_q,
                        answer=question,
                        topic=pending_topic,
                    )
                    async with get_user_db_connection(user_id) as conn:
                        await conn.execute(
                            "UPDATE tutor_messages SET check_question_answered = TRUE WHERE id = $1 AND user_id = $2",
                            pending_msg["id"],
                            user_id,
                        )
                    yield f"data: {json.dumps({'type': 'progress', **eval_result})}\n\n"
        except Exception as eval_err:
            logger.warning("Check question evaluation skipped: %s", eval_err)

    # 3. Build prompt with context
    if chunks:
        context_parts = []
        for c in chunks:
            page_str = f" | Page: {c['page_number']}" if c.get("page_number") else ""
            heading_str = f" | Section: {c['section_heading']}" if c.get("section_heading") else ""
            context_parts.append(
                f"[Chunk ID: {c['chunk_id']} | Source: {c['document_title']}{page_str}{heading_str}]\n{c['content']}"
            )
        context_text = "\n\n".join(context_parts)
    else:
        context_text = "No study material found for this user."

    user_prompt = f"Study Material Context:\n---\n{context_text}\n---\n\nStudent Question: {question}"

    # 4. Stream via centralized Gemini client
    full_answer_parts: List[str] = []
    try:
        async for text_delta in stream_content(
            [{"text": user_prompt}],
            system_instruction=system_prompt,
            max_output_tokens=2048,
            timeout=60.0,
        ):
            full_answer_parts.append(text_delta)
            yield f"data: {json.dumps({'type': 'delta', 'text': text_delta})}\n\n"
    except Exception as exc:
        logger.error("Tutor stream error: %s", exc)
        yield f"data: {json.dumps({'type': 'error', 'detail': 'Unable to connect to AI tutor. Please try again.'})}\n\n"
        return

    full_answer = "".join(full_answer_parts).strip()

    # 5. Record explicit check-question state for the newly generated assistant response
    has_check, check_q_text = (False, None) if generate_mode else extract_check_question(full_answer)
    inferred_topic: Optional[str] = None
    if has_check and chunks:
        inferred_topic = chunks[0].get("section_heading") or chunks[0]["document_title"].replace(".pdf", "")

    await save_tutor_messages(
        user_id,
        question,
        full_answer,
        source_chunk_ids,
        has_check_question=has_check,
        check_question_text=check_q_text,
        check_question_topic=inferred_topic,
    )

    yield f"data: {json.dumps({'type': 'done', 'source_chunk_ids': source_chunk_ids})}\n\n"
    yield "data: [DONE]\n\n"
