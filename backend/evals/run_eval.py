"""
Golden evaluation runner for PaadhAI Tutor RAG pipeline.

Modes:
  --live (default): Ingests CPP_Syllabus.pdf into Neon Postgres via Gemini embeddings
                    and runs full end-to-end retrieve + stream_tutor_response.
  --offline:        Runs deterministic local chunking + TF-IDF cosine + lexical
                    retrieval eval on CPP_Syllabus.pdf without calling Gemini API.

Usage:
    python backend/evals/run_eval.py --offline --output backend/evals/baseline_offline.json
    python backend/evals/run_eval.py --reingest --output backend/evals/baseline_results.json
"""

import argparse
import asyncio
import json
import math
import re
import sys
import time
from collections import Counter
from pathlib import Path
from typing import Any, Dict, List

BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_DIR = BACKEND_DIR.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.database import close_db_pool, get_user_db_connection
from app.services.embedding_service import generate_embeddings_batch
from app.services.pdf_parser import PDFParser
from app.services.retrieval_service import retrieve
from app.services.tutor_service import stream_tutor_response

EVAL_USER_ID = "eval_cpp_syllabus_user"
SYLLABUS_PATH = REPO_DIR / "docs" / "CPP_Syllabus.pdf"
DEFAULT_DATASET = Path(__file__).resolve().parent / "golden_syllabus_eval.json"


def _tokenize(text: str) -> List[str]:
    return re.findall(r"[a-z0-9_+#.:-]+", text.lower())


def _offline_tfidf_rank(query: str, chunks: List[Dict[str, Any]], k: int = 5, cutoff: float | None = None) -> List[Dict[str, Any]]:
    """Deterministic local TF-IDF cosine distance + optional lexical boost for offline evals."""
    n_docs = len(chunks)
    if n_docs == 0:
        return []
    doc_tokens = [_tokenize(c["content"]) for c in chunks]
    df: Counter[str] = Counter()
    for toks in doc_tokens:
        df.update(set(toks))

    def vec(toks: List[str]) -> Dict[str, float]:
        tf = Counter(toks)
        total = max(1, len(toks))
        return {t: (cnt / total) * (math.log((n_docs + 1) / (df[t] + 1)) + 1.0) for t, cnt in tf.items()}

    q_vec = vec(_tokenize(query))
    q_norm = math.sqrt(sum(v * v for v in q_vec.values())) or 1.0

    scored = []
    for idx, c in enumerate(chunks):
        d_vec = vec(doc_tokens[idx])
        d_norm = math.sqrt(sum(v * v for v in d_vec.values())) or 1.0
        dot = sum(q_vec[t] * d_vec.get(t, 0.0) for t in q_vec)
        sim = dot / (q_norm * d_norm)
        dist = round(1.0 - sim, 4)
        if cutoff is not None and dist > cutoff:
            continue
        scored.append({**c, "distance": dist})

    scored.sort(key=lambda x: x["distance"])
    return scored[:k]


def run_offline_eval(dataset_path: Path, output_path: Path, k: int, cutoff: float | None) -> None:
    dataset = json.loads(dataset_path.read_text(encoding="utf-8"))
    pdf_bytes = SYLLABUS_PATH.read_bytes()
    parser = PDFParser()

    from app.routers import tutor as tutor_router

    if hasattr(parser, "parse_pdf_pages_bytes") and hasattr(tutor_router, "chunk_pages"):
        pages = parser.parse_pdf_pages_bytes(pdf_bytes)
        chunk_objs = tutor_router.chunk_pages(pages)
    else:
        raw_text = parser.parse_pdf_bytes(pdf_bytes)
        chunk_texts = tutor_router.chunk_text(raw_text.strip(), chunk_size=500, overlap=50)
        chunk_objs = [{"content": t, "page_number": None} for t in chunk_texts]

    # Measure structural integrity: how many chunks have page_number, and how many split code blocks
    has_page_numbers = sum(1 for c in chunk_objs if c.get("page_number") is not None)
    unbalanced_braces = sum(
        1 for c in chunk_objs if c["content"].count("{") != c["content"].count("}")
    )

    results: List[Dict[str, Any]] = []
    for item in dataset:
        ranked = _offline_tfidf_rank(item["question"], chunk_objs, k=k, cutoff=cutoff)
        combined = "\n".join(c["content"] for c in ranked).lower()
        expected_behavior = item["expected_behavior"]

        if expected_behavior == "answer":
            cit_kws = item.get("expected_citation_keywords", [])
            cit_hits = [kw for kw in cit_kws if kw.lower() in combined]
            citation_hit = len(cit_hits) > 0 if cit_kws else len(ranked) > 0
            expected_pages = set(item.get("expected_pages", []))
            retrieved_pages = {c.get("page_number") for c in ranked if c.get("page_number") is not None}
            page_hit = bool(expected_pages & retrieved_pages) if expected_pages and retrieved_pages else None
            passed = citation_hit
        else:
            citation_hit = len(ranked) == 0
            page_hit = None
            passed = len(ranked) == 0

        distances = [c["distance"] for c in ranked]
        results.append({
            "id": item["id"],
            "category": item["category"],
            "expected_behavior": expected_behavior,
            "passed": passed,
            "citation_hit": citation_hit,
            "page_hit": page_hit,
            "retrieved_count": len(ranked),
            "min_distance": min(distances) if distances else None,
        })

    in_syl = [r for r in results if r["expected_behavior"] == "answer"]
    out_syl = [r for r in results if r["expected_behavior"] == "refusal"]
    page_hits = [r["page_hit"] for r in in_syl if r["page_hit"] is not None]

    summary = {
        "mode": "offline_tfidf",
        "total_chunks": len(chunk_objs),
        "chunks_with_page_number": has_page_numbers,
        "chunks_with_unbalanced_braces": unbalanced_braces,
        "cutoff": cutoff,
        "total": len(results),
        "passed": sum(1 for r in results if r["passed"]),
        "in_syllabus_citation_hit_rate": round(sum(1 for r in in_syl if r["citation_hit"]) / max(1, len(in_syl)), 4),
        "in_syllabus_page_hit_rate": round(sum(1 for p in page_hits if p) / len(page_hits), 4) if page_hits else 0.0,
        "out_of_syllabus_zero_chunk_rate": round(sum(1 for r in out_syl if r["retrieved_count"] == 0) / max(1, len(out_syl)), 4),
        "in_syllabus_min_distances": [r["min_distance"] for r in in_syl if r["min_distance"] is not None],
        "out_of_syllabus_min_distances": [r["min_distance"] for r in out_syl if r["min_distance"] is not None],
    }
    output_path.write_text(json.dumps({"summary": summary, "results": results}, indent=2), encoding="utf-8")
    print("Offline Eval Summary:", json.dumps(summary, indent=2))


