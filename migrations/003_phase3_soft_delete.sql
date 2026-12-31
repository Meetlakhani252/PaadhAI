-- ==========================================
-- PHASE 3: SOFT DELETE (UNDO SUPPORT)
-- ==========================================
-- Run this migration in Neon SQL Editor (as database owner).
-- Safe to re-run (uses IF NOT EXISTS).

-- 1. Core frontend tables
ALTER TABLE subjects
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL;

ALTER TABLE topics
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL;

ALTER TABLE doubts
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL;

ALTER TABLE papers
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL;

ALTER TABLE study_materials
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL;

-- Partial indexes for active (non-deleted) rows
CREATE INDEX IF NOT EXISTS idx_subjects_active_user_created
  ON subjects(user_id, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_topics_active_subject_created
  ON topics(subject_id, created_at ASC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_doubts_active_user_subject_created
  ON doubts(user_id, subject_id, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_papers_active_subject_year
  ON papers(subject_id, year DESC, uploaded_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_study_materials_active_visibility_created
  ON study_materials(visibility, created_at DESC)
  WHERE deleted_at IS NULL;

-- 2. Backend tutor tables (if present)
DO $$
BEGIN
  IF to_regclass('public.documents') IS NOT NULL THEN
    ALTER TABLE documents
      ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL;

    CREATE INDEX IF NOT EXISTS idx_documents_active_user_created
      ON documents(user_id, created_at DESC)
      WHERE deleted_at IS NULL;
  END IF;
END $$;
