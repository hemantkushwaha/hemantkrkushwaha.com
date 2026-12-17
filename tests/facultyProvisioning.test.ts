/**
 * Faculty Provisioning SQL & Identity-Collision Prevention Test Suite
 *
 * Verifies:
 * 1. Exact SQL contract in `supabase/manual_faculty_provisioning.sql` (explicit COUNT(*)
 *    collision detection, INTO STRICT, zero LIMIT 1 on profile/auth lookup, zero
 *    course_enrollments inserts, student rejection, admin preservation, explicit placeholders).
 * 2. Schema uniqueness audit on `20261215000000_generative_ai_lms_schema.sql`
 *    (`auth_user_id UNIQUE` vs case-sensitive `email UNIQUE`).
 * 3. All 6 provisioning scenarios against a PostgreSQL-contract provisioning simulator
 *    and `LmsStore` + `InMemoryPgHarness`:
 *      a) No matching profile -> creates faculty profile with 0 course_enrollments.
 *      b) Exactly one matching faculty profile -> safe idempotent metadata refresh.
 *      c) Existing student profile -> rejected with PRIVILEGE_ESCALATION_BLOCKED (42501).
 *      d) Existing admin profile -> role = 'admin' preserved, safe metadata refreshed.
 *      e) Email matches one profile while auth_user_id matches another -> IDENTITY_COLLISION.
 *      f) Multiple matching profiles (e.g., case-variant emails) -> IDENTITY_COLLISION.
 *
 * Run with: npx tsx tests/facultyProvisioning.test.ts
 */

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { LmsStore } from '../src/server/services/lmsStore.js';
import { InMemoryPgHarness } from './helpers/inMemoryPgHarness.js';

interface SimAuthUser {
  id: string;
  email: string;
  email_confirmed_at: string | null;
}

interface SimProfileRow {
  id: string;
  auth_user_id: string;
  role: 'student' | 'faculty' | 'admin';
  university_roll_number: string | null;
  full_name: string;
  email: string;
  mobile_number: string;
  account_status: 'active' | 'inactive' | 'pending_verification';
  email_verified: boolean;
  mobile_verified: boolean;
  updated_at: string;
}

interface SimEnrollmentRow {
  student_id: string;
  course_code: 'CSE407' | 'CSE407P';
  section: string;
}

class ProvisioningSqlError extends Error {
  constructor(
    public readonly sqlstate: string,
    message: string
  ) {
    super(message);
  }
}

/**
 * Faithful in-process simulator of `supabase/manual_faculty_provisioning.sql`
 * honoring `student_profiles.auth_user_id UNIQUE` and raw case-sensitive `email UNIQUE`.
 */
