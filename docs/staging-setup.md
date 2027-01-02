# Staging Environment Setup (Neon + Railway + Vercel)

This guide sets up an isolated `staging` environment for PaadhAI using a separate Neon database branch, a Railway staging backend service, and a Vercel staging frontend branch.

## 1. Neon Database Branch (`staging`)

1. In the **Neon Console**, create a new branch named `staging` from `main`.
2. Run all migrations (`migrations/001_phase1_rls.sql`, `002_phase2_indexes.sql`, `003_phase3_soft_delete.sql`, `004_rag_chunking_hybrid_and_check_state.sql`, `005_rate_limits.sql`) against the `staging` branch if not already present from `main`.
3. Copy the **pooled** (`-pooler`) connection string for the non-owner `paadhai_app` role on the `staging` branch:
   `postgresql://paadhai_app:<password>@ep-<staging-endpoint>-pooler.<region>.aws.neon.tech/neondb?sslmode=require`

## 2. Railway Backend (`staging` environment)

1. In your Railway project, create a `staging` environment and connect it to the `staging` Git branch (root directory: `backend`).
2. `backend/railway.toml` configures `healthcheckPath = "/health"` and the `uvicorn` start command.
3. Set the following environment variables in Railway (`staging`):
   - `APP_ENV=staging`
   - `DATABASE_URL=<Neon staging pooled URL for paadhai_app>`
   - `CORS_ORIGINS=https://<your-vercel-staging-domain>.vercel.app`
   - `LLM_PROVIDER=gemini`
   - `GEMINI_API_KEY=<staging Gemini API key>`
   - `GEMINI_MODEL=gemini-3.8-flash`
   - `SENTRY_DSN=<Backend Sentry DSN>`
   - `SENTRY_ENVIRONMENT=staging`
   - `SENTRY_TRACES_SAMPLE_RATE=0.1`
   - `FF_AI_TUTOR_STREAMING=true`
   - `FF_PAPER_OCR_FALLBACK=true`
   - `FF_DEBUG_HEALTH_DETAILS=false`

## 3. Vercel Frontend (`staging` branch)

1. In Vercel **Project Settings -> Git -> Preview Branches**, assign or deploy the `staging` branch (root directory: `frontend`).
2. In **Project Settings -> Environment Variables**, add variables scoped to **Preview** (or specifically the `staging` branch):
   - `NEXT_PUBLIC_APP_ENV=staging`
   - `DATABASE_URL=<Neon staging pooled URL for paadhai_app>`
   - `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=<Clerk test/staging pk_test_...>`
   - `CLERK_SECRET_KEY=<Clerk test/staging sk_test_...>`
   - `CLERK_WEBHOOK_SECRET=<Clerk staging webhook whsec_...>`
   - `GEMINI_API_KEY=<staging Gemini API key>`
   - `GEMINI_MODEL=gemini-3.8-flash`
   - `NEXT_PUBLIC_API_URL=https://<your-railway-staging-domain>.up.railway.app`
   - `NEXT_PUBLIC_SENTRY_DSN=<Frontend Sentry DSN>`
   - `SENTRY_ENVIRONMENT=staging`
   - `SENTRY_AUTH_TOKEN=<optional Sentry source map upload token>`
   - `NEXT_PUBLIC_FF_AI_TUTOR_STREAMING=true`
   - `NEXT_PUBLIC_FF_PAPER_ANALYZER=true`
   - `NEXT_PUBLIC_FF_DEBUG_HEALTH_DETAILS=false`

## 4. Verification

- Backend health: `GET https://<railway-staging>/health` -> `200 {"status": "healthy", "environment": "staging", "checks": {"database": "ok"}}`
- Frontend health: `GET https://<vercel-staging>/api/health` -> `200 {"status": "healthy", "environment": "staging", "checks": {"database": "ok"}}`