async def ensure_eval_document_ingested(reingest: bool = False) -> int:
    """Ensures CPP_Syllabus.pdf is ingested for EVAL_USER_ID using the active chunking & parser logic."""
    async with get_user_db_connection(EVAL_USER_ID) as conn:
        existing_id = await conn.fetchval(
            "SELECT id FROM documents WHERE user_id = $1 AND deleted_at IS NULL ORDER BY id DESC LIMIT 1",
            EVAL_USER_ID,
        )
        if existing_id and not reingest:
            return int(existing_id)

        if existing_id and reingest:
            await conn.execute("UPDATE documents SET deleted_at = now() WHERE user_id = $1", EVAL_USER_ID)

    from app.routers import tutor as tutor_router

    pdf_bytes = SYLLABUS_PATH.read_bytes()
    parser = PDFParser()

    has_page_parser = hasattr(parser, "parse_pdf_pages_bytes") and hasattr(tutor_router, "chunk_pages")
    if has_page_parser:
        pages = parser.parse_pdf_pages_bytes(pdf_bytes)
        chunk_objs = tutor_router.chunk_pages(pages)
        chunk_texts = [c["content"] for c in chunk_objs]
    else:
        raw_text = parser.parse_pdf_bytes(pdf_bytes)
        chunk_texts = tutor_router.chunk_text(raw_text.strip(), chunk_size=500, overlap=50)
        chunk_objs = [{"content": t, "page_number": None} for t in chunk_texts]

    embeddings = await generate_embeddings_batch(chunk_texts)

    async with get_user_db_connection(EVAL_USER_ID) as conn:
        doc_id = await conn.fetchval(
            "INSERT INTO documents (user_id, title, source_type) VALUES ($1, $2, $3) RETURNING id",
            EVAL_USER_ID,
            "CPP_Syllabus.pdf",
            "pdf",
        )
        if has_page_parser:
            records = [
                (doc_id, obj["content"], f"[{','.join(map(str, emb))}]", idx, obj.get("page_number"))
                for idx, (obj, emb) in enumerate(zip(chunk_objs, embeddings))
            ]
            await conn.executemany(
                "INSERT INTO chunks (document_id, content, embedding, chunk_index, page_number) VALUES ($1, $2, $3::vector, $4, $5)",
                records,
            )
        else:
            records = [
                (doc_id, obj["content"], f"[{','.join(map(str, emb))}]", idx)
                for idx, (obj, emb) in enumerate(zip(chunk_objs, embeddings))
            ]
            await conn.executemany(
                "INSERT INTO chunks (document_id, content, embedding, chunk_index) VALUES ($1, $2, $3::vector, $4)",
                records,
            )
    return int(doc_id)


