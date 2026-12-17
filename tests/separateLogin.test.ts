/**
 * Comprehensive Automated Tests for Separate Student & Faculty/Admin Login Experiences
 *
 * Covers:
 * - Student Login (Roll Number OR Email, error handling, unverified/inactive/missing-profile,
 *   enrollment checks, faculty API isolation, session persistence across refresh via HttpOnly cookie)
 * - Faculty/Admin Login (faculty & admin login, student rejection on faculty login, faculty rejection
 *   on student login, missing/inactive/unverified faculty, zero public signup, faculty management access,
 *   session persistence across refresh)
 * - Logout revocation & cookie clearing, open-redirect safety, UI route/nav guards, and fail-closed 503.
 */

import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createLmsRouter } from '../src/server/routes/lmsRoutes';
import { LmsStore } from '../src/server/services/lmsStore';
import { SupabaseLmsRepository } from '../src/server/services/lmsPgRepository';
import { InMemoryPgHarness } from './helpers/inMemoryPgHarness';

async function startServer(store: LmsStore) {
  const app = express();
  app.use(express.json());
  app.use('/api/lms', createLmsRouter(store));
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  return { server, baseUrl: `http://127.0.0.1:${addr.port}/api/lms` };
}

function extractCookieJar(res: Response, currentJar: Map<string, string>): string {
  const setCookies =
    typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : res.headers.get('set-cookie')
        ? [res.headers.get('set-cookie') as string]
        : [];
  for (const raw of setCookies) {
    const firstPart = raw.split(';')[0] || '';
    const eq = firstPart.indexOf('=');
    if (eq <= 0) continue;
    const name = firstPart.slice(0, eq).trim();
    const val = firstPart.slice(eq + 1).trim();
    if (!val || /max-age=0/i.test(raw) || /expires=thu, 01 jan 1970/i.test(raw)) {
      currentJar.delete(name);
    } else {
      currentJar.set(name, val);
    }
  }
  return Array.from(currentJar.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

async function req(
  baseUrl: string,
  endpoint: string,
  options: {
    method?: string;
    token?: string;
    cookieJar?: Map<string, string>;
    body?: unknown;
  } = {}
) {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.cookieJar && options.cookieJar.size > 0) {
    headers.Cookie = Array.from(options.cookieJar.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${endpoint}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (options.cookieJar) {
    extractCookieJar(res, options.cookieJar);
  }

  const data = await res.json().catch(() => ({}));
  return { status: res.status, data, headers: res.headers };
}

async function runTests() {
  const harness = new InMemoryPgHarness();
  const store = new LmsStore({ repository: harness });
  const { server, baseUrl } = await startServer(store);

  try {
    // Seed Faculty + Admin + Roster + Student accounts
    const facClaim = await req(baseUrl, '/auth/faculty-claim', {
      method: 'POST',
      body: {
        fullName: 'Prof. Hemant Kr. Kushwaha',
        email: 'faculty.sep@university.edu',
        mobileNumber: '+919800000001',
        password: 'FacultyPassword!123',
      },
    });
    assert.equal(facClaim.status, 201);
    const facultyToken = facClaim.data.token as string;

    // Seed roster entries for active student, unverified student, inactive student, unenrolled student
    for (const row of [
      { universityRollNumber: '23DS201', fullName: 'Aarav Sharma', courseCode: 'CSE407', section: 'A', expectedEmail: 'aarav@student.edu' },
      { universityRollNumber: '23DS201', fullName: 'Aarav Sharma', courseCode: 'CSE407P', section: 'A1', expectedEmail: 'aarav@student.edu' },
      { universityRollNumber: '23DS202', fullName: 'Meera Verma', courseCode: 'CSE407', section: 'A', expectedEmail: 'meera@student.edu' },
      { universityRollNumber: '23DS203', fullName: 'Kabir Patel', courseCode: 'CSE407', section: 'A', expectedEmail: 'kabir@student.edu' },
    ]) {
      const addRes = await req(baseUrl, '/faculty/roster', {
        method: 'POST',
        token: facultyToken,
        body: row,
      });
      assert.equal(addRes.status, 201);
    }

    // Register & verify Aarav (active verified student)
    const regAarav = await req(baseUrl, '/auth/register', {
      method: 'POST',
      body: {
        universityRollNumber: '23DS201',
        fullName: 'Aarav Sharma',
        email: 'aarav@student.edu',
        mobileNumber: '+919800000201',
        password: 'StudentPassword!123',
      },
    });
    assert.equal(regAarav.status, 201);
    const verifyAarav = await req(baseUrl, '/auth/verify-email', {
      method: 'POST',
      body: { email: 'aarav@student.edu', code: regAarav.data.previewVerificationCode },
    });
    assert.equal(verifyAarav.status, 200);

    // Register Meera WITHOUT verifying email (pending_verification / email_verified=false)
    const regMeera = await req(baseUrl, '/auth/register', {
      method: 'POST',
      body: {
        universityRollNumber: '23DS202',
        fullName: 'Meera Verma',
        email: 'meera@student.edu',
        mobileNumber: '+919800000202',
        password: 'StudentPassword!123',
      },
    });
    assert.equal(regMeera.status, 201);

    // Register & verify Kabir, then deactivate him
    const regKabir = await req(baseUrl, '/auth/register', {
      method: 'POST',
      body: {
        universityRollNumber: '23DS203',
        fullName: 'Kabir Patel',
        email: 'kabir@student.edu',
        mobileNumber: '+919800000203',
        password: 'StudentPassword!123',
      },
    });
    assert.equal(regKabir.status, 201);
    const verifyKabir = await req(baseUrl, '/auth/verify-email', {
      method: 'POST',
      body: { email: 'kabir@student.edu', code: regKabir.data.previewVerificationCode },
    });
    assert.equal(verifyKabir.status, 200);
    const deactivateKabir = await req(
      baseUrl,
      `/faculty/students/${verifyKabir.data.user.accountId}/status`,
      { method: 'PATCH', token: facultyToken, body: { status: 'inactive' } }
    );
    assert.equal(deactivateKabir.status, 200);

    // Seed special auth edge accounts directly via test harness
    harness.seedTestAccountForAuth({
      role: 'admin',
      email: 'admin.sep@university.edu',
      password: 'AdminPassword!123',
      fullName: 'Dr. Admin Reviewer',
      accountStatus: 'active',
      emailVerified: true,
    });
    harness.seedTestAccountForAuth({
      role: 'faculty',
      email: 'faculty.inactive@university.edu',
      password: 'FacultyPassword!123',
      fullName: 'Inactive Faculty',
      accountStatus: 'inactive',
      emailVerified: true,
    });
    harness.seedTestAccountForAuth({
      role: 'faculty',
      email: 'faculty.unverified@university.edu',
      password: 'FacultyPassword!123',
      fullName: 'Unverified Faculty',
      accountStatus: 'active',
      emailVerified: false,
    });
    harness.seedTestAccountForAuth({
      role: 'faculty',
      email: 'faculty.missingprofile@university.edu',
      password: 'FacultyPassword!123',
      fullName: 'Missing Profile Faculty',
      skipProfileRow: true,
    });
    harness.seedTestAccountForAuth({
      role: 'student',
      email: 'student.noenroll@student.edu',
      password: 'StudentPassword!123',
      fullName: 'No Enrollment Student',
      universityRollNumber: '23DS299',
      accountStatus: 'active',
      emailVerified: true,
      enrollments: [],
    });

    // =========================================================================
    // SECTION A: STUDENT LOGIN TESTS
    // =========================================================================
    const studentJar = new Map<string, string>();
    const stuRollLogin = await req(baseUrl, '/auth/student/login', {
      method: 'POST',
      cookieJar: studentJar,
      body: { identifier: '23DS201', password: 'StudentPassword!123' },
    });
    assert.equal(stuRollLogin.status, 200, 'Student login with University Roll Number must succeed');
    assert.equal(stuRollLogin.data.user.role, 'student');
    assert.ok(studentJar.has('lms_session'), 'HttpOnly session cookie must be issued on student login');

    const stuEmailJar = new Map<string, string>();
    const stuEmailLogin = await req(baseUrl, '/auth/student/login', {
      method: 'POST',
      cookieJar: stuEmailJar,
      body: { identifier: 'aarav@student.edu', password: 'StudentPassword!123' },
    });
    assert.equal(stuEmailLogin.status, 200, 'Student login with Email must succeed');

    // Invalid roll number & wrong password must return 401 with IDENTICAL non-enumerating message
    const badRollLogin = await req(baseUrl, '/auth/student/login', {
      method: 'POST',
      body: { identifier: '23DS999', password: 'WrongPassword!' },
    });
    const badPassLogin = await req(baseUrl, '/auth/student/login', {
      method: 'POST',
      body: { identifier: '23DS201', password: 'WrongPassword!' },
    });
    assert.equal(badRollLogin.status, 401);
    assert.equal(badPassLogin.status, 401);
    assert.equal(badRollLogin.data.error, badPassLogin.data.error, 'No roll-number enumeration allowed');

    // Unverified student rejected with 403 and no cookie
    const unverifiedJar = new Map<string, string>();
    const unverifiedStu = await req(baseUrl, '/auth/student/login', {
      method: 'POST',
      cookieJar: unverifiedJar,
      body: { identifier: '23DS202', password: 'StudentPassword!123' },
    });
    assert.equal(unverifiedStu.status, 403);
    assert.equal(unverifiedJar.has('lms_session'), false);

    // Inactive student rejected with 403 and no cookie
    const inactiveJar = new Map<string, string>();
    const inactiveStu = await req(baseUrl, '/auth/student/login', {
      method: 'POST',
      cookieJar: inactiveJar,
      body: { identifier: '23DS203', password: 'StudentPassword!123' },
    });
    assert.equal(inactiveStu.status, 403);
    assert.equal(inactiveJar.has('lms_session'), false);

    // Student with 0 active enrollments rejected cleanly
    const noEnrollStu = await req(baseUrl, '/auth/student/login', {
      method: 'POST',
      body: { identifier: '23DS299', password: 'StudentPassword!123' },
    });
    assert.equal(noEnrollStu.status, 403);

    // Authenticated student session survives page refresh (cookie-only /auth/me) & blocks faculty routes
    const stuRefreshMe = await req(baseUrl, '/auth/me', { cookieJar: studentJar });
    assert.equal(stuRefreshMe.status, 200);
    assert.equal(stuRefreshMe.data.user.role, 'student');
    assert.equal(stuRefreshMe.data.user.universityRollNumber, '23DS201');

    const stuBlockedRoster = await req(baseUrl, '/faculty/roster', { cookieJar: studentJar });
    const stuBlockedStudents = await req(baseUrl, '/faculty/students', { cookieJar: studentJar });
    const stuBlockedTests = await req(baseUrl, '/faculty/tests', { cookieJar: studentJar });
    assert.equal(stuBlockedRoster.status, 403);
    assert.equal(stuBlockedStudents.status, 403);
    assert.equal(stuBlockedTests.status, 403);

    // Student forgot password returns generic 200 regardless of email existence
    const fpExisting = await req(baseUrl, '/auth/forgot-password', {
      method: 'POST',
      body: { email: 'aarav@student.edu', portal: 'student' },
    });
    const fpMissing = await req(baseUrl, '/auth/forgot-password', {
      method: 'POST',
      body: { email: 'nonexistent@student.edu', portal: 'student' },
    });
    assert.equal(fpExisting.status, 200);
    assert.equal(fpMissing.status, 200);
    assert.equal(fpExisting.data.message, fpMissing.data.message);
    console.log('✓ SECTION A passed: Student login (Roll/Email), rejections, refresh persistence, and faculty block verified');

    // =========================================================================
    // SECTION B: FACULTY / ADMIN LOGIN TESTS
    // =========================================================================
    const facultyJar = new Map<string, string>();
    const facLogin = await req(baseUrl, '/auth/faculty/login', {
      method: 'POST',
      cookieJar: facultyJar,
      body: { email: 'faculty.sep@university.edu', password: 'FacultyPassword!123' },
    });
    assert.equal(facLogin.status, 200);
    assert.equal(facLogin.data.user.role, 'faculty');
    assert.ok(facultyJar.has('lms_session'));

    const adminJar = new Map<string, string>();
    const adminLogin = await req(baseUrl, '/auth/faculty/login', {
      method: 'POST',
      cookieJar: adminJar,
      body: { email: 'admin.sep@university.edu', password: 'AdminPassword!123' },
    });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.data.user.role, 'admin');

    // Invalid faculty login -> 401 generic (no email enumeration)
    const badFacPass = await req(baseUrl, '/auth/faculty/login', {
      method: 'POST',
      body: { email: 'faculty.sep@university.edu', password: 'WrongFacultyPassword!' },
    });
    const unknownFacEmail = await req(baseUrl, '/auth/faculty/login', {
      method: 'POST',
      body: { email: 'stranger@institution.edu', password: 'WrongFacultyPassword!' },
    });
    assert.equal(badFacPass.status, 401);
    assert.equal(unknownFacEmail.status, 401);
    assert.equal(badFacPass.data.error, unknownFacEmail.data.error);

    // Cross-portal isolation:
    // 1. Valid student credentials submitted on Faculty Login MUST be rejected with 403 and NO cookie
    const studentOnFacultyJar = new Map<string, string>();
    const studentOnFaculty = await req(baseUrl, '/auth/faculty/login', {
      method: 'POST',
      cookieJar: studentOnFacultyJar,
      body: { email: 'aarav@student.edu', password: 'StudentPassword!123' },
    });
    assert.equal(studentOnFaculty.status, 403);
    assert.equal(studentOnFacultyJar.has('lms_session'), false);

    // 2. Valid faculty credentials submitted on Student Login MUST be rejected with 403 and NO cookie
    const facultyOnStudentJar = new Map<string, string>();
    const facultyOnStudent = await req(baseUrl, '/auth/student/login', {
      method: 'POST',
      cookieJar: facultyOnStudentJar,
      body: { identifier: 'faculty.sep@university.edu', password: 'FacultyPassword!123' },
    });
    assert.equal(facultyOnStudent.status, 403);
    assert.equal(facultyOnStudentJar.has('lms_session'), false);

    // Inactive, unverified, and missing-profile faculty rejected cleanly
    assert.equal(
      (
        await req(baseUrl, '/auth/faculty/login', {
          method: 'POST',
          body: { email: 'faculty.inactive@university.edu', password: 'FacultyPassword!123' },
        })
      ).status,
      403
    );
    assert.equal(
      (
        await req(baseUrl, '/auth/faculty/login', {
          method: 'POST',
          body: { email: 'faculty.unverified@university.edu', password: 'FacultyPassword!123' },
        })
      ).status,
      403
    );
    assert.equal(
      (
        await req(baseUrl, '/auth/faculty/login', {
          method: 'POST',
          body: { email: 'faculty.missingprofile@university.edu', password: 'FacultyPassword!123' },
        })
      ).status,
      403
    );

    // Faculty & Admin sessions survive page refresh and can access management APIs via HttpOnly cookie
    const facRefreshMe = await req(baseUrl, '/auth/me', { cookieJar: facultyJar });
    assert.equal(facRefreshMe.status, 200);
    assert.equal(facRefreshMe.data.user.role, 'faculty');
    const facRosterRes = await req(baseUrl, '/faculty/roster', { cookieJar: facultyJar });
    assert.equal(facRosterRes.status, 200);
    const adminRosterRes = await req(baseUrl, '/faculty/roster', { cookieJar: adminJar });
    assert.equal(adminRosterRes.status, 200);
    console.log('✓ SECTION B passed: Faculty & Admin logins, cross-portal rejection, missing/inactive/unverified blocks, and refresh persistence verified');

    // =========================================================================
    // SECTION C: LOGOUT INVALIDATION, SECURITY & UI STATIC HYGIENE
    // =========================================================================
    const logoutRes = await req(baseUrl, '/auth/logout', {
      method: 'POST',
      cookieJar: facultyJar,
    });
    assert.equal(logoutRes.status, 200);
    assert.equal(facultyJar.has('lms_session'), false, 'Logout must clear session cookie');

    // Replaying revoked Bearer token after logout must return 401
    const replayOldToken = await req(baseUrl, '/auth/me', {
      token: facLogin.data.token,
    });
    assert.equal(replayOldToken.status, 401, 'Revoked token must be rejected after logout');

    // Unauthenticated API access returns 401
    assert.equal((await req(baseUrl, '/auth/me')).status, 401);
    assert.equal((await req(baseUrl, '/faculty/roster')).status, 401);
    assert.equal((await req(baseUrl, '/courses/CSE407/calendar')).status, 401);

    // Fail-closed 503 when database/Supabase repository is unconfigured
    const unconfiguredStore = new LmsStore({ repository: new SupabaseLmsRepository() });
    const prevUrl = process.env.SUPABASE_URL;
    const prevViteUrl = process.env.VITE_SUPABASE_URL;
    const prevKey = process.env.SUPABASE_SECRET_KEY;
    const prevLmsUrl = process.env.LMS_SUPABASE_URL;
    const prevLmsAnon = process.env.LMS_SUPABASE_ANON_KEY;
    const prevLmsService = process.env.LMS_SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.SUPABASE_URL;
    delete process.env.VITE_SUPABASE_URL;
    delete process.env.SUPABASE_SECRET_KEY;
    delete process.env.LMS_SUPABASE_URL;
    delete process.env.LMS_SUPABASE_ANON_KEY;
    delete process.env.LMS_SUPABASE_SERVICE_ROLE_KEY;
    const unconfSrv = await startServer(unconfiguredStore);
    try {
      const stu503 = await req(unconfSrv.baseUrl, '/auth/student/login', {
        method: 'POST',
        body: { identifier: '23DS201', password: 'StudentPassword!123' },
      });
      const fac503 = await req(unconfSrv.baseUrl, '/auth/faculty/login', {
        method: 'POST',
        body: { email: 'faculty.sep@university.edu', password: 'FacultyPassword!123' },
      });
      assert.equal(stu503.status, 503);
      assert.equal(fac503.status, 503);
    } finally {
      if (prevUrl !== undefined) process.env.SUPABASE_URL = prevUrl;
      if (prevViteUrl !== undefined) process.env.VITE_SUPABASE_URL = prevViteUrl;
      if (prevKey !== undefined) process.env.SUPABASE_SECRET_KEY = prevKey;
      if (prevLmsUrl !== undefined) process.env.LMS_SUPABASE_URL = prevLmsUrl;
      if (prevLmsAnon !== undefined) process.env.LMS_SUPABASE_ANON_KEY = prevLmsAnon;
      if (prevLmsService !== undefined) process.env.LMS_SUPABASE_SERVICE_ROLE_KEY = prevLmsService;
      await new Promise<void>((resolve) => unconfSrv.server.close(() => resolve()));
    }

    // UI & Routing Verification
    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf-8');
    const switcherSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/academics/genai/CourseSwitcherBar.tsx'),
      'utf-8'
    );
    const guardSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/academics/genai/RequireCourseAuth.tsx'),
      'utf-8'
    );
    const studentPageSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/academics/StudentLoginPage.tsx'),
      'utf-8'
    );
    const facultyPageSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/academics/FacultyLoginPage.tsx'),
      'utf-8'
    );
    const authCtxSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/context/LmsAuthContext.tsx'),
      'utf-8'
    );

    assert.ok(appSrc.includes("path === '/student/login'"));
    assert.ok(appSrc.includes("path === '/faculty/login'"));
    assert.equal(switcherSrc.includes('Student / Faculty Sign In'), false);
    assert.ok(switcherSrc.includes('/student/login') && switcherSrc.includes('Student Login'));
    assert.ok(switcherSrc.includes('/faculty/login') && switcherSrc.includes('Faculty Login'));

    // Route guards wait for loadingStatus before redirecting
    assert.ok(guardSrc.includes('if (!loadingStatus && !isAuthenticated)'));
    assert.ok(guardSrc.includes('if (loadingStatus)'));
    assert.ok(guardSrc.includes('/student/login?redirect='));
    assert.ok(guardSrc.includes('/faculty/login?redirect='));

    // Faculty login page has zero self-signup, zero role selection, zero hardcoded credentials
    assert.equal(facultyPageSrc.includes('claimFaculty'), false);
    assert.equal(facultyPageSrc.includes('registerStudent'), false);
    assert.equal(facultyPageSrc.includes('<select'), false);
    assert.equal(studentPageSrc.includes('claimFaculty'), false);
    assert.equal(authCtxSrc.includes('localStorage.setItem'), false);
    assert.equal(authCtxSrc.includes('sessionStorage.setItem'), false);

    // Open redirect guards on both login pages
    assert.ok(studentPageSrc.includes("raw.startsWith('/academics/courses')") && studentPageSrc.includes("!raw.startsWith('//')"));
    assert.ok(facultyPageSrc.includes("raw.startsWith('/academics/courses')") && facultyPageSrc.includes("!raw.startsWith('//')"));

    console.log('✓ SECTION C passed: Logout revocation, fail-closed 503, UI route separation, and zero localStorage/self-signup verified');
    console.log('\nALL SEPARATE STUDENT & FACULTY/ADMIN LOGIN TESTS PASSED!');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

runTests().catch((err) => {
  console.error('SEPARATE LOGIN TEST SUITE FAILED:', err);
  process.exit(1);
});
