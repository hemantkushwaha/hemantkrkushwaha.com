/**
 * Static Schema & Security Policy Verification for Phase 1 Global Paid Platform Migration.
 * NOTE: Validates the SQL artifact on disk ONLY — does NOT execute SQL against Supabase.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

function runSchemaTests() {
  console.log('Running Platform Phase 1 SQL Schema Static Security Tests...');

  const sqlPath = path.join(
    process.cwd(),
    'supabase/migrations/20261219000000_global_paid_platform_schema.sql'
  );
  assert.ok(fs.existsSync(sqlPath), 'Migration file must exist');
  const sql = fs.readFileSync(sqlPath, 'utf8');

  // 1. All 11 isolated platform_* tables exist
  const expectedTables = [
    'platform_profiles',
    'platform_products',
    'platform_product_resources',
    'platform_assessments',
    'platform_assessment_questions',
    'platform_orders',
    'platform_payment_events',
    'platform_entitlements',
    'platform_entitlement_grants',
    'platform_assessment_attempts',
    'platform_certificates',
  ];
  for (const t of expectedTables) {
    assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${t}\\b`), `Missing table ${t}`);
    assert.match(sql, new RegExp(`ALTER TABLE public\\.${t} ENABLE ROW LEVEL SECURITY;`), `Missing RLS on ${t}`);
  }
  console.log(`✓ 1. Verified all ${expectedTables.length} isolated platform_* tables with RLS enabled`);

  // 2. Invalid pg_catalog-prefixed SQL syntax keywords must NEVER appear
  for (const bad of ['pg_catalog.nullif', 'pg_catalog.coalesce', 'pg_catalog.trim', 'pg_catalog.greatest', 'pg_catalog.least', 'pg_catalog.case']) {
    assert.ok(!sql.toLowerCase().includes(bad), `Invalid PostgreSQL syntax found: ${bad}`);
  }
  console.log('✓ 2. Verified zero invalid pg_catalog-prefixed SQL grammar keywords');

  // 3. No boolean GET DIAGNOSTICS assignments
  assert.doesNotMatch(sql, /GET DIAGNOSTICS\s+v_(?:event_inserted|revoked)\s*=\s*ROW_COUNT/i);
  assert.match(sql, /GET DIAGNOSTICS v_rows = ROW_COUNT;/);
  console.log('✓ 3. Verified integer ROW_COUNT variable usage');

  // 4. Unsafe search_path order must NEVER appear; every function sets pg_catalog, pg_temp
  assert.doesNotMatch(sql, /SET search_path\s*=\s*public/i);
  const searchPathMatches = sql.match(/SET search_path\s*=\s*pg_catalog,\s*pg_temp/gi) || [];
  assert.ok(searchPathMatches.length >= 12, `Expected >= 12 hardened search_path clauses, found ${searchPathMatches.length}`);
  console.log(`✓ 4. Verified ${searchPathMatches.length} hardened SET search_path = pg_catalog, pg_temp clauses`);

  // 5. Legacy overloaded signatures dropped before canonical 11-param settle/refund RPCs
  assert.match(sql, /DROP FUNCTION IF EXISTS public\.platform_settle_order_atomic\(uuid, text, text, text, int, text, text, text, pg_catalog\.jsonb\);/);
  assert.match(sql, /DROP FUNCTION IF EXISTS public\.platform_refund_order_atomic\(uuid, text, text, text, text, text, pg_catalog\.jsonb\);/);
  assert.match(sql, /DROP FUNCTION IF EXISTS public\.platform_refund_order_atomic\(uuid, text, text, text, int, text, text, text, pg_catalog\.jsonb\);/);
  assert.match(sql, /DROP FUNCTION IF EXISTS public\.platform_refund_order_atomic\(uuid, text, text, text, int, text, text, text, text, pg_catalog\.jsonb\);/);
  console.log('✓ 5. Verified legacy overloaded RPC signatures are dropped');

  // 6. Strict service_role-only grants on mutating RPCs & internal helpers
  for (const fnSig of [
    'public._platform_assert_service_caller()',
    'public._platform_sanitize_event_payload(text, pg_catalog.jsonb)',
    'public._platform_recompute_entitlement_from_grants(uuid, timestamptz, text)',
    'public.platform_settle_order_atomic(uuid, text, text, text, text, int, text, text, text, boolean, pg_catalog.jsonb)',
    'public.platform_refund_order_atomic(uuid, text, text, text, int, text, text, text, text, boolean, pg_catalog.jsonb)',
    'public.platform_start_attempt_atomic(uuid, uuid)',
    'public.platform_submit_attempt_atomic(uuid, uuid, pg_catalog.jsonb, text)',
    'public.platform_issue_certificate_atomic(uuid, uuid, text)',
  ]) {
    assert.ok(sql.includes(`REVOKE ALL ON FUNCTION ${fnSig} FROM PUBLIC, anon, authenticated;`), `Missing REVOKE on ${fnSig}`);
  }
  console.log('✓ 6. Verified REVOKE ALL FROM PUBLIC, anon, authenticated on all privileged functions');

  // 7. Key accounting, privacy, immutability & isolation guards
  assert.match(sql, /pg_catalog\.pg_column_size\(payload\) <= 4096/);
  assert.match(sql, /WHERE gateway_refund_id IS NOT NULL\s+AND processing_status IN \('received', 'processed'\)/);
  assert.match(sql, /ON DELETE RESTRICT/);
  assert.match(sql, /review_note IS NULL OR pg_catalog\.length\(review_note\) <= 2000/);
  assert.match(sql, /'originalOrderRequiresFacultyReview'/);
  assert.match(sql, /'incomingOrderRequiresFacultyReview'/);
  assert.match(sql, /p_signature_verified IS DISTINCT FROM true/);
  assert.match(sql, /Standalone role claim without request\.jwt\.claims rejected/);
  assert.match(sql, /Contradictory JWT role claims/);
  assert.doesNotMatch(sql, /ALTER TABLE public\.student_profiles/i);
  assert.doesNotMatch(sql, /ALTER TABLE public\.approved_student_roster/i);
  assert.doesNotMatch(sql, /storage\.buckets/i);
  assert.doesNotMatch(sql, /storage\.objects/i);
  console.log('✓ 7. Verified payload cap, partial refund index, RESTRICT FKs, B1 states, signature guard, and zero LMS/storage changes');

  // 8. Post-audit targeted regression checks (H1, H2, M1, M2) — static artifact verification only
  // H1: _platform_sanitize_event_payload ownership transferred to platform_rpc_owner & never granted to PUBLIC/anon/authenticated
  assert.match(
    sql,
    /ALTER FUNCTION public\._platform_sanitize_event_payload\(text, pg_catalog\.jsonb\) OWNER TO platform_rpc_owner;/
  );
  assert.doesNotMatch(
    sql,
    /GRANT EXECUTE ON FUNCTION public\._platform_sanitize_event_payload\([^)]+\) TO\s+(?:PUBLIC|anon|authenticated)/i
  );

  // H2: Split anon and authenticated SELECT policies; anon policies must not call lms_is_faculty or platform_has_active_entitlement
  const anonProductsPolicy = sql.match(
    /CREATE POLICY "products_anon_published_read"[\s\S]*?;/
  );
  assert.ok(anonProductsPolicy, 'Missing products_anon_published_read policy');
  assert.match(anonProductsPolicy[0], /FOR SELECT TO anon USING \(status = 'published'\);/);
  assert.doesNotMatch(anonProductsPolicy[0], /lms_is_faculty|platform_has_active_entitlement/);

  const anonResPolicy = sql.match(
    /CREATE POLICY "prod_res_anon_preview_read"[\s\S]*?;/
  );
  assert.ok(anonResPolicy, 'Missing prod_res_anon_preview_read policy');
  assert.match(anonResPolicy[0], /FOR SELECT TO anon\s+USING \(is_published = true AND is_preview = true\);/);
  assert.doesNotMatch(anonResPolicy[0], /lms_is_faculty|platform_has_active_entitlement/);

  assert.match(sql, /CREATE POLICY "products_auth_read"[\s\S]*?FOR SELECT TO authenticated/);
  assert.match(sql, /CREATE POLICY "prod_res_auth_read"[\s\S]*?FOR SELECT TO authenticated/);

  // M1 / F1 / F2: PG 16+ SET membership, isolated auth schema USAGE + auth.uid() EXECUTE check,
  // documented rerun strategy, and separate unconditional post-exception verification DO block.
  assert.match(sql, /server_version_num[\s\S]*?>=\s*160000[\s\S]*?pg_has_role\(CURRENT_USER,\s*'platform_rpc_owner',\s*'SET'\)/);
  assert.match(sql, /GRANT platform_rpc_owner TO %I WITH INHERIT FALSE, SET TRUE/);
  assert.match(sql, /SET LOCAL ROLE platform_rpc_owner;/);
  assert.match(sql, /BEGIN\s+GRANT USAGE ON SCHEMA auth TO platform_rpc_owner;\s+GRANT EXECUTE ON FUNCTION auth\.uid\(\) TO platform_rpc_owner;\s+EXCEPTION WHEN insufficient_privilege THEN/);
  assert.match(sql, /has_schema_privilege\('platform_rpc_owner', 'auth', 'USAGE'\)/);
  assert.match(sql, /has_function_privilege\('platform_rpc_owner', 'auth\.uid\(\)', 'EXECUTE'\)/);
  assert.match(sql, /v_can_transfer_entitlement_fn[\s\S]*?v_has_auth_schema_usage[\s\S]*?AND[\s\S]*?v_has_auth_uid_exec/);
  assert.match(sql, /EXCEPTION WHEN insufficient_privilege THEN[\s\S]*?END \$\$;\s*--[\s\S]*?UNCONDITIONAL POST-EXCEPTION OWNERSHIP & PRIVILEGE VERIFICATION[\s\S]*?DO \$\$/);
  assert.doesNotMatch(sql, /has_table_privilege\([^)]*'SELECT,\s*INSERT,\s*UPDATE'/i);
  assert.match(sql, /PRIVILEGE_VERIFICATION_FAILED: % lacks EXECUTE/);
  assert.match(sql, /PRIVILEGE_VERIFICATION_FAILED: % lacks auth schema USAGE or auth\.uid\(\) EXECUTE/);
  assert.match(sql, /Platform RPC owner check:/);

  // M2: Grant-ledger certificate eligibility check (not solely last_order_id)
  assert.match(
    sql,
    /FROM public\.platform_entitlement_grants peg\s+JOIN public\.platform_orders po ON po\.id = peg\.order_id[\s\S]*?AND peg\.status = 'active'[\s\S]*?AND po\.status = 'paid'/
  );
  assert.doesNotMatch(sql, /SELECT \* INTO v_last_order FROM public\.platform_orders WHERE id = v_ent\.last_order_id;/);
  console.log('✓ 8. Verified post-audit SQL fixes: H1, H2, M1/F1 (PG 16+ & post-exception verifier), F2 (auth USAGE+EXECUTE), M2');

  console.log('\nPLATFORM SCHEMA STATIC TESTS PASSED (SQL NOT EXECUTED AGAINST DB).');
}

runSchemaTests();