function executeProvisioningContract(
  state: {
    authUsers: SimAuthUser[];
    profiles: SimProfileRow[];
    enrollments: SimEnrollmentRow[];
  },
  inputs: {
    email: string;
    fullName: string;
    mobileNumber: string;
  }
): { action: 'inserted' | 'updated_faculty' | 'preserved_admin'; profile: SimProfileRow } {
  const vFacultyEmail = inputs.email.trim().toLowerCase();
  const vFacultyName = inputs.fullName.trim();
  const vFacultyMobile = inputs.mobileNumber.trim();

  // 1. Placeholder / input guards
  if (
    vFacultyEmail === '' ||
    vFacultyEmail.includes('<replace_with_') ||
    !vFacultyEmail.includes('@')
  ) {
    throw new ProvisioningSqlError(
      '22023',
      'INVALID_INPUT: Replace <REPLACE_WITH_FACULTY_EMAIL> with the confirmed faculty email.'
    );
  }
  if (vFacultyName === '' || vFacultyName.toUpperCase().includes('<REPLACE_WITH_')) {
    throw new ProvisioningSqlError(
      '22023',
      "INVALID_INPUT: Replace <REPLACE_WITH_FACULTY_FULL_NAME> with the faculty member's real full name."
    );
  }
  if (vFacultyMobile === '' || vFacultyMobile.toUpperCase().includes('<REPLACE_WITH_')) {
    throw new ProvisioningSqlError(
      '22023',
      "INVALID_INPUT: Replace <REPLACE_WITH_FACULTY_MOBILE_NUMBER> with the faculty member's real mobile number."
    );
  }

  // 2. Verify auth.users uniqueness and email confirmation
  const authMatches = state.authUsers.filter(
    (u) => u.email.trim().toLowerCase() === vFacultyEmail
  );
  if (authMatches.length === 0) {
    throw new ProvisioningSqlError(
      'P0002',
      `AUTH_USER_NOT_FOUND: Create the faculty user in Supabase Authentication -> Users for ${vFacultyEmail} first.`
    );
  }
  if (authMatches.length > 1) {
    throw new ProvisioningSqlError(
      '42501',
      `IDENTITY_COLLISION: Multiple auth.users rows (${authMatches.length} rows) match normalized email ${vFacultyEmail}.`
    );
  }
  const authUser = authMatches[0];
  if (!authUser.email_confirmed_at) {
    throw new ProvisioningSqlError(
      '42501',
      `AUTH_EMAIL_UNCONFIRMED: Confirm email for ${vFacultyEmail} in Supabase Authentication before provisioning faculty profile.`
    );
  }

  // 3. Explicit collision detection across auth_user_id OR normalized email (NO LIMIT 1)
  const matchingProfiles = state.profiles.filter(
    (sp) =>
      sp.auth_user_id === authUser.id || sp.email.trim().toLowerCase() === vFacultyEmail
  );

  if (matchingProfiles.length > 1) {
    throw new ProvisioningSqlError(
      '42501',
      `IDENTITY_COLLISION: Multiple student_profiles rows (${matchingProfiles.length} rows) match auth_user_id (${authUser.id}) or normalized email (${vFacultyEmail}).`
    );
  }

  if (matchingProfiles.length === 1) {
    const existing = matchingProfiles[0];

    if (
      existing.auth_user_id !== authUser.id ||
      existing.email.trim().toLowerCase() !== vFacultyEmail
    ) {
      throw new ProvisioningSqlError(
        '42501',
        `IDENTITY_MISMATCH: Existing profile (${existing.id}) does not align on both auth_user_id and normalized email.`
      );
    }

    if (existing.role === 'student') {
      throw new ProvisioningSqlError(
        '42501',
        `PRIVILEGE_ESCALATION_BLOCKED: Existing student profile (${existing.id}) for ${vFacultyEmail} cannot be converted to faculty.`
      );
    }

    if (existing.role === 'admin') {
      existing.full_name = vFacultyName;
      existing.mobile_number = vFacultyMobile;
      existing.account_status = 'active';
      existing.email_verified = true;
      existing.updated_at = new Date().toISOString();
      return { action: 'preserved_admin', profile: { ...existing } };
    }

    if (existing.role === 'faculty') {
      existing.full_name = vFacultyName;
      existing.mobile_number = vFacultyMobile;
      existing.account_status = 'active';
      existing.email_verified = true;
      existing.updated_at = new Date().toISOString();
      return { action: 'updated_faculty', profile: { ...existing } };
    }

    throw new ProvisioningSqlError('42501', `UNSUPPORTED_ROLE: Unexpected role ${existing.role}`);
  }

  // 4. Enforce schema UNIQUE constraints (auth_user_id, exact email) & insert without course_enrollments
  if (state.profiles.some((p) => p.auth_user_id === authUser.id)) {
    throw new ProvisioningSqlError('23505', 'duplicate key value violates unique constraint student_profiles_auth_user_id_key');
  }
  if (state.profiles.some((p) => p.email === vFacultyEmail)) {
    throw new ProvisioningSqlError('23505', 'duplicate key value violates unique constraint student_profiles_email_key');
  }

  const inserted: SimProfileRow = {
    id: crypto.randomUUID(),
    auth_user_id: authUser.id,
    role: 'faculty',
    university_roll_number: null,
    full_name: vFacultyName,
    email: vFacultyEmail,
    mobile_number: vFacultyMobile,
    account_status: 'active',
    email_verified: true,
    mobile_verified: false,
    updated_at: new Date().toISOString(),
  };
  state.profiles.push(inserted);
  return { action: 'inserted', profile: { ...inserted } };
}

