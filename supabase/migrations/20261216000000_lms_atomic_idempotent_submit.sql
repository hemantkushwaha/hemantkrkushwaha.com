-- ==============================================================================
-- Hemant Kumar Kushwaha Knowledge Platform (hemantkrkushwaha.com)
-- Additive Migration: Atomic, Idempotent, Server-Graded Assessment Submission RPC
--
-- SAFETY & SCOPE:
--   - Additive ONLY: preserves all 19 LMS tables, RLS policies, grants,
--     existing website tables, visitor counter, Google OAuth, and private
--     'content-files' bucket/policies untouched.
--   - Enforces client idempotency_key uniqueness at the PostgreSQL index level.
--   - Derives student identity from server-verified auth_user_id (never trusts
--     browser-supplied student_id).
--   - Uses pg_advisory_xact_lock to serialize concurrent attempts per student+test
--     and enforce max_attempts atomically.
--   - Revokes RPC execution from PUBLIC, anon, authenticated; granted ONLY to service_role.
-- ==============================================================================

-- 1. Add idempotency_key columns & partial unique indexes to all 3 attempt tables
ALTER TABLE public.test_attempts
  ADD COLUMN IF NOT EXISTS idempotency_key text;

ALTER TABLE public.unit_test_attempts
  ADD COLUMN IF NOT EXISTS idempotency_key text;

ALTER TABLE public.lab_assessment_attempts
  ADD COLUMN IF NOT EXISTS idempotency_key text;

CREATE UNIQUE INDEX IF NOT EXISTS idx_test_attempts_student_test_idempotency
  ON public.test_attempts (student_id, test_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_unit_test_attempts_student_test_idempotency
  ON public.unit_test_attempts (student_id, unit_test_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
