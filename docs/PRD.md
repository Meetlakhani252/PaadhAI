# PaadhAI — Product Requirements Document (PRD)

> **Tagline:** Know what to study, get unstuck, beat the paper.  
> **Version:** 2.0 (Updated to reflect current implementation)  
> **Last Updated:** 2027-01-02  
> **Status:** Core Platform, AI Tutor (RAG), Security/RLS, Observability, and Staging Ready; Production Deployment Pending

---

## 1. Executive Summary

**PaadhAI** is a subject-agnostic, AI-powered exam preparation and learning platform built for university and competitive-exam students. It unifies structured syllabus tracking, instant multi-modal doubt resolution, past exam paper analysis, a RAG-powered AI Tutor with mastery tracking, and a collaborative study materials hub into a single workspace.

---

## 2. Problem Statement & Target Users

### Problems Addressed
1. **Scattered study tracking**: Students lose track of syllabus completion, weak topics, and upcoming exam dates across spreadsheets and notes.
2. **Slow doubt resolution**: Generic chatbots lack syllabus context, handwritten-question support, and verifiable web citations.
3. **Unfocused exam prep**: Past question papers are rarely mapped systematically to syllabus topics to highlight high-frequency areas.
4. **Passive reading**: Reading static PDFs without active recall or mastery feedback leads to poor retention.

### Target Personas
- **Undergraduate & Postgraduate Students**: Managing multiple semester subjects with strict exam deadlines.
- **Competitive Exam Aspirants**: Tracking large syllabi, weak areas, and past-paper topic weightage.

---

## 3. Architecture & Tech Stack

| Layer | Technology |
|-------|------------|
| **Frontend** | Next.js 16.3.5 (App Router), React 19.2.8, TypeScript 5.9.3, Tailwind CSS v4, Radix UI, Lucide React, `next-themes`, `sonner`, `react-markdown`, `remark-gfm`, `jsPDF` |
| **Authentication** | Clerk (`@clerk/nextjs` + `svix` webhook verification, Next.js `proxy.ts` route protection) |
| **Backend API** | FastAPI (Python 3.10+), Uvicorn, Pydantic, `httpx`, `PyJWT` |
| **AI / LLM & Parsing** | Google Gemini (`gemini-3.8-flash` primary with fallback chain `gemini-3.5-flash`, `gemini-3.5-flash-lite`, `gemini-flash-latest`), `pdfplumber`, `PyPDF2`, `pytesseract` |
| **Database** | Neon Serverless PostgreSQL + `pgvector` (accessed via `@neondatabase/serverless` in Next.js Server Actions and pooled `asyncpg` in FastAPI) |
| **Observability** | Sentry (`@sentry/nextjs` & `sentry-sdk`), structured logging, `/health` & `/health/live` probes |
| **Deployment Targets** | Vercel (Frontend), Railway (Backend via `railway.toml` / `Procfile`), Neon (Database branches) |

---

## 4. Functional Requirements & Implementation Status

### FR-1: Authentication & User Isolation
- **FR-1.1**: Sign up / Sign in via Clerk (`/login`, `/signup`) with route protection in `frontend/proxy.ts`. — **Implemented ✅**
- **FR-1.2**: Clerk webhook verification (`/api/webhooks/clerk`) using Svix signatures (`user.created`, `user.updated`, `user.deleted`). — **Implemented ✅**
- **FR-1.3**: Backend JWT verification (`backend/app/utils/auth.py`) with optional local dev header fallback (`ALLOW_DEV_USER_HEADER`). — **Implemented ✅**
- **FR-1.4**: Database-level Row-Level Security (RLS) enforced via non-owner role `paadhai_app` (`NOBYPASSRLS`) and session-scoped `app.user_id` (`migrations/001_phase1_rls.sql`). — **Implemented ✅**

### FR-2: Dashboard & Syllabus Tracker
- **FR-2.1**: Subject CRUD (name, exam date, countdown timer) via Next.js Server Actions (`frontend/app/actions/subjects.ts`). — **Implemented ✅**
- **FR-2.2**: Bulk topic import and individual topic CRUD (`frontend/app/actions/topics.ts`). — **Implemented ✅**
- **FR-2.3**: Topic status cycling (`not_started` → `in_progress` → `done`), completion percentage progress bars, and `is_weak` toggle. — **Implemented ✅**
- **FR-2.4**: Soft delete with undo support (`deleted_at` columns in `migrations/003_phase3_soft_delete.sql`). — **Implemented ✅**

### FR-3: AI Doubt Solver
- **FR-3.1**: Submit text doubts and optional handwritten/printed question images (Base64) per subject (`frontend/app/doubts/page.tsx`, `POST /doubts/solve`). — **Implemented ✅**
- **FR-3.2**: Optional Google Search grounding (`enable_web_search`) returning `sources` (title + URL) and `web_search_queries`. — **Implemented ✅**
- **FR-3.3**: Persist doubts and resolved answers in Neon `doubts` table (`frontend/app/actions/doubts.ts`). — **Implemented ✅**
- **FR-3.4**: Per-user Postgres-backed hourly rate limiting (`rate_limits` table, `LLM_RATE_LIMIT_PER_HOUR`). — **Implemented ✅**

