-- ==========================================
-- PHASE 6: ATOMIC POSTGRES-BACKED RATE LIMITING
-- ==========================================
-- Run this migration in Neon SQL Editor (as database owner).
-- Safe to re-run (uses IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS rate_limits (
  scope TEXT NOT NULL,
  user_id TEXT NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  request_count INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (scope, user_id, window_start)
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_window_start
  ON rate_limits(window_start);
