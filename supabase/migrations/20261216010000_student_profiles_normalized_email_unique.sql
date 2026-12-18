-- ==============================================================================
-- Hemant Kumar Kushwaha Knowledge Platform
-- Migration 3: Normalized Email Uniqueness for LMS Student Profiles
--
-- PURPOSE:
--   Prevent duplicate student profiles whose email addresses differ only by
--   capitalization or surrounding whitespace.
--
-- SAFETY:
--   - Requires Migration 1 (student_profiles table) to have been executed.
--   - Performs a duplicate preflight before creating the unique index.
--   - If normalized duplicates exist, raises an exception and does not create
--     the index. Resolve duplicates deliberately; do not delete records blindly.
--   - Does not modify existing profile rows or other website tables.
--   - Safe to re-run when the same index already exists.
-- ==============================================================================

DO $$
DECLARE
  normalized_duplicate_count bigint;
BEGIN
  SELECT COUNT(*)
    INTO normalized_duplicate_count
  FROM (
    SELECT lower(trim(email)) AS normalized_email
    FROM public.student_profiles
    WHERE email IS NOT NULL
    GROUP BY lower(trim(email))
    HAVING COUNT(*) > 1
  ) AS duplicate_emails;

  IF normalized_duplicate_count > 0 THEN
    RAISE EXCEPTION
      'NORMALIZED_EMAIL_DUPLICATES_FOUND: % normalized email group(s) exist in public.student_profiles. Resolve these duplicates before applying this migration.',
      normalized_duplicate_count;
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_student_profiles_email_normalized_unique
  ON public.student_profiles (lower(trim(email)));
