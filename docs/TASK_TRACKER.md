# PaadhAI — Project Task Tracker

> Tracks every milestone from initial setup through production deployment.
>
> **Last Updated:** 2027-01-02 · Core platform, AI Tutor (RAG), Study Materials, Security/RLS, Performance, UI Polish, and Staging Setup complete.

---

## Legend
| Symbol | Meaning |
|--------|---------|
| ✅ | Completed |
| 🔄 | In Progress |
| ⬜ | Not Started |

---

## Phase 1 — Project Setup & Infrastructure

| # | Task | Status |
|---|------|--------|
| 1.1 | Initialize Next.js (App Router) + TypeScript frontend | ✅ |
| 1.2 | Configure Tailwind CSS v4 | ✅ |
| 1.3 | Setup Python FastAPI backend with virtual environment | ✅ |
| 1.4 | Configure `.gitignore` and git repository | ✅ |
| 1.5 | Write `README.md`, `frontend/README.md`, and `docs/PRD.md` | ✅ |
| 1.6 | Setup environment variable files (`.env.local`, `backend/.env`, `.env.example`) | ✅ |
| 1.7 | Define project folder structure (`frontend/`, `backend/`, `migrations/`, `docs/`) | ✅ |

---

## Phase 2 — Database & Security (Neon + RLS)

| # | Task | Status |
|---|------|--------|
| 2.1 | Design relational schema (`subjects`, `topics`, `doubts`, `papers`, `paper_questions`, `study_materials`) | ✅ |
| 2.2 | Migrate database to Neon Serverless Postgres + `pgvector` | ✅ |
| 2.3 | Setup Neon serverless client (`lib/db.ts`) and pooled `asyncpg` (`backend/app/database.py`) | ✅ |
| 2.4 | Add non-owner `paadhai_app` role (`NOBYPASSRLS`) & RLS policies (`migrations/001_phase1_rls.sql`) | ✅ |
| 2.5 | Add composite & partial database indexes (`migrations/002_phase2_indexes.sql`) | ✅ |
| 2.6 | Add soft-delete `deleted_at` columns & active partial indexes (`migrations/003_phase3_soft_delete.sql`) | ✅ |
| 2.7 | Add RAG chunk metadata, `tsvector` GIN index, check-question state (`migrations/004_*.sql`) | ✅ |
| 2.8 | Add atomic Postgres-backed `rate_limits` table (`migrations/005_rate_limits.sql`) | ✅ |

---

## Phase 3 — Authentication

| # | Task | Status |
|---|------|--------|
| 3.1 | Integrate Clerk authentication (`<ClerkProvider>`, `/login`, `/signup`) | ✅ |
| 3.2 | Configure Clerk middleware via `frontend/proxy.ts` (Next.js 16 convention) | ✅ |
| 3.3 | Add Svix-verified Clerk webhook handler (`/api/webhooks/clerk`) | ✅ |
| 3.4 | Add backend Clerk JWKS JWT verification (`backend/app/utils/auth.py`) | ✅ |
| 3.5 | Add user profile dialog, avatar, and Clerk `signOut()` in Sidebar | ✅ |

---

## Phase 4 — Landing Page & App Shell

| # | Task | Status |
|---|------|--------|
| 4.1 | Build Landing Page (`Navbar`, `Hero`, `Features`, `ValueProps`, `Personas`, `LiveDemo`, `SocialProof`, `FinalCTA`, `Footer`) | ✅ |
| 4.2 | Build `StudyLayout`, `Sidebar`, `AppSidebar`, `DashboardTopbar`, and `SiteHeader` / `SiteFooter` | ✅ |
| 4.3 | Add dark mode support via `next-themes` (`ThemeProvider`, `ThemeToggle`) | ✅ |

---

## Phase 5 — Dashboard, Subjects & Syllabus Tracker

| # | Task | Status |
|---|------|--------|
| 5.1 | Build Dashboard page (`/dashboard`) with progress overview, exam countdowns, and quick actions | ✅ |
| 5.2 | Build Subjects & Syllabus Tracker (`/subjects`, `SyllabusTracker/*`) | ✅ |
| 5.3 | Implement Subject & Topic CRUD via Next.js Server Actions (`actions/subjects.ts`, `actions/topics.ts`) | ✅ |
| 5.4 | Implement bulk topic import, status cycling, `is_weak` flag, and soft-delete with undo | ✅ |

