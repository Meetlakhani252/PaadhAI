-- ==========================================
-- PHASE 1: NEON ROW LEVEL SECURITY (RLS)
-- ==========================================
-- Run this migration as the database owner in Neon SQL Editor.
-- Replace 'CHANGE_ME_STRONG_PASSWORD' before executing.

-- 1. Create non-owner application role (NOBYPASSRLS so RLS is always enforced)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'paadhai_app') THEN
    CREATE ROLE paadhai_app LOGIN PASSWORD 'qwertyuiopasdfghjklzxcvbnm@1593574862' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END $$;

GRANT USAGE ON SCHEMA public TO paadhai_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO paadhai_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO paadhai_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO paadhai_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO paadhai_app;

-- 2. Enable RLS on core frontend tables
ALTER TABLE subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE doubts ENABLE ROW LEVEL SECURITY;
ALTER TABLE papers ENABLE ROW LEVEL SECURITY;
ALTER TABLE paper_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE study_materials ENABLE ROW LEVEL SECURITY;

-- Subjects: scoped to owner
DROP POLICY IF EXISTS subjects_user_isolation ON subjects;
CREATE POLICY subjects_user_isolation ON subjects
  USING (user_id = current_setting('app.user_id', true))
  WITH CHECK (user_id = current_setting('app.user_id', true));

-- Topics: scoped via parent subject
DROP POLICY IF EXISTS topics_user_isolation ON topics;
CREATE POLICY topics_user_isolation ON topics
  USING (
    EXISTS (
      SELECT 1 FROM subjects s
      WHERE s.id = topics.subject_id
        AND s.user_id = current_setting('app.user_id', true)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM subjects s
      WHERE s.id = topics.subject_id
        AND s.user_id = current_setting('app.user_id', true)
    )
  );

-- Doubts: scoped to owner
DROP POLICY IF EXISTS doubts_user_isolation ON doubts;
CREATE POLICY doubts_user_isolation ON doubts
  USING (user_id = current_setting('app.user_id', true))
  WITH CHECK (user_id = current_setting('app.user_id', true));

-- Papers: scoped via parent subject
DROP POLICY IF EXISTS papers_user_isolation ON papers;
CREATE POLICY papers_user_isolation ON papers
  USING (
    EXISTS (
      SELECT 1 FROM subjects s
      WHERE s.id = papers.subject_id
        AND s.user_id = current_setting('app.user_id', true)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM subjects s
      WHERE s.id = papers.subject_id
        AND s.user_id = current_setting('app.user_id', true)
    )
  );

-- Paper questions: scoped via paper -> subject
DROP POLICY IF EXISTS paper_questions_user_isolation ON paper_questions;
CREATE POLICY paper_questions_user_isolation ON paper_questions
  USING (
    EXISTS (
      SELECT 1 FROM papers p
      JOIN subjects s ON s.id = p.subject_id
      WHERE p.id = paper_questions.paper_id
        AND s.user_id = current_setting('app.user_id', true)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM papers p
      JOIN subjects s ON s.id = p.subject_id
      WHERE p.id = paper_questions.paper_id
        AND s.user_id = current_setting('app.user_id', true)
    )
  );

-- Study materials: public rows readable by all, mutations scoped to owner
DROP POLICY IF EXISTS study_materials_select ON study_materials;
CREATE POLICY study_materials_select ON study_materials
  FOR SELECT
  USING (
    visibility = 'public'
    OR user_id = current_setting('app.user_id', true)
  );

DROP POLICY IF EXISTS study_materials_insert ON study_materials;
CREATE POLICY study_materials_insert ON study_materials
  FOR INSERT
  WITH CHECK (user_id = current_setting('app.user_id', true));

DROP POLICY IF EXISTS study_materials_update ON study_materials;
CREATE POLICY study_materials_update ON study_materials
  FOR UPDATE
  USING (user_id = current_setting('app.user_id', true))
  WITH CHECK (user_id = current_setting('app.user_id', true));

DROP POLICY IF EXISTS study_materials_delete ON study_materials;
CREATE POLICY study_materials_delete ON study_materials
  FOR DELETE
  USING (user_id = current_setting('app.user_id', true));

-- 3. Enable RLS on backend tutor tables (if present)
DO $$
BEGIN
  IF to_regclass('public.documents') IS NOT NULL THEN
    ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS documents_user_isolation ON documents;
    CREATE POLICY documents_user_isolation ON documents
      USING (user_id = current_setting('app.user_id', true))
      WITH CHECK (user_id = current_setting('app.user_id', true));
  END IF;

  IF to_regclass('public.chunks') IS NOT NULL THEN
    ALTER TABLE chunks ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS chunks_user_isolation ON chunks;
    CREATE POLICY chunks_user_isolation ON chunks
      USING (
        EXISTS (
          SELECT 1 FROM documents d
          WHERE d.id = chunks.document_id
            AND d.user_id = current_setting('app.user_id', true)
        )
      )
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM documents d
          WHERE d.id = chunks.document_id
            AND d.user_id = current_setting('app.user_id', true)
        )
      );
  END IF;

  IF to_regclass('public.tutor_messages') IS NOT NULL THEN
    ALTER TABLE tutor_messages ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tutor_messages_user_isolation ON tutor_messages;
    CREATE POLICY tutor_messages_user_isolation ON tutor_messages
      USING (user_id = current_setting('app.user_id', true))
      WITH CHECK (user_id = current_setting('app.user_id', true));
  END IF;

  IF to_regclass('public.student_progress') IS NOT NULL THEN
    ALTER TABLE student_progress ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS student_progress_user_isolation ON student_progress;
    CREATE POLICY student_progress_user_isolation ON student_progress
      USING (user_id = current_setting('app.user_id', true))
      WITH CHECK (user_id = current_setting('app.user_id', true));
  END IF;
END $$;
