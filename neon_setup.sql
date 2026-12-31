-- ==========================================
-- STUDYSTACK NEON POSTGRESQL SETUP
-- ==========================================

-- 1. Clean up existing tables (if re-running)
DROP TABLE IF EXISTS study_materials CASCADE;
DROP TABLE IF EXISTS paper_questions CASCADE;
DROP TABLE IF EXISTS papers CASCADE;
DROP TABLE IF EXISTS doubts CASCADE;
DROP TABLE IF EXISTS topics CASCADE;
DROP TABLE IF EXISTS subjects CASCADE;

-- 2. Subjects Table (user_id stores Clerk user id, e.g., 'user_2xyz...')
CREATE TABLE subjects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    exam_date DATE,
    created_at TIMESTAMPTZ DEFAULT now(),
    deleted_at TIMESTAMPTZ DEFAULT NULL
);

-- 3. Topics Table
CREATE TABLE topics (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    status TEXT DEFAULT 'Not Started',
    is_weak BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT now(),
    deleted_at TIMESTAMPTZ DEFAULT NULL
);

-- 4. Doubts Table
CREATE TABLE doubts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_id UUID REFERENCES subjects(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL,
    question_text TEXT NOT NULL,
    image_url TEXT,
    answer_text TEXT,
    created_at TIMESTAMPTZ DEFAULT now(),
    deleted_at TIMESTAMPTZ DEFAULT NULL
);

-- 5. Papers Table
CREATE TABLE papers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_id UUID REFERENCES subjects(id) ON DELETE CASCADE,
    year INTEGER NOT NULL,
    file_url TEXT NOT NULL,
    uploaded_at TIMESTAMPTZ DEFAULT now(),
    deleted_at TIMESTAMPTZ DEFAULT NULL
);

-- 6. Paper Questions Table
CREATE TABLE paper_questions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    paper_id UUID REFERENCES papers(id) ON DELETE CASCADE,
    question_text TEXT NOT NULL,
    matched_topic_id UUID REFERENCES topics(id) ON DELETE SET NULL,
    raw_topic_label TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 7. Study Materials Table (public = visible to everyone, private = only owner)
CREATE TABLE study_materials (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    type TEXT NOT NULL,
    url TEXT NOT NULL,
    subject_name TEXT NOT NULL,
    topic_name TEXT,
    author_or_channel TEXT,
    visibility TEXT NOT NULL DEFAULT 'public',
    author_name TEXT,
    author_avatar TEXT,
    created_at TIMESTAMPTZ DEFAULT now(),
    deleted_at TIMESTAMPTZ DEFAULT NULL
);

-- Indexes for performance
CREATE INDEX idx_subjects_user_id ON subjects(user_id);
CREATE INDEX idx_subjects_user_created ON subjects(user_id, created_at DESC);
CREATE INDEX idx_topics_subject_id ON topics(subject_id);
CREATE INDEX idx_topics_subject_created ON topics(subject_id, created_at ASC);
CREATE INDEX idx_doubts_subject_id ON doubts(subject_id);
CREATE INDEX idx_doubts_user_id ON doubts(user_id);
CREATE INDEX idx_doubts_user_subject_created ON doubts(user_id, subject_id, created_at DESC);
CREATE INDEX idx_doubts_user_created ON doubts(user_id, created_at DESC);
CREATE INDEX idx_papers_subject_id ON papers(subject_id);
CREATE INDEX idx_papers_subject_year_uploaded ON papers(subject_id, year DESC, uploaded_at DESC);
CREATE INDEX idx_paper_questions_paper_id ON paper_questions(paper_id);
CREATE INDEX idx_paper_questions_matched_topic_id ON paper_questions(matched_topic_id) WHERE matched_topic_id IS NOT NULL;
CREATE INDEX idx_study_materials_user_id ON study_materials(user_id);
CREATE INDEX idx_study_materials_visibility ON study_materials(visibility);
CREATE INDEX idx_study_materials_visibility_created ON study_materials(visibility, created_at DESC);
CREATE INDEX idx_study_materials_user_created ON study_materials(user_id, created_at DESC);

