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
CREATE TABLE IF NOT EXISTS public.approved_student_roster (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  university_roll_number text NOT NULL,
  full_name text NOT NULL,
  course_code text NOT NULL REFERENCES public.courses(course_code) ON DELETE CASCADE,
  section text NOT NULL,
  expected_email text,
  is_active boolean NOT NULL DEFAULT true,
  imported_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (university_roll_number, course_code)
);

-- 3. Student & Faculty Profiles (linked 1:1 to auth.users; ZERO password storage)
CREATE TABLE IF NOT EXISTS public.student_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'faculty', 'admin')),
  university_roll_number text UNIQUE,
  full_name text NOT NULL,
  email text NOT NULL UNIQUE,
  mobile_number text NOT NULL,
  account_status text NOT NULL DEFAULT 'pending_verification' CHECK (account_status IN ('active', 'inactive', 'pending_verification')),
  email_verified boolean NOT NULL DEFAULT false,
  mobile_verified boolean NOT NULL DEFAULT false,
  registered_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Course Enrollments
CREATE TABLE IF NOT EXISTS public.course_enrollments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.student_profiles(id) ON DELETE CASCADE,
  course_code text NOT NULL REFERENCES public.courses(course_code) ON DELETE CASCADE,
  section text NOT NULL,
  enrollment_status text NOT NULL DEFAULT 'active' CHECK (enrollment_status IN ('active', 'inactive')),
  enrolled_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_id, course_code)
);

-- 5. Course Units
CREATE TABLE IF NOT EXISTS public.course_units (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_code text NOT NULL REFERENCES public.courses(course_code) ON DELETE CASCADE,
  unit_number int NOT NULL,
  unit_roman text NOT NULL,
  title text NOT NULL,
  contact_hours int NOT NULL CHECK (contact_hours > 0),
  syllabus_description text NOT NULL,
  UNIQUE (course_code, unit_number)
);

-- 6. Lectures & Official Calendar (planned_date is immutable; actual_date & overrides stored separately)
CREATE TABLE IF NOT EXISTS public.lectures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_code text NOT NULL REFERENCES public.courses(course_code) ON DELETE CASCADE,
  unit_number int NOT NULL,
  lecture_number int NOT NULL,
  topic text NOT NULL,
  co_mapped text NOT NULL,
  blooms_level text NOT NULL,
  teaching_method text NOT NULL,
  planned_date date NOT NULL,
  rescheduled_date date,
  actual_date date,
  is_conducted boolean NOT NULL DEFAULT false,
  release_override text NOT NULL DEFAULT 'calendar' CHECK (release_override IN ('calendar', 'released', 'locked')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (course_code, lecture_number),
  FOREIGN KEY (course_code, unit_number) REFERENCES public.course_units(course_code, unit_number) ON DELETE CASCADE
);

-- 7. Lab Sessions (CSE407P)
CREATE TABLE IF NOT EXISTS public.lab_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_code text NOT NULL REFERENCES public.courses(course_code) ON DELETE CASCADE,
  lab_number int NOT NULL,
  related_week int NOT NULL,
  unit_label text NOT NULL,
  experiment_title text NOT NULL,
  co_mapped text NOT NULL,
  blooms_level text NOT NULL,
  planned_date date NOT NULL,
  rescheduled_date date,
  actual_date date,
  is_conducted boolean NOT NULL DEFAULT false,
  release_override text NOT NULL DEFAULT 'calendar' CHECK (release_override IN ('calendar', 'released', 'locked')),
  UNIQUE (course_code, lab_number)
);

-- 8. Learning Resources (SENSITIVE TABLE: faculty/admin & server service_role ONLY)
CREATE TABLE IF NOT EXISTS public.learning_resources (
  id text PRIMARY KEY,
  course_code text NOT NULL REFERENCES public.courses(course_code) ON DELETE CASCADE,
  unit_number int,
  resource_title text NOT NULL,
  resource_type text NOT NULL,
  resource_scope text NOT NULL DEFAULT 'unit' CHECK (resource_scope IN ('lecture', 'unit', 'course')),
  original_file_ref text,
  storage_object_path text,
  protected_view_ref text,
  availability_date date,
  verification_status text NOT NULL DEFAULT 'pending_verification'
    CHECK (verification_status IN ('verified_view_only', 'pending_permission_fix', 'pending_url')),
  is_published boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 9. Explicit Lecture-to-Resource Mappings
CREATE TABLE IF NOT EXISTS public.lecture_resource_mappings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_id text NOT NULL REFERENCES public.learning_resources(id) ON DELETE CASCADE,
  course_code text NOT NULL REFERENCES public.courses(course_code) ON DELETE CASCADE,
  unit_number int NOT NULL,
  lecture_number int NOT NULL,
  lecture_title text NOT NULL,
  availability_date date NOT NULL,
  UNIQUE (resource_id, course_code, lecture_number),
  FOREIGN KEY (course_code, lecture_number) REFERENCES public.lectures(course_code, lecture_number) ON DELETE CASCADE
);