### FR-4: Past Paper Analyzer & Expected Questions
- **FR-4.1**: Upload past exam PDFs or paste paper text, paired with syllabus topics (`POST /papers/analyze`, `frontend/app/papers/page.tsx`). — **Implemented ✅**
- **FR-4.2**: Extract structured questions mapped to syllabus topics using Gemini structured JSON output (`PAPER_ANALYZE_RESPONSE_SCHEMA`). — **Implemented ✅**
- **FR-4.3**: Generate expected exam questions (`frontend/app/actions/expected-questions.ts`) and export to PDF via `jsPDF`. — **Implemented ✅**
- **FR-4.4**: Store paper metadata and extracted questions in `papers` and `paper_questions` tables (`frontend/app/actions/papers.ts`). — **Implemented ✅**

### FR-5: AI Tutor (RAG, Streaming & Mastery Tracking)
- **FR-5.1**: Upload and ingest PDF study materials (`POST /tutor/ingest`) with streaming file-size enforcement (`MAX_INGEST_FILE_SIZE_BYTES`, default 10 MB), structure-aware chunking (`page_number`, `section_heading`), and batch vector embeddings. — **Implemented ✅**
- **FR-5.2**: Hybrid RAG retrieval (`backend/app/services/retrieval_service.py`) combining `pgvector` cosine distance (`RAG_COSINE_DISTANCE_CUTOFF=0.55`) and PostgreSQL `tsvector` full-text search via Reciprocal Rank Fusion (`RRF_K=60`). — **Implemented ✅**
- **FR-5.3**: Server-Sent Events (SSE) streaming tutor responses (`POST /tutor/chat`) proxied via Next.js `/api/backend/[...path]`. — **Implemented ✅**
- **FR-5.4**: Interactive check-question grading (`POST /tutor/grade`) that updates `student_progress.mastery_score` and explicit check-question state on `tutor_messages`. — **Implemented ✅**
- **FR-5.5**: Document management (`GET /tutor/documents`, soft `DELETE /tutor/documents/{id}`, `POST /tutor/documents/{id}/restore`), chat history (`GET/DELETE /tutor/history`), and mastery progress view (`GET /tutor/progress`). — **Implemented ✅**

### FR-6: Study Materials Hub
- **FR-6.1**: Organize notes, links, videos, and documents by subject (`frontend/app/materials/page.tsx`, `frontend/app/actions/materials.ts`). — **Implemented ✅**
- **FR-6.2**: Visibility controls (`public` vs `private` enforced by RLS policies), search/filtering, and soft-delete with undo restore. — **Implemented ✅**

### FR-7: UX, Reliability & Observability
- **FR-7.1**: Dark mode (`next-themes`), inline `FormError` validation, `sonner` toast notifications, loading skeletons, and custom `error.tsx` / `global-error.tsx` / `not-found.tsx`. — **Implemented ✅**
- **FR-7.2**: Feature flags on both frontend (`NEXT_PUBLIC_FF_*`) and backend (`FF_*`) for safe rollouts. — **Implemented ✅**
- **FR-7.3**: Health endpoints (`GET /health`, `GET /health/live`, `GET /api/health`) and Sentry error/performance monitoring. — **Implemented ✅**
- **FR-7.4**: Automated backend security, operations, and RAG test suites (`backend/tests/`) plus offline RAG evaluation harness (`backend/evals/run_eval.py`). — **Implemented ✅**

---

## 5. Database Schema Summary

- **Core Tables**: `subjects`, `topics` (with `is_weak`, `status`), `doubts`, `papers`, `paper_questions`, `study_materials` (with `visibility`).
- **AI Tutor & Ops Tables**: `documents`, `chunks` (with `embedding` vector, `page_number`, `section_heading`, `content_tsv` GIN index), `tutor_messages` (with `has_check_question`, `check_question_text`, `check_question_topic`, `check_question_answered`), `student_progress` (`topic`, `mastery_score`, `last_revised`), `rate_limits` (`scope`, `user_id`, `window_start`, `request_count`).
- **Migrations**: `migrations/001_phase1_rls.sql` through `migrations/005_rate_limits.sql`.

---

## 6. Non-Functional Requirements

- **Security**: Clerk JWT authentication, `NOBYPASSRLS` Postgres role, strict `app.user_id` isolation, Svix-verified webhooks, and bounded upload streaming (`413 Payload Too Large` guard).
- **Performance**: Composite and partial indexes on active (`deleted_at IS NULL`) rows, pooled `asyncpg` connections, Next.js code splitting, and cache headers on health/API routes.
- **Resilience**: Gemini multi-model fallback with exponential backoff retries (`GEMINI_MAX_RETRIES`, `GEMINI_RETRY_BASE_SECONDS`) and atomic Postgres rate limiting.

---

## 7. Remaining Roadmap (To Production)

1. Provision production Neon branch and run `migrations/001`–`005`.
2. Deploy FastAPI backend to Railway (`backend/railway.toml`) and configure production env vars.
3. Deploy Next.js frontend to Vercel (`frontend/`), configure production Clerk keys/webhooks and `paadhai.online` domain.
4. Run end-to-end production smoke tests (Auth → Syllabus → Doubts → Papers → AI Tutor → Materials).
