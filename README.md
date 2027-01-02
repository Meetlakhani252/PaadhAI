# PaadhAI

> **Know what to study, get unstuck, beat the paper.**  
> A subject-agnostic AI-powered learning platform for structured syllabus tracking, RAG-based AI tutoring, multi-modal doubt resolution, study material management, and past exam paper analysis.

---

## Key Features

- **Syllabus & Topic Tracking**: Hierarchical tracking of subjects and topics with completion status (`not_started`, `in_progress`, `done`), exam countdowns, weak-topic flagging (`is_weak`), and soft-delete with undo support.
- **AI Tutor (RAG + Mastery Tracking)**: Upload PDF notes for structure-aware chunking and hybrid retrieval (`pgvector` + PostgreSQL `tsvector` with Reciprocal Rank Fusion), stream answers via SSE, answer interactive check questions, and track per-topic mastery scores.
- **AI Doubt Solver**: Context-aware doubt resolution powered by Google Gemini with image upload support (handwritten/printed questions) and optional Google Search grounding with source citations.
- **Past Paper Analyzer & Expected Questions**: Upload past exam papers (PDF or text), extract and map questions to syllabus topics, and generate/export expected questions (`jsPDF`).
- **Study Materials Hub**: Organize notes, reference links, videos, and documents per subject with `public`/`private` visibility controls, search/filtering, and undoable soft deletes.
- **Security & Observability**: Clerk authentication + Svix webhooks, Next.js `proxy.ts` route protection, Neon Postgres Row-Level Security (`paadhai_app` non-owner role), Postgres-backed atomic rate limiting, feature flags, and Sentry monitoring.
- **Modern Responsive UI**: Next.js 16 (App Router, React 19), Tailwind CSS v4, Radix UI, dark mode (`next-themes`), inline form errors, and `sonner` toast notifications.

---

## Architecture & Tech Stack

### Frontend
- **Framework**: [Next.js 16](https://nextjs.org/) (App Router, React 19, TypeScript)
- **Styling & UI**: [Tailwind CSS v4](https://tailwindcss.com/), Radix UI, Lucide React, `next-themes`, `sonner`
- **Auth**: [@clerk/nextjs](https://clerk.com/) & `svix`
- **Markdown & Export**: `react-markdown`, `remark-gfm`, `jsPDF`
- **Monitoring**: `@sentry/nextjs`

### Backend
- **Framework**: [FastAPI](https://fastapi.tiangolo.com/) (Python 3.10+, Uvicorn, Pydantic)
- **AI / LLM**: Google Gemini API via `httpx` (primary `gemini-3.8-flash` with automatic fallback chain)
- **Document & PDF Processing**: `pdfplumber`, `PyPDF2`, `pytesseract`
- **Auth & Monitoring**: `PyJWT` (Clerk JWKS verification), `sentry-sdk`

### Database
- **Database**: [Neon Serverless PostgreSQL](https://neon.tech/) with `pgvector` and Row-Level Security (RLS)
- **Clients**: `@neondatabase/serverless` (Next.js Server Actions) & pooled `asyncpg` (FastAPI)

---

## Repository Structure

```text
PaadhAI/
├── frontend/                  # Next.js App Router frontend
│   ├── app/                   # Pages, Server Actions (actions/), API routes (api/)
│   ├── components/            # UI primitives, landing, SyllabusTracker, tutor/
│   ├── hooks/                 # Client hooks (useTutorChat, useTutorDocuments, etc.)
│   ├── lib/                   # DB client (db.ts), feature flags, profile, utilities
│   ├── proxy.ts               # Clerk middleware (Next.js 16 convention)
│   └── public/                # Static assets
├── backend/                   # FastAPI backend server
│   ├── app/
│   │   ├── config.py          # Environment & Gemini model fallback config
│   │   ├── database.py        # Pooled asyncpg + per-user RLS context
│   │   ├── models/            # Pydantic schemas
│   │   ├── routers/           # doubts, papers, tutor
│   │   ├── services/          # llm_service, retrieval_service, tutor_service, chunker, pdf_parser, ocr_service, progress_service
│   │   └── utils/             # auth, rate_limiter, feature_flags
│   ├── tests/                 # Security, operations, RAG, and integration tests
│   ├── evals/                 # Offline RAG evaluation harness & golden dataset
│   ├── railway.toml           # Railway deployment configuration
│   ├── Procfile               # Process start command
│   └── requirements.txt       # Python dependencies
├── migrations/                # SQL migrations (001_phase1_rls.sql .. 005_rate_limits.sql)
└── docs/                      # PRD.md, api-contracts.md, staging-setup.md, TASK_TRACKER.md
```

---

## Getting Started Locally

### Prerequisites
- **Node.js**: `v20+` and `npm`
- **Python**: `3.10+` and `pip`
- **Accounts**:
  - [Clerk](https://clerk.com/) for authentication
  - [Google AI Studio](https://aistudio.google.com/) for Gemini API Key
  - [Neon](https://neon.tech/) PostgreSQL instance (with `pgvector` enabled)

### 1. Database Setup

Run the SQL migrations in `migrations/` in order (`001_phase1_rls.sql` through `005_rate_limits.sql`) in your Neon SQL Editor as the database owner. Use the pooled connection string for the `paadhai_app` role in application `.env` files.

### 2. Backend Setup

```bash
cd backend
python -m venv venv

# Windows (PowerShell):
.\venv\Scripts\Activate.ps1
# macOS / Linux:
source venv/bin/activate

pip install -r requirements.txt
cp .env.example .env
```

Configure `backend/.env` (see `backend/.env.example` for all options):
```env
APP_ENV=development
LLM_PROVIDER=gemini
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-3.8-flash
DATABASE_URL=postgresql://paadhai_app:password@host-pooler/dbname?sslmode=require
CORS_ORIGINS=http://localhost:3000
```

Start the backend API server:
```bash
uvicorn app.main:app --reload --port 8000
```
API docs are available at `http://localhost:8000/docs`.

### 3. Frontend Setup

```bash
cd ../frontend
npm install
cp .env.example .env.local
```

Configure `frontend/.env.local` (see `frontend/.env.example` for all variables including Clerk, Neon `DATABASE_URL`, `NEXT_PUBLIC_API_URL`, Sentry, and `NEXT_PUBLIC_FF_*` flags), then run:
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000).

---

## API Endpoints Overview

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/health` | Readiness check (verifies PostgreSQL connectivity) |
| `GET` | `/health/live` | Liveness probe |
| `POST` | `/doubts/solve` | Solve a text/image doubt with optional web search grounding |
| `POST` | `/papers/analyze` | Extract and map past exam paper questions to syllabus topics |
| `POST` | `/tutor/ingest` | Ingest a PDF into structure-aware vector chunks |
| `POST` | `/tutor/chat` | Stream RAG-grounded AI Tutor responses (SSE) |
| `POST` | `/tutor/grade` | Grade check-question answer and update mastery score |
| `GET` / `DELETE` | `/tutor/history` | Fetch or clear tutor chat history |
| `GET` | `/tutor/documents` | List active ingested documents |
| `DELETE` | `/tutor/documents/{id}` | Soft-delete a document |
| `POST` | `/tutor/documents/{id}/restore` | Restore a soft-deleted document |
| `GET` | `/tutor/progress` | Retrieve per-topic student mastery scores |

See [docs/api-contracts.md](file:///c:/Users/meetl/Desktop/PaadhAI/docs/api-contracts.md) for request/response schemas and [docs/staging-setup.md](file:///c:/Users/meetl/Desktop/PaadhAI/docs/staging-setup.md) for staging & deployment instructions.