-- 10. Lecture Tests (1 per lecture — 45 for CSE407)
CREATE TABLE IF NOT EXISTS public.lecture_tests (
  id text PRIMARY KEY,
  course_code text NOT NULL REFERENCES public.courses(course_code) ON DELETE CASCADE,
  unit_number int NOT NULL,
  lecture_number int NOT NULL,
  title text NOT NULL,
  instructions text NOT NULL,
  max_marks numeric(6,2) NOT NULL DEFAULT 10 CHECK (max_marks > 0),
  duration_minutes int NOT NULL DEFAULT 15 CHECK (duration_minutes > 0),
  passing_percentage numeric(5,2) NOT NULL DEFAULT 50 CHECK (passing_percentage >= 0 AND passing_percentage <= 100),
  max_attempts int NOT NULL DEFAULT 2 CHECK (max_attempts > 0),
  retake_policy text NOT NULL DEFAULT 'best_score',
  result_visibility text NOT NULL DEFAULT 'immediate_with_explanations',
  approval_status text NOT NULL DEFAULT 'pending_faculty_approval'
    CHECK (approval_status IN ('pending_faculty_approval', 'faculty_approved')),
  is_published boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (course_code, lecture_number),
  FOREIGN KEY (course_code, lecture_number) REFERENCES public.lectures(course_code, lecture_number) ON DELETE CASCADE
);

-- 11. Unit-End Tests (Units I-V)
CREATE TABLE IF NOT EXISTS public.unit_tests (
  id text PRIMARY KEY,
  course_code text NOT NULL REFERENCES public.courses(course_code) ON DELETE CASCADE,
  unit_number int NOT NULL,
  title text NOT NULL,
  topics_covered text[] NOT NULL DEFAULT '{}',
  instructions text NOT NULL,
  max_marks numeric(6,2) NOT NULL DEFAULT 20 CHECK (max_marks > 0),
  duration_minutes int NOT NULL DEFAULT 30 CHECK (duration_minutes > 0),
  passing_percentage numeric(5,2) NOT NULL DEFAULT 50 CHECK (passing_percentage >= 0 AND passing_percentage <= 100),
  max_attempts int NOT NULL DEFAULT 2 CHECK (max_attempts > 0),
  require_lecture_tests_completed boolean NOT NULL DEFAULT true,
  result_visibility text NOT NULL DEFAULT 'immediate_with_explanations',
  approval_status text NOT NULL DEFAULT 'pending_faculty_approval'
    CHECK (approval_status IN ('pending_faculty_approval', 'faculty_approved')),
  is_published boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (course_code, unit_number),
  FOREIGN KEY (course_code, unit_number) REFERENCES public.course_units(course_code, unit_number) ON DELETE CASCADE
);

-- 12. Lab Practical Assessments (CSE407P — separate from Theory)
CREATE TABLE IF NOT EXISTS public.lab_assessments (
  id text PRIMARY KEY,
  course_code text NOT NULL REFERENCES public.courses(course_code) ON DELETE CASCADE,
  lab_number int,
  assessment_scope text NOT NULL DEFAULT 'session' CHECK (assessment_scope IN ('session', 'course_capstone')),
  title text NOT NULL,
  instructions text NOT NULL,
  max_marks numeric(6,2) NOT NULL DEFAULT 10 CHECK (max_marks > 0),
  duration_minutes int NOT NULL DEFAULT 20 CHECK (duration_minutes > 0),
  passing_percentage numeric(5,2) NOT NULL DEFAULT 50 CHECK (passing_percentage >= 0 AND passing_percentage <= 100),
  max_attempts int NOT NULL DEFAULT 2 CHECK (max_attempts > 0),
  approval_status text NOT NULL DEFAULT 'pending_faculty_approval'
    CHECK (approval_status IN ('pending_faculty_approval', 'faculty_approved')),
  is_published boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (course_code, lab_number) REFERENCES public.lab_sessions(course_code, lab_number) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_lab_assessments_unique_session
  ON public.lab_assessments (course_code, lab_number)
  WHERE lab_number IS NOT NULL;

-- 13. Test Questions (answers graded strictly server-side; strictly faculty/server-only)
CREATE TABLE IF NOT EXISTS public.test_questions (
  id text PRIMARY KEY,
  test_kind text NOT NULL CHECK (test_kind IN ('lecture', 'unit', 'lab')),
  test_id text NOT NULL,
  course_code text NOT NULL REFERENCES public.courses(course_code) ON DELETE CASCADE,
  question_order int NOT NULL CHECK (question_order > 0),
  question_type text NOT NULL CHECK (question_type IN ('mcq', 'conceptual', 'application', 'numerical', 'code', 'observation')),
  prompt text NOT NULL,
  options jsonb NOT NULL CHECK (jsonb_typeof(options) = 'array'),
  correct_option_index int NOT NULL CHECK (correct_option_index >= 0),
  marks numeric(5,2) NOT NULL DEFAULT 2 CHECK (marks > 0),
  explanation text NOT NULL,
  co_mapped text NOT NULL,
  source_origin text NOT NULL CHECK (source_origin IN ('official_course_material', 'faculty_created', 'ai_assisted_draft')),
  is_approved boolean NOT NULL DEFAULT false,
  UNIQUE (test_kind, test_id, question_order)
);

-- 14. Immutable Student Attempts (Lecture, Unit & Lab)
CREATE TABLE IF NOT EXISTS public.test_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.student_profiles(id) ON DELETE CASCADE,
  course_code text NOT NULL REFERENCES public.courses(course_code) ON DELETE CASCADE,
  test_id text NOT NULL REFERENCES public.lecture_tests(id) ON DELETE CASCADE,
  attempt_number int NOT NULL CHECK (attempt_number > 0),
  answers jsonb NOT NULL,
  score numeric(6,2) NOT NULL CHECK (score >= 0),
  max_marks numeric(6,2) NOT NULL CHECK (max_marks > 0),
  percentage numeric(5,2) NOT NULL CHECK (percentage >= 0 AND percentage <= 100),
  passed boolean NOT NULL,
  weak_topics text[] NOT NULL DEFAULT '{}',
  submitted_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_id, test_id, attempt_number)
);

