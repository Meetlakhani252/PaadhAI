import asyncio
import json
import logging
from typing import Any, AsyncGenerator, Dict, List, Optional
import httpx
from app.config import settings

logger = logging.getLogger("llm_service")

GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models"
RETRYABLE_STATUS_CODES = {429, 500, 502, 503, 504}

# Centralized prompts
DOUBT_SYSTEM_INSTRUCTION = """You are an expert academic tutor on PaadhAI with real-time web research capabilities.
When a student asks a doubt, shares a question, or requests updated study information:
1. Explain the underlying conceptual foundation clearly and thoroughly.
2. If real-time or contemporary information is requested, synthesize the freshest facts from Google Search.
3. For mathematical, technical, or programming problems, show all intermediate steps and code clearly.
4. Highlight key formulas, definitions, and high-frequency exam principles.
5. Conclude with a concise 'Key Takeaway' summary.
Keep your explanation encouraging, structured, and easy to understand."""

TUTOR_ANSWER_SYSTEM_PROMPT = (
    "You are PaadhAI Tutor. "
    "Answer ONLY using the provided context chunks. "
    "If the answer is not in the context, say 'This isn't in your study material' "
    "and give a short hint labelled 'General hint'. "
    "Ask exactly ONE short check question only after explaining a concept. "
    "Never ask a check question after syllabus logistics "
    "(hours, marks, weeks, which unit covers what). "
    "Never invent facts, formulas or citations."
)

TUTOR_GENERATE_SYSTEM_PROMPT = (
    "You are PaadhAI Tutor. Using the study material context below, generate exactly what the student "
    "requests (question bank, quiz, summary, flashcards). Base every question on topics found in the context. "
    "Do not refuse. If some units are missing from the context, generate for the units you can see and list "
    "which units were not covered so the student can ask for them separately. Do not ask a check question."
)


def build_paper_analyze_prompt(syllabus_topics: Optional[List[str]] = None) -> str:
    if syllabus_topics:
        topics_prompt = (
            f"Syllabus topics to match against: {json.dumps(syllabus_topics)}. "
            "If a question matches one of these syllabus topics, use that exact topic title; "
            "otherwise provide a concise topic name."
        )
    else:
        topics_prompt = "Extract and categorize each question into a concise syllabus topic name."
    return (
        "You are an examination question paper analyzer.\n"
        f"{topics_prompt}\n\n"
        "Extract each individual question from the examination paper and classify it under "
        "the most appropriate syllabus topic."
    )


def build_grade_answer_prompt(
    question: str,
    answer: str,
    suggested_topic: Optional[str] = None,
) -> str:
    topic_line = f"Context Topic: {suggested_topic}\n" if suggested_topic else ""
    return (
        "You are an academic examiner evaluating a student's answer to a check question.\n"
        f"Check Question: {question}\n"
        f"Student's Answer: {answer}\n"
        f"{topic_line}\n"
        "Instructions:\n"
        "1. Grade the answer strictly as one of: 'correct' (accurate, demonstrates understanding), "
        "'partial' (partially right or incomplete), or 'wrong' (incorrect or misunderstands concept).\n"
        "2. Identify a concise syllabus topic name (e.g. 'Inheritance', 'Polymorphism', 'Memory Management', 'Recursion').\n"
        "3. Provide one sentence of constructive feedback."
    )


def get_candidate_models() -> List[str]:
    return list(settings.GEMINI_FALLBACK_MODELS)


def _require_api_key() -> str:
    api_key = settings.GEMINI_API_KEY
    if not api_key:
        raise ValueError("GEMINI_API_KEY is not configured.")
    return api_key


async def generate_content(
    parts: List[Dict[str, Any]],
    *,
    system_instruction: Optional[str] = None,
    enable_web_search: bool = False,
    response_mime_type: Optional[str] = None,
    response_schema: Optional[Dict[str, Any]] = None,
    max_output_tokens: Optional[int] = None,
    timeout: float = 45.0,
) -> Dict[str, Any]:
    """
    Centralized Gemini generateContent client with model fallback,
    exponential-backoff retries on transient errors, and optional structured output.
    """
    api_key = _require_api_key()
    base_payload: Dict[str, Any] = {"contents": [{"parts": parts}]}
    if system_instruction:
        base_payload["system_instruction"] = {"parts": [{"text": system_instruction}]}

    generation_config: Dict[str, Any] = {}
    if response_mime_type:
        generation_config["responseMimeType"] = response_mime_type
    if response_schema:
        generation_config["responseSchema"] = response_schema
    if max_output_tokens is not None:
        generation_config["maxOutputTokens"] = max_output_tokens
    if generation_config:
        base_payload["generationConfig"] = generation_config

    last_error: Optional[Exception] = None
    models = get_candidate_models()
    max_retries = max(0, settings.GEMINI_MAX_RETRIES)

    async with httpx.AsyncClient(timeout=timeout) as client:
        for model in models:
            search_options = [True, False] if enable_web_search else [False]
            for use_search in search_options:
                payload = dict(base_payload)
                if use_search:
                    payload["tools"] = [{"google_search": {}}]

                url = f"{GEMINI_API_BASE}/{model}:generateContent?key={api_key}"
                for attempt in range(max_retries + 1):
                    try:
                        resp = await client.post(url, json=payload)
                        if resp.status_code == 200:
                            return resp.json()

                        if resp.status_code in RETRYABLE_STATUS_CODES and attempt < max_retries:
                            delay = settings.GEMINI_RETRY_BASE_SECONDS * (2 ** attempt)
                            logger.warning(
                                "Gemini %s returned %s (attempt %d/%d); retrying in %.2fs",
                                model, resp.status_code, attempt + 1, max_retries + 1, delay,
                            )
                            await asyncio.sleep(delay)
                            continue

                        logger.warning(
                            "Gemini %s (search=%s) failed with status %s: %s",
                            model, use_search, resp.status_code, resp.text[:300],
                        )
                        last_error = httpx.HTTPStatusError(
                            f"Gemini {model} returned {resp.status_code}",
                            request=resp.request,
                            response=resp,
                        )
                        break
                    except httpx.RequestError as exc:
                        last_error = exc
                        if attempt < max_retries:
                            delay = settings.GEMINI_RETRY_BASE_SECONDS * (2 ** attempt)
                            logger.warning("Gemini %s network error (%s); retrying in %.2fs", model, exc, delay)
                            await asyncio.sleep(delay)
                            continue
                        break

    if last_error:
        raise last_error
    raise RuntimeError("No Gemini models available.")


