-- ==========================================
-- PHASE 2: DATABASE INDEXES FOR REAL QUERIES
-- ==========================================
-- Run this migration in Neon SQL Editor (as database owner).
-- Safe to re-run (uses IF NOT EXISTS).

-- 1. Core frontend tables
CREATE INDEX IF NOT EXISTS idx_subjects_user_created
  ON subjects(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_topics_subject_created
  ON topics(subject_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_doubts_user_subject_created
  ON doubts(user_id, subject_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_doubts_user_created
  ON doubts(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_papers_subject_year_uploaded
  ON papers(subject_id, year DESC, uploaded_at DESC);

CREATE INDEX IF NOT EXISTS idx_paper_questions_matched_topic_id
  ON paper_questions(matched_topic_id)
  WHERE matched_topic_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_study_materials_visibility_created
  ON study_materials(visibility, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_study_materials_user_created
  ON study_materials(user_id, created_at DESC);

-- 2. Backend tutor tables (if present)
DO $$
BEGIN
  IF to_regclass('public.documents') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_documents_user_created
      ON documents(user_id, created_at DESC);
  END IF;

  IF to_regclass('public.chunks') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_chunks_document_id
      ON chunks(document_id);
  END IF;

  IF to_regclass('public.tutor_messages') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_tutor_messages_user_created
      ON tutor_messages(user_id, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_tutor_messages_user_role_id
      ON tutor_messages(user_id, role, id DESC);
  END IF;

  IF to_regclass('public.student_progress') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_student_progress_user_mastery
      ON student_progress(user_id, mastery_score ASC, last_revised DESC);
  END IF;
END $$;
