-- ==============================================================================
-- Hemant Kumar Kushwaha Knowledge Platform (hemantkrkushwaha.com)
-- Additive Migration: Global Paid Learning & Certification Platform (Phase 1)
--
-- REVIEW ARTIFACT ONLY — DO NOT EXECUTE WITHOUT EXPLICIT AUTHORIZATION.
--
-- ARCHITECTURAL & SECURITY SUMMARY:
--   1. Adds 11 isolated public.platform_* tables (including per-order grant ledger
--      public.platform_entitlement_grants) and safe view platform_product_resources_safe.
--   2. Zero modifications to academic LMS tables, website tables, student_profiles,
--      approved_student_roster, Google OAuth, visitor counter, or content-files policies.
--   3. Deliberate Phase 1 currency scope: INR (Razorpay test, min 100 paise) and
--      USD (Stripe test, min 50 cents) only. Phase 1 enforces environment = 'test'.
--   4. SECURITY DEFINER functions use SET search_path = pg_catalog, pg_temp with
--      schema-qualified objects (unprefixed SQL keywords NULLIF/COALESCE/CASE/GREATEST).
--   5. Prefers dedicated NOLOGIN minimal-privilege role platform_rpc_owner when
--      permitted by the managed Supabase environment; falls back cleanly to postgres
--      ownership with documented compensating controls if restricted.
--   6. Primary RPC boundary is RBAC (REVOKE ALL FROM PUBLIC, anon, authenticated;
--      GRANT EXECUTE TO service_role). _platform_assert_service_caller() adds
--      fail-closed defense-in-depth rejecting malformed or contradictory JWT claims.
--   7. Financial records, grants, attempts, and certificates use ON DELETE RESTRICT.
--   8. Raw-body HMAC verification happens strictly in the backend BEFORE invoking
--      RPCs; p_signature_verified is a defense-in-depth precondition guard only.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Public Learner Profiles (strictly separate from public.student_profiles)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.platform_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE RESTRICT,
  full_name text NOT NULL CHECK (pg_catalog.length(pg_catalog.btrim(full_name)) >= 2 AND pg_catalog.length(pg_catalog.btrim(full_name)) <= 120),
  email text NOT NULL,
  country_code text NOT NULL DEFAULT 'IN' CHECK (country_code ~ '^[A-Z]{2}$'),
  preferred_currency text NOT NULL DEFAULT 'INR' CHECK (preferred_currency IN ('INR', 'USD')),
  account_status text NOT NULL DEFAULT 'pending_verification'
    CHECK (account_status IN ('active', 'suspended', 'pending_verification')),
  email_verified boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_platform_profiles_email_normalized_unique
  ON public.platform_profiles (pg_catalog.lower(pg_catalog.btrim(email)));

-- ------------------------------------------------------------------------------
-- 2. Learning Products Catalog (INR + USD only in Phase 1)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.platform_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' AND pg_catalog.length(slug) <= 100),
  product_type text NOT NULL CHECK (product_type IN ('test', 'skill_assessment', 'certification_exam', 'learning_bundle')),
  title text NOT NULL CHECK (pg_catalog.length(pg_catalog.btrim(title)) >= 3 AND pg_catalog.length(pg_catalog.btrim(title)) <= 160),
  subtitle text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  syllabus_summary pg_catalog.jsonb NOT NULL DEFAULT '[]'::pg_catalog.jsonb CHECK (pg_catalog.jsonb_typeof(syllabus_summary) = 'array'),
  thumbnail_url text,
  is_free boolean NOT NULL DEFAULT false,
  price_inr_minor int NOT NULL DEFAULT 0 CHECK (price_inr_minor = 0 OR price_inr_minor >= 100),
  price_usd_minor int NOT NULL DEFAULT 0 CHECK (price_usd_minor = 0 OR price_usd_minor >= 50),
  access_duration_days int CHECK (access_duration_days IS NULL OR access_duration_days > 0),
  grants_certificate boolean NOT NULL DEFAULT false,
  passing_percentage numeric(5,2) NOT NULL DEFAULT 70 CHECK (passing_percentage >= 0 AND passing_percentage <= 100),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CHECK (
    (is_free = true AND price_inr_minor = 0 AND price_usd_minor = 0)
    OR (is_free = false AND (price_inr_minor >= 100 OR price_usd_minor >= 50))
  )
);

CREATE INDEX IF NOT EXISTS idx_platform_products_status_type
  ON public.platform_products (status, product_type);

-- ------------------------------------------------------------------------------
-- 3. Protected Product Resources (storage_object_path never granted to clients)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.platform_product_resources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.platform_products(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (pg_catalog.length(pg_catalog.btrim(title)) >= 2 AND pg_catalog.length(pg_catalog.btrim(title)) <= 160),
  resource_type text NOT NULL CHECK (resource_type IN ('pdf', 'slides', 'workbook', 'cheatsheet', 'reference')),
  storage_object_path text NOT NULL CHECK (storage_object_path LIKE 'paid-platform/%' AND storage_object_path NOT LIKE '%..%'),
  mime_type text NOT NULL DEFAULT 'application/pdf',
  sort_order int NOT NULL DEFAULT 1 CHECK (sort_order > 0),
  is_preview boolean NOT NULL DEFAULT false,
  is_published boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX IF NOT EXISTS idx_platform_product_resources_product
  ON public.platform_product_resources (product_id, sort_order);

-- ------------------------------------------------------------------------------
-- 4. Platform Assessments (metadata safe for entitled learners)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.platform_assessments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.platform_products(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (pg_catalog.length(pg_catalog.btrim(title)) >= 3 AND pg_catalog.length(pg_catalog.btrim(title)) <= 160),
  instructions text NOT NULL DEFAULT '',
  duration_minutes int NOT NULL DEFAULT 30 CHECK (duration_minutes > 0 AND duration_minutes <= 240),
  passing_percentage numeric(5,2) NOT NULL DEFAULT 70 CHECK (passing_percentage >= 0 AND passing_percentage <= 100),
  max_attempts int NOT NULL DEFAULT 3 CHECK (max_attempts > 0 AND max_attempts <= 20),
  result_visibility text NOT NULL DEFAULT 'immediate_with_explanations'
    CHECK (result_visibility IN ('score_only', 'immediate_with_explanations')),
  is_certification_exam boolean NOT NULL DEFAULT false,
  is_published boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX IF NOT EXISTS idx_platform_assessments_product
  ON public.platform_assessments (product_id, is_published);

-- ------------------------------------------------------------------------------
-- 5. Platform Assessment Questions (ANSWER KEYS: faculty/service_role ONLY)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.platform_assessment_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_id uuid NOT NULL REFERENCES public.platform_assessments(id) ON DELETE CASCADE,
  question_order int NOT NULL CHECK (question_order > 0),
  question_type text NOT NULL DEFAULT 'mcq' CHECK (question_type IN ('mcq', 'scenario', 'code', 'numerical')),
  prompt text NOT NULL CHECK (pg_catalog.length(pg_catalog.btrim(prompt)) > 0),
  options pg_catalog.jsonb NOT NULL,
  correct_option_index int NOT NULL,
  marks numeric(6,2) NOT NULL DEFAULT 1 CHECK (marks > 0),
  explanation text NOT NULL DEFAULT '',
  topic_tag text NOT NULL DEFAULT 'General',
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE (assessment_id, question_order),
  CHECK (
    pg_catalog.jsonb_typeof(options) = 'array'
    AND pg_catalog.jsonb_array_length(options) >= 2
    AND correct_option_index >= 0
    AND correct_option_index < pg_catalog.jsonb_array_length(options)
  )
);

-- ------------------------------------------------------------------------------
-- 6. Commerce Orders (strict state machine, gateway/currency checks, RESTRICT)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.platform_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number text NOT NULL UNIQUE,
  auth_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  product_id uuid NOT NULL REFERENCES public.platform_products(id) ON DELETE RESTRICT,
  environment text NOT NULL DEFAULT 'test' CHECK (environment IN ('test', 'live')),
  gateway text NOT NULL CHECK (gateway IN ('free', 'razorpay', 'stripe')),
  currency text NOT NULL CHECK (currency IN ('INR', 'USD')),
  amount_minor int NOT NULL CHECK (amount_minor >= 0),
  tax_amount_minor int NOT NULL DEFAULT 0 CHECK (tax_amount_minor >= 0),
  total_amount_minor int NOT NULL CHECK (total_amount_minor = amount_minor + tax_amount_minor),
  refunded_amount_minor int NOT NULL DEFAULT 0
    CHECK (refunded_amount_minor >= 0 AND refunded_amount_minor <= total_amount_minor),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'paid', 'partially_refunded', 'failed', 'cancelled', 'refunded')),
  requires_faculty_review boolean NOT NULL DEFAULT false,
  review_note text CHECK (review_note IS NULL OR pg_catalog.length(review_note) <= 2000),
  idempotency_key text NOT NULL CHECK (idempotency_key ~ '^[A-Za-z0-9._:-]{8,128}$'),
  gateway_order_id text,
  gateway_session_id text,
  gateway_payment_id text,
  buyer_name_snapshot text NOT NULL,
  buyer_email_snapshot text NOT NULL,
  buyer_country_snapshot text NOT NULL CHECK (buyer_country_snapshot ~ '^[A-Z]{2}$'),
  product_title_snapshot text NOT NULL,
  access_duration_days_snapshot int CHECK (access_duration_days_snapshot IS NULL OR access_duration_days_snapshot > 0),
  paid_at timestamptz,
  refunded_at timestamptz,
  refund_reason text,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE (auth_user_id, idempotency_key),
  CHECK (
    (gateway = 'free' AND amount_minor = 0 AND tax_amount_minor = 0 AND total_amount_minor = 0)
    OR (gateway = 'razorpay' AND currency = 'INR' AND total_amount_minor >= 100)
    OR (gateway = 'stripe' AND currency = 'USD' AND total_amount_minor >= 50)
  ),
  CHECK (status <> 'pending' OR (paid_at IS NULL AND refunded_at IS NULL AND refunded_amount_minor = 0)),
  CHECK (status <> 'failed' OR (paid_at IS NULL AND refunded_at IS NULL AND refunded_amount_minor = 0)),
  CHECK (status <> 'cancelled' OR (paid_at IS NULL AND refunded_at IS NULL AND refunded_amount_minor = 0)),
  CHECK (status <> 'paid' OR (paid_at IS NOT NULL AND refunded_at IS NULL AND refunded_amount_minor = 0)),
  CHECK (status <> 'partially_refunded' OR (paid_at IS NOT NULL AND refunded_at IS NULL AND refunded_amount_minor > 0 AND refunded_amount_minor < total_amount_minor)),
  CHECK (status <> 'refunded' OR (paid_at IS NOT NULL AND refunded_at IS NOT NULL AND refunded_amount_minor = total_amount_minor))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_platform_orders_gateway_order_unique
  ON public.platform_orders (gateway, environment, gateway_order_id)
  WHERE gateway_order_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_platform_orders_gateway_session_unique
  ON public.platform_orders (gateway, environment, gateway_session_id)
  WHERE gateway_session_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_platform_orders_gateway_payment_unique
  ON public.platform_orders (gateway, environment, gateway_payment_id)
  WHERE gateway_payment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_platform_orders_user_product_status
  ON public.platform_orders (auth_user_id, product_id, status, paid_at DESC);

CREATE INDEX IF NOT EXISTS idx_platform_orders_review_queue
  ON public.platform_orders (requires_faculty_review, updated_at DESC)
  WHERE requires_faculty_review = true;

