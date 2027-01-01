from typing import Any, Dict, List, Optional
import logging
from app.config import settings
from app.database import get_user_db_connection
from app.services.embedding_service import embed_text

logger = logging.getLogger("retrieval_service")

RRF_K = 60


async def retrieve(
    user_id: str,
    question: str,
    k: int = 5,
    distance_cutoff: Optional[float] = None,
) -> List[Dict[str, Any]]:
    """
    Hybrid search combining pgvector cosine distance and PostgreSQL tsvector full-text
    search via Reciprocal Rank Fusion (RRF), strictly scoped to the user's documents
    and filtered by cosine distance_cutoff.
    """
    if not question or not question.strip():
        return []

    cleaned_question = question.strip()
    cutoff = settings.RAG_COSINE_DISTANCE_CUTOFF if distance_cutoff is None else distance_cutoff
    candidate_k = max(k * 4, 20)

    query_embedding = await embed_text(cleaned_question)
    vector_str = f"[{','.join(map(str, query_embedding))}]"

    async with get_user_db_connection(user_id) as conn:
        rows = await conn.fetch(
            """
            WITH vec_candidates AS (
                SELECT
                    c.id AS chunk_id,
                    c.document_id,
                    c.content,
                    c.chunk_index,
                    c.page_number,
                    c.section_heading,
                    d.title AS document_title,
                    (c.embedding <=> $1::vector) AS distance,
                    ROW_NUMBER() OVER (ORDER BY (c.embedding <=> $1::vector) ASC) AS vec_rank
                FROM chunks c
                JOIN documents d ON c.document_id = d.id
                WHERE d.user_id = $2
                  AND d.deleted_at IS NULL
                  AND (c.embedding <=> $1::vector) <= $5
                ORDER BY (c.embedding <=> $1::vector) ASC
                LIMIT $4
            ),
            fts_candidates AS (
                SELECT
                    c.id AS chunk_id,
                    ROW_NUMBER() OVER (
                        ORDER BY ts_rank_cd(c.content_tsv, websearch_to_tsquery('english', $3)) DESC
                    ) AS fts_rank
                FROM chunks c
                JOIN documents d ON c.document_id = d.id
                WHERE d.user_id = $2
                  AND d.deleted_at IS NULL
                  AND c.content_tsv @@ websearch_to_tsquery('english', $3)
                  AND (c.embedding <=> $1::vector) <= $5
                LIMIT $4
            )
            SELECT
                v.chunk_id,
                v.document_id,
                v.content,
                v.chunk_index,
                v.page_number,
                v.section_heading,
                v.document_title,
                v.distance,
                (
                    (1.0 / ($6 + v.vec_rank)) +
                    COALESCE(1.0 / ($6 + f.fts_rank), 0.0)
                ) AS rrf_score
            FROM vec_candidates v
            LEFT JOIN fts_candidates f ON v.chunk_id = f.chunk_id
            ORDER BY rrf_score DESC, v.distance ASC
            LIMIT $7
            """,
            vector_str,
            user_id,
            cleaned_question,
            candidate_k,
            cutoff,
            float(RRF_K),
            k,
        )

    return [
        {
            "chunk_id": row["chunk_id"],
            "document_id": row["document_id"],
            "content": row["content"],
            "chunk_index": row["chunk_index"],
            "page_number": row["page_number"],
            "section_heading": row["section_heading"],
            "document_title": row["document_title"],
            "distance": float(row["distance"]) if row["distance"] is not None else None,
            "rrf_score": float(row["rrf_score"]) if row["rrf_score"] is not None else None,
        }
        for row in rows
    ]