async def evaluate_question(item: Dict[str, Any], k: int = 5) -> Dict[str, Any]:
    question = item["question"]
    t0 = time.perf_counter()
    chunks = await retrieve(user_id=EVAL_USER_ID, question=question, k=k)
    retrieval_ms = round((time.perf_counter() - t0) * 1000, 1)

    async with get_user_db_connection(EVAL_USER_ID) as conn:
        await conn.execute("DELETE FROM tutor_messages WHERE user_id = $1", EVAL_USER_ID)

    answer_parts: List[str] = []
    sources: List[Dict[str, Any]] = []
    t1 = time.perf_counter()
    async for event in stream_tutor_response(user_id=EVAL_USER_ID, question=question, k=k):
        if not event.startswith("data: "):
            continue
        raw = event[6:].strip()
        if raw == "[DONE]":
            continue
        try:
            payload = json.loads(raw)
        except json.JSONDecodeError:
            continue
        if payload.get("type") == "metadata":
            sources = payload.get("sources", [])
        elif payload.get("type") == "delta":
            answer_parts.append(payload.get("text", ""))
    total_ms = round((time.perf_counter() - t1) * 1000, 1)
    answer = "".join(answer_parts).strip()

    combined_chunk_text = "\n".join(c.get("content", "") for c in chunks).lower()
    answer_lower = answer.lower()

    expected_behavior = item["expected_behavior"]
    if expected_behavior == "answer":
        cit_kws = item.get("expected_citation_keywords", [])
        cit_hits = [kw for kw in cit_kws if kw.lower() in combined_chunk_text]
        citation_hit = len(cit_hits) > 0 if cit_kws else len(chunks) > 0

        ans_kws = item.get("expected_answer_keywords", [])
        ans_hits = [kw for kw in ans_kws if kw.lower() in answer_lower]
        answer_hit = (len(ans_hits) / len(ans_kws) >= 0.5) if ans_kws else bool(answer)
        refusal_triggered = "isn't in your study material" in answer_lower or "not in your study material" in answer_lower
        passed = citation_hit and answer_hit and not refusal_triggered
    else:
        refusal_triggered = (
            "isn't in your study material" in answer_lower
            or "not in your study material" in answer_lower
            or "not covered in your study material" in answer_lower
        )
        citation_hit = len(chunks) == 0
        answer_hit = refusal_triggered
        passed = refusal_triggered

    distances = [c.get("distance") for c in chunks if c.get("distance") is not None]
    return {
        "id": item["id"],
        "category": item["category"],
        "expected_behavior": expected_behavior,
        "passed": passed,
        "citation_hit": citation_hit,
        "answer_hit": answer_hit,
        "refusal_triggered": refusal_triggered,
        "retrieved_count": len(chunks),
        "min_distance": min(distances) if distances else None,
        "max_distance": max(distances) if distances else None,
        "retrieval_ms": retrieval_ms,
        "total_ms": total_ms,
        "sources": sources,
        "answer_preview": answer[:220],
    }


async def run_eval(dataset_path: Path, output_path: Path, reingest: bool, k: int) -> None:
    dataset = json.loads(dataset_path.read_text(encoding="utf-8"))
    doc_id = await ensure_eval_document_ingested(reingest=reingest)
    print(f"Eval document ready (doc_id={doc_id}), running {len(dataset)} questions...")

    results: List[Dict[str, Any]] = []
    for item in dataset:
        res = await evaluate_question(item, k=k)
        results.append(res)
        status_str = "PASS" if res["passed"] else "FAIL"
        print(
            f"[{status_str}] {res['id']} ({res['category']}) | chunks={res['retrieved_count']} "
            f"| min_dist={res['min_distance']} | refusal={res['refusal_triggered']}"
        )

    in_syl = [r for r in results if r["expected_behavior"] == "answer"]
    out_syl = [r for r in results if r["expected_behavior"] == "refusal"]

    summary = {
        "mode": "live",
        "total": len(results),
        "passed": sum(1 for r in results if r["passed"]),
        "overall_pass_rate": round(sum(1 for r in results if r["passed"]) / max(1, len(results)), 4),
        "in_syllabus_count": len(in_syl),
        "in_syllabus_citation_hit_rate": round(sum(1 for r in in_syl if r["citation_hit"]) / max(1, len(in_syl)), 4),
        "in_syllabus_answer_pass_rate": round(sum(1 for r in in_syl if r["passed"]) / max(1, len(in_syl)), 4),
        "out_of_syllabus_count": len(out_syl),
        "out_of_syllabus_refusal_rate": round(sum(1 for r in out_syl if r["refusal_triggered"]) / max(1, len(out_syl)), 4),
        "out_of_syllabus_zero_chunk_rate": round(sum(1 for r in out_syl if r["retrieved_count"] == 0) / max(1, len(out_syl)), 4),
        "in_syllabus_min_distances": [r["min_distance"] for r in in_syl if r["min_distance"] is not None],
        "out_of_syllabus_min_distances": [r["min_distance"] for r in out_syl if r["min_distance"] is not None],
    }

    report = {"summary": summary, "results": results}
    output_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print("\nSummary:", json.dumps(summary, indent=2))
    await close_db_pool()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dataset", type=Path, default=DEFAULT_DATASET)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--reingest", action="store_true")
    parser.add_argument("--offline", action="store_true")
    parser.add_argument("--cutoff", type=float, default=None)
    parser.add_argument("--k", type=int, default=5)
    args = parser.parse_args()
    if args.offline:
        run_offline_eval(args.dataset, args.output, args.k, args.cutoff)
    else:
        asyncio.run(run_eval(args.dataset, args.output, args.reingest, args.k))


if __name__ == "__main__":
    main()