-- ------------------------------------------------------------------------------
-- 7. Sanitized Payment Events Log (allowlisted flat scalars, <= 4 KB cap)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.platform_payment_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  environment text NOT NULL DEFAULT 'test' CHECK (environment IN ('test', 'live')),
  gateway text NOT NULL CHECK (gateway IN ('razorpay', 'stripe')),
  webhook_event_id text NOT NULL CHECK (pg_catalog.length(pg_catalog.btrim(webhook_event_id)) > 0 AND pg_catalog.length(webhook_event_id) <= 160),
  event_type text NOT NULL CHECK (pg_catalog.length(pg_catalog.btrim(event_type)) > 0 AND pg_catalog.length(event_type) <= 100),
  order_id uuid REFERENCES public.platform_orders(id) ON DELETE RESTRICT,
  gateway_order_id text,
  gateway_payment_id text,
  gateway_refund_id text,
  signature_verified boolean NOT NULL DEFAULT false,
  processing_status text NOT NULL DEFAULT 'received'
    CHECK (processing_status IN ('received', 'processed', 'ignored', 'failed')),
  processing_error text,
  payload pg_catalog.jsonb NOT NULL DEFAULT '{}'::pg_catalog.jsonb,
  received_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  processed_at timestamptz,
  UNIQUE (gateway, environment, webhook_event_id),
  CONSTRAINT platform_payment_events_payload_check CHECK (
    pg_catalog.jsonb_typeof(payload) = 'object'
    AND pg_catalog.pg_column_size(payload) <= 4096
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_platform_payment_events_gateway_refund_unique
  ON public.platform_payment_events (gateway, environment, gateway_refund_id)
  WHERE gateway_refund_id IS NOT NULL
    AND processing_status IN ('received', 'processed');

CREATE INDEX IF NOT EXISTS idx_platform_payment_events_refund_lookup
  ON public.platform_payment_events (gateway, environment, gateway_refund_id)
  WHERE gateway_refund_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_platform_payment_events_order
  ON public.platform_payment_events (order_id, received_at DESC);

-- ------------------------------------------------------------------------------
-- 8. Entitlements (materialized current state per user+product)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.platform_entitlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  product_id uuid NOT NULL REFERENCES public.platform_products(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'revoked')),
  source_order_id uuid NOT NULL REFERENCES public.platform_orders(id) ON DELETE RESTRICT,
  last_order_id uuid NOT NULL REFERENCES public.platform_orders(id) ON DELETE RESTRICT,
  renewal_count int NOT NULL DEFAULT 0 CHECK (renewal_count >= 0),
  granted_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  expires_at timestamptz,
  revoked_at timestamptz,
  revoke_reason text,
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE (auth_user_id, product_id),
  CHECK (status <> 'revoked' OR revoked_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_platform_entitlements_active_lookup
  ON public.platform_entitlements (auth_user_id, product_id, status, expires_at);

-- ------------------------------------------------------------------------------
-- 9. Per-Order Entitlement Grant Ledger (preserves older still-valid paid terms)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.platform_entitlement_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entitlement_id uuid NOT NULL REFERENCES public.platform_entitlements(id) ON DELETE RESTRICT,
  auth_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  product_id uuid NOT NULL REFERENCES public.platform_products(id) ON DELETE RESTRICT,
  order_id uuid NOT NULL UNIQUE REFERENCES public.platform_orders(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  revoked_at timestamptz,
  revoke_reason text,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CHECK (ends_at IS NULL OR ends_at > starts_at),
  CHECK (status <> 'revoked' OR revoked_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_platform_entitlement_grants_lookup
  ON public.platform_entitlement_grants (auth_user_id, product_id, status, ends_at);

-- ------------------------------------------------------------------------------
-- 10. Assessment Attempts (server-timed, server-graded, RESTRICT)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.platform_assessment_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  product_id uuid NOT NULL REFERENCES public.platform_products(id) ON DELETE RESTRICT,
  assessment_id uuid NOT NULL REFERENCES public.platform_assessments(id) ON DELETE RESTRICT,
  attempt_number int NOT NULL CHECK (attempt_number > 0),
  status text NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'submitted', 'expired')),
  idempotency_key text CHECK (idempotency_key IS NULL OR idempotency_key ~ '^[A-Za-z0-9._:-]{8,128}$'),
  started_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  expires_at timestamptz NOT NULL,
  submitted_at timestamptz,
  answers pg_catalog.jsonb NOT NULL DEFAULT '{}'::pg_catalog.jsonb,
  feedback pg_catalog.jsonb NOT NULL DEFAULT '[]'::pg_catalog.jsonb,
  score numeric(6,2) CHECK (score IS NULL OR score >= 0),
  max_marks numeric(6,2) CHECK (max_marks IS NULL OR max_marks > 0),
  percentage numeric(5,2) CHECK (percentage IS NULL OR (percentage >= 0 AND percentage <= 100)),
  passed boolean,
  weak_topics text[] NOT NULL DEFAULT ARRAY[]::text[],
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE (auth_user_id, assessment_id, attempt_number),
  CHECK (expires_at > started_at),
  CHECK (status <> 'submitted' OR (submitted_at IS NOT NULL AND score IS NOT NULL AND max_marks IS NOT NULL AND passed IS NOT NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_platform_attempts_one_in_progress
  ON public.platform_assessment_attempts (auth_user_id, assessment_id)
  WHERE status = 'in_progress';

CREATE UNIQUE INDEX IF NOT EXISTS idx_platform_attempts_idempotency
  ON public.platform_assessment_attempts (auth_user_id, assessment_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- ------------------------------------------------------------------------------
-- 11. Certificates (1 canonical row per user+product; valid -> revoked only)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.platform_certificates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  certificate_code text NOT NULL UNIQUE CHECK (certificate_code ~ '^HKK-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$'),
  auth_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  product_id uuid NOT NULL REFERENCES public.platform_products(id) ON DELETE RESTRICT,
  assessment_id uuid NOT NULL REFERENCES public.platform_assessments(id) ON DELETE RESTRICT,
  attempt_id uuid NOT NULL UNIQUE REFERENCES public.platform_assessment_attempts(id) ON DELETE RESTRICT,
  learner_name_snapshot text NOT NULL,
  learner_email_snapshot text NOT NULL,
  product_title_snapshot text NOT NULL,
  score_percentage numeric(5,2) NOT NULL CHECK (score_percentage >= 0 AND score_percentage <= 100),
  status text NOT NULL DEFAULT 'valid' CHECK (status IN ('valid', 'revoked')),
  issued_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  revoked_at timestamptz,
  revoke_reason text,
  UNIQUE (auth_user_id, product_id),
  CHECK (status <> 'revoked' OR (revoked_at IS NOT NULL AND pg_catalog.length(pg_catalog.btrim(COALESCE(revoke_reason, ''))) > 0))
);

CREATE INDEX IF NOT EXISTS idx_platform_certificates_code
  ON public.platform_certificates (certificate_code);

-- ==============================================================================
-- TRIGGERS (SET search_path = pg_catalog, pg_temp; valid SQL keywords)
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.platform_protect_profile_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_claims_raw text := NULLIF(pg_catalog.btrim(pg_catalog.current_setting('request.jwt.claims', true)), '');
  v_claim_role text := NULLIF(pg_catalog.btrim(pg_catalog.current_setting('request.jwt.claim.role', true)), '');
  v_claims_json pg_catalog.jsonb;
  v_jwt_role text := NULL;
  v_is_service_or_admin boolean := false;
BEGIN
  IF v_claims_raw IS NOT NULL THEN
    BEGIN
      v_claims_json := v_claims_raw::pg_catalog.jsonb;
      IF pg_catalog.jsonb_typeof(v_claims_json) = 'object' THEN
        v_jwt_role := NULLIF(pg_catalog.btrim(v_claims_json ->> 'role'), '');
      END IF;
    EXCEPTION WHEN OTHERS THEN
      v_jwt_role := NULL;
    END;
  END IF;

  -- Fail closed on malformed/contradictory claims
  IF v_claims_raw IS NOT NULL AND v_jwt_role = 'service_role'
     AND (v_claim_role IS NULL OR v_claim_role = 'service_role') THEN
    v_is_service_or_admin := true;
  ELSIF v_claims_raw IS NULL AND v_claim_role IS NULL
     AND (current_user IN ('postgres', 'supabase_admin', 'platform_rpc_owner')) THEN
    v_is_service_or_admin := true;
  END IF;

  IF NOT v_is_service_or_admin AND NOT public.lms_is_faculty() THEN
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.auth_user_id IS DISTINCT FROM OLD.auth_user_id
       OR NEW.email IS DISTINCT FROM OLD.email
       OR NEW.account_status IS DISTINCT FROM OLD.account_status
       OR NEW.email_verified IS DISTINCT FROM OLD.email_verified
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Learners cannot modify id, auth_user_id, email, account_status, email_verified, or created_at.'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_platform_profiles_protect_fields ON public.platform_profiles;
CREATE TRIGGER trg_platform_profiles_protect_fields
  BEFORE UPDATE ON public.platform_profiles
  FOR EACH ROW EXECUTE FUNCTION public.platform_protect_profile_fields();

CREATE OR REPLACE FUNCTION public.platform_enforce_order_state_machine()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.order_number IS DISTINCT FROM OLD.order_number
     OR NEW.auth_user_id IS DISTINCT FROM OLD.auth_user_id
     OR NEW.product_id IS DISTINCT FROM OLD.product_id
     OR NEW.environment IS DISTINCT FROM OLD.environment
     OR NEW.gateway IS DISTINCT FROM OLD.gateway
     OR NEW.currency IS DISTINCT FROM OLD.currency
     OR NEW.amount_minor IS DISTINCT FROM OLD.amount_minor
     OR NEW.tax_amount_minor IS DISTINCT FROM OLD.tax_amount_minor
     OR NEW.total_amount_minor IS DISTINCT FROM OLD.total_amount_minor
     OR NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key
     OR NEW.buyer_name_snapshot IS DISTINCT FROM OLD.buyer_name_snapshot
     OR NEW.buyer_email_snapshot IS DISTINCT FROM OLD.buyer_email_snapshot
     OR NEW.buyer_country_snapshot IS DISTINCT FROM OLD.buyer_country_snapshot
     OR NEW.product_title_snapshot IS DISTINCT FROM OLD.product_title_snapshot
     OR NEW.access_duration_days_snapshot IS DISTINCT FROM OLD.access_duration_days_snapshot
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Order commercial fields and snapshots are immutable.' USING ERRCODE = '42501';
  END IF;

  IF OLD.gateway_payment_id IS NOT NULL AND NEW.gateway_payment_id IS DISTINCT FROM OLD.gateway_payment_id THEN
    RAISE EXCEPTION 'gateway_payment_id is immutable once recorded.' USING ERRCODE = '42501';
  END IF;
  IF OLD.paid_at IS NOT NULL AND NEW.paid_at IS DISTINCT FROM OLD.paid_at THEN
    RAISE EXCEPTION 'paid_at is immutable once recorded.' USING ERRCODE = '42501';
  END IF;
  IF OLD.refunded_at IS NOT NULL AND NEW.refunded_at IS DISTINCT FROM OLD.refunded_at THEN
    RAISE EXCEPTION 'refunded_at is immutable once recorded.' USING ERRCODE = '42501';
  END IF;
  IF NEW.refunded_amount_minor < OLD.refunded_amount_minor THEN
    RAISE EXCEPTION 'refunded_amount_minor cannot decrease.' USING ERRCODE = '42501';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF OLD.status = 'pending' AND NEW.status IN ('paid', 'failed', 'cancelled') THEN
      NULL;
    ELSIF OLD.status = 'paid' AND NEW.status IN ('partially_refunded', 'refunded') THEN
      NULL;
    ELSIF OLD.status = 'partially_refunded' AND NEW.status = 'refunded' THEN
      NULL;
    ELSE
      RAISE EXCEPTION 'INVALID_ORDER_TRANSITION: Cannot transition order % from % to %.',
        OLD.order_number, OLD.status, NEW.status
        USING ERRCODE = '42501';
    END IF;
  END IF;

  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_platform_orders_state_machine ON public.platform_orders;
CREATE TRIGGER trg_platform_orders_state_machine
  BEFORE UPDATE ON public.platform_orders
  FOR EACH ROW EXECUTE FUNCTION public.platform_enforce_order_state_machine();

CREATE OR REPLACE FUNCTION public.platform_protect_payment_event_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.environment IS DISTINCT FROM OLD.environment
     OR NEW.gateway IS DISTINCT FROM OLD.gateway
     OR NEW.webhook_event_id IS DISTINCT FROM OLD.webhook_event_id
     OR NEW.event_type IS DISTINCT FROM OLD.event_type
     OR NEW.gateway_order_id IS DISTINCT FROM OLD.gateway_order_id
     OR NEW.gateway_payment_id IS DISTINCT FROM OLD.gateway_payment_id
     OR NEW.gateway_refund_id IS DISTINCT FROM OLD.gateway_refund_id
     OR NEW.signature_verified IS DISTINCT FROM OLD.signature_verified
     OR NEW.payload IS DISTINCT FROM OLD.payload
     OR NEW.received_at IS DISTINCT FROM OLD.received_at THEN
    RAISE EXCEPTION 'Payment event core audit fields are immutable.' USING ERRCODE = '42501';
  END IF;
  IF OLD.order_id IS NOT NULL AND NEW.order_id IS DISTINCT FROM OLD.order_id THEN
    RAISE EXCEPTION 'Linked order_id on payment event cannot be reassigned.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_platform_payment_events_protect_fields ON public.platform_payment_events;
CREATE TRIGGER trg_platform_payment_events_protect_fields
  BEFORE UPDATE ON public.platform_payment_events
  FOR EACH ROW EXECUTE FUNCTION public.platform_protect_payment_event_fields();

CREATE OR REPLACE FUNCTION public.platform_prevent_financial_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Financial record (%) in % is append-only and cannot be deleted.', OLD.id, TG_TABLE_NAME
    USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS trg_platform_orders_no_delete ON public.platform_orders;
CREATE TRIGGER trg_platform_orders_no_delete
  BEFORE DELETE ON public.platform_orders
  FOR EACH ROW EXECUTE FUNCTION public.platform_prevent_financial_delete();

DROP TRIGGER IF EXISTS trg_platform_payment_events_no_delete ON public.platform_payment_events;
CREATE TRIGGER trg_platform_payment_events_no_delete
  BEFORE DELETE ON public.platform_payment_events
  FOR EACH ROW EXECUTE FUNCTION public.platform_prevent_financial_delete();

DROP TRIGGER IF EXISTS trg_platform_entitlement_grants_no_delete ON public.platform_entitlement_grants;
CREATE TRIGGER trg_platform_entitlement_grants_no_delete
  BEFORE DELETE ON public.platform_entitlement_grants
  FOR EACH ROW EXECUTE FUNCTION public.platform_prevent_financial_delete();

CREATE OR REPLACE FUNCTION public.platform_protect_certificate_immutability()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Certificates are immutable archival records and cannot be deleted.' USING ERRCODE = '42501';
  END IF;
  IF OLD.status = 'revoked' THEN
    RAISE EXCEPTION 'Revoked certificates are permanently immutable.' USING ERRCODE = '42501';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.certificate_code IS DISTINCT FROM OLD.certificate_code
     OR NEW.auth_user_id IS DISTINCT FROM OLD.auth_user_id
     OR NEW.product_id IS DISTINCT FROM OLD.product_id
     OR NEW.assessment_id IS DISTINCT FROM OLD.assessment_id
     OR NEW.attempt_id IS DISTINCT FROM OLD.attempt_id
     OR NEW.learner_name_snapshot IS DISTINCT FROM OLD.learner_name_snapshot
     OR NEW.learner_email_snapshot IS DISTINCT FROM OLD.learner_email_snapshot
     OR NEW.product_title_snapshot IS DISTINCT FROM OLD.product_title_snapshot
     OR NEW.score_percentage IS DISTINCT FROM OLD.score_percentage
     OR NEW.issued_at IS DISTINCT FROM OLD.issued_at
     OR NEW.status IS DISTINCT FROM 'revoked'
     OR NEW.revoked_at IS NULL
     OR pg_catalog.length(pg_catalog.btrim(COALESCE(NEW.revoke_reason, ''))) = 0 THEN
    RAISE EXCEPTION 'Certificates may only transition from valid to revoked with revoked_at and revoke_reason.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_platform_certificates_immutable ON public.platform_certificates;
CREATE TRIGGER trg_platform_certificates_immutable
  BEFORE UPDATE OR DELETE ON public.platform_certificates
  FOR EACH ROW EXECUTE FUNCTION public.platform_protect_certificate_immutability();

-- ==============================================================================
-- INTERNAL SECURITY HELPERS (pg_catalog, pg_temp; zero shadowed keywords)
-- ==============================================================================

CREATE OR REPLACE FUNCTION public._platform_assert_service_caller()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_claims_raw text := NULLIF(pg_catalog.btrim(pg_catalog.current_setting('request.jwt.claims', true)), '');
  v_claim_role text := NULLIF(pg_catalog.btrim(pg_catalog.current_setting('request.jwt.claim.role', true)), '');
  v_claims_json pg_catalog.jsonb;
  v_parsed_role text;
BEGIN
  IF v_claims_raw IS NOT NULL OR v_claim_role IS NOT NULL THEN
    IF v_claims_raw IS NULL THEN
      RAISE EXCEPTION 'UNAUTHORIZED_CALLER: Standalone role claim without request.jwt.claims rejected.'
        USING ERRCODE = '42501';
    END IF;

    BEGIN
      v_claims_json := v_claims_raw::pg_catalog.jsonb;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'UNAUTHORIZED_CALLER: Malformed request.jwt.claims.' USING ERRCODE = '42501';
    END;

    IF pg_catalog.jsonb_typeof(v_claims_json) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION 'UNAUTHORIZED_CALLER: request.jwt.claims must be a JSON object.' USING ERRCODE = '42501';
    END IF;

    v_parsed_role := NULLIF(pg_catalog.btrim(v_claims_json ->> 'role'), '');
    IF v_parsed_role IS DISTINCT FROM 'service_role' THEN
      RAISE EXCEPTION 'UNAUTHORIZED_CALLER: service_role JWT required.' USING ERRCODE = '42501';
    END IF;

    IF v_claim_role IS NOT NULL AND v_claim_role IS DISTINCT FROM 'service_role' THEN
      RAISE EXCEPTION 'UNAUTHORIZED_CALLER: Contradictory JWT role claims.' USING ERRCODE = '42501';
    END IF;

    IF session_user NOT IN ('authenticator', 'postgres', 'supabase_admin', 'service_role') THEN
      RAISE EXCEPTION 'UNAUTHORIZED_CALLER: Untrusted session_user for API claim.' USING ERRCODE = '42501';
    END IF;
    RETURN;
  END IF;

  IF session_user NOT IN ('postgres', 'supabase_admin') THEN
    RAISE EXCEPTION 'UNAUTHORIZED_CALLER: Privileged direct session required.' USING ERRCODE = '42501';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public._platform_assert_service_caller() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._platform_sanitize_event_payload(
  p_gateway text,
  p_payload pg_catalog.jsonb
)
RETURNS pg_catalog.jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT COALESCE(
    (
      SELECT pg_catalog.jsonb_object_agg(
        kv.key,
        CASE
          WHEN pg_catalog.jsonb_typeof(kv.value) = 'string'
            THEN pg_catalog.to_jsonb(pg_catalog.left(kv.value #>> '{}', 160))
          ELSE kv.value
        END
      )
      FROM pg_catalog.jsonb_each(
        CASE
          WHEN p_payload IS NOT NULL AND pg_catalog.jsonb_typeof(p_payload) = 'object'
            THEN p_payload
          ELSE '{}'::pg_catalog.jsonb
        END
      ) AS kv(key, value)
      WHERE pg_catalog.jsonb_typeof(kv.value) IN ('string', 'number', 'boolean', 'null')
        AND (
          (p_gateway = 'razorpay' AND kv.key = ANY(ARRAY[
            'event', 'accountId', 'createdAt', 'gatewayOrderId',
            'gatewayPaymentId', 'gatewayRefundId', 'amountMinor',
            'currency', 'status', 'methodType'
          ]))
          OR (p_gateway = 'stripe' AND kv.key = ANY(ARRAY[
            'eventId', 'eventType', 'createdAt', 'livemode', 'objectId',
            'gatewayOrderId', 'gatewayPaymentId', 'gatewayRefundId',
            'amountMinor', 'amountRefundedMinor', 'currency',
            'paymentStatus', 'refundStatus', 'internalOrderId'
          ]))
        )
    ),
    '{}'::pg_catalog.jsonb
  );
$$;
REVOKE ALL ON FUNCTION public._platform_sanitize_event_payload(text, pg_catalog.jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._platform_recompute_entitlement_from_grants(
  p_entitlement_id uuid,
  p_now timestamptz,
  p_revoke_reason text DEFAULT NULL
)
RETURNS public.platform_entitlements
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_lifetime_grant record;
  v_latest_term_grant record;
  v_updated public.platform_entitlements;
BEGIN
  -- 1. Any remaining active lifetime grant keeps lifetime active access
  SELECT order_id INTO v_lifetime_grant
  FROM public.platform_entitlement_grants
  WHERE entitlement_id = p_entitlement_id
    AND status = 'active'
    AND ends_at IS NULL
  ORDER BY created_at DESC, id DESC
  LIMIT 1;

  IF FOUND THEN
    UPDATE public.platform_entitlements
    SET status = 'active',
        expires_at = NULL,
        last_order_id = v_lifetime_grant.order_id,
        revoked_at = NULL,
        revoke_reason = NULL,
        updated_at = p_now
    WHERE id = p_entitlement_id
    RETURNING * INTO v_updated;
    RETURN v_updated;
  END IF;

  -- 2. Otherwise inspect the furthest-reaching remaining active time-limited grant
  SELECT order_id, ends_at INTO v_latest_term_grant
  FROM public.platform_entitlement_grants
  WHERE entitlement_id = p_entitlement_id
    AND status = 'active'
    AND ends_at IS NOT NULL
  ORDER BY ends_at DESC, created_at DESC, id DESC
  LIMIT 1;

  IF FOUND THEN
    UPDATE public.platform_entitlements
    SET status = CASE WHEN v_latest_term_grant.ends_at > p_now THEN 'active' ELSE 'expired' END,
        expires_at = v_latest_term_grant.ends_at,
        last_order_id = v_latest_term_grant.order_id,
        revoked_at = NULL,
        revoke_reason = NULL,
        updated_at = p_now
    WHERE id = p_entitlement_id
    RETURNING * INTO v_updated;
    RETURN v_updated;
  END IF;

  -- 3. Zero active grants remain -> entitlement is revoked
  UPDATE public.platform_entitlements
  SET status = 'revoked',
      revoked_at = COALESCE(revoked_at, p_now),
      revoke_reason = COALESCE(NULLIF(pg_catalog.btrim(COALESCE(p_revoke_reason, '')), ''), revoke_reason, 'all_grants_revoked'),
      updated_at = p_now
  WHERE id = p_entitlement_id
  RETURNING * INTO v_updated;
  RETURN v_updated;
END;
$$;
REVOKE ALL ON FUNCTION public._platform_recompute_entitlement_from_grants(uuid, timestamptz, text) FROM PUBLIC, anon, authenticated;

-- RLS Helper: Active, email-verified entitlement check
CREATE OR REPLACE FUNCTION public.platform_has_active_entitlement(p_product_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.platform_entitlements pe
    JOIN public.platform_profiles pp ON pp.auth_user_id = pe.auth_user_id
    WHERE pe.auth_user_id = auth.uid()
      AND pe.product_id = p_product_id
      AND pe.status = 'active'
      AND (pe.expires_at IS NULL OR pe.expires_at > pg_catalog.now())
      AND pp.account_status = 'active'
      AND pp.email_verified = true
  );
$$;
REVOKE ALL ON FUNCTION public.platform_has_active_entitlement(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_has_active_entitlement(uuid) TO authenticated, service_role;

-- Safe public view omitting storage_object_path
CREATE OR REPLACE VIEW public.platform_product_resources_safe
WITH (security_invoker = true) AS
SELECT id, product_id, title, resource_type, mime_type, sort_order, is_preview, is_published, created_at
FROM public.platform_product_resources;
REVOKE ALL ON public.platform_product_resources_safe FROM PUBLIC;
GRANT SELECT ON public.platform_product_resources_safe TO anon, authenticated, service_role;

-- ==============================================================================
-- PRIVILEGES, COLUMN-LEVEL GRANTS & ROW LEVEL SECURITY
-- ==============================================================================
ALTER TABLE public.platform_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_product_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_assessment_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_payment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_entitlement_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_assessment_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_certificates ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON
  public.platform_profiles,
  public.platform_products,
  public.platform_product_resources,
  public.platform_assessments,
  public.platform_assessment_questions,
  public.platform_orders,
  public.platform_payment_events,
  public.platform_entitlements,
  public.platform_entitlement_grants,
  public.platform_assessment_attempts,
  public.platform_certificates
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.platform_products TO anon, authenticated;
GRANT SELECT (id, product_id, title, resource_type, mime_type, sort_order, is_preview, is_published, created_at)
  ON public.platform_product_resources TO anon, authenticated;

GRANT SELECT ON public.platform_profiles TO authenticated;
GRANT UPDATE (full_name, country_code, preferred_currency) ON public.platform_profiles TO authenticated;
GRANT SELECT ON public.platform_assessments TO authenticated;
GRANT SELECT ON public.platform_orders TO authenticated;
GRANT SELECT ON public.platform_payment_events TO authenticated;
GRANT SELECT ON public.platform_entitlements TO authenticated;
GRANT SELECT ON public.platform_entitlement_grants TO authenticated;
GRANT SELECT ON public.platform_assessment_attempts TO authenticated;
GRANT SELECT ON public.platform_certificates TO authenticated;

GRANT INSERT, UPDATE, DELETE ON public.platform_products TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.platform_assessments TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.platform_assessment_questions TO authenticated;

GRANT ALL ON
  public.platform_profiles,
  public.platform_products,
  public.platform_product_resources,
  public.platform_assessments,
  public.platform_assessment_questions,
  public.platform_orders,
  public.platform_payment_events,
  public.platform_entitlements,
  public.platform_entitlement_grants,
  public.platform_assessment_attempts,
  public.platform_certificates
TO service_role;

DROP POLICY IF EXISTS "pp_select_own_or_faculty" ON public.platform_profiles;
CREATE POLICY "pp_select_own_or_faculty" ON public.platform_profiles
  FOR SELECT TO authenticated USING (auth_user_id = auth.uid() OR public.lms_is_faculty());

DROP POLICY IF EXISTS "pp_update_own_safe" ON public.platform_profiles;
CREATE POLICY "pp_update_own_safe" ON public.platform_profiles
  FOR UPDATE TO authenticated
  USING (auth_user_id = auth.uid() AND account_status = 'active' AND email_verified = true)
  WITH CHECK (auth_user_id = auth.uid() AND account_status = 'active' AND email_verified = true);

DROP POLICY IF EXISTS "products_public_published_read" ON public.platform_products;
DROP POLICY IF EXISTS "products_anon_published_read" ON public.platform_products;
CREATE POLICY "products_anon_published_read" ON public.platform_products
  FOR SELECT TO anon USING (status = 'published');

DROP POLICY IF EXISTS "products_auth_read" ON public.platform_products;
CREATE POLICY "products_auth_read" ON public.platform_products
  FOR SELECT TO authenticated USING (status = 'published' OR public.lms_is_faculty());

DROP POLICY IF EXISTS "products_faculty_write" ON public.platform_products;
CREATE POLICY "products_faculty_write" ON public.platform_products
  FOR ALL TO authenticated USING (public.lms_is_faculty()) WITH CHECK (public.lms_is_faculty());

DROP POLICY IF EXISTS "prod_res_safe_read" ON public.platform_product_resources;
DROP POLICY IF EXISTS "prod_res_anon_preview_read" ON public.platform_product_resources;
CREATE POLICY "prod_res_anon_preview_read" ON public.platform_product_resources
  FOR SELECT TO anon
  USING (is_published = true AND is_preview = true);

DROP POLICY IF EXISTS "prod_res_auth_read" ON public.platform_product_resources;
CREATE POLICY "prod_res_auth_read" ON public.platform_product_resources
  FOR SELECT TO authenticated
  USING (public.lms_is_faculty() OR (is_published = true AND (is_preview = true OR public.platform_has_active_entitlement(product_id))));

DROP POLICY IF EXISTS "assessments_entitled_read" ON public.platform_assessments;
CREATE POLICY "assessments_entitled_read" ON public.platform_assessments
  FOR SELECT TO authenticated
  USING (public.lms_is_faculty() OR (is_published = true AND public.platform_has_active_entitlement(product_id)));

DROP POLICY IF EXISTS "assessments_faculty_write" ON public.platform_assessments;
CREATE POLICY "assessments_faculty_write" ON public.platform_assessments
  FOR ALL TO authenticated USING (public.lms_is_faculty()) WITH CHECK (public.lms_is_faculty());

DROP POLICY IF EXISTS "questions_faculty_only" ON public.platform_assessment_questions;
CREATE POLICY "questions_faculty_only" ON public.platform_assessment_questions
  FOR ALL TO authenticated USING (public.lms_is_faculty()) WITH CHECK (public.lms_is_faculty());

DROP POLICY IF EXISTS "orders_select_own_or_faculty" ON public.platform_orders;
CREATE POLICY "orders_select_own_or_faculty" ON public.platform_orders
  FOR SELECT TO authenticated USING (auth_user_id = auth.uid() OR public.lms_is_faculty());

DROP POLICY IF EXISTS "payment_events_faculty_read" ON public.platform_payment_events;
CREATE POLICY "payment_events_faculty_read" ON public.platform_payment_events
  FOR SELECT TO authenticated USING (public.lms_is_faculty());

DROP POLICY IF EXISTS "entitlements_select_own_or_faculty" ON public.platform_entitlements;
CREATE POLICY "entitlements_select_own_or_faculty" ON public.platform_entitlements
  FOR SELECT TO authenticated USING (auth_user_id = auth.uid() OR public.lms_is_faculty());

DROP POLICY IF EXISTS "grants_select_own_or_faculty" ON public.platform_entitlement_grants;
CREATE POLICY "grants_select_own_or_faculty" ON public.platform_entitlement_grants
  FOR SELECT TO authenticated USING (auth_user_id = auth.uid() OR public.lms_is_faculty());

DROP POLICY IF EXISTS "attempts_select_own_or_faculty" ON public.platform_assessment_attempts;
CREATE POLICY "attempts_select_own_or_faculty" ON public.platform_assessment_attempts
  FOR SELECT TO authenticated USING (auth_user_id = auth.uid() OR public.lms_is_faculty());

DROP POLICY IF EXISTS "certificates_select_own_or_faculty" ON public.platform_certificates;
CREATE POLICY "certificates_select_own_or_faculty" ON public.platform_certificates
  FOR SELECT TO authenticated USING (auth_user_id = auth.uid() OR public.lms_is_faculty());

-- ==============================================================================
-- DROP ANY LEGACY DRAFT OVERLOADS BEFORE CREATING CANONICAL RPC SIGNATURES
-- ==============================================================================
DROP FUNCTION IF EXISTS public.platform_settle_order_atomic(uuid, text, text, text, int, text, text, text, pg_catalog.jsonb);
DROP FUNCTION IF EXISTS public.platform_refund_order_atomic(uuid, text, text, text, text, text, pg_catalog.jsonb);
DROP FUNCTION IF EXISTS public.platform_refund_order_atomic(uuid, text, text, text, int, text, text, text, pg_catalog.jsonb);
DROP FUNCTION IF EXISTS public.platform_refund_order_atomic(uuid, text, text, text, int, text, text, text, text, pg_catalog.jsonb);

-- ==============================================================================
-- CANONICAL RPC 1: platform_settle_order_atomic (11 parameters)
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.platform_settle_order_atomic(
  p_order_id uuid,
  p_gateway text,
  p_environment text,
  p_gateway_order_ref text,
  p_gateway_payment_id text,
  p_paid_amount_minor int,
  p_paid_currency text,
  p_webhook_event_id text,
  p_event_type text,
  p_signature_verified boolean,
  p_payload pg_catalog.jsonb
)
RETURNS pg_catalog.jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_order record;
  v_product record;
  v_ent public.platform_entitlements;
  v_now timestamptz := pg_catalog.now();
  v_max_active_end timestamptz;
  v_starts_at timestamptz;
  v_ends_at timestamptz;
  v_rows int := 0;
  v_event_inserted boolean := false;
  v_order_exists boolean := false;
  v_ref_matches boolean := false;
  v_clean_gateway text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_gateway, '')));
  v_clean_env text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_environment, '')));
  v_clean_order_ref text := NULLIF(pg_catalog.btrim(COALESCE(p_gateway_order_ref, '')), '');
  v_clean_payment_id text := NULLIF(pg_catalog.btrim(COALESCE(p_gateway_payment_id, '')), '');
  v_clean_event_id text := pg_catalog.btrim(COALESCE(p_webhook_event_id, ''));
  v_clean_event_type text := pg_catalog.btrim(COALESCE(p_event_type, ''));
  v_clean_currency text := pg_catalog.upper(pg_catalog.btrim(COALESCE(p_paid_currency, '')));
  v_sanitized_payload pg_catalog.jsonb;
  v_note text;
BEGIN
  PERFORM public._platform_assert_service_caller();

  IF v_clean_env IS DISTINCT FROM 'test' THEN
    RAISE EXCEPTION 'LIVE_MODE_DISABLED: Phase 1 supports test environment only.' USING ERRCODE = '42501';
  END IF;

  IF v_clean_gateway NOT IN ('free', 'razorpay', 'stripe') THEN
    RAISE EXCEPTION 'UNSUPPORTED_GATEWAY' USING ERRCODE = '22023';
  END IF;

  IF v_clean_gateway IN ('razorpay', 'stripe') THEN
    -- Precondition assertion guard: backend MUST verify raw-body HMAC first
    IF p_signature_verified IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'SIGNATURE_NOT_VERIFIED' USING ERRCODE = '42501';
    END IF;
    IF pg_catalog.length(v_clean_event_id) = 0 OR pg_catalog.length(v_clean_event_id) > 160 THEN
      RAISE EXCEPTION 'INVALID_WEBHOOK_EVENT_ID' USING ERRCODE = '22023';
    END IF;
    IF v_clean_gateway = 'razorpay' AND v_clean_event_type NOT IN ('payment.captured', 'order.paid') THEN
      RAISE EXCEPTION 'UNSUPPORTED_SETTLEMENT_EVENT' USING ERRCODE = '22023';
    END IF;
    IF v_clean_gateway = 'stripe' AND v_clean_event_type NOT IN ('checkout.session.completed', 'payment_intent.succeeded') THEN
      RAISE EXCEPTION 'UNSUPPORTED_SETTLEMENT_EVENT' USING ERRCODE = '22023';
    END IF;
    IF v_clean_payment_id IS NULL OR v_clean_order_ref IS NULL THEN
      RAISE EXCEPTION 'MISSING_GATEWAY_IDENTIFIERS' USING ERRCODE = '22023';
    END IF;

    v_sanitized_payload := public._platform_sanitize_event_payload(v_clean_gateway, p_payload);

    IF p_order_id IS NOT NULL THEN
      SELECT EXISTS (SELECT 1 FROM public.platform_orders WHERE id = p_order_id) INTO v_order_exists;
    END IF;

    INSERT INTO public.platform_payment_events (
      environment, gateway, webhook_event_id, event_type, order_id,
      gateway_order_id, gateway_payment_id, signature_verified, processing_status, payload
    ) VALUES (
      v_clean_env, v_clean_gateway, v_clean_event_id, v_clean_event_type,
      CASE WHEN v_order_exists THEN p_order_id ELSE NULL END,
      v_clean_order_ref, v_clean_payment_id, true, 'received', v_sanitized_payload
    )
    ON CONFLICT (gateway, environment, webhook_event_id) DO NOTHING;

    GET DIAGNOSTICS v_rows = ROW_COUNT;
    v_event_inserted := (v_rows > 0);
    IF NOT v_event_inserted THEN
      RETURN pg_catalog.jsonb_build_object(
        'status', 'duplicate_event', 'orderId', p_order_id, 'idempotentReplay', true, 'httpStatus', 200
      );
    END IF;
  END IF;

  IF p_order_id IS NULL THEN
    IF v_clean_gateway IN ('razorpay', 'stripe') THEN
      UPDATE public.platform_payment_events
      SET processing_status = 'failed', processing_error = 'MISSING_ORDER_ID', processed_at = v_now
      WHERE gateway = v_clean_gateway AND environment = v_clean_env AND webhook_event_id = v_clean_event_id;
      RETURN pg_catalog.jsonb_build_object('status', 'failed', 'error', 'MISSING_ORDER_ID', 'httpStatus', 422);
    END IF;
    RAISE EXCEPTION 'MISSING_ORDER_ID' USING ERRCODE = '22023';
  END IF;

  IF p_paid_amount_minor IS NULL THEN
    IF v_clean_gateway IN ('razorpay', 'stripe') THEN
      UPDATE public.platform_payment_events
      SET processing_status = 'failed', processing_error = 'MISSING_PAYMENT_AMOUNT', processed_at = v_now
      WHERE gateway = v_clean_gateway AND environment = v_clean_env AND webhook_event_id = v_clean_event_id;
      RETURN pg_catalog.jsonb_build_object('status', 'failed', 'error', 'MISSING_PAYMENT_AMOUNT', 'httpStatus', 422);
    END IF;
    RAISE EXCEPTION 'MISSING_PAYMENT_AMOUNT' USING ERRCODE = '22023';
  END IF;

  IF v_clean_currency = '' THEN
    IF v_clean_gateway IN ('razorpay', 'stripe') THEN
      UPDATE public.platform_payment_events
      SET processing_status = 'failed', processing_error = 'MISSING_PAYMENT_CURRENCY', processed_at = v_now
      WHERE gateway = v_clean_gateway AND environment = v_clean_env AND webhook_event_id = v_clean_event_id;
      RETURN pg_catalog.jsonb_build_object('status', 'failed', 'error', 'MISSING_PAYMENT_CURRENCY', 'httpStatus', 422);
    END IF;
    RAISE EXCEPTION 'MISSING_PAYMENT_CURRENCY' USING ERRCODE = '22023';
  END IF;

  IF (v_clean_gateway = 'razorpay' AND (v_clean_currency IS DISTINCT FROM 'INR' OR p_paid_amount_minor < 100))
     OR (v_clean_gateway = 'stripe' AND (v_clean_currency IS DISTINCT FROM 'USD' OR p_paid_amount_minor < 50)) THEN
    UPDATE public.platform_payment_events
    SET processing_status = 'failed',
        processing_error = pg_catalog.format('INVALID_GATEWAY_CURRENCY_OR_AMOUNT: %s %s %s',
          v_clean_gateway, p_paid_amount_minor, v_clean_currency),
        processed_at = v_now
    WHERE gateway = v_clean_gateway AND environment = v_clean_env AND webhook_event_id = v_clean_event_id;
    RETURN pg_catalog.jsonb_build_object('status', 'failed', 'error', 'INVALID_GATEWAY_CURRENCY_OR_AMOUNT', 'httpStatus', 422);
  END IF;

  IF v_clean_gateway = 'free' AND (v_clean_currency NOT IN ('INR', 'USD') OR p_paid_amount_minor IS DISTINCT FROM 0) THEN
    RAISE EXCEPTION 'INVALID_FREE_CLAIM' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_order FROM public.platform_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    IF v_clean_gateway IN ('razorpay', 'stripe') THEN
      UPDATE public.platform_payment_events
      SET processing_status = 'failed', processing_error = 'ORDER_NOT_FOUND', processed_at = v_now
      WHERE gateway = v_clean_gateway AND environment = v_clean_env AND webhook_event_id = v_clean_event_id;
    END IF;
    RETURN pg_catalog.jsonb_build_object('status', 'failed', 'error', 'ORDER_NOT_FOUND', 'httpStatus', 404);
  END IF;

  IF v_order.environment IS DISTINCT FROM 'test' OR v_order.gateway IS DISTINCT FROM v_clean_gateway THEN
    IF v_clean_gateway IN ('razorpay', 'stripe') THEN
      UPDATE public.platform_payment_events
      SET processing_status = 'failed', processing_error = 'ORDER_GATEWAY_OR_ENV_MISMATCH', processed_at = v_now
      WHERE gateway = v_clean_gateway AND environment = v_clean_env AND webhook_event_id = v_clean_event_id;
    END IF;
    RETURN pg_catalog.jsonb_build_object('status', 'failed', 'error', 'ORDER_GATEWAY_OR_ENV_MISMATCH', 'httpStatus', 422);
  END IF;

  -- Bind provider order/session ref strictly inside SQL
  IF v_clean_gateway = 'razorpay' THEN
    v_ref_matches := (v_order.gateway_order_id IS NOT NULL AND v_clean_order_ref = v_order.gateway_order_id);
  ELSIF v_clean_gateway = 'stripe' THEN
    IF v_clean_event_type = 'checkout.session.completed' THEN
      v_ref_matches := (v_order.gateway_session_id IS NOT NULL AND v_clean_order_ref = v_order.gateway_session_id);
    ELSE
      v_ref_matches := (
        (v_order.gateway_order_id IS NOT NULL AND v_clean_order_ref = v_order.gateway_order_id)
        OR (v_order.gateway_payment_id IS NOT NULL AND v_clean_payment_id = v_order.gateway_payment_id)
      );
    END IF;
  ELSE
    v_ref_matches := true;
  END IF;

  IF NOT v_ref_matches THEN
    UPDATE public.platform_payment_events
    SET processing_status = 'failed', processing_error = 'GATEWAY_ORDER_REF_MISMATCH', processed_at = v_now
    WHERE gateway = v_clean_gateway AND environment = v_clean_env AND webhook_event_id = v_clean_event_id;
    RETURN pg_catalog.jsonb_build_object('status', 'failed', 'error', 'GATEWAY_ORDER_REF_MISMATCH', 'httpStatus', 422);
  END IF;

  IF v_clean_gateway = 'free' THEN
    SELECT is_free, price_inr_minor, price_usd_minor INTO v_product
    FROM public.platform_products WHERE id = v_order.product_id;
    IF NOT FOUND OR v_product.is_free IS DISTINCT FROM true
       OR v_product.price_inr_minor IS DISTINCT FROM 0
       OR v_product.price_usd_minor IS DISTINCT FROM 0
       OR v_order.amount_minor IS DISTINCT FROM 0
       OR v_order.tax_amount_minor IS DISTINCT FROM 0
       OR v_order.total_amount_minor IS DISTINCT FROM 0 THEN
      RAISE EXCEPTION 'INVALID_FREE_CLAIM' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF p_paid_amount_minor IS DISTINCT FROM v_order.total_amount_minor
     OR v_clean_currency IS DISTINCT FROM v_order.currency THEN
    IF v_clean_gateway IN ('razorpay', 'stripe') THEN
      UPDATE public.platform_payment_events
      SET processing_status = 'failed',
          processing_error = pg_catalog.format('AMOUNT_CURRENCY_MISMATCH: expected %s %s, got %s %s',
            v_order.total_amount_minor, v_order.currency, p_paid_amount_minor, v_clean_currency),
          processed_at = v_now
      WHERE gateway = v_clean_gateway AND environment = v_clean_env AND webhook_event_id = v_clean_event_id;
    END IF;
    RETURN pg_catalog.jsonb_build_object('status', 'failed', 'error', 'AMOUNT_CURRENCY_MISMATCH', 'httpStatus', 422);
  END IF;

  IF v_order.status IN ('cancelled', 'failed') THEN
    v_note := pg_catalog.format('Delayed %s payment webhook (%s) received on %s order.',
      v_clean_gateway, COALESCE(v_clean_payment_id, 'n/a'), v_order.status);
    UPDATE public.platform_orders
    SET requires_faculty_review = true,
        review_note = pg_catalog.right(COALESCE(NULLIF(pg_catalog.btrim(review_note), '') || E'\n', '') || v_note, 2000)
    WHERE id = v_order.id;

    IF v_clean_gateway IN ('razorpay', 'stripe') THEN
      UPDATE public.platform_payment_events
      SET processing_status = 'ignored',
          processing_error = 'ORDER_TERMINAL_' || pg_catalog.upper(v_order.status) || '_REQUIRES_MANUAL_REVIEW',
          processed_at = v_now
      WHERE gateway = v_clean_gateway AND environment = v_clean_env AND webhook_event_id = v_clean_event_id;
    END IF;
    RETURN pg_catalog.jsonb_build_object(
      'status', v_order.status, 'orderId', v_order.id, 'idempotentReplay', true,
      'manualReviewRequired', true, 'httpStatus', 200
    );
  END IF;

  IF v_order.status IN ('paid', 'partially_refunded', 'refunded') THEN
    IF v_clean_gateway IN ('razorpay', 'stripe') THEN
      UPDATE public.platform_payment_events
      SET processing_status = 'ignored', processing_error = 'ALREADY_SETTLED', processed_at = v_now
      WHERE gateway = v_clean_gateway AND environment = v_clean_env AND webhook_event_id = v_clean_event_id;
    END IF;
    RETURN pg_catalog.jsonb_build_object(
      'status', v_order.status, 'orderId', v_order.id, 'idempotentReplay', true, 'httpStatus', 200
    );
  END IF;

  UPDATE public.platform_orders
  SET status = 'paid',
      gateway_payment_id = COALESCE(v_clean_payment_id, gateway_payment_id),
      paid_at = v_now,
      updated_at = v_now
  WHERE id = v_order.id;

  -- Lock order -> user::product (consistent lock order with refund RPC)
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(v_order.auth_user_id::text || '::' || v_order.product_id::text)
  );

  SELECT * INTO v_ent
  FROM public.platform_entitlements
  WHERE auth_user_id = v_order.auth_user_id AND product_id = v_order.product_id
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.platform_entitlements (
      auth_user_id, product_id, status, source_order_id, last_order_id,
      renewal_count, granted_at, expires_at
    ) VALUES (
      v_order.auth_user_id, v_order.product_id, 'active', v_order.id, v_order.id,
      0, v_now, NULL
    )
    RETURNING * INTO v_ent;
  ELSE
    UPDATE public.platform_entitlements
    SET renewal_count = renewal_count + 1,
        updated_at = v_now
    WHERE id = v_ent.id
    RETURNING * INTO v_ent;
  END IF;

  -- Compute non-overlapping per-order grant term
  SELECT pg_catalog.max(ends_at) INTO v_max_active_end
  FROM public.platform_entitlement_grants
  WHERE entitlement_id = v_ent.id AND status = 'active' AND ends_at IS NOT NULL;

  v_starts_at := GREATEST(v_now, COALESCE(v_max_active_end, v_now));
  v_ends_at := CASE
    WHEN v_order.access_duration_days_snapshot IS NULL THEN NULL
    ELSE v_starts_at + pg_catalog.make_interval(days => v_order.access_duration_days_snapshot)
  END;

  INSERT INTO public.platform_entitlement_grants (
    entitlement_id, auth_user_id, product_id, order_id, status, starts_at, ends_at
  ) VALUES (
    v_ent.id, v_order.auth_user_id, v_order.product_id, v_order.id, 'active', v_starts_at, v_ends_at
  );

  v_ent := public._platform_recompute_entitlement_from_grants(v_ent.id, v_now, NULL);

  IF v_clean_gateway IN ('razorpay', 'stripe') THEN
    UPDATE public.platform_payment_events
    SET processing_status = 'processed', processed_at = v_now
    WHERE gateway = v_clean_gateway AND environment = v_clean_env AND webhook_event_id = v_clean_event_id;
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'status', 'paid', 'orderId', v_order.id, 'entitlementId', v_ent.id,
    'entitlementStatus', v_ent.status, 'entitlementExpiresAt', v_ent.expires_at,
    'renewalCount', v_ent.renewal_count, 'idempotentReplay', false, 'httpStatus', 200
  );
