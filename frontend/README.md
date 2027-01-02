# PaadhAI Frontend

Next.js 16 (App Router) + React 19 + TypeScript + Tailwind CSS v4 frontend for **PaadhAI**.

## Key Directories & Files

- `app/` — App Router pages (`dashboard`, `subjects`, `doubts`, `papers`, `tutor`, `materials`), Server Actions (`app/actions/`), and API routes (`app/api/backend/[...path]`, `app/api/health`, `app/api/webhooks/clerk`).
- `components/` — Reusable UI primitives (`components/ui/`), landing page sections (`components/landing/`), `SyllabusTracker/`, and `tutor/` chat components.
- `hooks/` — Client hooks for the AI Tutor (`useTutorAuthFetch`, `useTutorChat`, `useTutorDocuments`, `useTutorProgress`).
- `lib/` — Neon DB transaction helper (`db.ts`), feature flags (`feature-flags.ts`), profile provider, and shared utilities.
- `proxy.ts` — Clerk authentication middleware (Next.js 16 convention).

## Local Development

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and configure Clerk, Neon `DATABASE_URL`, `NEXT_PUBLIC_API_URL`, and optional Sentry / feature flag variables.
3. Run the development server:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

## Scripts

- `npm run dev` — Start Next.js dev server
- `npm run build` — Production build
- `npm run start` — Start production server
- `npm run lint` — Run ESLint