async def stream_content(
    parts: List[Dict[str, Any]],
    *,
    system_instruction: Optional[str] = None,
    max_output_tokens: int = 2048,
    timeout: float = 60.0,
) -> AsyncGenerator[str, None]:
    """
    Centralized Gemini streamGenerateContent SSE client with model fallback
    and retry before stream opens. Yields text delta strings.
    """
    api_key = _require_api_key()
    payload: Dict[str, Any] = {
        "contents": [{"parts": parts}],
        "generationConfig": {"maxOutputTokens": max_output_tokens},
    }
    if system_instruction:
        payload["system_instruction"] = {"parts": [{"text": system_instruction}]}

    models = get_candidate_models()
    max_retries = max(0, settings.GEMINI_MAX_RETRIES)

    async with httpx.AsyncClient(timeout=timeout) as client:
        for model in models:
            url = f"{GEMINI_API_BASE}/{model}:streamGenerateContent?alt=sse&key={api_key}"
            for attempt in range(max_retries + 1):
                try:
                    async with client.stream("POST", url, json=payload) as resp:
                        if resp.status_code == 200:
                            async for line in resp.aiter_lines():
                                line = line.strip()
                                if not line.startswith("data: "):
                                    continue
                                raw_json = line[6:].strip()
                                if raw_json == "[DONE]":
                                    continue
                                try:
                                    data = json.loads(raw_json)
                                    candidates = data.get("candidates", [])
                                    if candidates:
                                        content_parts = candidates[0].get("content", {}).get("parts", [])
                                        text_delta = "".join(
                                            p.get("text", "") for p in content_parts if "text" in p
                                        )
                                        if text_delta:
                                            yield text_delta
                                except Exception:
                                    pass
                            return

                        if resp.status_code in RETRYABLE_STATUS_CODES and attempt < max_retries:
                            delay = settings.GEMINI_RETRY_BASE_SECONDS * (2 ** attempt)
                            logger.warning(
                                "Gemini stream %s returned %s; retrying in %.2fs",
                                model, resp.status_code, delay,
                            )
                            await asyncio.sleep(delay)
                            continue

                        logger.warning("Gemini stream %s returned status %s; trying fallback", model, resp.status_code)
                        break
                except httpx.RequestError as exc:
                    if attempt < max_retries:
                        delay = settings.GEMINI_RETRY_BASE_SECONDS * (2 ** attempt)
                        logger.warning("Gemini stream %s network error (%s); retrying in %.2fs", model, exc, delay)
                        await asyncio.sleep(delay)
                        continue
                    logger.warning("Gemini stream %s failed: %s", model, exc)
                    break

    raise RuntimeError("Unable to connect to Gemini streaming API.")


async def get_llm_response(
    prompt: str,
    image_base64: Optional[str] = None,
    mime_type: str = "image/jpeg",
    enable_web_search: bool = True,
) -> Dict[str, Any]:
    parts: List[Dict[str, Any]] = []
    if image_base64:
        parts.append({
            "inline_data": {
                "mime_type": mime_type,
                "data": image_base64,
            }
        })

    parts.append({"text": prompt or "Please explain the concept or solve the question shown in the image."})

    data = await generate_content(
        parts,
        system_instruction=DOUBT_SYSTEM_INSTRUCTION,
        enable_web_search=enable_web_search,
        timeout=45.0,
    )

    candidates = data.get("candidates", [])
    if not candidates:
        return {
            "answer_text": "No explanation could be generated.",
            "sources": [],
            "web_search_queries": [],
            "web_search_used": False,
        }

    candidate = candidates[0]
    content_parts = candidate.get("content", {}).get("parts", [])
    text_result = "\n".join(p.get("text", "") for p in content_parts if "text" in p).strip()

    sources: List[Dict[str, str]] = []
    grounding_meta = candidate.get("grounding_metadata") or candidate.get("groundingMetadata") or {}
    chunks = grounding_meta.get("grounding_chunks") or grounding_meta.get("groundingChunks") or []

    for chunk in chunks:
        web = chunk.get("web") or {}
        uri = web.get("uri") or web.get("url")
        title = web.get("title") or uri
        if uri and title:
            sources.append({"title": title, "url": uri})

    # De-duplicate sources by URL
    unique_sources = list({s["url"]: s for s in sources}.values())
    web_search_queries = grounding_meta.get("web_search_queries") or grounding_meta.get("webSearchQueries") or []

    return {
        "answer_text": text_result or "No explanation could be generated.",
        "sources": unique_sources,
        "web_search_queries": web_search_queries,
        "web_search_used": len(unique_sources) > 0 or len(web_search_queries) > 0,
    }