END;
$$;
REVOKE ALL ON FUNCTION public.platform_settle_order_atomic(uuid, text, text, text, text, int, text, text, text, boolean, pg_catalog.jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.platform_settle_order_atomic(uuid, text, text, text, text, int, text, text, text, boolean, pg_catalog.jsonb) TO service_role;

-- ==============================================================================
-- CANONICAL RPC 2: platform_refund_order_atomic (11 parameters)
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.platform_refund_order_atomic(
  p_order_id uuid,
  p_gateway text,
  p_environment text,
  p_gateway_refund_id text,
  p_refund_amount_minor int,
  p_refund_currency text,
  p_webhook_event_id text,
  p_event_type text,
  p_reason text,
  p_signature_verified boolean,
  p_payload pg_catalog.jsonb
)
RETURNS pg_catalog.jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_order record;
  v_ent public.platform_entitlements;
  v_existing_event record;
  v_existing_refund record;
  v_order_exists boolean := false;
  v_now timestamptz := pg_catalog.now();
  v_rows int := 0;
  v_has_valid_cert boolean := false;
  v_has_other_active_grant boolean := false;
  v_new_refunded_total_bigint bigint;
  v_persisted_status text;
  v_persisted_refunded_amount_minor int;
  v_persisted_requires_review boolean := false;
  v_original_order_requires_review boolean := NULL;
  v_incoming_order_requires_review boolean := NULL;
  v_clean_gateway text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_gateway, '')));
  v_clean_env text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_environment, '')));
  v_clean_event_id text := pg_catalog.btrim(COALESCE(p_webhook_event_id, ''));
  v_clean_event_type text := pg_catalog.btrim(COALESCE(p_event_type, ''));
  v_clean_refund_id text := pg_catalog.btrim(COALESCE(p_gateway_refund_id, ''));
  v_clean_currency text := pg_catalog.upper(pg_catalog.btrim(COALESCE(p_refund_currency, '')));
  v_sanitized_payload pg_catalog.jsonb;
  v_conflict_payload pg_catalog.jsonb;
  v_note text;