async function runTests() {
  console.log('Running Faculty Provisioning SQL & Identity-Collision Prevention Tests...\n');

  // =========================================================================
  // 1. Static SQL Contract & Schema Uniqueness Audit
  // =========================================================================
  const sqlPath = path.resolve(process.cwd(), 'supabase/manual_faculty_provisioning.sql');
  const sql = fs.readFileSync(sqlPath, 'utf-8');
  const schemaPath = path.resolve(
    process.cwd(),
    'supabase/migrations/20261215000000_generative_ai_lms_schema.sql'
  );
  const schemaSql = fs.readFileSync(schemaPath, 'utf-8');

  const sqlWithoutComments = sql.replace(/--.*$/gm, '');
  assert.equal(
    /LIMIT\s+1/i.test(sqlWithoutComments),
    false,
    'Provisioning SQL must NOT use LIMIT 1 on identity lookups'
  );
  assert.ok(sql.includes('SELECT COUNT(*)'), 'Must explicitly count matching rows');
  assert.ok(sql.includes('v_match_count > 1'), 'Must branch explicitly when multiple rows match');
  assert.ok(sql.includes('IDENTITY_COLLISION'), 'Must raise explicit IDENTITY_COLLISION error');
  assert.ok(sql.includes('IDENTITY_MISMATCH'), 'Must guard against partial auth_user_id/email mismatch');
  assert.ok(sql.includes('INTO STRICT'), 'Single-row lookup must use INTO STRICT');
  assert.ok(sql.includes('PRIVILEGE_ESCALATION_BLOCKED'), 'Must reject existing student profiles');
  assert.ok(sql.includes('pg_advisory_xact_lock'), 'Must serialize concurrent provisioning via advisory lock');
  assert.ok(sql.includes("v_existing_role = 'admin'"), 'Must preserve existing admin role');
  assert.ok(sql.includes("v_existing_role = 'faculty'"), 'Must safely refresh matching faculty profile');
  assert.equal(
    /INSERT\s+INTO\s+public\.course_enrollments/i.test(sql),
    false,
    'Provisioning SQL must NEVER insert faculty rows into course_enrollments'
  );
  assert.equal(
    /ON\s+CONFLICT/i.test(sql),
    false,
    'Provisioning SQL must NEVER use ON CONFLICT role mutation'
  );
  assert.ok(
    sql.includes('<REPLACE_WITH_FACULTY_EMAIL>') &&
      sql.includes('<REPLACE_WITH_FACULTY_FULL_NAME>') &&
      sql.includes('<REPLACE_WITH_FACULTY_MOBILE_NUMBER>'),
    'All user-supplied values must be explicit placeholders'
  );
  assert.equal(
    /\+919999999999/.test(sql),
    false,
    'Provisioning SQL must not contain fake phone numbers'
  );

  // Confirm schema facts documented for report
  assert.ok(
    schemaSql.includes('auth_user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE'),
    'Schema enforces UNIQUE on auth_user_id'
  );
  assert.ok(
    schemaSql.includes('email text NOT NULL UNIQUE'),
    'Schema has raw UNIQUE on email (case-sensitive, not normalized lower(trim(email)))'
  );
  console.log('✓ 1. Verified provisioning SQL contract (zero LIMIT 1, explicit COUNT(*), STRICT, zero course_enrollments)');

  // =========================================================================
  // 2. Placeholder & Unconfirmed Auth User Rejections
  // =========================================================================
  assert.throws(
    () =>
      executeProvisioningContract(
        { authUsers: [], profiles: [], enrollments: [] },
        {
          email: '<REPLACE_WITH_FACULTY_EMAIL>',
          fullName: 'Prof. Test',
          mobileNumber: '+919876543210',
        }
      ),
    /INVALID_INPUT/
  );
  assert.throws(
    () =>
      executeProvisioningContract(
        {
          authUsers: [
            { id: 'auth-unconf', email: 'prof@university.edu', email_confirmed_at: null },
          ],
          profiles: [],
          enrollments: [],
        },
        {
          email: 'prof@university.edu',
          fullName: 'Prof. Test',
          mobileNumber: '+919876543210',
        }
      ),
    /AUTH_EMAIL_UNCONFIRMED/
  );
  console.log('✓ 2. Verified placeholder & unconfirmed email guards');

  // =========================================================================
  // 3. Case 1: No Matching Profile -> Creates Faculty Without Course Enrollments
  // =========================================================================
  const facAuthId = 'auth-fac-001';
  const stateNoMatch = {
    authUsers: [
      { id: facAuthId, email: 'Prof.Hemant@University.edu', email_confirmed_at: '2026-12-16T00:00:00Z' },
    ],
    profiles: [] as SimProfileRow[],
    enrollments: [] as SimEnrollmentRow[],
  };
  const res1 = executeProvisioningContract(stateNoMatch, {
    email: 'prof.hemant@university.edu',
    fullName: 'Prof. Hemant Kr. Kushwaha',
    mobileNumber: '+919811112222',
  });
  assert.equal(res1.action, 'inserted');
  assert.equal(res1.profile.role, 'faculty');
  assert.equal(res1.profile.auth_user_id, facAuthId);
  assert.equal(res1.profile.email, 'prof.hemant@university.edu');
  assert.equal(res1.profile.university_roll_number, null);
  assert.equal(stateNoMatch.profiles.length, 1);
  assert.equal(
    stateNoMatch.enrollments.length,
    0,
    'Faculty provisioning must insert ZERO course_enrollments rows'
  );
  console.log('✓ 3. Case 1 passed: No matching profile creates faculty profile with 0 course_enrollments');

  // =========================================================================
  // 4. Case 2: Exactly One Matching Faculty Profile -> Idempotent Metadata Refresh
  // =========================================================================
  const originalProfileId = res1.profile.id;
  const res2 = executeProvisioningContract(stateNoMatch, {
    email: 'PROF.HEMANT@UNIVERSITY.EDU',
    fullName: 'Dr. Hemant Kr. Kushwaha',
    mobileNumber: '+919811113333',
  });
  assert.equal(res2.action, 'updated_faculty');
  assert.equal(res2.profile.id, originalProfileId, 'Profile ID must remain unchanged');
  assert.equal(res2.profile.auth_user_id, facAuthId);
  assert.equal(res2.profile.role, 'faculty');
  assert.equal(res2.profile.full_name, 'Dr. Hemant Kr. Kushwaha');
  assert.equal(res2.profile.mobile_number, '+919811113333');
  assert.equal(stateNoMatch.profiles.length, 1);
  assert.equal(stateNoMatch.enrollments.length, 0);
  console.log('✓ 4. Case 2 passed: Exactly one matching faculty profile refreshes metadata idempotently');

  // =========================================================================
  // 5. Case 3: Existing Student Profile Rejection
  // =========================================================================
  const stuAuthId = 'auth-stu-001';
  const stateStudent = {
    authUsers: [
      { id: stuAuthId, email: 'student@university.edu', email_confirmed_at: '2026-12-16T00:00:00Z' },
    ],
    profiles: [
      {
        id: 'prof-stu-001',
        auth_user_id: stuAuthId,
        role: 'student' as const,
        university_roll_number: '23DS001',
        full_name: 'Aarav Sharma',
        email: 'student@university.edu',
        mobile_number: '+919800000001',
        account_status: 'active' as const,
        email_verified: true,
        mobile_verified: false,
        updated_at: '2026-12-15T00:00:00Z',
      },
    ],
    enrollments: [{ student_id: 'prof-stu-001', course_code: 'CSE407' as const, section: 'A' }],
  };
  assert.throws(
    () =>
      executeProvisioningContract(stateStudent, {
        email: 'student@university.edu',
        fullName: 'Attempted Escalation',
        mobileNumber: '+919800000001',
      }),
    (err: unknown) =>
      err instanceof ProvisioningSqlError &&
      err.sqlstate === '42501' &&
      err.message.includes('PRIVILEGE_ESCALATION_BLOCKED')
  );
  assert.equal(stateStudent.profiles[0].role, 'student', 'Student role must NEVER be modified');
  assert.equal(stateStudent.profiles[0].full_name, 'Aarav Sharma');
  console.log('✓ 5. Case 3 passed: Existing student profile rejected with 42501 PRIVILEGE_ESCALATION_BLOCKED');

  // =========================================================================
  // 6. Case 4: Existing Admin Role Preservation
  // =========================================================================
  const adminAuthId = 'auth-adm-001';
  const stateAdmin = {
    authUsers: [
      { id: adminAuthId, email: 'admin@university.edu', email_confirmed_at: '2026-12-16T00:00:00Z' },
    ],
    profiles: [
      {
        id: 'prof-adm-001',
        auth_user_id: adminAuthId,
        role: 'admin' as const,
        university_roll_number: null,
        full_name: 'Original Admin',
        email: 'admin@university.edu',
        mobile_number: '+919800000010',
        account_status: 'inactive' as const,
        email_verified: true,
        mobile_verified: false,
        updated_at: '2026-12-15T00:00:00Z',
      },
    ],
    enrollments: [] as SimEnrollmentRow[],
  };
  const res4 = executeProvisioningContract(stateAdmin, {
    email: 'admin@university.edu',
    fullName: 'Updated Admin Name',
    mobileNumber: '+919800000011',
  });
  assert.equal(res4.action, 'preserved_admin');
  assert.equal(res4.profile.role, 'admin', 'Existing admin role must NOT be downgraded to faculty');
  assert.equal(res4.profile.full_name, 'Updated Admin Name');
  assert.equal(res4.profile.account_status, 'active');
  assert.equal(stateAdmin.enrollments.length, 0);
  console.log('✓ 6. Case 4 passed: Existing admin role preserved without downgrade or enrollment insertion');

  // =========================================================================
  // 7. Case 5: Email Matches One Profile While auth_user_id Matches Another Profile
  // =========================================================================
  const splitAuthId = 'auth-split-1';
  const otherAuthId = 'auth-split-2';
  const stateSplitCollision = {
    authUsers: [
      { id: splitAuthId, email: 'faculty@university.edu', email_confirmed_at: '2026-12-16T00:00:00Z' },
    ],
    profiles: [
      {
        id: 'prof-split-a',
        auth_user_id: splitAuthId, // matches auth_user_id
        role: 'faculty' as const,
        university_roll_number: null,
        full_name: 'Profile A (auth match)',
        email: 'legacy-email@university.edu',
        mobile_number: '+919800000020',
        account_status: 'active' as const,
        email_verified: true,
        mobile_verified: false,
        updated_at: '2026-12-15T00:00:00Z',
      },
      {
        id: 'prof-split-b',
        auth_user_id: otherAuthId,
        role: 'student' as const,
        university_roll_number: '23DS099',
        full_name: 'Profile B (email match)',
        email: 'faculty@university.edu', // matches email
        mobile_number: '+919800000021',
        account_status: 'active' as const,
        email_verified: true,
        mobile_verified: false,
        updated_at: '2026-12-15T00:00:00Z',
      },
    ],
    enrollments: [] as SimEnrollmentRow[],
  };
  const snapshotSplit = JSON.stringify(stateSplitCollision.profiles);
  assert.throws(
    () =>
      executeProvisioningContract(stateSplitCollision, {
        email: 'faculty@university.edu',
        fullName: 'Should Fail',
        mobileNumber: '+919800000022',
      }),
    (err: unknown) =>
      err instanceof ProvisioningSqlError &&
      err.sqlstate === '42501' &&
      err.message.includes('IDENTITY_COLLISION')
  );
  assert.equal(
    JSON.stringify(stateSplitCollision.profiles),
    snapshotSplit,
    'Split identity collision must abort without modifying any row'
  );
  console.log('✓ 7. Case 5 passed: Split match (email on one row, auth_user_id on another) fails safely with IDENTITY_COLLISION');

  // =========================================================================
  // 8. Case 6: Multiple Matching Profiles (e.g., Case-Variant Emails) & Mismatch Fail Safely
  // =========================================================================
  const multiAuthId1 = 'auth-multi-1';
  const multiAuthId2 = 'auth-multi-2';
  const stateMultiEmailCollision = {
    authUsers: [
      { id: multiAuthId1, email: 'faculty@university.edu', email_confirmed_at: '2026-12-16T00:00:00Z' },
    ],
    profiles: [
      {
        id: 'prof-multi-1',
        auth_user_id: multiAuthId1,
        role: 'faculty' as const,
        university_roll_number: null,
        full_name: 'Lowercase Row',
        email: 'faculty@university.edu',
        mobile_number: '+919800000030',
        account_status: 'active' as const,
        email_verified: true,
        mobile_verified: false,
        updated_at: '2026-12-15T00:00:00Z',
      },
      {
        id: 'prof-multi-2',
        auth_user_id: multiAuthId2,
        role: 'faculty' as const,
        university_roll_number: null,
        full_name: 'Mixed-Case Duplicate Row',
        email: 'Faculty@University.edu',
        mobile_number: '+919800000031',
        account_status: 'active' as const,
        email_verified: true,
        mobile_verified: false,
        updated_at: '2026-12-15T00:00:00Z',
      },
    ],
    enrollments: [] as SimEnrollmentRow[],
  };
  const snapshotMulti = JSON.stringify(stateMultiEmailCollision.profiles);
  assert.throws(
    () =>
      executeProvisioningContract(stateMultiEmailCollision, {
        email: 'faculty@university.edu',
        fullName: 'Should Fail',
        mobileNumber: '+919800000032',
      }),
    (err: unknown) =>
      err instanceof ProvisioningSqlError &&
      err.sqlstate === '42501' &&
      err.message.includes('IDENTITY_COLLISION')
  );
  assert.equal(
    JSON.stringify(stateMultiEmailCollision.profiles),
    snapshotMulti,
    'Multiple matching profiles must abort without modifying any row'
  );

  // Single-row partial mismatch (same email, different auth_user_id) also fails safely
  const stateSingleMismatch = {
    authUsers: [
      { id: 'auth-new', email: 'faculty@university.edu', email_confirmed_at: '2026-12-16T00:00:00Z' },
    ],
    profiles: [
      {
        id: 'prof-other-auth',
        auth_user_id: 'auth-different',
        role: 'faculty' as const,
        university_roll_number: null,
        full_name: 'Different Auth Row',
        email: 'faculty@university.edu',
        mobile_number: '+919800000040',
        account_status: 'active' as const,
        email_verified: true,
        mobile_verified: false,
        updated_at: '2026-12-15T00:00:00Z',
      },
    ],
    enrollments: [] as SimEnrollmentRow[],
  };
  assert.throws(
    () =>
      executeProvisioningContract(stateSingleMismatch, {
        email: 'faculty@university.edu',
        fullName: 'Should Fail',
        mobileNumber: '+919800000041',
      }),
    (err: unknown) =>
      err instanceof ProvisioningSqlError &&
      err.sqlstate === '42501' &&
      err.message.includes('IDENTITY_MISMATCH')
  );
  console.log('✓ 8. Case 6 passed: Multiple matching profiles (case-variant emails) & single-row mismatch fail safely');

  // =========================================================================
  // 9. Runtime Store Role-Based Faculty & Admin Verification (Zero Enrollments)
  // =========================================================================
  const harness = new InMemoryPgHarness();
  const store = new LmsStore({ repository: harness });
  harness.seedTestAccountForAuth({
    role: 'admin',
    email: 'admin.runtime@university.edu',
    password: 'AdminPassword!26',
    fullName: 'Runtime Admin',
    accountStatus: 'active',
    emailVerified: true,
  });
  const adminAuth = await store.loginFaculty('admin.runtime@university.edu', 'AdminPassword!26');
  assert.equal(adminAuth.user.role, 'admin', 'Admin role preserved on faculty login');
  assert.deepEqual(adminAuth.user.enrollments, [], 'Admin has 0 student enrollments');
  assert.equal(store.isEnrolled(adminAuth.user, 'CSE407'), true, 'Admin accesses CSE407 by role');
  assert.equal(store.isEnrolled(adminAuth.user, 'CSE407P'), true, 'Admin accesses CSE407P by role');
  console.log('✓ 9. Verified runtime role-based access for admin/faculty with zero enrollments');

  // =========================================================================
  // 10. Normalized Email Uniqueness Additive Migration Contract & Simulation
  // =========================================================================
  const normMigPath = path.resolve(
    process.cwd(),
    'supabase/migrations/20261216010000_student_profiles_normalized_email_unique.sql'
  );
  const normMigSql = fs.readFileSync(normMigPath, 'utf-8');
  const normMigNoComments = normMigSql.replace(/--.*$/gm, '');

  assert.ok(
    /GROUP\s+BY\s+lower\(trim\(email\)\)[\s\S]*?HAVING\s+COUNT\(\*\)\s*>\s*1/i.test(normMigNoComments),
    'Additive migration must run preflight GROUP BY lower(trim(email)) HAVING COUNT(*) > 1 check'
  );
  assert.ok(
    normMigNoComments.includes('NORMALIZED_EMAIL_DUPLICATES_FOUND') &&
      /RAISE\s+EXCEPTION/i.test(normMigNoComments),
    'Additive migration must abort with explicit error when duplicates exist'
  );
  assert.ok(
    /CREATE\s+UNIQUE\s+INDEX\s+IF\s+NOT\s+EXISTS\s+idx_student_profiles_email_normalized_unique\s+ON\s+public\.student_profiles\s*\(\s*lower\(trim\(email\)\)\s*\)/i.test(
      normMigNoComments
    ),
    'Additive migration must idempotently create idx_student_profiles_email_normalized_unique on (lower(trim(email)))'
  );
  assert.equal(
    /\b(DELETE|UPDATE|MERGE)\b/i.test(normMigNoComments),
    false,
    'Additive migration must NEVER automatically delete, merge, or mutate existing rows'
  );

  // Simulator for migration execution + post-migration index enforcement
  function applyNormalizedEmailMigrationSim(sim: {
    profiles: SimProfileRow[];
    hasNormalizedEmailIndex: boolean;
  }) {
    const counts = new Map<string, number>();
    for (const p of sim.profiles) {
      const key = p.email.trim().toLowerCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const dups = Array.from(counts.entries()).filter(([, c]) => c > 1);
    if (dups.length > 0) {
      throw new ProvisioningSqlError(
        '23505',
        `NORMALIZED_EMAIL_DUPLICATES_FOUND: ${dups.length} duplicate normalized email group(s)`
      );
    }
    sim.hasNormalizedEmailIndex = true;
  }

  function insertProfileRespectingConstraints(
    sim: { profiles: SimProfileRow[]; hasNormalizedEmailIndex: boolean },
    row: SimProfileRow
  ) {
    if (sim.profiles.some((p) => p.auth_user_id === row.auth_user_id)) {
      throw new ProvisioningSqlError('23505', 'student_profiles_auth_user_id_key');
    }
    if (sim.profiles.some((p) => p.email === row.email)) {
      throw new ProvisioningSqlError('23505', 'student_profiles_email_key');
    }
    if (
      sim.hasNormalizedEmailIndex &&
      sim.profiles.some((p) => p.email.trim().toLowerCase() === row.email.trim().toLowerCase())
    ) {
      throw new ProvisioningSqlError('23505', 'idx_student_profiles_email_normalized_unique');
    }
    sim.profiles.push(row);
  }

  // 10a. Duplicate preflight check aborts without modifying existing rows
  const dirtyDb = {
    hasNormalizedEmailIndex: false,
    profiles: [
      {
        id: 'dup-1',
        auth_user_id: 'auth-d1',
        role: 'student' as const,
        university_roll_number: '23DS111',
        full_name: 'Dup One',
        email: 'Dup.User@University.edu',
        mobile_number: '+919800000111',
        account_status: 'active' as const,
        email_verified: true,
        mobile_verified: false,
        updated_at: '2026-12-15T00:00:00Z',
      },
      {
        id: 'dup-2',
        auth_user_id: 'auth-d2',
        role: 'student' as const,
        university_roll_number: '23DS112',
        full_name: 'Dup Two',
        email: ' dup.user@university.edu ',
        mobile_number: '+919800000112',
        account_status: 'active' as const,
        email_verified: true,
        mobile_verified: false,
        updated_at: '2026-12-15T00:00:00Z',
      },
    ],
  };
  const dirtySnapshot = JSON.stringify(dirtyDb.profiles);
  assert.throws(
    () => applyNormalizedEmailMigrationSim(dirtyDb),
    (err: unknown) =>
      err instanceof ProvisioningSqlError &&
      err.sqlstate === '23505' &&
      err.message.includes('NORMALIZED_EMAIL_DUPLICATES_FOUND')
  );
  assert.equal(dirtyDb.hasNormalizedEmailIndex, false);
  assert.equal(JSON.stringify(dirtyDb.profiles), dirtySnapshot, 'Preflight failure must leave all profiles untouched');

  // 10b. Clean table creates index, re-runs idempotently, and blocks case/whitespace duplicate inserts
  const cleanDb = {
    hasNormalizedEmailIndex: false,
    profiles: [dirtyDb.profiles[0]],
  };
  applyNormalizedEmailMigrationSim(cleanDb);
  applyNormalizedEmailMigrationSim(cleanDb); // repeatable idempotent run
  assert.equal(cleanDb.hasNormalizedEmailIndex, true);
  assert.throws(
    () =>
      insertProfileRespectingConstraints(cleanDb, {
        ...dirtyDb.profiles[1],
        id: 'dup-new',
        auth_user_id: 'auth-new-2',
      }),
    (err: unknown) =>
      err instanceof ProvisioningSqlError &&
      err.sqlstate === '23505' &&
      err.message.includes('idx_student_profiles_email_normalized_unique')
  );
  console.log('✓ 10. Verified normalized email migration contract, duplicate preflight abort, repeatability, and 23505 enforcement');

  // =========================================================================
  // 11. Concurrent Faculty Provisioning Safety (Advisory Serialization + Unique Index)
  // =========================================================================
  const concurrentState = {
    authUsers: [
      { id: 'auth-conc-fac', email: 'concurrent.fac@university.edu', email_confirmed_at: '2026-12-16T00:00:00Z' },
    ],
    profiles: [] as SimProfileRow[],
    enrollments: [] as SimEnrollmentRow[],
    hasNormalizedEmailIndex: true,
  };
  let lockTail: Promise<void> = Promise.resolve();
  const withSimAdvisoryLock = async <T>(fn: () => Promise<T>): Promise<T> => {
    const prev = lockTail;
    let release!: () => void;
    lockTail = prev.then(() => new Promise<void>((resolve) => (release = resolve)));
    await prev;
    try {
      await new Promise((r) => setTimeout(r, 5));
      return await fn();
    } finally {
      release();
    }
  };

  const [c1, c2] = await Promise.all([
    withSimAdvisoryLock(async () =>
      executeProvisioningContract(concurrentState, {
        email: 'Concurrent.Fac@University.edu',
        fullName: 'Prof. Concurrent One',
        mobileNumber: '+919800000555',
      })
    ),
    withSimAdvisoryLock(async () =>
      executeProvisioningContract(concurrentState, {
        email: 'concurrent.fac@university.edu',
        fullName: 'Prof. Concurrent Two',
        mobileNumber: '+919800000556',
      })
    ),
  ]);
  assert.equal(c1.action, 'inserted');
  assert.equal(c2.action, 'updated_faculty');
  assert.equal(concurrentState.profiles.length, 1, 'Concurrent provisioning must produce strictly 1 profile row');
  assert.equal(concurrentState.profiles[0].role, 'faculty');
  assert.equal(concurrentState.enrollments.length, 0);

  // Even without advisory serialization, concurrent external student insert with case-variant email cannot overwrite or duplicate
  const raceState = {
    hasNormalizedEmailIndex: true,
    profiles: [
      {
        id: 'stu-race-1',
        auth_user_id: 'auth-stu-race',
        role: 'student' as const,
        university_roll_number: '23DS808',
        full_name: 'Existing Student Race',
        email: 'Race.Target@University.edu',
        mobile_number: '+919800000808',
        account_status: 'active' as const,
        email_verified: true,
        mobile_verified: false,
        updated_at: '2026-12-15T00:00:00Z',
      },
    ],
  };
  assert.throws(
    () =>
      insertProfileRespectingConstraints(raceState, {
        id: 'fac-race-2',
        auth_user_id: 'auth-fac-race',
        role: 'faculty',
        university_roll_number: null,
        full_name: 'Faculty Race',
        email: 'race.target@university.edu',
        mobile_number: '+919800000809',
        account_status: 'active',
        email_verified: true,
        mobile_verified: false,
        updated_at: '2026-12-16T00:00:00Z',
      }),
    /idx_student_profiles_email_normalized_unique/
  );
  assert.equal(raceState.profiles.length, 1);
  assert.equal(raceState.profiles[0].role, 'student', 'Existing student role must remain untouched on concurrent conflict');
  console.log('✓ 11. Verified concurrent provisioning serialization and DB unique-index race safety (simulated; not live PostgreSQL)');

  console.log('\nALL FACULTY PROVISIONING, NORMALIZED EMAIL UNIQUENESS & COLLISION TESTS PASSED!');
}

runTests().catch((err) => {
  console.error('FACULTY PROVISIONING TEST SUITE FAILED:', err);
  process.exit(1);
});
