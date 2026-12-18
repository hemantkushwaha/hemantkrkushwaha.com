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

CREATE UNIQUE INDEX IF NOT EXISTS idx_lab_attempts_student_test_idempotency
  ON public.lab_assessment_attempts (student_id, lab_assessment_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- 2. Hardened Atomic, Idempotent, Server-Graded Assessment Submission RPC
-- No DROP is needed: CREATE OR REPLACE below defines the exact four-argument signature.
CREATE OR REPLACE FUNCTION public.lms_submit_attempt_atomic(
  p_auth_user_id uuid,
  p_test_id text,
  p_answers jsonb,
  p_idempotency_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  jwt_claims_raw text := NULLIF(current_setting('request.jwt.claims', true), '');
  jwt_role text := NULLIF(current_setting('request.jwt.claim.role', true), '');
  v_is_service_caller boolean := false;
  v_idem_key text;
  v_ist_date date;
  v_profile record;
  v_kind text;
  v_course_code text;
  v_unit_number int;
  v_lecture_number int;
  v_lab_number int;
  v_assessment_scope text;
  v_title text;
  v_subtitle text;
  v_passing_percentage numeric(5,2);
  v_max_attempts int;
  v_result_visibility text;
  v_approval_status text;
  v_is_published boolean;
  v_require_lec_tests boolean := false;
  v_is_unlocked boolean := false;
  v_missing_unit_tests int := 0;
  v_existing_row record;
  v_attempt_count int := 0;
  v_q record;
  v_raw_ans text;
  v_selected int;
  v_is_correct boolean;
  v_marks_awarded numeric(6,2);
  v_score numeric(6,2) := 0;
  v_max_marks numeric(6,2) := 0;
  v_percentage numeric(5,2) := 0;
  v_passed boolean := false;
  v_weak_topics text[] := ARRAY[]::text[];
  v_topic_label text;
  v_feedback jsonb := '[]'::jsonb;
  v_fb_item jsonb;
  v_answers_payload jsonb;
  v_attempt_id uuid;
  v_submitted_at timestamptz;
BEGIN
  -- 1. Enforce server-only invocation (defense in depth on top of GRANT EXECUTE TO service_role)
  IF jwt_role IS NULL AND jwt_claims_raw IS NOT NULL THEN
    BEGIN
      jwt_role := NULLIF(jwt_claims_raw::jsonb ->> 'role', '');
    EXCEPTION
      WHEN OTHERS THEN
        jwt_role := NULL;
    END;
  END IF;
  jwt_role := COALESCE(jwt_role, '');

  v_is_service_caller :=
    (jwt_role = 'service_role')
    OR (current_user IN ('service_role', 'postgres', 'supabase_admin') AND jwt_role NOT IN ('anon', 'authenticated'));

  IF NOT v_is_service_caller THEN
    RAISE EXCEPTION 'UNAUTHORIZED_CALLER: lms_submit_attempt_atomic may only be executed by server service_role.'
      USING ERRCODE = '42501';
  END IF;

  -- 2. Strict parameter validation
  IF p_auth_user_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_INPUT: Verified auth_user_id is required.' USING ERRCODE = '22023';
  END IF;

  IF p_test_id IS NULL OR length(trim(p_test_id)) = 0 OR length(trim(p_test_id)) > 128 THEN
    RAISE EXCEPTION 'INVALID_INPUT: Valid test_id is required.' USING ERRCODE = '22023';
  END IF;

  IF p_answers IS NULL OR jsonb_typeof(p_answers) <> 'object' THEN
    RAISE EXCEPTION 'INVALID_INPUT: answers must be a JSON object.' USING ERRCODE = '22023';
  END IF;

  v_idem_key := trim(COALESCE(p_idempotency_key, ''));
  IF length(v_idem_key) < 8 OR length(v_idem_key) > 128 OR v_idem_key !~ '^[A-Za-z0-9._:-]+$' THEN
    RAISE EXCEPTION 'INVALID_INPUT: Valid idempotency_key (8-128 safe characters) is required.' USING ERRCODE = '22023';
  END IF;

  v_ist_date := (now() AT TIME ZONE 'Asia/Kolkata')::date;

  -- 3. Resolve & verify active, email-verified STUDENT profile strictly from auth_user_id
  SELECT id, role, account_status, email_verified
  INTO v_profile
  FROM public.student_profiles
  WHERE auth_user_id = p_auth_user_id
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'UNAUTHORIZED_PROFILE: No student profile matches this session.' USING ERRCODE = '42501';
  END IF;

  IF v_profile.account_status <> 'active' OR v_profile.email_verified IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'FORBIDDEN_INACTIVE_ACCOUNT: Active and email-verified student account required.' USING ERRCODE = '42501';
  END IF;

  IF v_profile.role <> 'student' THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Only active, email-verified student profiles may submit assessment attempts.' USING ERRCODE = '42501';
  END IF;

  -- 4. Serialize concurrent submissions for this verified student + assessment
  PERFORM pg_advisory_xact_lock(hashtext(v_profile.id::text || '::' || trim(p_test_id)));

  -- 5. Resolve assessment definition (lecture -> unit -> lab)
  SELECT
    'lecture',
    lt.course_code,
    lt.unit_number,
    lt.lecture_number,
    NULL::int,
    NULL::text,
    lt.title,
    COALESCE(l.topic, lt.title),
    lt.passing_percentage,
    lt.max_attempts,
    lt.result_visibility,
    lt.approval_status,
    lt.is_published,
    false
  INTO
    v_kind,
    v_course_code,
    v_unit_number,
    v_lecture_number,
    v_lab_number,
    v_assessment_scope,
    v_title,
    v_subtitle,
    v_passing_percentage,
    v_max_attempts,
    v_result_visibility,
    v_approval_status,
    v_is_published,
    v_require_lec_tests
  FROM public.lecture_tests lt
  LEFT JOIN public.lectures l
    ON l.course_code = lt.course_code AND l.lecture_number = lt.lecture_number
  WHERE lt.id = trim(p_test_id);

  IF NOT FOUND THEN
    SELECT
      'unit',
      ut.course_code,
      ut.unit_number,
      NULL::int,
      NULL::int,
      NULL::text,
      ut.title,
      COALESCE(cu.title, ut.title),
      ut.passing_percentage,
      ut.max_attempts,
      ut.result_visibility,
      ut.approval_status,
      ut.is_published,
      ut.require_lecture_tests_completed
    INTO
      v_kind,
      v_course_code,
      v_unit_number,
      v_lecture_number,
      v_lab_number,
      v_assessment_scope,
      v_title,
      v_subtitle,
      v_passing_percentage,
      v_max_attempts,
      v_result_visibility,
      v_approval_status,
      v_is_published,
      v_require_lec_tests
    FROM public.unit_tests ut
    LEFT JOIN public.course_units cu
      ON cu.course_code = ut.course_code AND cu.unit_number = ut.unit_number
    WHERE ut.id = trim(p_test_id);
  END IF;

  IF NOT FOUND THEN
    SELECT
      'lab',
      la.course_code,
      NULL::int,
      NULL::int,
      la.lab_number,
      la.assessment_scope,
      la.title,
      COALESCE(ls.experiment_title, la.title),
      la.passing_percentage,
      la.max_attempts,
      'immediate_with_explanations',
      la.approval_status,
      la.is_published,
      false
    INTO
      v_kind,
      v_course_code,
      v_unit_number,
      v_lecture_number,
      v_lab_number,
      v_assessment_scope,
      v_title,
      v_subtitle,
      v_passing_percentage,
      v_max_attempts,
      v_result_visibility,
      v_approval_status,
      v_is_published,
      v_require_lec_tests
    FROM public.lab_assessments la
    LEFT JOIN public.lab_sessions ls
      ON ls.course_code = la.course_code AND ls.lab_number = la.lab_number
    WHERE la.id = trim(p_test_id);
  END IF;

  IF v_kind IS NULL THEN
    RAISE EXCEPTION 'TEST_NOT_FOUND: Assessment % not found.', p_test_id USING ERRCODE = 'P0002';
  END IF;

  -- 6. Unconditionally validate student enrollment, approval/publication, and IST calendar unlock
  IF NOT EXISTS (
    SELECT 1
    FROM public.course_enrollments ce
    WHERE ce.student_id = v_profile.id
      AND ce.course_code = v_course_code
      AND ce.enrollment_status = 'active'
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN_NOT_ENROLLED: Student is not enrolled in course %.', v_course_code USING ERRCODE = '42501';
  END IF;

  IF v_is_published IS DISTINCT FROM true OR v_approval_status <> 'faculty_approved' THEN
    RAISE EXCEPTION 'FORBIDDEN_NOT_PUBLISHED: Awaiting faculty approval and publication.' USING ERRCODE = '42501';
  END IF;

  IF v_kind = 'lecture' THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.lectures l
      WHERE l.course_code = v_course_code
        AND l.lecture_number = v_lecture_number
        AND (
          l.release_override = 'released'
          OR (l.release_override = 'calendar' AND COALESCE(l.rescheduled_date, l.planned_date) <= v_ist_date)
        )
    ) INTO v_is_unlocked;

    IF NOT v_is_unlocked THEN
      RAISE EXCEPTION 'FORBIDDEN_LOCKED: Lecture assessment is locked until its IST release date.' USING ERRCODE = '42501';
    END IF;
  ELSIF v_kind = 'unit' THEN
    SELECT (
      EXISTS (
        SELECT 1 FROM public.lectures l
        WHERE l.course_code = v_course_code AND l.unit_number = v_unit_number
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.lectures l
        WHERE l.course_code = v_course_code
          AND l.unit_number = v_unit_number
          AND NOT (
            l.release_override = 'released'
            OR (l.release_override = 'calendar' AND COALESCE(l.rescheduled_date, l.planned_date) <= v_ist_date)
          )
      )
    ) INTO v_is_unlocked;

    IF NOT v_is_unlocked THEN
      RAISE EXCEPTION 'FORBIDDEN_LOCKED: Unit assessment unlocks after all lectures in this unit reach their release date.' USING ERRCODE = '42501';
    END IF;

    IF v_require_lec_tests THEN
      SELECT COUNT(*) INTO v_missing_unit_tests
      FROM public.lecture_tests lt
      WHERE lt.course_code = v_course_code
        AND lt.unit_number = v_unit_number
        AND lt.is_published = true
        AND lt.approval_status = 'faculty_approved'
        AND NOT EXISTS (
          SELECT 1 FROM public.test_attempts ta
          WHERE ta.student_id = v_profile.id AND ta.test_id = lt.id
        );

      IF v_missing_unit_tests > 0 THEN
        RAISE EXCEPTION 'FORBIDDEN_PREREQUISITE: Complete remaining lecture test(s) in this unit before submitting.' USING ERRCODE = '42501';
      END IF;
    END IF;
  ELSIF v_kind = 'lab' THEN
    IF v_lab_number IS NOT NULL THEN
      SELECT EXISTS (
        SELECT 1
        FROM public.lab_sessions ls
        WHERE ls.course_code = v_course_code
          AND ls.lab_number = v_lab_number
          AND (
            ls.release_override = 'released'
            OR (ls.release_override = 'calendar' AND COALESCE(ls.rescheduled_date, ls.planned_date) <= v_ist_date)
          )
      ) INTO v_is_unlocked;
    ELSE
      SELECT NOT EXISTS (
        SELECT 1
        FROM public.lab_sessions ls
        WHERE ls.course_code = v_course_code
          AND NOT (
            ls.release_override = 'released'
            OR (ls.release_override = 'calendar' AND COALESCE(ls.rescheduled_date, ls.planned_date) <= v_ist_date)
          )
      ) INTO v_is_unlocked;
    END IF;

    IF NOT v_is_unlocked THEN
      RAISE EXCEPTION 'FORBIDDEN_LOCKED: Lab assessment is locked until its IST release date.' USING ERRCODE = '42501';
    END IF;
  END IF;

  -- 7. Idempotent retry check (returns original graded attempt without consuming another attempt)
  IF v_kind = 'lecture' THEN
    SELECT id, student_id, course_code, test_id, attempt_number, answers, score, max_marks, percentage, passed, weak_topics, submitted_at, idempotency_key
    INTO v_existing_row
    FROM public.test_attempts
    WHERE student_id = v_profile.id AND test_id = trim(p_test_id) AND idempotency_key = v_idem_key
    LIMIT 1;
  ELSIF v_kind = 'unit' THEN
    SELECT id, student_id, course_code, unit_test_id AS test_id, attempt_number, answers, score, max_marks, percentage, passed, weak_topics, submitted_at, idempotency_key
    INTO v_existing_row
    FROM public.unit_test_attempts
    WHERE student_id = v_profile.id AND unit_test_id = trim(p_test_id) AND idempotency_key = v_idem_key
    LIMIT 1;
  ELSE
    SELECT id, student_id, course_code, lab_assessment_id AS test_id, attempt_number, answers, score, max_marks, percentage, passed, ARRAY[]::text[] AS weak_topics, submitted_at, idempotency_key
    INTO v_existing_row
    FROM public.lab_assessment_attempts
    WHERE student_id = v_profile.id AND lab_assessment_id = trim(p_test_id) AND idempotency_key = v_idem_key
    LIMIT 1;
  END IF;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'id', v_existing_row.id::text,
      'studentAccountId', v_existing_row.student_id::text,
      'courseCode', v_existing_row.course_code,
      'testKind', v_kind,
      'testId', v_existing_row.test_id,
      'testTitle', v_title || ': ' || v_subtitle,
      'unitNumber', v_unit_number,
      'lectureNumber', v_lecture_number,
      'labNumber', v_lab_number,
      'attemptNumber', v_existing_row.attempt_number,
      'score', v_existing_row.score,
      'maxMarks', v_existing_row.max_marks,
      'percentage', v_existing_row.percentage,
      'passed', v_existing_row.passed,
      'weakTopics', to_jsonb(COALESCE(v_existing_row.weak_topics, ARRAY[]::text[])),
      'feedback', COALESCE(v_existing_row.answers -> 'feedback', '[]'::jsonb),
      'submittedAt', v_existing_row.submitted_at,
      'idempotencyKey', v_existing_row.idempotency_key,
      'idempotentReplay', true
    );
  END IF;

  -- 8. Atomic max_attempts enforcement under advisory lock
  IF v_kind = 'lecture' THEN
    SELECT COUNT(*) INTO v_attempt_count
    FROM public.test_attempts
    WHERE student_id = v_profile.id AND test_id = trim(p_test_id);
  ELSIF v_kind = 'unit' THEN
    SELECT COUNT(*) INTO v_attempt_count
    FROM public.unit_test_attempts
    WHERE student_id = v_profile.id AND unit_test_id = trim(p_test_id);
  ELSE
    SELECT COUNT(*) INTO v_attempt_count
    FROM public.lab_assessment_attempts
    WHERE student_id = v_profile.id AND lab_assessment_id = trim(p_test_id);
  END IF;

  IF v_attempt_count >= v_max_attempts THEN
    RAISE EXCEPTION 'MAX_ATTEMPTS_EXCEEDED: Maximum attempts (%) already used for this assessment.', v_max_attempts
      USING ERRCODE = 'P0001';
  END IF;

  -- 9. Fail closed unless every configured question is faculty-approved.
  -- Do not silently omit pending questions: that would change the assessment's
  -- total marks and could produce an incomplete/incorrect grade.
  IF EXISTS (
    SELECT 1
    FROM public.test_questions
    WHERE test_kind = v_kind
      AND test_id = trim(p_test_id)
      AND is_approved IS DISTINCT FROM true
  ) THEN
    RAISE EXCEPTION 'INVALID_TEST_STATE: Assessment % contains questions that are not faculty-approved.', p_test_id
      USING ERRCODE = 'P0001';
  END IF;

  -- Grade only approved questions, strictly server-side.
  FOR v_q IN
    SELECT id, correct_option_index, marks, explanation, co_mapped
    FROM public.test_questions
    WHERE test_kind = v_kind
      AND test_id = trim(p_test_id)
      AND is_approved IS TRUE
    ORDER BY question_order ASC
  LOOP
    v_max_marks := v_max_marks + v_q.marks;
    v_raw_ans := p_answers ->> v_q.id;
    v_selected := CASE
      WHEN v_raw_ans IS NOT NULL AND v_raw_ans ~ '^-?[0-9]{1,9}$' THEN v_raw_ans::int
      ELSE -1
    END;
    v_is_correct := (v_selected = v_q.correct_option_index);
    v_marks_awarded := CASE WHEN v_is_correct THEN v_q.marks ELSE 0 END;
    v_score := v_score + v_marks_awarded;

    IF NOT v_is_correct THEN
      v_topic_label := v_subtitle || ' (' || v_q.co_mapped || ')';
      IF NOT (v_topic_label = ANY(v_weak_topics)) THEN
        v_weak_topics := array_append(v_weak_topics, v_topic_label);
      END IF;
    END IF;

    v_fb_item := jsonb_build_object(
      'questionId', v_q.id,
      'selectedOptionIndex', v_selected,
      'isCorrect', v_is_correct,
      'marksAwarded', v_marks_awarded,
      'maxMarks', v_q.marks,
      'coMapped', v_q.co_mapped
    );
    IF v_result_visibility = 'immediate_with_explanations' THEN
      v_fb_item := v_fb_item || jsonb_build_object(
        'correctOptionIndex', v_q.correct_option_index,
        'explanation', v_q.explanation
      );
    END IF;
    v_feedback := v_feedback || jsonb_build_array(v_fb_item);
  END LOOP;

  IF v_max_marks <= 0 THEN
    RAISE EXCEPTION 'INVALID_TEST_STATE: Assessment % has no configured questions.', p_test_id USING ERRCODE = 'P0001';
  END IF;

  v_percentage := ROUND((v_score / v_max_marks) * 100)::numeric(5,2);
  v_passed := (v_percentage >= v_passing_percentage);
  v_answers_payload := jsonb_build_object('selections', p_answers, 'feedback', v_feedback);

  -- 10. Persist immutable graded attempt row
  IF v_kind = 'lecture' THEN
    INSERT INTO public.test_attempts (
      student_id, course_code, test_id, attempt_number, answers, score, max_marks, percentage, passed, weak_topics, idempotency_key
    )
    VALUES (
      v_profile.id, v_course_code, trim(p_test_id), v_attempt_count + 1, v_answers_payload, v_score, v_max_marks, v_percentage, v_passed, v_weak_topics, v_idem_key
    )
    RETURNING id, submitted_at INTO v_attempt_id, v_submitted_at;
  ELSIF v_kind = 'unit' THEN
    INSERT INTO public.unit_test_attempts (
      student_id, course_code, unit_test_id, attempt_number, answers, score, max_marks, percentage, passed, weak_topics, idempotency_key
    )
    VALUES (
      v_profile.id, v_course_code, trim(p_test_id), v_attempt_count + 1, v_answers_payload, v_score, v_max_marks, v_percentage, v_passed, v_weak_topics, v_idem_key
    )
    RETURNING id, submitted_at INTO v_attempt_id, v_submitted_at;
  ELSE
    INSERT INTO public.lab_assessment_attempts (
      student_id, course_code, lab_assessment_id, attempt_number, answers, score, max_marks, percentage, passed, idempotency_key
    )
    VALUES (
      v_profile.id, v_course_code, trim(p_test_id), v_attempt_count + 1, v_answers_payload, v_score, v_max_marks, v_percentage, v_passed, v_idem_key
    )
    RETURNING id, submitted_at INTO v_attempt_id, v_submitted_at;
  END IF;

  RETURN jsonb_build_object(
    'id', v_attempt_id::text,
    'studentAccountId', v_profile.id::text,
    'courseCode', v_course_code,
    'testKind', v_kind,
    'testId', trim(p_test_id),
    'testTitle', v_title || ': ' || v_subtitle,
    'unitNumber', v_unit_number,
    'lectureNumber', v_lecture_number,
    'labNumber', v_lab_number,
    'attemptNumber', v_attempt_count + 1,
    'score', v_score,
    'maxMarks', v_max_marks,
    'percentage', v_percentage,
    'passed', v_passed,
    'weakTopics', to_jsonb(v_weak_topics),
    'feedback', v_feedback,
    'submittedAt', v_submitted_at,
    'idempotencyKey', v_idem_key,
    'idempotentReplay', false
  );
END;
$$;

-- Strictly restrict execution to server-side service_role only
REVOKE ALL ON FUNCTION public.lms_submit_attempt_atomic(uuid, text, jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lms_submit_attempt_atomic(uuid, text, jsonb, text) TO service_role;