BEGIN
  PERFORM public._platform_assert_service_caller();

  IF v_clean_env IS DISTINCT FROM 'test' THEN
    RAISE EXCEPTION 'LIVE_MODE_DISABLED' USING ERRCODE = '42501';
  END IF;
  IF v_clean_gateway NOT IN ('razorpay', 'stripe') THEN
    RAISE EXCEPTION 'UNSUPPORTED_REFUND_GATEWAY' USING ERRCODE = '22023';
  END IF;
  IF p_signature_verified IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'SIGNATURE_NOT_VERIFIED' USING ERRCODE = '42501';
  END IF;
  IF v_clean_gateway = 'razorpay' AND v_clean_event_type NOT IN ('refund.processed', 'payment.refunded') THEN
    RAISE EXCEPTION 'UNSUPPORTED_REFUND_EVENT' USING ERRCODE = '22023';
  END IF;
  IF v_clean_gateway = 'stripe' AND v_clean_event_type NOT IN ('charge.refunded', 'refund.updated') THEN
    RAISE EXCEPTION 'UNSUPPORTED_REFUND_EVENT' USING ERRCODE = '22023';
  END IF;
  IF pg_catalog.length(v_clean_event_id) = 0 OR pg_catalog.length(v_clean_event_id) > 160
     OR pg_catalog.length(v_clean_refund_id) = 0 OR pg_catalog.length(v_clean_refund_id) > 160 THEN
    RAISE EXCEPTION 'INVALID_REFUND_IDENTIFIER' USING ERRCODE = '22023';
  END IF;

  v_sanitized_payload := public._platform_sanitize_event_payload(v_clean_gateway, p_payload);

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(v_clean_gateway || '::' || v_clean_env || '::refund::' || v_clean_refund_id)
  );

  SELECT id, order_id, processing_status INTO v_existing_event
  FROM public.platform_payment_events
  WHERE gateway = v_clean_gateway AND environment = v_clean_env AND webhook_event_id = v_clean_event_id
  LIMIT 1;

  IF FOUND THEN
    RETURN pg_catalog.jsonb_build_object(
      'status', 'duplicate_webhook_event', 'conflictType', 'webhook_event_id',
      'orderId', COALESCE(v_existing_event.order_id, p_order_id),
      'existingEventId', v_existing_event.id,
      'existingProcessingStatus', v_existing_event.processing_status,
      'idempotentReplay', true, 'httpStatus', 200
    );
  END IF;

  IF p_order_id IS NOT NULL THEN
    SELECT EXISTS (SELECT 1 FROM public.platform_orders WHERE id = p_order_id) INTO v_order_exists;
  END IF;

  SELECT id, order_id, webhook_event_id, processing_status INTO v_existing_refund
  FROM public.platform_payment_events
  WHERE gateway = v_clean_gateway AND environment = v_clean_env AND gateway_refund_id = v_clean_refund_id
  ORDER BY CASE processing_status WHEN 'processed' THEN 1 WHEN 'received' THEN 2 WHEN 'failed' THEN 3 ELSE 4 END ASC, received_at ASC
  LIMIT 1;

  IF FOUND THEN
    v_conflict_payload := v_sanitized_payload || pg_catalog.jsonb_build_object(
      'duplicateOfGatewayRefundId', v_clean_refund_id,
      'originalEventId', v_existing_refund.id,
      'originalWebhookEventId', v_existing_refund.webhook_event_id,
      'originalProcessingStatus', v_existing_refund.processing_status
    );

    -- Sub-case B1: Cross-order or unknown order conflict (distinct persisted states returned)
    IF p_order_id IS NULL OR v_existing_refund.order_id IS NULL OR p_order_id IS DISTINCT FROM v_existing_refund.order_id THEN
      INSERT INTO public.platform_payment_events (
        environment, gateway, webhook_event_id, event_type, order_id,
        gateway_refund_id, signature_verified, processing_status, processing_error, payload, processed_at
      ) VALUES (
        v_clean_env, v_clean_gateway, v_clean_event_id, v_clean_event_type,
        CASE WHEN v_order_exists THEN p_order_id ELSE NULL END,
        v_clean_refund_id, true, 'failed', 'DUPLICATE_GATEWAY_REFUND_ID_ORDER_MISMATCH', v_conflict_payload, v_now
      );

      PERFORM 1 FROM public.platform_orders
      WHERE id IN (v_existing_refund.order_id, CASE WHEN v_order_exists THEN p_order_id ELSE NULL END)
      ORDER BY id ASC FOR UPDATE;

      IF v_existing_refund.order_id IS NOT NULL THEN
        v_note := pg_catalog.format('Conflict: refund %s reused in webhook %s with mismatched order (%s).',
          v_clean_refund_id, v_clean_event_id, COALESCE(p_order_id::text, 'null'));
        UPDATE public.platform_orders
        SET requires_faculty_review = true,
            review_note = pg_catalog.right(COALESCE(NULLIF(pg_catalog.btrim(review_note), '') || E'\n', '') || v_note, 2000)
        WHERE id = v_existing_refund.order_id
        RETURNING requires_faculty_review INTO v_original_order_requires_review;
      END IF;

      IF v_order_exists AND p_order_id IS DISTINCT FROM v_existing_refund.order_id THEN
        v_note := pg_catalog.format('Conflict: refund %s already linked to order %s (webhook %s).',
          v_clean_refund_id, COALESCE(v_existing_refund.order_id::text, 'null'), v_clean_event_id);
        UPDATE public.platform_orders
        SET requires_faculty_review = true,
            review_note = pg_catalog.right(COALESCE(NULLIF(pg_catalog.btrim(review_note), '') || E'\n', '') || v_note, 2000)
        WHERE id = p_order_id
        RETURNING requires_faculty_review INTO v_incoming_order_requires_review;
      END IF;

      RETURN pg_catalog.jsonb_build_object(
        'status', 'failed', 'conflictType', 'gateway_refund_id_order_mismatch',
        'error', 'DUPLICATE_GATEWAY_REFUND_ID_ORDER_MISMATCH',
        'originalOrderId', v_existing_refund.order_id,
        'originalOrderRequiresFacultyReview', v_original_order_requires_review,
        'incomingOrderId', p_order_id,
        'incomingOrderRequiresFacultyReview', v_incoming_order_requires_review,
        'requiresFacultyReview', (COALESCE(v_original_order_requires_review, false) OR COALESCE(v_incoming_order_requires_review, false)),
        'originalEventId', v_existing_refund.id,
        'idempotentReplay', false, 'httpStatus', 409
      );
    END IF;

    -- Sub-case B2: Same order, prior event already processed
    IF v_existing_refund.processing_status = 'processed' THEN
      INSERT INTO public.platform_payment_events (
        environment, gateway, webhook_event_id, event_type, order_id,
        gateway_refund_id, signature_verified, processing_status, processing_error, payload, processed_at
      ) VALUES (
        v_clean_env, v_clean_gateway, v_clean_event_id, v_clean_event_type,
        p_order_id, v_clean_refund_id, true, 'ignored', 'DUPLICATE_GATEWAY_REFUND_ID_SAME_ORDER', v_conflict_payload, v_now
      );

      RETURN pg_catalog.jsonb_build_object(
        'status', 'duplicate_refund_id', 'conflictType', 'gateway_refund_id_same_order',
        'orderId', p_order_id, 'originalEventId', v_existing_refund.id,
        'originalProcessingStatus', v_existing_refund.processing_status,
        'idempotentReplay', true, 'httpStatus', 200
      );
    END IF;

    -- Sub-case B3: Same order, prior non-processed event
    INSERT INTO public.platform_payment_events (
      environment, gateway, webhook_event_id, event_type, order_id,
      gateway_refund_id, signature_verified, processing_status, processing_error, payload, processed_at
    ) VALUES (
      v_clean_env, v_clean_gateway, v_clean_event_id, v_clean_event_type,
      p_order_id, v_clean_refund_id, true, 'failed',
      'DUPLICATE_GATEWAY_REFUND_ID_PRIOR_' || pg_catalog.upper(v_existing_refund.processing_status),
      v_conflict_payload, v_now
    );

    v_note := pg_catalog.format('Refund %s re-sent under webhook %s after prior %s event %s; manual review required.',
      v_clean_refund_id, v_clean_event_id, v_existing_refund.processing_status, v_existing_refund.webhook_event_id);
    UPDATE public.platform_orders
    SET requires_faculty_review = true,
        review_note = pg_catalog.right(COALESCE(NULLIF(pg_catalog.btrim(review_note), '') || E'\n', '') || v_note, 2000)
    WHERE id = p_order_id
    RETURNING requires_faculty_review INTO v_persisted_requires_review;

    RETURN pg_catalog.jsonb_build_object(
      'status', 'failed', 'conflictType', 'gateway_refund_id_prior_failed',
      'error', 'DUPLICATE_GATEWAY_REFUND_ID_PRIOR_' || pg_catalog.upper(v_existing_refund.processing_status),
      'orderId', p_order_id, 'originalEventId', v_existing_refund.id,
      'originalProcessingStatus', v_existing_refund.processing_status,
      'requiresFacultyReview', v_persisted_requires_review,
      'idempotentReplay', false, 'httpStatus', 409
    );
  END IF;

  BEGIN
    INSERT INTO public.platform_payment_events (
      environment, gateway, webhook_event_id, event_type, order_id,
      gateway_refund_id, signature_verified, processing_status, payload
    ) VALUES (
      v_clean_env, v_clean_gateway, v_clean_event_id, v_clean_event_type,
      CASE WHEN v_order_exists THEN p_order_id ELSE NULL END,
      v_clean_refund_id, true, 'received', v_sanitized_payload
    );
  EXCEPTION WHEN unique_violation THEN
    RETURN pg_catalog.jsonb_build_object(
      'status', 'conflict_concurrent_delivery', 'conflictType', 'concurrent_unique_violation',
      'orderId', p_order_id, 'idempotentReplay', true, 'httpStatus', 409
    );
  END;

  IF p_order_id IS NULL THEN
    UPDATE public.platform_payment_events
    SET processing_status = 'failed', processing_error = 'MISSING_ORDER_ID', processed_at = v_now
    WHERE gateway = v_clean_gateway AND environment = v_clean_env AND webhook_event_id = v_clean_event_id;
    RETURN pg_catalog.jsonb_build_object('status', 'failed', 'error', 'MISSING_ORDER_ID', 'httpStatus', 422);
  END IF;

  IF p_refund_amount_minor IS NULL OR p_refund_amount_minor <= 0 THEN
    UPDATE public.platform_payment_events
    SET processing_status = 'failed', processing_error = 'INVALID_REFUND_AMOUNT', processed_at = v_now
    WHERE gateway = v_clean_gateway AND environment = v_clean_env AND webhook_event_id = v_clean_event_id;
    RETURN pg_catalog.jsonb_build_object('status', 'failed', 'error', 'INVALID_REFUND_AMOUNT', 'httpStatus', 422);
  END IF;

  IF v_clean_currency = '' THEN
    UPDATE public.platform_payment_events
    SET processing_status = 'failed', processing_error = 'MISSING_REFUND_CURRENCY', processed_at = v_now
    WHERE gateway = v_clean_gateway AND environment = v_clean_env AND webhook_event_id = v_clean_event_id;
    RETURN pg_catalog.jsonb_build_object('status', 'failed', 'error', 'MISSING_REFUND_CURRENCY', 'httpStatus', 422);
  END IF;

  SELECT * INTO v_order FROM public.platform_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    UPDATE public.platform_payment_events
    SET processing_status = 'failed', processing_error = 'ORDER_NOT_FOUND', processed_at = v_now
    WHERE gateway = v_clean_gateway AND environment = v_clean_env AND webhook_event_id = v_clean_event_id;
    RETURN pg_catalog.jsonb_build_object('status', 'failed', 'error', 'ORDER_NOT_FOUND', 'httpStatus', 404);
  END IF;

  IF v_order.environment IS DISTINCT FROM 'test' OR v_order.gateway IS DISTINCT FROM v_clean_gateway THEN
    UPDATE public.platform_payment_events
    SET processing_status = 'failed', processing_error = 'ORDER_GATEWAY_OR_ENV_MISMATCH', processed_at = v_now
    WHERE gateway = v_clean_gateway AND environment = v_clean_env AND webhook_event_id = v_clean_event_id;
    RETURN pg_catalog.jsonb_build_object('status', 'failed', 'error', 'ORDER_GATEWAY_OR_ENV_MISMATCH', 'httpStatus', 422);
  END IF;

  IF v_clean_currency IS DISTINCT FROM v_order.currency THEN
    UPDATE public.platform_payment_events
    SET processing_status = 'failed',
        processing_error = pg_catalog.format('REFUND_CURRENCY_MISMATCH: expected %s, got %s', v_order.currency, v_clean_currency),
        processed_at = v_now
    WHERE gateway = v_clean_gateway AND environment = v_clean_env AND webhook_event_id = v_clean_event_id;
    RETURN pg_catalog.jsonb_build_object('status', 'failed', 'error', 'REFUND_CURRENCY_MISMATCH', 'httpStatus', 422);
  END IF;

  IF v_order.status NOT IN ('paid', 'partially_refunded') THEN
    UPDATE public.platform_payment_events
    SET processing_status = 'ignored', processing_error = 'ORDER_NOT_REFUNDABLE_STATE_' || pg_catalog.upper(v_order.status), processed_at = v_now
    WHERE gateway = v_clean_gateway AND environment = v_clean_env AND webhook_event_id = v_clean_event_id;
    RETURN pg_catalog.jsonb_build_object(
      'status', v_order.status, 'orderId', v_order.id,
      'refundedAmountMinor', v_order.refunded_amount_minor,
      'requiresFacultyReview', v_order.requires_faculty_review,
      'idempotentReplay', true, 'httpStatus', 200
    );
  END IF;

  v_new_refunded_total_bigint := v_order.refunded_amount_minor::bigint + p_refund_amount_minor::bigint;
  IF v_new_refunded_total_bigint > v_order.total_amount_minor::bigint THEN
    UPDATE public.platform_payment_events
    SET processing_status = 'failed', processing_error = 'REFUND_EXCEEDS_ORDER_TOTAL', processed_at = v_now
    WHERE gateway = v_clean_gateway AND environment = v_clean_env AND webhook_event_id = v_clean_event_id;
    RETURN pg_catalog.jsonb_build_object('status', 'failed', 'error', 'REFUND_EXCEEDS_ORDER_TOTAL', 'httpStatus', 422);
  END IF;

  -- PARTIAL REFUND: leave grant active + append review note + return exact persisted values
  IF v_new_refunded_total_bigint < v_order.total_amount_minor::bigint THEN
    v_note := pg_catalog.format('Partial refund %s (%s/%s minor %s) recorded; entitlement retained pending faculty review.',
      v_clean_refund_id, v_new_refunded_total_bigint, v_order.total_amount_minor, v_order.currency);

    UPDATE public.platform_orders
    SET status = 'partially_refunded',
        refunded_amount_minor = v_new_refunded_total_bigint::int,
        requires_faculty_review = true,
        review_note = pg_catalog.right(COALESCE(NULLIF(pg_catalog.btrim(review_note), '') || E'\n', '') || v_note, 2000),
        refund_reason = pg_catalog.left(COALESCE(NULLIF(pg_catalog.btrim(p_reason), ''), 'partial_refund'), 250),
        updated_at = v_now
    WHERE id = v_order.id
    RETURNING status, refunded_amount_minor, requires_faculty_review
    INTO v_persisted_status, v_persisted_refunded_amount_minor, v_persisted_requires_review;

    UPDATE public.platform_payment_events
    SET processing_status = 'processed', processed_at = v_now
    WHERE gateway = v_clean_gateway AND environment = v_clean_env AND webhook_event_id = v_clean_event_id;

    RETURN pg_catalog.jsonb_build_object(
      'status', v_persisted_status, 'orderId', v_order.id,
      'refundedAmountMinor', v_persisted_refunded_amount_minor,
      'entitlementRevoked', false, 'requiresFacultyReview', v_persisted_requires_review,
      'httpStatus', 200
    );
  END IF;

  -- FULL REFUND: revoke ONLY this order's grant, then recompute entitlement from remaining active grants
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(v_order.auth_user_id::text || '::' || v_order.product_id::text)
  );

  SELECT * INTO v_ent
  FROM public.platform_entitlements
  WHERE auth_user_id = v_order.auth_user_id AND product_id = v_order.product_id
  FOR UPDATE;

  UPDATE public.platform_entitlement_grants
  SET status = 'revoked',
      revoked_at = v_now,
      revoke_reason = 'full_refund:' || v_order.order_number
  WHERE order_id = v_order.id AND status = 'active';

  SELECT EXISTS (
    SELECT 1 FROM public.platform_entitlement_grants
    WHERE auth_user_id = v_order.auth_user_id
      AND product_id = v_order.product_id
      AND order_id <> v_order.id
      AND status = 'active'
      AND (ends_at IS NULL OR ends_at > v_now)
  ) INTO v_has_other_active_grant;

  IF v_ent.id IS NOT NULL THEN
    v_ent := public._platform_recompute_entitlement_from_grants(
      v_ent.id, v_now, 'full_refund:' || v_order.order_number
    );
  END IF;

  -- Never auto-revoke already-issued valid certificates; flag for explicit faculty review
  SELECT EXISTS (
    SELECT 1 FROM public.platform_certificates
    WHERE auth_user_id = v_order.auth_user_id AND product_id = v_order.product_id AND status = 'valid'
  ) INTO v_has_valid_cert;

  v_note := CASE
    WHEN v_has_valid_cert AND v_has_other_active_grant THEN 'Full refund processed; another active paid grant preserved entitlement; valid certificate exists.'
    WHEN v_has_valid_cert THEN 'Full refund processed; valid certificate remains valid pending explicit faculty review.'
    WHEN v_has_other_active_grant THEN 'Full refund processed; another active paid grant preserved entitlement.'
    ELSE NULL
  END;

  UPDATE public.platform_orders
  SET status = 'refunded',
      refunded_amount_minor = v_new_refunded_total_bigint::int,
      refunded_at = v_now,
      refund_reason = pg_catalog.left(COALESCE(NULLIF(pg_catalog.btrim(p_reason), ''), 'full_refund'), 250),
      requires_faculty_review = (requires_faculty_review OR v_has_valid_cert OR v_has_other_active_grant),
      review_note = CASE
        WHEN v_note IS NULL THEN review_note
        ELSE pg_catalog.right(COALESCE(NULLIF(pg_catalog.btrim(review_note), '') || E'\n', '') || v_note, 2000)
      END,
      updated_at = v_now
  WHERE id = v_order.id
  RETURNING status, refunded_amount_minor, requires_faculty_review
  INTO v_persisted_status, v_persisted_refunded_amount_minor, v_persisted_requires_review;

  UPDATE public.platform_payment_events
  SET processing_status = 'processed', processed_at = v_now
  WHERE gateway = v_clean_gateway AND environment = v_clean_env AND webhook_event_id = v_clean_event_id;

  RETURN pg_catalog.jsonb_build_object(
    'status', v_persisted_status,
    'orderId', v_order.id,
    'refundedAmountMinor', v_persisted_refunded_amount_minor,
    'entitlementStatus', v_ent.status,
    'entitlementExpiresAt', v_ent.expires_at,
    'entitlementRevoked', (v_ent.status = 'revoked'),
    'otherActiveGrantPreserved', v_has_other_active_grant,
    'validCertificateExists', v_has_valid_cert,
    'requiresFacultyReview', v_persisted_requires_review,
    'httpStatus', 200
  );