---

## Phase 6 — AI Doubt Solver

| # | Task | Status |
|---|------|--------|
| 6.1 | Build Doubts page UI (`/doubts`) and Server Actions (`actions/doubts.ts`) | ✅ |
| 6.2 | Build FastAPI `POST /doubts/solve` with Gemini Flash fallback chain | ✅ |
| 6.3 | Add image upload support (Base64) for handwritten/printed questions | ✅ |
| 6.4 | Add optional Google Search grounding with source citations (`GroundingSource`) | ✅ |
| 6.5 | Enforce Postgres-backed hourly rate limiting (`rate_limiter.py`) | ✅ |

---

## Phase 7 — Past Paper Analyzer & Expected Questions

| # | Task | Status |
|---|------|--------|
| 7.1 | Build Papers page UI (`/papers`) with PDF upload and syllabus topic matching | ✅ |
| 7.2 | Build FastAPI `POST /papers/analyze` with structured JSON schema output | ✅ |
| 7.3 | Implement Expected Questions AI generation (`actions/expected-questions.ts`) & `jsPDF` export | ✅ |
| 7.4 | Store paper metadata and extracted questions (`actions/papers.ts`) | ✅ |

---

## Phase 8 — AI Tutor (RAG, Streaming & Mastery Tracking)

| # | Task | Status |
|---|------|--------|
| 8.1 | Build `/tutor` UI (`TutorHeader`, `TutorMessageList`, `TutorChatInput`, `TutorSidePanel`) & hooks | ✅ |
| 8.2 | Implement PDF ingestion (`POST /tutor/ingest`) with streaming 413 size guard & structure-aware chunking | ✅ |
| 8.3 | Implement hybrid search (`pgvector` cosine + `tsvector` FTS via RRF) in `retrieval_service.py` | ✅ |
| 8.4 | Implement SSE streaming chat (`POST /tutor/chat`) proxied via `/api/backend/[...path]` | ✅ |
| 8.5 | Implement check-question grading (`POST /tutor/grade`) & `student_progress` mastery tracking | ✅ |
| 8.6 | Implement document list, soft-delete/restore, and chat history endpoints | ✅ |

---

## Phase 9 — Study Materials Hub

| # | Task | Status |
|---|------|--------|
| 9.1 | Build Study Materials page (`/materials`) with notes, links, videos, and documents | ✅ |
| 9.2 | Implement Server Actions (`actions/materials.ts`) with `public`/`private` visibility & RLS | ✅ |
| 9.3 | Add search/filter, inline form errors (`FormError`), and undoable soft-delete | ✅ |

---

## Phase 10 — Quality, Observability & Testing

| # | Task | Status |
|---|------|--------|
| 10.1 | Add loading skeletons (`dashboard/loading.tsx`), `error.tsx`, `global-error.tsx`, and `not-found.tsx` | ✅ |
| 10.2 | Add inline `FormError` validation and `sonner` toast notifications | ✅ |
| 10.3 | Integrate Sentry (`@sentry/nextjs` & `sentry-sdk`) and health endpoints (`/health`, `/health/live`, `/api/health`) | ✅ |
| 10.4 | Add frontend & backend feature flags (`lib/feature-flags.ts`, `utils/feature_flags.py`) | ✅ |
| 10.5 | Add backend test suites (`backend/tests/*`) and offline RAG eval harness (`backend/evals/run_eval.py`) | ✅ |
| 10.6 | Document staging environment setup (`docs/staging-setup.md`) and Railway config (`backend/railway.toml`) | ✅ |

---

## Phase 11 — Production Deployment

| # | Task | Status |
|---|------|--------|
| 11.1 | Provision production Neon database branch & run `migrations/001`–`005` | ⬜ |
| 11.2 | Deploy FastAPI backend to Railway and configure production env vars | ⬜ |
| 11.3 | Deploy Next.js frontend to Vercel and configure production Clerk/Neon env vars | ⬜ |
| 11.4 | Configure Clerk production redirect URLs, webhooks, and `paadhai.online` domain | ⬜ |
| 11.5 | Run end-to-end production smoke tests across all features | ⬜ |
