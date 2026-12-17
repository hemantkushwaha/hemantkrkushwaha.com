-- ==============================================================================
-- Hemant Kumar Kushwaha Knowledge Platform (hemantkrkushwaha.com)
-- Trusted Administrator Manual Faculty Profile Provisioning
--
-- EXECUTION INSTRUCTIONS:
--   1. Execute these migrations first, in this order:
--        - supabase/migrations/20261215000000_generative_ai_lms_schema.sql
--        - supabase/migrations/20261216000000_lms_atomic_idempotent_submit.sql
--        - supabase/migrations/20261216010000_student_profiles_normalized_email_unique.sql
--   2. Create (or confirm) the faculty user in Supabase Dashboard -> Authentication -> Users
--      with Auto Confirm User enabled so auth.users.email_confirmed_at IS NOT NULL.
--   3. Replace ALL THREE <REPLACE_WITH_...> placeholders below before running.
--   4. Run ONLY inside Supabase Dashboard -> SQL Editor (never via client requests).
--
-- SECURITY & IDENTITY INTEGRITY GUARANTEES:
--   - Requires an existing, email-confirmed auth.users row matching normalized email.
--   - Uses explicit COUNT(*) collision detection across auth_user_id OR normalized email
--     (never LIMIT 1) and raises IDENTITY_COLLISION if > 1 row matches.
--   - Uses STRICT single-row fetch when COUNT(*) = 1 and requires exact alignment
--     on BOTH auth_user_id and normalized email (raises IDENTITY_MISMATCH otherwise).
--   - Rejects existing 'student' profiles with PRIVILEGE_ESCALATION_BLOCKED (42501).
--   - Preserves existing 'admin' role without downgrading or modifying privileges.
--   - For existing admin/faculty profiles, refreshes name and mobile only; it does not
--     silently reactivate an inactive account or overwrite its email verification state.
--   - New faculty profiles are created active with email_verified=true because the
--     matching Supabase Auth email is explicitly required to be confirmed.
--   - Inserts ZERO rows into public.course_enrollments for faculty/admin accounts.
-- ==============================================================================

DO $$
DECLARE
  -- REQUIRED: Replace every placeholder below before executing
  v_faculty_email  text := lower(trim('<REPLACE_WITH_FACULTY_EMAIL>'));
  v_faculty_name   text := trim('<REPLACE_WITH_FACULTY_FULL_NAME>');
