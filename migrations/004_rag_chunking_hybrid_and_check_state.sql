-- ==========================================
-- PHASE 5: STRUCTURE-AWARE CHUNKS, HYBRID SEARCH & EXPLICIT CHECK-QUESTION STATE
-- ==========================================
-- Run this migration in Neon SQL Editor (as database owner).
-- Safe to re-run (uses IF NOT EXISTS).

DO $$
BEGIN
  IF to_regclass('public.chunks') IS NOT NULL THEN
    -- Task 4: Store page numbers and section headings on chunks
    ALTER TABLE chunks
      ADD COLUMN IF NOT EXISTS page_number INTEGER DEFAULT NULL;

    ALTER TABLE chunks
      ADD COLUMN IF NOT EXISTS section_heading TEXT DEFAULT NULL;

    -- Task 5: Full-text tsvector column + GIN index for hybrid search (pgvector + tsvector)
    ALTER TABLE chunks
      ADD COLUMN IF NOT EXISTS content_tsv tsvector
      GENERATED ALWAYS AS (to_tsvector('english', coalesce(content, ''))) STORED;

    CREATE INDEX IF NOT EXISTS idx_chunks_content_tsv
      ON chunks USING GIN (content_tsv);

    CREATE INDEX IF NOT EXISTS idx_chunks_document_page
      ON chunks(document_id, page_number, chunk_index);
  END IF;

  IF to_regclass('public.tutor_messages') IS NOT NULL THEN
    -- Task 6: Explicit check-question state on tutor_messages
    ALTER TABLE tutor_messages
      ADD COLUMN IF NOT EXISTS has_check_question BOOLEAN NOT NULL DEFAULT FALSE;

    ALTER TABLE tutor_messages
      ADD COLUMN IF NOT EXISTS check_question_text TEXT DEFAULT NULL;

    ALTER TABLE tutor_messages
      ADD COLUMN IF NOT EXISTS check_question_topic TEXT DEFAULT NULL;

    ALTER TABLE tutor_messages
      ADD COLUMN IF NOT EXISTS check_question_answered BOOLEAN NOT NULL DEFAULT FALSE;

    CREATE INDEX IF NOT EXISTS idx_tutor_messages_pending_check
      ON tutor_messages(user_id, id DESC)
      WHERE role = 'assistant' AND has_check_question = TRUE AND check_question_answered = FALSE;
  END IF;
END $$;
