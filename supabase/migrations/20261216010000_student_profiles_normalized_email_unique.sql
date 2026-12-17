-- ==============================================================================
-- Hemant Kumar Kushwaha Knowledge Platform (hemantkrkushwaha.com)
-- Additive Schema Hardening: Normalized Email Uniqueness on public.student_profiles
--
-- SAFETY & SCOPE:
--   - Additive ONLY: does NOT modify 20261215000000_generative_ai_lms_schema.sql,
--     20261216000000_lms_atomic_idempotent_submit.sql, or unrelated constraints.
--   - Does NOT touch visitor counter, Google OAuth, or private 'content-files' storage.
--   - Runs an explicit duplicate preflight check BEFORE index creation.
--   - If duplicates exist under lower(trim(email)), aborts immediately with a clear
--     error so an administrator resolves them explicitly (never deletes, merges, or
--     mutates existing profile rows).
--   - Idempotent & safe to re-run (CREATE UNIQUE INDEX IF NOT EXISTS).
-- ==============================================================================

-- 1. Preflight duplicate check: abort cleanly if any normalized email collisions exist
DO $$
DECLARE
  v_duplicate_groups integer := 0;
  v_duplicate_summary text := '';
BEGIN
  SELECT
    COUNT(*),
    COALESCE(
      string_agg(dup.normalized_email || ' (' || dup.row_count || ' rows)', ', ' ORDER BY dup.normalized_email),
      ''
    )
  INTO v_duplicate_groups, v_duplicate_summary
  FROM (
    SELECT lower(trim(email)) AS normalized_email, COUNT(*) AS row_count
    FROM public.student_profiles
    GROUP BY lower(trim(email))
    HAVING COUNT(*) > 1
  ) AS dup;

  IF v_duplicate_groups > 0 THEN
    RAISE EXCEPTION
      'NORMALIZED_EMAIL_DUPLICATES_FOUND: % duplicate normalized email group(s) exist in public.student_profiles [%]. Migration aborted safely without modifying any rows. An administrator must inspect and resolve duplicate profiles explicitly before creating idx_student_profiles_email_normalized_unique.',
      v_duplicate_groups, v_duplicate_summary
      USING ERRCODE = '23505';
  END IF;
END $$;

-- 2. Enforce case-insensitive and whitespace-trimmed email uniqueness at the database layer
CREATE UNIQUE INDEX IF NOT EXISTS idx_student_profiles_email_normalized_unique
  ON public.student_profiles (lower(trim(email)));
