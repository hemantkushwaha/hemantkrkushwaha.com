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
  v_faculty_email  text := lower(trim('hemantsrmit@gmail.com'));
  v_faculty_name   text := trim('Hemant Kr. Kushwaha');
  v_faculty_mobile text := trim('8853291370');

  v_auth_user_id   uuid;
  v_confirmed_at   timestamptz;
  v_auth_matches   integer := 0;
  v_match_count    integer := 0;
  v_existing_id    uuid;
  v_existing_auth  uuid;
  v_existing_role  text;
  v_existing_email text;
BEGIN
  -- 1. Reject unreplaced placeholders or blank inputs
  IF v_faculty_email = '' OR v_faculty_email LIKE '%<replace_with_%' OR position('@' IN v_faculty_email) = 0 THEN
    RAISE EXCEPTION 'INVALID_INPUT: Replace <REPLACE_WITH_FACULTY_EMAIL> with the confirmed faculty email.'
      USING ERRCODE = '22023';
  END IF;

  IF v_faculty_name = '' OR upper(v_faculty_name) LIKE '%<REPLACE_WITH_%' THEN
    RAISE EXCEPTION 'INVALID_INPUT: Replace <REPLACE_WITH_FACULTY_FULL_NAME> with the faculty member''s real full name.'
      USING ERRCODE = '22023';
  END IF;

  IF v_faculty_mobile = '' OR upper(v_faculty_mobile) LIKE '%<REPLACE_WITH_%' THEN
    RAISE EXCEPTION 'INVALID_INPUT: Replace <REPLACE_WITH_FACULTY_MOBILE_NUMBER> with the faculty member''s real mobile number.'
      USING ERRCODE = '22023';
  END IF;

  -- 2. Verify exactly one email-confirmed Supabase Auth user matches the normalized email
  SELECT COUNT(*)
  INTO v_auth_matches
  FROM auth.users AS u
  WHERE lower(trim(u.email)) = v_faculty_email;

  IF v_auth_matches = 0 THEN
    RAISE EXCEPTION 'AUTH_USER_NOT_FOUND: Create the faculty user in Supabase Authentication -> Users for % first.', v_faculty_email
      USING ERRCODE = 'P0002';
  ELSIF v_auth_matches > 1 THEN
    RAISE EXCEPTION 'IDENTITY_COLLISION: Multiple auth.users rows (% rows) match normalized email %. Resolve duplicate Auth users before provisioning.',
      v_auth_matches, v_faculty_email
      USING ERRCODE = '42501';
  END IF;

  SELECT u.id, u.email_confirmed_at
  INTO STRICT v_auth_user_id, v_confirmed_at
  FROM auth.users AS u
  WHERE lower(trim(u.email)) = v_faculty_email;

  IF v_confirmed_at IS NULL THEN
    RAISE EXCEPTION 'AUTH_EMAIL_UNCONFIRMED: Confirm email for % in Supabase Authentication before provisioning faculty profile.', v_faculty_email
      USING ERRCODE = '42501';
  END IF;

  -- Serialize simultaneous provisioning attempts deterministically; DB unique constraints
  -- (student_profiles_auth_user_id_key + idx_student_profiles_email_normalized_unique)
  -- also guard against concurrent external inserts.
  PERFORM pg_advisory_xact_lock(hashtext('lms_faculty_provision_email::' || v_faculty_email));
  PERFORM pg_advisory_xact_lock(hashtext('lms_faculty_provision_uid::' || v_auth_user_id::text));

  -- 3. Explicit identity-collision detection across auth_user_id OR normalized email
  --    Count all matching rows first; never use LIMIT 1 to pick an arbitrary row.
  SELECT COUNT(*)
  INTO v_match_count
  FROM public.student_profiles AS sp
  WHERE sp.auth_user_id = v_auth_user_id
     OR lower(trim(sp.email)) = v_faculty_email;

  IF v_match_count > 1 THEN
    RAISE EXCEPTION 'IDENTITY_COLLISION: Multiple student_profiles rows (% rows) match auth_user_id (%) or normalized email (%). Provisioning aborted safely.',
      v_match_count, v_auth_user_id, v_faculty_email
      USING ERRCODE = '42501';
  END IF;

  IF v_match_count = 1 THEN
    SELECT sp.id, sp.auth_user_id, sp.role, lower(trim(sp.email))
    INTO STRICT v_existing_id, v_existing_auth, v_existing_role, v_existing_email
    FROM public.student_profiles AS sp
    WHERE sp.auth_user_id = v_auth_user_id
       OR lower(trim(sp.email)) = v_faculty_email;

    -- Require exact alignment on BOTH auth_user_id and normalized email
    IF v_existing_auth IS DISTINCT FROM v_auth_user_id OR v_existing_email IS DISTINCT FROM v_faculty_email THEN
      RAISE EXCEPTION 'IDENTITY_MISMATCH: Existing profile (%) does not align on both auth_user_id (%) and normalized email (%).',
        v_existing_id, v_auth_user_id, v_faculty_email
        USING ERRCODE = '42501';
    END IF;

    IF v_existing_role = 'student' THEN
      RAISE EXCEPTION 'PRIVILEGE_ESCALATION_BLOCKED: Existing student profile (%) for % cannot be converted to faculty.',
        v_existing_id, v_faculty_email
        USING ERRCODE = '42501';
    END IF;

    IF v_existing_role = 'admin' THEN
      -- Preserve admin role, account_status, and verification state; refresh contact metadata only.
      UPDATE public.student_profiles
      SET full_name = v_faculty_name,
          mobile_number = v_faculty_mobile,
          updated_at = now()
      WHERE id = v_existing_id
        AND role = 'admin';
      RAISE NOTICE 'Preserved existing admin profile (%) for % without role or status changes.', v_existing_id, v_faculty_email;
      RETURN;
    END IF;

    IF v_existing_role = 'faculty' THEN
      -- Idempotent metadata refresh; preserve id, auth_user_id, role, account_status,
      -- and verification state.
      UPDATE public.student_profiles
      SET full_name = v_faculty_name,
          mobile_number = v_faculty_mobile,
          updated_at = now()
      WHERE id = v_existing_id
        AND role = 'faculty';
      RAISE NOTICE 'Updated existing faculty profile (%) for % without changing account status.', v_existing_id, v_faculty_email;
      RETURN;
    END IF;

    RAISE EXCEPTION 'UNSUPPORTED_ROLE: Unexpected existing role % on profile %.', v_existing_role, v_existing_id
      USING ERRCODE = '42501';
  END IF;

  -- 4. v_match_count = 0: Insert new faculty profile (ZERO course_enrollments rows created)
  INSERT INTO public.student_profiles (
    auth_user_id,
    role,
    university_roll_number,
    full_name,
    email,
    mobile_number,
    account_status,
    email_verified,
    mobile_verified
  ) VALUES (
    v_auth_user_id,
    'faculty',
    NULL,
    v_faculty_name,
    v_faculty_email,
    v_faculty_mobile,
    'active',
    true,
    false
  );

  RAISE NOTICE 'Provisioned new faculty profile for % (auth_user_id=%).', v_faculty_email, v_auth_user_id;
END $$;