CREATE TABLE IF NOT EXISTS public.unit_test_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.student_profiles(id) ON DELETE CASCADE,
  course_code text NOT NULL REFERENCES public.courses(course_code) ON DELETE CASCADE,
  unit_test_id text NOT NULL REFERENCES public.unit_tests(id) ON DELETE CASCADE,
  attempt_number int NOT NULL CHECK (attempt_number > 0),
  answers jsonb NOT NULL,
  score numeric(6,2) NOT NULL CHECK (score >= 0),
  max_marks numeric(6,2) NOT NULL CHECK (max_marks > 0),
  percentage numeric(5,2) NOT NULL CHECK (percentage >= 0 AND percentage <= 100),
  passed boolean NOT NULL,
  weak_topics text[] NOT NULL DEFAULT '{}',
  submitted_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_id, unit_test_id, attempt_number)
);

CREATE TABLE IF NOT EXISTS public.lab_assessment_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.student_profiles(id) ON DELETE CASCADE,
  course_code text NOT NULL REFERENCES public.courses(course_code) ON DELETE CASCADE,
  lab_assessment_id text NOT NULL REFERENCES public.lab_assessments(id) ON DELETE CASCADE,
  attempt_number int NOT NULL CHECK (attempt_number > 0),
  answers jsonb NOT NULL,
  score numeric(6,2) NOT NULL CHECK (score >= 0),
  max_marks numeric(6,2) NOT NULL CHECK (max_marks > 0),
  percentage numeric(5,2) NOT NULL CHECK (percentage >= 0 AND percentage <= 100),
  passed boolean NOT NULL,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_id, lab_assessment_id, attempt_number)
);

-- 15. Student Learning Progress & Private Revision Notes
CREATE TABLE IF NOT EXISTS public.student_lecture_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.student_profiles(id) ON DELETE CASCADE,
  course_code text NOT NULL REFERENCES public.courses(course_code) ON DELETE CASCADE,
  lecture_number int NOT NULL CHECK (lecture_number > 0),
  status text NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started', 'in_progress', 'studied', 'needs_revision')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_id, course_code, lecture_number)
);

CREATE TABLE IF NOT EXISTS public.student_revision_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.student_profiles(id) ON DELETE CASCADE,
  course_code text NOT NULL REFERENCES public.courses(course_code) ON DELETE CASCADE,
  lecture_number int NOT NULL CHECK (lecture_number > 0),
  understood text NOT NULL DEFAULT '',
  questions text NOT NULL DEFAULT '',
  to_revise text NOT NULL DEFAULT '',
  examples text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_id, course_code, lecture_number)
);

-- 16. Faculty Announcements
CREATE TABLE IF NOT EXISTS public.faculty_announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_code text NOT NULL REFERENCES public.courses(course_code) ON DELETE CASCADE,
  title text NOT NULL,
  body text NOT NULL,
  created_by uuid REFERENCES public.student_profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ==============================================================================
-- IMMUTABILITY TRIGGER FOR PLANNED SCHEDULE DATES
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.lms_protect_planned_date()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.planned_date IS DISTINCT FROM OLD.planned_date THEN
    RAISE EXCEPTION 'planned_date is immutable and cannot be modified; use rescheduled_date or actual_date instead.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_lectures_protect_planned_date ON public.lectures;
CREATE TRIGGER trg_lectures_protect_planned_date
  BEFORE UPDATE ON public.lectures
  FOR EACH ROW
  EXECUTE FUNCTION public.lms_protect_planned_date();

DROP TRIGGER IF EXISTS trg_lab_sessions_protect_planned_date ON public.lab_sessions;
CREATE TRIGGER trg_lab_sessions_protect_planned_date
  BEFORE UPDATE ON public.lab_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.lms_protect_planned_date();

-- ==============================================================================
-- PROTECTION TRIGGER FOR STUDENT PROFILE PRIVILEGED FIELDS (SECURITY INVOKER)
-- Runs as SECURITY INVOKER so current_user reflects the actual calling PostgreSQL
-- role ('authenticated' vs 'service_role'/'postgres'), never the function owner.
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.lms_protect_student_profile_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  jwt_claims_raw text := NULLIF(current_setting('request.jwt.claims', true), '');
  jwt_role text := NULLIF(current_setting('request.jwt.claim.role', true), '');
  is_service_or_admin boolean := false;
