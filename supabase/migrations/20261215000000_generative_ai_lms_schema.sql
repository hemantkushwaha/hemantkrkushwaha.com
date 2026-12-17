-- ==============================================================================
-- Hemant Kumar Kushwaha Knowledge Platform (hemantkrkushwaha.com)
-- Generative AI Learning Hub (CSE407 Theory & CSE407P Lab)
-- Secure LMS Schema, Enrollment Control, Assessments & Row Level Security (RLS)
--
-- SECURITY ARCHITECTURE:
--   1. Passwords & verification tokens are managed exclusively by Supabase Auth
--      (auth.users); zero credentials are stored in custom tables.
--   2. public.learning_resources is restricted strictly to faculty/admin & server
--      service_role. Enrolled students query ONLY public.student_learning_resources_safe
--      (which omits original_file_ref, storage_object_path, and protected_view_ref)
--      and obtain 120-second signed URLs / sanitized embeds exclusively through
--      the server-side API after verifying auth, enrollment, mapping & IST date.
--   3. public.test_questions (answer keys) is strictly faculty/server-only.
--   4. Student attempts are immutable and graded strictly server-side.
--   5. Existing tables, records, content-files bucket & storage policies are untouched.
-- ==============================================================================

-- 1. Courses (CSE407 Theory & CSE407P Lab kept strictly separate)
CREATE TABLE IF NOT EXISTS public.courses (
  course_code text PRIMARY KEY,
  course_title text NOT NULL,
  course_type text NOT NULL CHECK (course_type IN ('Theory', 'Laboratory')),
  credits text NOT NULL,
  semester text NOT NULL,
  default_section text NOT NULL,
  program text NOT NULL,
  academic_year text NOT NULL,
  faculty_name text NOT NULL,
  faculty_designation text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Faculty-Controlled Approved Student Roster (prevents unrestricted self-registration)