END;
$$;
REVOKE ALL ON FUNCTION public.platform_refund_order_atomic(uuid, text, text, text, int, text, text, text, text, boolean, pg_catalog.jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.platform_refund_order_atomic(uuid, text, text, text, int, text, text, text, text, boolean, pg_catalog.jsonb) TO service_role;

-- ==============================================================================
-- CANONICAL RPCs 3, 4, 5: Assessments & Certificates (pg_catalog, pg_temp)
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.platform_start_attempt_atomic(
  p_auth_user_id uuid,
  p_assessment_id uuid
)
RETURNS pg_catalog.jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_now timestamptz := pg_catalog.now();
  v_profile record;
  v_asmt record;
  v_active record;
  v_count int;
  v_new record;
BEGIN
  PERFORM public._platform_assert_service_caller();
  IF p_auth_user_id IS NULL OR p_assessment_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_INPUT' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_profile FROM public.platform_profiles WHERE auth_user_id = p_auth_user_id;
  IF NOT FOUND OR v_profile.account_status IS DISTINCT FROM 'active' OR v_profile.email_verified IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'FORBIDDEN_INACTIVE_LEARNER' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_asmt FROM public.platform_assessments WHERE id = p_assessment_id AND is_published = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ASSESSMENT_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.platform_entitlements pe
    WHERE pe.auth_user_id = p_auth_user_id
      AND pe.product_id = v_asmt.product_id
      AND pe.status = 'active'
      AND (pe.expires_at IS NULL OR pe.expires_at > v_now)
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN_NO_ENTITLEMENT' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_auth_user_id::text || '::' || p_assessment_id::text));

  UPDATE public.platform_assessment_attempts
  SET status = 'expired', submitted_at = COALESCE(submitted_at, expires_at), updated_at = v_now
  WHERE auth_user_id = p_auth_user_id AND assessment_id = p_assessment_id
    AND status = 'in_progress' AND expires_at <= v_now;

  SELECT * INTO v_active
  FROM public.platform_assessment_attempts
  WHERE auth_user_id = p_auth_user_id AND assessment_id = p_assessment_id AND status = 'in_progress'
  LIMIT 1;

  IF FOUND THEN
    RETURN pg_catalog.jsonb_build_object(
      'attemptId', v_active.id, 'attemptNumber', v_active.attempt_number,
      'status', v_active.status, 'startedAt', v_active.started_at,
      'expiresAt', v_active.expires_at, 'resumed', true
    );
  END IF;

  SELECT pg_catalog.count(*) INTO v_count
  FROM public.platform_assessment_attempts
  WHERE auth_user_id = p_auth_user_id AND assessment_id = p_assessment_id;

  IF v_count >= v_asmt.max_attempts THEN
    RAISE EXCEPTION 'MAX_ATTEMPTS_EXCEEDED' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.platform_assessment_attempts (
    auth_user_id, product_id, assessment_id, attempt_number, status, started_at, expires_at
  ) VALUES (
    p_auth_user_id, v_asmt.product_id, v_asmt.id, v_count + 1, 'in_progress',
    v_now, v_now + pg_catalog.make_interval(mins => v_asmt.duration_minutes)
  )
  RETURNING * INTO v_new;

  RETURN pg_catalog.jsonb_build_object(
    'attemptId', v_new.id, 'attemptNumber', v_new.attempt_number,
    'status', v_new.status, 'startedAt', v_new.started_at,
    'expiresAt', v_new.expires_at, 'resumed', false
  );
END;
$$;
REVOKE ALL ON FUNCTION public.platform_start_attempt_atomic(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.platform_start_attempt_atomic(uuid, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.platform_submit_attempt_atomic(
  p_auth_user_id uuid,
  p_attempt_id uuid,
  p_answers pg_catalog.jsonb,
  p_idempotency_key text
)
RETURNS pg_catalog.jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_now timestamptz := pg_catalog.now();
  v_idem text := pg_catalog.btrim(COALESCE(p_idempotency_key, ''));
  v_att record;
  v_asmt record;
  v_q record;
  v_raw text;
  v_sel int;
  v_ok boolean;
  v_awarded numeric(6,2);
  v_score numeric(6,2) := 0;
  v_max numeric(6,2) := 0;
  v_pct numeric(5,2) := 0;
  v_passed boolean := false;
  v_weak text[] := ARRAY[]::text[];
  v_fb pg_catalog.jsonb := '[]'::pg_catalog.jsonb;
  v_item pg_catalog.jsonb;
BEGIN
  PERFORM public._platform_assert_service_caller();
  IF p_auth_user_id IS NULL OR p_attempt_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_INPUT' USING ERRCODE = '22023';
  END IF;
  IF v_idem !~ '^[A-Za-z0-9._:-]{8,128}$' THEN
    RAISE EXCEPTION 'INVALID_IDEMPOTENCY_KEY' USING ERRCODE = '22023';
  END IF;
  IF p_answers IS NULL OR pg_catalog.jsonb_typeof(p_answers) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'INVALID_ANSWERS' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_att FROM public.platform_assessment_attempts WHERE id = p_attempt_id FOR UPDATE;
  IF NOT FOUND OR v_att.auth_user_id IS DISTINCT FROM p_auth_user_id THEN
    RAISE EXCEPTION 'ATTEMPT_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF v_att.status = 'submitted' AND v_att.idempotency_key IS NOT DISTINCT FROM v_idem THEN
    RETURN pg_catalog.jsonb_build_object(
      'attemptId', v_att.id, 'attemptNumber', v_att.attempt_number, 'status', v_att.status,
      'score', v_att.score, 'maxMarks', v_att.max_marks, 'percentage', v_att.percentage,
      'passed', v_att.passed, 'weakTopics', pg_catalog.to_jsonb(v_att.weak_topics),
      'feedback', v_att.feedback, 'submittedAt', v_att.submitted_at, 'idempotentReplay', true
    );
  END IF;

  IF v_att.status IS DISTINCT FROM 'in_progress' THEN
    RAISE EXCEPTION 'ATTEMPT_ALREADY_CLOSED' USING ERRCODE = 'P0001';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.platform_entitlements pe
    WHERE pe.auth_user_id = p_auth_user_id
      AND pe.product_id = v_att.product_id
      AND pe.status = 'active'
      AND (pe.expires_at IS NULL OR pe.expires_at > v_now)
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN_NO_ENTITLEMENT' USING ERRCODE = '42501';
  END IF;

  IF v_now > v_att.expires_at + interval '30 seconds' THEN
    UPDATE public.platform_assessment_attempts
    SET status = 'expired', submitted_at = v_now, updated_at = v_now
    WHERE id = v_att.id;
    RETURN pg_catalog.jsonb_build_object('status', 'expired', 'attemptId', v_att.id, 'error', 'ATTEMPT_EXPIRED');
  END IF;

  SELECT * INTO v_asmt FROM public.platform_assessments WHERE id = v_att.assessment_id;

  FOR v_q IN
    SELECT id, correct_option_index, marks, explanation, topic_tag
    FROM public.platform_assessment_questions
    WHERE assessment_id = v_att.assessment_id
    ORDER BY question_order ASC
  LOOP
    v_max := v_max + v_q.marks;
    v_raw := p_answers ->> v_q.id::text;
    v_sel := CASE WHEN v_raw ~ '^-?[0-9]{1,9}$' THEN v_raw::int ELSE -1 END;
    v_ok := (v_sel = v_q.correct_option_index);
    v_awarded := CASE WHEN v_ok THEN v_q.marks ELSE 0 END;
    v_score := v_score + v_awarded;

    IF NOT v_ok AND NOT (v_q.topic_tag = ANY(v_weak)) THEN
      v_weak := pg_catalog.array_append(v_weak, v_q.topic_tag);
    END IF;

    v_item := pg_catalog.jsonb_build_object(
      'questionId', v_q.id, 'selectedOptionIndex', v_sel,
      'isCorrect', v_ok, 'marksAwarded', v_awarded, 'maxMarks', v_q.marks
    );
    IF v_asmt.result_visibility = 'immediate_with_explanations' THEN
      v_item := v_item || pg_catalog.jsonb_build_object(
        'correctOptionIndex', v_q.correct_option_index, 'explanation', v_q.explanation
      );
    END IF;
    v_fb := v_fb || pg_catalog.jsonb_build_array(v_item);
  END LOOP;

  IF v_max <= 0 THEN
    RAISE EXCEPTION 'ASSESSMENT_HAS_NO_QUESTIONS' USING ERRCODE = 'P0001';
  END IF;

  v_pct := pg_catalog.round((v_score / v_max) * 100, 2)::numeric(5,2);
  v_passed := (v_pct >= v_asmt.passing_percentage);

  UPDATE public.platform_assessment_attempts
  SET status = 'submitted', idempotency_key = v_idem, submitted_at = v_now,
      answers = p_answers, feedback = v_fb, score = v_score, max_marks = v_max,
      percentage = v_pct, passed = v_passed, weak_topics = v_weak, updated_at = v_now
  WHERE id = v_att.id;

  RETURN pg_catalog.jsonb_build_object(
    'attemptId', v_att.id, 'attemptNumber', v_att.attempt_number, 'status', 'submitted',
    'score', v_score, 'maxMarks', v_max, 'percentage', v_pct, 'passed', v_passed,
    'weakTopics', pg_catalog.to_jsonb(v_weak), 'feedback', v_fb, 'submittedAt', v_now, 'idempotentReplay', false
  );
END;
$$;
REVOKE ALL ON FUNCTION public.platform_submit_attempt_atomic(uuid, uuid, pg_catalog.jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.platform_submit_attempt_atomic(uuid, uuid, pg_catalog.jsonb, text) TO service_role;

CREATE OR REPLACE FUNCTION public.platform_issue_certificate_atomic(
  p_auth_user_id uuid,
  p_product_id uuid,
  p_certificate_code text
)
RETURNS pg_catalog.jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_now timestamptz := pg_catalog.now();
  v_existing record;
  v_profile record;
  v_product record;
  v_ent record;
  v_best_attempt record;
  v_cert record;
BEGIN
  PERFORM public._platform_assert_service_caller();
  IF p_auth_user_id IS NULL OR p_product_id IS NULL
     OR p_certificate_code IS NULL OR p_certificate_code !~ '^HKK-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$' THEN
    RAISE EXCEPTION 'INVALID_CERTIFICATE_INPUT' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(p_auth_user_id::text || '::cert::' || p_product_id::text)
  );

  SELECT * INTO v_existing
  FROM public.platform_certificates
  WHERE auth_user_id = p_auth_user_id AND product_id = p_product_id;

  IF FOUND THEN
    IF v_existing.status = 'revoked' THEN
      RAISE EXCEPTION 'CERTIFICATE_REVOKED_NO_AUTO_REISSUE: Contact faculty for review.' USING ERRCODE = '42501';
    END IF;
    RETURN pg_catalog.jsonb_build_object(
      'certificateId', v_existing.id, 'certificateCode', v_existing.certificate_code,
      'status', v_existing.status, 'issuedAt', v_existing.issued_at,
      'scorePercentage', v_existing.score_percentage, 'idempotentReplay', true
    );
  END IF;

  SELECT * INTO v_profile FROM public.platform_profiles
  WHERE auth_user_id = p_auth_user_id AND account_status = 'active' AND email_verified = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'FORBIDDEN_INACTIVE_LEARNER' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_product FROM public.platform_products
  WHERE id = p_product_id AND grants_certificate = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'PRODUCT_NOT_CERTIFIABLE' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_ent FROM public.platform_entitlements
  WHERE auth_user_id = p_auth_user_id AND product_id = p_product_id
    AND status = 'active' AND (expires_at IS NULL OR expires_at > v_now);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'FORBIDDEN_ENTITLEMENT_NOT_ACTIVE' USING ERRCODE = '42501';
  END IF;

  -- Certificate issuance policy (consistent with per-order grant ledger):
  --   Requires an active, non-expired entitlement backed by at least one active,
  --   non-expired grant whose underlying order status is strictly 'paid'.
  --   * If the learner's ONLY active grant comes from a 'partially_refunded' order,
  --     issuance is blocked pending faculty review or a new fully paid order.
  --   * If another active grant exists from a fully 'paid' order (e.g., an older
  --     paid term or a newer paid renewal), a partially refunded order elsewhere
  --     (even if it is last_order_id) does NOT block certificate issuance.
  IF NOT EXISTS (
    SELECT 1
    FROM public.platform_entitlement_grants peg
    JOIN public.platform_orders po ON po.id = peg.order_id
    WHERE peg.entitlement_id = v_ent.id
      AND peg.auth_user_id = p_auth_user_id
      AND peg.product_id = p_product_id
      AND peg.status = 'active'
      AND (peg.ends_at IS NULL OR peg.ends_at > v_now)
      AND po.status = 'paid'
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN_ORDER_NOT_PAID_OR_REFUNDED' USING ERRCODE = '42501';
  END IF;

  SELECT paa.* INTO v_best_attempt
  FROM public.platform_assessment_attempts paa
  JOIN public.platform_assessments pa ON pa.id = paa.assessment_id
  WHERE paa.auth_user_id = p_auth_user_id
    AND paa.product_id = p_product_id
    AND pa.is_certification_exam = true
    AND paa.status = 'submitted'
    AND paa.passed = true
  ORDER BY paa.percentage DESC, paa.submitted_at ASC
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NO_PASSING_CERT_ATTEMPT' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.platform_certificates (
    certificate_code, auth_user_id, product_id, assessment_id, attempt_id,
    learner_name_snapshot, learner_email_snapshot, product_title_snapshot,
    score_percentage, status
  ) VALUES (
    p_certificate_code, p_auth_user_id, p_product_id, v_best_attempt.assessment_id, v_best_attempt.id,
    v_profile.full_name, v_profile.email, v_product.title,
    v_best_attempt.percentage, 'valid'
  )
  RETURNING * INTO v_cert;

  RETURN pg_catalog.jsonb_build_object(
    'certificateId', v_cert.id, 'certificateCode', v_cert.certificate_code,
    'status', v_cert.status, 'issuedAt', v_cert.issued_at,
    'scorePercentage', v_cert.score_percentage, 'idempotentReplay', false
  );
END;
$$;
REVOKE ALL ON FUNCTION public.platform_issue_certificate_atomic(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.platform_issue_certificate_atomic(uuid, uuid, text) TO service_role;

-- ==============================================================================
-- OPTIONAL DEDICATED NOLOGIN OWNER ROLE (minimal blast radius; safe fallback)
-- Attempts to assign all platform SECURITY DEFINER functions to platform_rpc_owner.
--
-- PostgreSQL 16+ CREATEROLE note:
--   Creating a role grants ADMIN OPTION, not automatic SET membership. When running
--   on PG 16+ as a non-superuser with CREATEROLE, we explicitly grant non-inheriting
--   SET membership (INHERIT FALSE, SET TRUE) before ALTER FUNCTION ... OWNER TO.
--
-- Migration rerun strategy (when platform_rpc_owner owns these functions):
--   Subsequent migrations that run CREATE OR REPLACE FUNCTION, REVOKE, or GRANT on
--   functions owned by platform_rpc_owner MUST execute either as a superuser
--   (e.g., postgres / supabase_admin) or after running:
--     SET LOCAL ROLE platform_rpc_owner;
--   within the migration transaction (followed by RESET ROLE; afterwards). Because
--   INHERIT FALSE is intentionally enforced, normal runner sessions do not silently
--   inherit platform_rpc_owner privileges.
--
-- Fallback behaviour:
--   If role creation, PG 16+ SET membership, or ownership transfer raises
--   insufficient_privilege, this entire DO block rolls back atomically to the
--   migration runner's ownership (no half-transferred state). A separate DO block
--   immediately below ALWAYS verifies final pg_proc.proowner and EXECUTE privileges
--   on BOTH success and fallback paths.
-- ==============================================================================
DO $$
DECLARE
  v_has_auth_schema_usage boolean := false;
  v_has_auth_uid_exec boolean := false;
  v_can_transfer_entitlement_fn boolean := false;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'platform_rpc_owner') THEN
    CREATE ROLE platform_rpc_owner NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE;
  END IF;

  -- On PostgreSQL 16+, establish explicit non-inheriting SET membership when permitted.
  -- Nested IF prevents PG 15 and earlier from evaluating the PG 16+ 'SET' privilege type.
  IF pg_catalog.current_setting('server_version_num')::int >= 160000 THEN
    IF NOT pg_catalog.pg_has_role(CURRENT_USER, 'platform_rpc_owner', 'SET') THEN
      EXECUTE pg_catalog.format(
        'GRANT platform_rpc_owner TO %I WITH INHERIT FALSE, SET TRUE',
        CURRENT_USER
      );
    END IF;
  END IF;

  GRANT USAGE ON SCHEMA public TO platform_rpc_owner;

  -- Isolate auth schema/function grants so managed Supabase restrictions do NOT silently
  -- roll back the platform_rpc_owner role, policies, and core RPC ownership transfer.
  BEGIN
    GRANT USAGE ON SCHEMA auth TO platform_rpc_owner;
    GRANT EXECUTE ON FUNCTION auth.uid() TO platform_rpc_owner;
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'Managed Supabase restricted GRANT on auth schema/auth.uid(); checking existing USAGE and EXECUTE privileges for platform_rpc_owner.';
  END;

  SELECT pg_catalog.has_schema_privilege('platform_rpc_owner', 'auth', 'USAGE')
    INTO v_has_auth_schema_usage;
  SELECT pg_catalog.has_function_privilege('platform_rpc_owner', 'auth.uid()', 'EXECUTE')
    INTO v_has_auth_uid_exec;
  v_can_transfer_entitlement_fn :=
    COALESCE(v_has_auth_schema_usage, false)
    AND COALESCE(v_has_auth_uid_exec, false);

  GRANT SELECT, INSERT, UPDATE ON
    public.platform_profiles,
    public.platform_products,
    public.platform_product_resources,
    public.platform_assessments,
    public.platform_assessment_questions,
    public.platform_orders,
    public.platform_payment_events,
    public.platform_entitlements,
    public.platform_entitlement_grants,
    public.platform_assessment_attempts,
    public.platform_certificates
  TO platform_rpc_owner;

  DROP POLICY IF EXISTS "rpc_owner_all" ON public.platform_profiles;
  CREATE POLICY "rpc_owner_all" ON public.platform_profiles FOR ALL TO platform_rpc_owner USING (true) WITH CHECK (true);
  DROP POLICY IF EXISTS "rpc_owner_all" ON public.platform_products;
  CREATE POLICY "rpc_owner_all" ON public.platform_products FOR ALL TO platform_rpc_owner USING (true) WITH CHECK (true);
  DROP POLICY IF EXISTS "rpc_owner_all" ON public.platform_product_resources;
  CREATE POLICY "rpc_owner_all" ON public.platform_product_resources FOR ALL TO platform_rpc_owner USING (true) WITH CHECK (true);
  DROP POLICY IF EXISTS "rpc_owner_all" ON public.platform_assessments;
  CREATE POLICY "rpc_owner_all" ON public.platform_assessments FOR ALL TO platform_rpc_owner USING (true) WITH CHECK (true);
  DROP POLICY IF EXISTS "rpc_owner_all" ON public.platform_assessment_questions;
  CREATE POLICY "rpc_owner_all" ON public.platform_assessment_questions FOR ALL TO platform_rpc_owner USING (true) WITH CHECK (true);
  DROP POLICY IF EXISTS "rpc_owner_all" ON public.platform_orders;
  CREATE POLICY "rpc_owner_all" ON public.platform_orders FOR ALL TO platform_rpc_owner USING (true) WITH CHECK (true);
  DROP POLICY IF EXISTS "rpc_owner_all" ON public.platform_payment_events;
  CREATE POLICY "rpc_owner_all" ON public.platform_payment_events FOR ALL TO platform_rpc_owner USING (true) WITH CHECK (true);
  DROP POLICY IF EXISTS "rpc_owner_all" ON public.platform_entitlements;
  CREATE POLICY "rpc_owner_all" ON public.platform_entitlements FOR ALL TO platform_rpc_owner USING (true) WITH CHECK (true);
  DROP POLICY IF EXISTS "rpc_owner_all" ON public.platform_entitlement_grants;
  CREATE POLICY "rpc_owner_all" ON public.platform_entitlement_grants FOR ALL TO platform_rpc_owner USING (true) WITH CHECK (true);
  DROP POLICY IF EXISTS "rpc_owner_all" ON public.platform_assessment_attempts;
  CREATE POLICY "rpc_owner_all" ON public.platform_assessment_attempts FOR ALL TO platform_rpc_owner USING (true) WITH CHECK (true);
  DROP POLICY IF EXISTS "rpc_owner_all" ON public.platform_certificates;
  CREATE POLICY "rpc_owner_all" ON public.platform_certificates FOR ALL TO platform_rpc_owner USING (true) WITH CHECK (true);

  -- Transfer core platform RPCs AND _platform_sanitize_event_payload consistently
  ALTER FUNCTION public._platform_assert_service_caller() OWNER TO platform_rpc_owner;
  ALTER FUNCTION public._platform_sanitize_event_payload(text, pg_catalog.jsonb) OWNER TO platform_rpc_owner;
  ALTER FUNCTION public._platform_recompute_entitlement_from_grants(uuid, timestamptz, text) OWNER TO platform_rpc_owner;
  ALTER FUNCTION public.platform_settle_order_atomic(uuid, text, text, text, text, int, text, text, text, boolean, pg_catalog.jsonb) OWNER TO platform_rpc_owner;
  ALTER FUNCTION public.platform_refund_order_atomic(uuid, text, text, text, int, text, text, text, text, boolean, pg_catalog.jsonb) OWNER TO platform_rpc_owner;
  ALTER FUNCTION public.platform_start_attempt_atomic(uuid, uuid) OWNER TO platform_rpc_owner;
  ALTER FUNCTION public.platform_submit_attempt_atomic(uuid, uuid, pg_catalog.jsonb, text) OWNER TO platform_rpc_owner;
  ALTER FUNCTION public.platform_issue_certificate_atomic(uuid, uuid, text) OWNER TO platform_rpc_owner;

  -- Transfer platform_has_active_entitlement ONLY when platform_rpc_owner holds BOTH
  -- USAGE on schema auth AND EXECUTE on auth.uid().
  IF v_can_transfer_entitlement_fn THEN
    ALTER FUNCTION public.platform_has_active_entitlement(uuid) OWNER TO platform_rpc_owner;
  ELSE
    RAISE NOTICE 'Retaining migration runner owner on public.platform_has_active_entitlement(uuid) (auth USAGE=%, auth.uid() EXECUTE=%).',
      v_has_auth_schema_usage, v_has_auth_uid_exec;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'Managed Supabase restricted platform_rpc_owner role, SET membership, or ownership assignment (%). Rolled back outer DO block to retain migration runner owner; post-exception verification DO block will assert final pg_proc.proowner and EXECUTE state.', SQLERRM;
END $$;

-- ==============================================================================
-- UNCONDITIONAL POST-EXCEPTION OWNERSHIP & PRIVILEGE VERIFICATION
-- Executes outside the exception-handling block so BOTH success and fallback
-- paths are verified directly against pg_proc.proowner and privilege catalogs.
-- ==============================================================================
DO $$
DECLARE
  v_sanitize_sig text := 'public._platform_sanitize_event_payload(text, pg_catalog.jsonb)';
  v_settle_sig text := 'public.platform_settle_order_atomic(uuid, text, text, text, text, int, text, text, text, boolean, pg_catalog.jsonb)';
  v_refund_sig text := 'public.platform_refund_order_atomic(uuid, text, text, text, int, text, text, text, text, boolean, pg_catalog.jsonb)';
  v_ent_sig text := 'public.platform_has_active_entitlement(uuid)';
  v_core_sigs text[] := ARRAY[
    'public._platform_assert_service_caller()',
    'public._platform_sanitize_event_payload(text, pg_catalog.jsonb)',
    'public._platform_recompute_entitlement_from_grants(uuid, timestamptz, text)',
    'public.platform_settle_order_atomic(uuid, text, text, text, text, int, text, text, text, boolean, pg_catalog.jsonb)',
    'public.platform_refund_order_atomic(uuid, text, text, text, int, text, text, text, text, boolean, pg_catalog.jsonb)',
    'public.platform_start_attempt_atomic(uuid, uuid)',
    'public.platform_submit_attempt_atomic(uuid, uuid, pg_catalog.jsonb, text)',
    'public.platform_issue_certificate_atomic(uuid, uuid, text)'
  ];
  v_privileged_only_sigs text[] := ARRAY[
    'public._platform_assert_service_caller()',
    'public._platform_sanitize_event_payload(text, pg_catalog.jsonb)',
    'public._platform_recompute_entitlement_from_grants(uuid, timestamptz, text)',
    'public.platform_settle_order_atomic(uuid, text, text, text, text, int, text, text, text, boolean, pg_catalog.jsonb)',
    'public.platform_refund_order_atomic(uuid, text, text, text, int, text, text, text, text, boolean, pg_catalog.jsonb)',
    'public.platform_start_attempt_atomic(uuid, uuid)',
    'public.platform_submit_attempt_atomic(uuid, uuid, pg_catalog.jsonb, text)',
    'public.platform_issue_certificate_atomic(uuid, uuid, text)'
  ];
  v_service_exec_sigs text[] := ARRAY[
    'public.platform_settle_order_atomic(uuid, text, text, text, text, int, text, text, text, boolean, pg_catalog.jsonb)',
    'public.platform_refund_order_atomic(uuid, text, text, text, int, text, text, text, text, boolean, pg_catalog.jsonb)',
    'public.platform_start_attempt_atomic(uuid, uuid)',
    'public.platform_submit_attempt_atomic(uuid, uuid, pg_catalog.jsonb, text)',
    'public.platform_issue_certificate_atomic(uuid, uuid, text)',
    'public.platform_has_active_entitlement(uuid)'
  ];
  v_fn_sig text;
  v_owner_name text;
  v_expected_core_owner text;
  v_sanitize_owner text;
  v_settle_owner text;
  v_refund_owner text;
  v_ent_owner text;
  v_role_is_safe boolean := false;
BEGIN
  SELECT pg_catalog.pg_get_userbyid(p.proowner) INTO v_sanitize_owner
  FROM pg_catalog.pg_proc p WHERE p.oid = v_sanitize_sig::regprocedure;
  SELECT pg_catalog.pg_get_userbyid(p.proowner) INTO v_settle_owner
  FROM pg_catalog.pg_proc p WHERE p.oid = v_settle_sig::regprocedure;
  SELECT pg_catalog.pg_get_userbyid(p.proowner) INTO v_refund_owner
  FROM pg_catalog.pg_proc p WHERE p.oid = v_refund_sig::regprocedure;
  SELECT pg_catalog.pg_get_userbyid(p.proowner) INTO v_ent_owner
  FROM pg_catalog.pg_proc p WHERE p.oid = v_ent_sig::regprocedure;

  IF v_settle_owner IS NULL OR v_refund_owner IS NULL OR v_sanitize_owner IS NULL OR v_ent_owner IS NULL THEN
    RAISE EXCEPTION 'PRIVILEGE_VERIFICATION_FAILED: One or more canonical platform RPCs are missing.';
  END IF;

  IF v_settle_owner IS DISTINCT FROM v_refund_owner THEN
    RAISE EXCEPTION 'PRIVILEGE_VERIFICATION_FAILED: Mixed core RPC ownership (settle=%, refund=%).',
      v_settle_owner, v_refund_owner;
  END IF;

  v_expected_core_owner := v_settle_owner;

  -- Verify all 8 core RPCs share one consistent owner (either platform_rpc_owner or fallback runner).
  FOREACH v_fn_sig IN ARRAY v_core_sigs LOOP
    SELECT pg_catalog.pg_get_userbyid(p.proowner) INTO v_owner_name
    FROM pg_catalog.pg_proc p
    WHERE p.oid = v_fn_sig::regprocedure;
    RAISE NOTICE 'Platform RPC owner check: % -> %', v_fn_sig, v_owner_name;
    IF v_owner_name IS DISTINCT FROM v_expected_core_owner THEN
      RAISE EXCEPTION 'PRIVILEGE_VERIFICATION_FAILED: % owner (%) does not match expected core owner (%).',
        v_fn_sig, v_owner_name, v_expected_core_owner;
    END IF;
  END LOOP;

  RAISE NOTICE 'Platform RPC owner check: % -> %', v_ent_sig, v_ent_owner;

  -- Verify dedicated owner role remains least-privileged when used.
  IF v_expected_core_owner = 'platform_rpc_owner' THEN
    SELECT (NOT r.rolsuper AND NOT r.rolcanlogin AND NOT r.rolbypassrls AND NOT r.rolcreatedb AND NOT r.rolcreaterole)
      INTO v_role_is_safe
    FROM pg_catalog.pg_roles r
    WHERE r.rolname = 'platform_rpc_owner';
    IF NOT COALESCE(v_role_is_safe, false) THEN
      RAISE EXCEPTION 'PRIVILEGE_VERIFICATION_FAILED: platform_rpc_owner must be NOLOGIN, NOSUPERUSER, NOBYPASSRLS, NOCREATEDB, NOCREATEROLE.';
    END IF;
  END IF;

  -- Verify actual owner of settle/refund RPCs can execute _platform_sanitize_event_payload.
  IF NOT pg_catalog.has_function_privilege(v_expected_core_owner, v_sanitize_sig, 'EXECUTE') THEN
    RAISE EXCEPTION 'PRIVILEGE_VERIFICATION_FAILED: % lacks EXECUTE on % (owner: %).',
      v_expected_core_owner, v_sanitize_sig, v_sanitize_owner;
  END IF;

  -- Verify actual owner of core RPCs has ALL required SELECT, INSERT, and UPDATE privileges
  -- on settlement/refund ledger tables (checked individually because comma-separated lists
  -- in has_table_privilege() match ANY privilege rather than ALL).
  IF NOT (
    pg_catalog.has_table_privilege(v_expected_core_owner, 'public.platform_orders', 'SELECT')
    AND pg_catalog.has_table_privilege(v_expected_core_owner, 'public.platform_orders', 'INSERT')
    AND pg_catalog.has_table_privilege(v_expected_core_owner, 'public.platform_orders', 'UPDATE')
    AND pg_catalog.has_table_privilege(v_expected_core_owner, 'public.platform_payment_events', 'SELECT')
    AND pg_catalog.has_table_privilege(v_expected_core_owner, 'public.platform_payment_events', 'INSERT')
    AND pg_catalog.has_table_privilege(v_expected_core_owner, 'public.platform_payment_events', 'UPDATE')
    AND pg_catalog.has_table_privilege(v_expected_core_owner, 'public.platform_entitlements', 'SELECT')
    AND pg_catalog.has_table_privilege(v_expected_core_owner, 'public.platform_entitlements', 'INSERT')
    AND pg_catalog.has_table_privilege(v_expected_core_owner, 'public.platform_entitlements', 'UPDATE')
    AND pg_catalog.has_table_privilege(v_expected_core_owner, 'public.platform_entitlement_grants', 'SELECT')
    AND pg_catalog.has_table_privilege(v_expected_core_owner, 'public.platform_entitlement_grants', 'INSERT')
    AND pg_catalog.has_table_privilege(v_expected_core_owner, 'public.platform_entitlement_grants', 'UPDATE')
  ) THEN
    RAISE EXCEPTION 'PRIVILEGE_VERIFICATION_FAILED: % lacks required SELECT, INSERT, and UPDATE privileges on core platform ledger tables.',
      v_expected_core_owner;
  END IF;

  -- Verify platform_has_active_entitlement owner holds BOTH auth schema USAGE and auth.uid() EXECUTE.
  IF NOT pg_catalog.has_schema_privilege(v_ent_owner, 'auth', 'USAGE')
     OR NOT pg_catalog.has_function_privilege(v_ent_owner, 'auth.uid()', 'EXECUTE') THEN
    RAISE EXCEPTION 'PRIVILEGE_VERIFICATION_FAILED: % lacks auth schema USAGE or auth.uid() EXECUTE required by %.',
      v_ent_owner, v_ent_sig;
  END IF;

  -- Verify anon and authenticated cannot execute privileged internal helpers or mutating RPCs.
  FOREACH v_fn_sig IN ARRAY v_privileged_only_sigs LOOP
    IF pg_catalog.has_function_privilege('anon', v_fn_sig, 'EXECUTE')
       OR pg_catalog.has_function_privilege('authenticated', v_fn_sig, 'EXECUTE') THEN
      RAISE EXCEPTION 'PRIVILEGE_VERIFICATION_FAILED: % must not be executable by anon or authenticated.',
        v_fn_sig;
    END IF;
  END LOOP;

  -- Verify service_role holds EXECUTE on all backend RPC entrypoints.
  FOREACH v_fn_sig IN ARRAY v_service_exec_sigs LOOP
    IF NOT pg_catalog.has_function_privilege('service_role', v_fn_sig, 'EXECUTE') THEN
      RAISE EXCEPTION 'PRIVILEGE_VERIFICATION_FAILED: service_role lacks EXECUTE on %.',
        v_fn_sig;
    END IF;
  END LOOP;

  RAISE NOTICE 'Platform RPC verification passed (core owner=%, entitlement helper owner=%).',
    v_expected_core_owner, v_ent_owner;
END $$;

COMMIT;