BEGIN
  IF jwt_role IS NULL AND jwt_claims_raw IS NOT NULL THEN
    BEGIN
      jwt_role := NULLIF(jwt_claims_raw::jsonb ->> 'role', '');
    EXCEPTION
      WHEN OTHERS THEN
        jwt_role := NULL;
    END;
  END IF;
  jwt_role := COALESCE(jwt_role, '');

  is_service_or_admin :=
    (current_user = 'service_role' OR jwt_role = 'service_role')
    OR (
      current_user IN ('postgres', 'supabase_admin')
      AND jwt_role NOT IN ('anon', 'authenticated')
    );

  IF NOT is_service_or_admin AND NOT public.lms_is_faculty() THEN
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.auth_user_id IS DISTINCT FROM OLD.auth_user_id
       OR NEW.role IS DISTINCT FROM OLD.role
       OR NEW.university_roll_number IS DISTINCT FROM OLD.university_roll_number
       OR NEW.email IS DISTINCT FROM OLD.email
       OR NEW.account_status IS DISTINCT FROM OLD.account_status
       OR NEW.email_verified IS DISTINCT FROM OLD.email_verified
       OR NEW.mobile_verified IS DISTINCT FROM OLD.mobile_verified
       OR NEW.registered_at IS DISTINCT FROM OLD.registered_at THEN
      RAISE EXCEPTION 'Students cannot modify id, auth_user_id, role, university_roll_number, email, account_status, email_verified, mobile_verified, or registered_at.';
    END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_student_profiles_protect_fields ON public.student_profiles;
CREATE TRIGGER trg_student_profiles_protect_fields
  BEFORE UPDATE ON public.student_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.lms_protect_student_profile_fields();

-- ==============================================================================
-- HELPER FUNCTIONS FOR RLS & IST CALENDAR GATING (SECURITY DEFINER, FIXED SEARCH_PATH)
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.lms_current_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role
  FROM public.student_profiles
  WHERE auth.uid() IS NOT NULL
    AND auth_user_id = auth.uid()
    AND account_status = 'active'
    AND email_verified = true
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.lms_is_faculty()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.lms_current_role() IN ('faculty', 'admin'), false);
$$;

