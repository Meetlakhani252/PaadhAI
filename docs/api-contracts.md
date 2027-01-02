# PaadhAI API Contracts

All protected backend endpoints require Clerk JWT authentication (`Authorization: Bearer <token>`), except in local development when `ALLOW_DEV_USER_HEADER=true` (accepts `X-User-Id`). Frontend client calls are proxied via `/api/backend/[...path]`.

---

## Health & Probes

### `GET /health`
- **Auth**: Public
- **Response (`200` / `503`)**:
  ```json
  {
    "status": "healthy",
    "service": "paadhai-api",
    "version": "1.0.0",
    "environment": "development",
    "checks": { "database": "ok" }
  }
  ```

### `GET /health/live`
- **Auth**: Public
- **Response (`200`)**: `{ "status": "alive", "service": "paadhai-api", "version": "1.0.0", "environment": "..." }`

---

## Doubt Solver

### `POST /doubts/solve`
- **Rate Limit**: `LLM_RATE_LIMIT_PER_HOUR` (default `60`/hr per user, scope `doubts`)
- **Request (`DoubtRequest`)**:
  ```json
  {
    "subject_id": "string",
    "question_text": "string",
    "image_base64": "string | null",
    "mime_type": "image/jpeg",
    "enable_web_search": true
  }
  ```
- **Response (`DoubtResponse`)**:
  ```json
  {
    "answer_text": "string",
    "sources": [{ "title": "string", "url": "string" }],
    "web_search_queries": ["string"],
    "web_search_used": false
  }
  ```

---

## Paper Analyzer

### `POST /papers/analyze`
- **Rate Limit**: `LLM_RATE_LIMIT_PER_HOUR` (default `60`/hr per user, scope `papers`)
- **Request (`PaperAnalyzeRequest`)**:
  ```json
  {
    "subject_id": "string",
    "year": 2025,
    "paper_type": "Final Exam",
    "pdf_base64": "string | null",
    "paper_text": "string | null",
    "syllabus_topics": ["string"]
  }
  ```
- **Response (`PaperAnalyzeResponse`)**:
  ```json
  {
    "questions": [{ "question_text": "string", "topic": "string" }],
    "total_extracted": 0,
    "matched_topics": ["string"]
  }
  ```

---

## AI Tutor (RAG & Mastery)

### `POST /tutor/ingest`
- **Content-Type**: `multipart/form-data` (`file`: PDF up to `MAX_INGEST_FILE_SIZE_BYTES`, optional `title`)
- **Response (`200`)**: `{ "document_id": 1, "chunk_count": 24 }`

### `POST /tutor/chat`
- **Rate Limit**: `TUTOR_RATE_LIMIT_PER_HOUR` (default `30`/hr per user, scope `tutor`)
- **Request (`TutorChatRequest`)**: `{ "message": "string", "k": 5 }`
- **Response**: `text/event-stream` (Server-Sent Events) grounded in hybrid `pgvector` + `tsvector` RRF retrieval.

### `POST /tutor/grade`
- **Rate Limit**: `TUTOR_RATE_LIMIT_PER_HOUR`
- **Request (`GradeAnswerRequest`)**:
  ```json
  {
    "question": "string",
    "answer": "string",
    "topic": "string | null"
  }
  ```
- **Response**: Grading feedback and updated `student_progress.mastery_score`.

### `GET /tutor/history`
- **Response**: Last 50 messages from `tutor_messages` ordered oldest-first (`id`, `role`, `content`, `source_chunk_ids`, `created_at`).

### `DELETE /tutor/history`
- **Response**: `{ "status": "cleared", "message": "Chat history cleared successfully" }`

### `GET /tutor/documents`
- **Response**: List of active (`deleted_at IS NULL`) user documents (`id`, `title`, `created_at`, `chunk_count`).

### `DELETE /tutor/documents/{document_id}`
- **Response**: `{ "status": "deleted", "document_id": 1 }` (soft delete)

### `POST /tutor/documents/{document_id}/restore`
- **Response**: `{ "status": "restored", "document_id": 1 }`

### `GET /tutor/progress`
- **Response**: List of `student_progress` rows (`topic`, `mastery_score`, `last_revised`) sorted by lowest mastery first.

---

## Frontend Next.js API Routes

- `GET /api/health` — Frontend health check probing Neon Postgres (`withUserDb`).
- `POST /api/webhooks/clerk` — Svix-verified Clerk webhook handler (`user.created`, `user.updated`, `user.deleted`).
- `ANY /api/backend/[...path]` — Same-origin proxy forwarding authenticated requests to FastAPI.