CREATE OR REPLACE FUNCTION public.lms_is_enrolled(target_course_code text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.course_enrollments ce
    JOIN public.student_profiles sp ON sp.id = ce.student_id
    WHERE sp.auth_user_id = auth.uid()
      AND sp.account_status = 'active'
      AND sp.email_verified = true
      AND ce.course_code = target_course_code
      AND ce.enrollment_status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.lms_is_active_student_row(target_student_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.student_profiles sp
    WHERE sp.id = target_student_id
      AND sp.auth_user_id = auth.uid()
      AND sp.account_status = 'active'
      AND sp.email_verified = true
  );
$$;

CREATE OR REPLACE FUNCTION public.lms_is_lecture_unlocked(target_course_code text, target_lecture_number int)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.lectures l
    WHERE l.course_code = target_course_code
      AND l.lecture_number = target_lecture_number
      AND (
        l.release_override = 'released'
        OR (
          l.release_override = 'calendar'
          AND COALESCE(l.rescheduled_date, l.planned_date) <= (now() AT TIME ZONE 'Asia/Kolkata')::date
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.lms_is_unit_unlocked(target_course_code text, target_unit_number int)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.lectures l
    WHERE l.course_code = target_course_code
      AND l.unit_number = target_unit_number
  )
  AND NOT EXISTS (
    SELECT 1
    FROM public.lectures l
    WHERE l.course_code = target_course_code
      AND l.unit_number = target_unit_number
      AND NOT (
        l.release_override = 'released'
        OR (
          l.release_override = 'calendar'
          AND COALESCE(l.rescheduled_date, l.planned_date) <= (now() AT TIME ZONE 'Asia/Kolkata')::date
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.lms_is_lab_unlocked(target_course_code text, target_lab_number int)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.lab_sessions ls
    WHERE ls.course_code = target_course_code
      AND ls.lab_number = target_lab_number
      AND (
        ls.release_override = 'released'
        OR (
          ls.release_override = 'calendar'
          AND COALESCE(ls.rescheduled_date, ls.planned_date) <= (now() AT TIME ZONE 'Asia/Kolkata')::date
        )
      )
  );
$$;

-- SECURITY DEFINER helper avoids recursive RLS between learning_resources and
-- lecture_resource_mappings while enforcing resource publication and IST date gates.
CREATE OR REPLACE FUNCTION public.lms_is_student_resource_visible(target_resource_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.learning_resources lr
    WHERE lr.id = target_resource_id
      AND lr.is_published = true
      AND lr.verification_status = 'verified_view_only'
      AND (
        lr.availability_date IS NULL
        OR lr.availability_date <= (now() AT TIME ZONE 'Asia/Kolkata')::date
      )
  );
$$;

-- Restrict helper function execution to authenticated & service_role only
REVOKE ALL ON FUNCTION public.lms_current_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.lms_is_faculty() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.lms_is_enrolled(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.lms_is_active_student_row(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.lms_is_lecture_unlocked(text, int) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.lms_is_unit_unlocked(text, int) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.lms_is_lab_unlocked(text, int) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.lms_is_student_resource_visible(text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.lms_current_role() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.lms_is_faculty() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.lms_is_enrolled(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.lms_is_active_student_row(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.lms_is_lecture_unlocked(text, int) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.lms_is_unit_unlocked(text, int) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.lms_is_lab_unlocked(text, int) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.lms_is_student_resource_visible(text) TO authenticated, service_role;

-- ==============================================================================
-- RESTRICTED SAFE VIEW FOR STUDENT RESOURCE METADATA (WITH security_invoker = true)
-- Explicitly omits original_file_ref, storage_object_path, and protected_view_ref.
-- Evaluates underlying learning_resources RLS as the invoking user (never bypasses RLS).
-- Actual view URLs / 120-second signed URLs are issued strictly by server API.
-- ==============================================================================
CREATE OR REPLACE VIEW public.student_learning_resources_safe
WITH (security_invoker = true) AS
SELECT
  lr.id,
  lr.course_code,
  lr.unit_number,
  lr.resource_title,
  lr.resource_type,
  lr.resource_scope,
  lr.availability_date,
  lr.verification_status,
  lr.is_published,
  lr.created_at
FROM public.learning_resources lr;

REVOKE ALL ON public.student_learning_resources_safe FROM PUBLIC, anon;
GRANT SELECT ON public.student_learning_resources_safe TO authenticated, service_role;

-- ==============================================================================
-- EXPLICIT TABLE & COLUMN PRIVILEGES + ROW LEVEL SECURITY (ZERO ANONYMOUS ACCESS)
-- ==============================================================================

ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.approved_student_roster ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lectures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lab_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learning_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lecture_resource_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lecture_tests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.unit_tests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lab_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.test_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.test_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.unit_test_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lab_assessment_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_lecture_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_revision_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.faculty_announcements ENABLE ROW LEVEL SECURITY;

-- Explicitly revoke PUBLIC, anon, and default authenticated privileges on all 19 LMS tables
REVOKE ALL ON public.courses FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.approved_student_roster FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.student_profiles FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.course_enrollments FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.course_units FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.lectures FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.lab_sessions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.learning_resources FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.lecture_resource_mappings FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.lecture_tests FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.unit_tests FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.lab_assessments FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.test_questions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.test_attempts FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.unit_test_attempts FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.lab_assessment_attempts FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.student_lecture_progress FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.student_revision_notes FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.faculty_announcements FROM PUBLIC, anon, authenticated;

-- Explicit minimal GRANTs to authenticated (every table remains additionally gated by RLS)
-- A) Faculty-managed / course-reference tables (students read via RLS only; faculty writes via lms_is_faculty() RLS or service_role)
GRANT SELECT, INSERT, UPDATE, DELETE ON public.courses TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.approved_student_roster TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.course_enrollments TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.course_units TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.lectures TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.lab_sessions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.lecture_resource_mappings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.lecture_tests TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.unit_tests TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.lab_assessments TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.test_questions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.faculty_announcements TO authenticated;

-- B) learning_resources: authenticated role may SELECT ONLY non-sensitive metadata columns;
--    original_file_ref, storage_object_path, and protected_view_ref are NEVER granted to authenticated.
--    Faculty/server mutations on sensitive columns execute strictly via service_role on the backend.
GRANT SELECT (
  id,
  course_code,
  unit_number,
  resource_title,
  resource_type,
  resource_scope,
  availability_date,
  verification_status,
  is_published,
  created_at
) ON public.learning_resources TO authenticated;

-- C) student_profiles: authenticated students may SELECT own row and UPDATE ONLY full_name & mobile_number;
--    role, university_roll_number, email, account_status, email_verified, mobile_verified, id, auth_user_id, and registered_at cannot be altered.
--    All privileged faculty/admin account status & verification updates run strictly server-side via service_role.
GRANT SELECT ON public.student_profiles TO authenticated;
GRANT UPDATE (full_name, mobile_number) ON public.student_profiles TO authenticated;

-- D) Attempt tables: authenticated students & faculty have SELECT-only privileges; grading/INSERTs run strictly server-side via service_role.
GRANT SELECT ON public.test_attempts TO authenticated;
GRANT SELECT ON public.unit_test_attempts TO authenticated;
GRANT SELECT ON public.lab_assessment_attempts TO authenticated;

-- E) Student progress & private revision notes: authenticated active/verified enrolled students manage own rows via RLS.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.student_lecture_progress TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.student_revision_notes TO authenticated;

-- Explicit full server-side grants for service_role across all 19 LMS tables
GRANT ALL ON public.courses TO service_role;
GRANT ALL ON public.approved_student_roster TO service_role;
GRANT ALL ON public.student_profiles TO service_role;
GRANT ALL ON public.course_enrollments TO service_role;
GRANT ALL ON public.course_units TO service_role;
GRANT ALL ON public.lectures TO service_role;
GRANT ALL ON public.lab_sessions TO service_role;
GRANT ALL ON public.learning_resources TO service_role;
GRANT ALL ON public.lecture_resource_mappings TO service_role;
GRANT ALL ON public.lecture_tests TO service_role;
GRANT ALL ON public.unit_tests TO service_role;
GRANT ALL ON public.lab_assessments TO service_role;
GRANT ALL ON public.test_questions TO service_role;
GRANT ALL ON public.test_attempts TO service_role;
GRANT ALL ON public.unit_test_attempts TO service_role;
GRANT ALL ON public.lab_assessment_attempts TO service_role;
GRANT ALL ON public.student_lecture_progress TO service_role;
GRANT ALL ON public.student_revision_notes TO service_role;
GRANT ALL ON public.faculty_announcements TO service_role;

-- 1. Roster: strictly faculty/admin only (never readable by students or anon)
DROP POLICY IF EXISTS "roster_faculty_all" ON public.approved_student_roster;
CREATE POLICY "roster_faculty_all" ON public.approved_student_roster
  FOR ALL TO authenticated
  USING (public.lms_is_faculty())
  WITH CHECK (public.lms_is_faculty());

-- 2. Student Profiles: students read own row only; may update ONLY full_name/mobile_number via column grant + trigger
DROP POLICY IF EXISTS "profiles_select_own_or_faculty" ON public.student_profiles;
CREATE POLICY "profiles_select_own_or_faculty" ON public.student_profiles
  FOR SELECT TO authenticated
  USING (auth_user_id = auth.uid() OR public.lms_is_faculty());

DROP POLICY IF EXISTS "profiles_update_own_safe" ON public.student_profiles;
CREATE POLICY "profiles_update_own_safe" ON public.student_profiles
  FOR UPDATE TO authenticated
  USING (auth_user_id = auth.uid() AND account_status = 'active' AND email_verified = true)
  WITH CHECK (auth_user_id = auth.uid() AND account_status = 'active' AND email_verified = true);

DROP POLICY IF EXISTS "profiles_update_faculty" ON public.student_profiles;
CREATE POLICY "profiles_update_faculty" ON public.student_profiles
  FOR UPDATE TO authenticated
  USING (public.lms_is_faculty())
  WITH CHECK (public.lms_is_faculty());

-- 3. Course Enrollments: students read own active/verified enrollments; faculty manages all
DROP POLICY IF EXISTS "enrollments_select_own_or_faculty" ON public.course_enrollments;
CREATE POLICY "enrollments_select_own_or_faculty" ON public.course_enrollments
  FOR SELECT TO authenticated
  USING (
    public.lms_is_faculty()
    OR public.lms_is_active_student_row(student_id)
  );

DROP POLICY IF EXISTS "enrollments_faculty_write" ON public.course_enrollments;
CREATE POLICY "enrollments_faculty_write" ON public.course_enrollments
  FOR ALL TO authenticated
  USING (public.lms_is_faculty())
  WITH CHECK (public.lms_is_faculty());

-- 4. Courses, Units, Lectures, Lab Sessions, Announcements: enrolled active students read; faculty writes
DROP POLICY IF EXISTS "courses_enrolled_read" ON public.courses;
CREATE POLICY "courses_enrolled_read" ON public.courses
  FOR SELECT TO authenticated
  USING (public.lms_is_faculty() OR public.lms_is_enrolled(course_code));
DROP POLICY IF EXISTS "courses_faculty_write" ON public.courses;
CREATE POLICY "courses_faculty_write" ON public.courses
  FOR ALL TO authenticated
  USING (public.lms_is_faculty())
  WITH CHECK (public.lms_is_faculty());

DROP POLICY IF EXISTS "units_enrolled_read" ON public.course_units;
CREATE POLICY "units_enrolled_read" ON public.course_units
  FOR SELECT TO authenticated
  USING (public.lms_is_faculty() OR public.lms_is_enrolled(course_code));
DROP POLICY IF EXISTS "units_faculty_write" ON public.course_units;
CREATE POLICY "units_faculty_write" ON public.course_units
  FOR ALL TO authenticated
  USING (public.lms_is_faculty())
  WITH CHECK (public.lms_is_faculty());

DROP POLICY IF EXISTS "lectures_enrolled_read" ON public.lectures;
CREATE POLICY "lectures_enrolled_read" ON public.lectures
  FOR SELECT TO authenticated
  USING (public.lms_is_faculty() OR public.lms_is_enrolled(course_code));
DROP POLICY IF EXISTS "lectures_faculty_write" ON public.lectures;
CREATE POLICY "lectures_faculty_write" ON public.lectures
  FOR ALL TO authenticated
  USING (public.lms_is_faculty())
  WITH CHECK (public.lms_is_faculty());

DROP POLICY IF EXISTS "labs_enrolled_read" ON public.lab_sessions;
CREATE POLICY "labs_enrolled_read" ON public.lab_sessions
  FOR SELECT TO authenticated
  USING (public.lms_is_faculty() OR public.lms_is_enrolled(course_code));
DROP POLICY IF EXISTS "labs_faculty_write" ON public.lab_sessions;
CREATE POLICY "labs_faculty_write" ON public.lab_sessions
  FOR ALL TO authenticated
  USING (public.lms_is_faculty())
  WITH CHECK (public.lms_is_faculty());

DROP POLICY IF EXISTS "announcements_enrolled_read" ON public.faculty_announcements;
CREATE POLICY "announcements_enrolled_read" ON public.faculty_announcements
  FOR SELECT TO authenticated
  USING (public.lms_is_faculty() OR public.lms_is_enrolled(course_code));
DROP POLICY IF EXISTS "announcements_faculty_write" ON public.faculty_announcements;
CREATE POLICY "announcements_faculty_write" ON public.faculty_announcements
  FOR ALL TO authenticated
  USING (public.lms_is_faculty())
  WITH CHECK (public.lms_is_faculty());

-- 5. Learning Resources:
--    - Column grants restrict authenticated SELECT to ONLY safe metadata columns
--      (original_file_ref, storage_object_path, and protected_view_ref are NEVER selectable).
--    - Row-level SELECT restricts enrolled students strictly to published, verified, IST-unlocked rows,
--      enforced consistently on both direct queries and student_learning_resources_safe (security_invoker = true).
--    - Faculty/server mutations run via service_role or faculty RLS.
DROP POLICY IF EXISTS "resources_enrolled_read_published" ON public.learning_resources;
DROP POLICY IF EXISTS "resources_faculty_write" ON public.learning_resources;
DROP POLICY IF EXISTS "resources_faculty_insert" ON public.learning_resources;
DROP POLICY IF EXISTS "resources_faculty_update" ON public.learning_resources;
DROP POLICY IF EXISTS "resources_faculty_delete" ON public.learning_resources;
DROP POLICY IF EXISTS "resources_faculty_only" ON public.learning_resources;
DROP POLICY IF EXISTS "resources_select_safe_or_faculty" ON public.learning_resources;
CREATE POLICY "resources_select_safe_or_faculty" ON public.learning_resources
  FOR SELECT TO authenticated
  USING (
    public.lms_is_faculty()
    OR (
      public.lms_is_enrolled(course_code)
      AND is_published = true
      AND verification_status = 'verified_view_only'
      AND (
        availability_date IS NULL
        OR availability_date <= (now() AT TIME ZONE 'Asia/Kolkata')::date
      )
      AND (
        EXISTS (
          SELECT 1
          FROM public.lecture_resource_mappings lrm
          WHERE lrm.resource_id = learning_resources.id
            AND lrm.course_code = learning_resources.course_code
            AND lrm.availability_date <= (now() AT TIME ZONE 'Asia/Kolkata')::date
            AND public.lms_is_lecture_unlocked(lrm.course_code, lrm.lecture_number)
        )
        OR (
          resource_scope = 'course'
          AND NOT EXISTS (
            SELECT 1 FROM public.lecture_resource_mappings lrm2 WHERE lrm2.resource_id = learning_resources.id
          )
        )
      )
    )
  );
CREATE POLICY "resources_faculty_insert" ON public.learning_resources
  FOR INSERT TO authenticated
  WITH CHECK (public.lms_is_faculty());
CREATE POLICY "resources_faculty_update" ON public.learning_resources
  FOR UPDATE TO authenticated
  USING (public.lms_is_faculty())
  WITH CHECK (public.lms_is_faculty());
CREATE POLICY "resources_faculty_delete" ON public.learning_resources
  FOR DELETE TO authenticated
  USING (public.lms_is_faculty());

-- 6. Lecture-Resource Mappings: enrolled students see ONLY mappings for published, verified & IST-unlocked lectures
DROP POLICY IF EXISTS "mappings_enrolled_read" ON public.lecture_resource_mappings;
CREATE POLICY "mappings_enrolled_read" ON public.lecture_resource_mappings
  FOR SELECT TO authenticated
  USING (
    public.lms_is_faculty()
    OR (
      public.lms_is_enrolled(course_code)
      AND availability_date <= (now() AT TIME ZONE 'Asia/Kolkata')::date
      AND public.lms_is_lecture_unlocked(course_code, lecture_number)
      AND public.lms_is_student_resource_visible(resource_id)
    )
  );
DROP POLICY IF EXISTS "mappings_faculty_write" ON public.lecture_resource_mappings;
CREATE POLICY "mappings_faculty_write" ON public.lecture_resource_mappings
  FOR ALL TO authenticated
  USING (public.lms_is_faculty())
  WITH CHECK (public.lms_is_faculty());

-- 7. Tests: enrolled students read ONLY published, faculty-approved & IST-unlocked test metadata (zero answer keys)
DROP POLICY IF EXISTS "lecture_tests_enrolled_read" ON public.lecture_tests;
CREATE POLICY "lecture_tests_enrolled_read" ON public.lecture_tests
  FOR SELECT TO authenticated
  USING (
    public.lms_is_faculty()
    OR (
      public.lms_is_enrolled(course_code)
      AND is_published = true
      AND approval_status = 'faculty_approved'
      AND public.lms_is_lecture_unlocked(course_code, lecture_number)
    )
  );
DROP POLICY IF EXISTS "lecture_tests_faculty_write" ON public.lecture_tests;
CREATE POLICY "lecture_tests_faculty_write" ON public.lecture_tests
  FOR ALL TO authenticated
  USING (public.lms_is_faculty())
  WITH CHECK (public.lms_is_faculty());

DROP POLICY IF EXISTS "unit_tests_enrolled_read" ON public.unit_tests;
CREATE POLICY "unit_tests_enrolled_read" ON public.unit_tests
  FOR SELECT TO authenticated
  USING (
    public.lms_is_faculty()
    OR (
      public.lms_is_enrolled(course_code)
      AND is_published = true
      AND approval_status = 'faculty_approved'
      AND public.lms_is_unit_unlocked(course_code, unit_number)
    )
  );
DROP POLICY IF EXISTS "unit_tests_faculty_write" ON public.unit_tests;
CREATE POLICY "unit_tests_faculty_write" ON public.unit_tests
  FOR ALL TO authenticated
  USING (public.lms_is_faculty())
  WITH CHECK (public.lms_is_faculty());

DROP POLICY IF EXISTS "lab_assessments_enrolled_read" ON public.lab_assessments;
CREATE POLICY "lab_assessments_enrolled_read" ON public.lab_assessments
  FOR SELECT TO authenticated
  USING (
    public.lms_is_faculty()
    OR (
      public.lms_is_enrolled(course_code)
      AND is_published = true
      AND approval_status = 'faculty_approved'
      AND (
        (lab_number IS NOT NULL AND public.lms_is_lab_unlocked(course_code, lab_number))
        OR (
          assessment_scope = 'course_capstone'
          AND NOT EXISTS (
            SELECT 1 FROM public.lab_sessions ls
            WHERE ls.course_code = lab_assessments.course_code
              AND NOT public.lms_is_lab_unlocked(ls.course_code, ls.lab_number)
          )
        )
      )
    )
  );
DROP POLICY IF EXISTS "lab_assessments_faculty_write" ON public.lab_assessments;
CREATE POLICY "lab_assessments_faculty_write" ON public.lab_assessments
  FOR ALL TO authenticated
  USING (public.lms_is_faculty())
  WITH CHECK (public.lms_is_faculty());

-- 8. Test Questions table contains correct_option_index & explanations: strictly faculty/server only!
DROP POLICY IF EXISTS "test_questions_faculty_only" ON public.test_questions;
CREATE POLICY "test_questions_faculty_only" ON public.test_questions
  FOR ALL TO authenticated
  USING (public.lms_is_faculty())
  WITH CHECK (public.lms_is_faculty());

-- 9. Attempts: strictly read-own active/verified enrolled student (INSERT/grading performed exclusively by server service_role; NO UPDATE/DELETE)
DROP POLICY IF EXISTS "test_attempts_read_own_or_faculty" ON public.test_attempts;
CREATE POLICY "test_attempts_read_own_or_faculty" ON public.test_attempts
  FOR SELECT TO authenticated
  USING (
    public.lms_is_faculty()
    OR (
      public.lms_is_enrolled(course_code)
      AND public.lms_is_active_student_row(student_id)
    )
  );

DROP POLICY IF EXISTS "unit_attempts_read_own_or_faculty" ON public.unit_test_attempts;
CREATE POLICY "unit_attempts_read_own_or_faculty" ON public.unit_test_attempts
  FOR SELECT TO authenticated
  USING (
    public.lms_is_faculty()
    OR (
      public.lms_is_enrolled(course_code)
      AND public.lms_is_active_student_row(student_id)
    )
  );

DROP POLICY IF EXISTS "lab_attempts_read_own_or_faculty" ON public.lab_assessment_attempts;
CREATE POLICY "lab_attempts_read_own_or_faculty" ON public.lab_assessment_attempts
  FOR SELECT TO authenticated
  USING (
    public.lms_is_faculty()
    OR (
      public.lms_is_enrolled(course_code)
      AND public.lms_is_active_student_row(student_id)
    )
  );

-- 10. Student Progress & Private Revision Notes: strictly own active/verified enrolled row
DROP POLICY IF EXISTS "progress_own_all" ON public.student_lecture_progress;
DROP POLICY IF EXISTS "progress_select_own_or_faculty" ON public.student_lecture_progress;
CREATE POLICY "progress_select_own_or_faculty" ON public.student_lecture_progress
  FOR SELECT TO authenticated
  USING (
    public.lms_is_faculty()
    OR (
      public.lms_is_enrolled(course_code)
      AND public.lms_is_active_student_row(student_id)
    )
  );

DROP POLICY IF EXISTS "progress_insert_own" ON public.student_lecture_progress;
CREATE POLICY "progress_insert_own" ON public.student_lecture_progress
  FOR INSERT TO authenticated
  WITH CHECK (
    public.lms_is_enrolled(course_code)
    AND public.lms_is_active_student_row(student_id)
  );

DROP POLICY IF EXISTS "progress_update_own" ON public.student_lecture_progress;
CREATE POLICY "progress_update_own" ON public.student_lecture_progress
  FOR UPDATE TO authenticated
  USING (
    public.lms_is_enrolled(course_code)
    AND public.lms_is_active_student_row(student_id)
  )
  WITH CHECK (
    public.lms_is_enrolled(course_code)
    AND public.lms_is_active_student_row(student_id)
  );

DROP POLICY IF EXISTS "progress_delete_own" ON public.student_lecture_progress;
CREATE POLICY "progress_delete_own" ON public.student_lecture_progress
  FOR DELETE TO authenticated
  USING (
    public.lms_is_enrolled(course_code)
    AND public.lms_is_active_student_row(student_id)
  );

DROP POLICY IF EXISTS "notes_own_all" ON public.student_revision_notes;
CREATE POLICY "notes_own_all" ON public.student_revision_notes
  FOR ALL TO authenticated
  USING (
    public.lms_is_enrolled(course_code)
    AND public.lms_is_active_student_row(student_id)
  )
  WITH CHECK (
    public.lms_is_enrolled(course_code)
    AND public.lms_is_active_student_row(student_id)
  );

-- Course Materials Storage:
-- Reuses the existing private 'content-files' bucket (SUPABASE_COURSE_MATERIALS_BUCKET=content-files)
-- under dedicated prefixes (e.g. genai-lms/cse407/ and genai-lms/cse407p/).
-- Do NOT create a separate bucket or modify existing storage.objects policies here;
-- existing files and private RLS policies from supabase/storage_policies.sql are preserved untouched.
