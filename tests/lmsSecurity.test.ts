/**
 * Comprehensive Automated Security, Functional, Calendar, Assessment & Responsive
 * Verification Suite — Covers MANDATORY TEST A through TEST K.
 *
 * Run with: npx tsx tests/lmsSecurity.test.ts
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import { LmsStore } from '../src/server/services/lmsStore.js';
import { createLmsRouter } from '../src/server/routes/lmsRoutes.js';
import { InMemoryPgHarness } from './helpers/inMemoryPgHarness.js';

process.env.NODE_ENV = 'test';

async function startTestServer() {
  const store = new LmsStore({ repository: new InMemoryPgHarness() });
  const app = express();
  app.use(express.json());
  app.use('/api/lms', createLmsRouter(store));

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}/api/lms`;

  return { server, store, baseUrl };
}

async function req(
  baseUrl: string,
  route: string,
  opts: {
    method?: string;
    token?: string;
    body?: unknown;
    istDate?: string;
  } = {}
) {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.istDate) headers['x-test-ist-date'] = opts.istDate;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${route}`, {
    method: opts.method ?? 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function runTests() {
  const { server, baseUrl } = await startTestServer();
  try {
    console.log('Running Mandatory Security & LMS Verification Suite (TEST A – TEST K)...');

    // Setup: One-time Faculty Claim + Roster Approval for Student A & Student B
    const facClaim = await req(baseUrl, '/auth/faculty-claim', {
      method: 'POST',
      body: {
        fullName: 'Mr. Hemant Kr. Kushwaha',
        email: 'faculty@hemantkrkushwaha.com',
        mobileNumber: '+919999000001',
        password: 'FacultySecurePassword!2026',
      },
    });
    assert.equal(facClaim.status, 201, 'First-run faculty claim must succeed');
    const facultyToken: string = facClaim.data.token;

    // Second faculty claim must be permanently blocked
    const secondClaim = await req(baseUrl, '/auth/faculty-claim', {
      method: 'POST',
      body: {
        fullName: 'Attacker',
        email: 'attacker@evil.test',
        mobileNumber: '+919999000099',
        password: 'AttackerPassword!2026',
      },
    });
    assert.equal(secondClaim.status, 409, 'Second faculty claim must be rejected with 409 Conflict');

    // Faculty imports Student A & Student B via CSV into approved roster
    const csvImport = await req(baseUrl, '/faculty/roster/csv', {
      method: 'POST',
      token: facultyToken,
      body: {
        csvText: [
          'roll_number,full_name,course_code,section,expected_email',
          '23DS001,Aarav Sharma,CSE407,A,aarav@student.edu',
          '23DS001,Aarav Sharma,CSE407P,A1,aarav@student.edu',
          '23DS002,Diya Verma,CSE407,A,diya@student.edu',
        ].join('\n'),
      },
    });
    assert.equal(csvImport.status, 201);
    assert.equal(csvImport.data.importedCount, 3);
    assert.equal(csvImport.data.entries.length, 3);

    // Arbitrary roll number NOT on roster must be rejected!
    const rogueReg = await req(baseUrl, '/auth/register', {
      method: 'POST',
      body: {
        universityRollNumber: '99FAKE99',
        fullName: 'Random Outsider',
        email: 'outsider@example.com',
        mobileNumber: '+919876543210',
        password: 'Password123!',
      },
    });
    assert.equal(rogueReg.status, 403, 'Arbitrary roll number not on roster must be rejected');

    // Register & verify Student A
    const regA = await req(baseUrl, '/auth/register', {
      method: 'POST',
      body: {
        universityRollNumber: '23DS001',
        fullName: 'Aarav Sharma',
        email: 'aarav@student.edu',
        mobileNumber: '+919800000001',
        password: 'StudentAPassword!26',
      },
    });
    assert.equal(regA.status, 201);
    assert.ok(regA.data.previewVerificationCode, 'Verification code generated in test/dev');

    // Unverified login blocked
    const unverifiedLogin = await req(baseUrl, '/auth/login', {
      method: 'POST',
      body: { email: 'aarav@student.edu', password: 'StudentAPassword!26' },
    });
    assert.equal(unverifiedLogin.status, 403, 'Unverified email cannot sign in');

    const verifyA = await req(baseUrl, '/auth/verify-email', {
      method: 'POST',
      body: { email: 'aarav@student.edu', code: regA.data.previewVerificationCode },
    });
    assert.equal(verifyA.status, 200);
    const studentAToken: string = verifyA.data.token;

    // Register & verify Student B
    const regB = await req(baseUrl, '/auth/register', {
      method: 'POST',
      body: {
        universityRollNumber: '23DS002',
        fullName: 'Diya Verma',
        email: 'diya@student.edu',
        mobileNumber: '+919800000002',
        password: 'StudentBPassword!26',
      },
    });
    assert.equal(regB.status, 201);
    const verifyB = await req(baseUrl, '/auth/verify-email', {
      method: 'POST',
      body: { email: 'diya@student.edu', code: regB.data.previewVerificationCode },
    });
    assert.equal(verifyB.status, 200);
    const studentBToken: string = verifyB.data.token;

    // =========================================================================
    // TEST A: Unauthenticated Access (Must be blocked with 401)
    // =========================================================================
    for (const protectedPath of [
      '/courses/CSE407/calendar',
      '/courses/CSE407/lectures/1',
      '/courses/CSE407/resources',
      '/resources/ppt-1-1/access?lectureNumber=1',
      '/assessments/my',
      '/tests/cse407-lec-01',
      '/progress',
    ]) {
      const r = await req(baseUrl, protectedPath);
      assert.equal(r.status, 401, `TEST A FAILED: ${protectedPath} must return 401 without auth`);
    }
    console.log('✓ TEST A passed: All unauthenticated course, lecture, resource, test, and progress routes return 401');

    // =========================================================================
    // TEST B: View-Only PPT & Notes Access (No /edit links, no edit controls)
    // =========================================================================
    const pptAccess = await req(baseUrl, '/resources/ppt-1-1/access?lectureNumber=1', {
      token: studentAToken,
      istDate: '2027-01-20',
    });
    assert.equal(pptAccess.status, 200, 'Unlocked PPT access must return 200');
    assert.ok(
      pptAccess.data.access.protectedViewUrl.includes('/embed') &&
        pptAccess.data.access.protectedViewUrl.includes('rm=minimal'),
      'TEST B FAILED: Google Slides URL must be sanitized to /embed?...rm=minimal'
    );
    assert.ok(
      !pptAccess.data.access.protectedViewUrl.includes('/edit'),
      'TEST B FAILED: Protected URL must NEVER contain /edit'
    );
    assert.ok(
      pptAccess.data.access.watermarkText.includes('23DS001') &&
        pptAccess.data.access.watermarkText.includes('View Only'),
      'TEST B FAILED: Watermark must include student roll number and View Only label'
    );

    const studentEditResource = await req(baseUrl, '/faculty/resources/ppt-1-1', {
      method: 'PATCH',
      token: studentAToken,
      body: { isPublished: false },
    });
    assert.equal(studentEditResource.status, 403, 'TEST B FAILED: Student cannot edit resource governance');
    console.log('✓ TEST B passed: View-only sanitized /embed URL issued with student watermark, zero /edit exposure');

    // =========================================================================
    // TEST C: Lecture-to-Resource Mapping Enforcement
    // =========================================================================
    const wrongMapping = await req(baseUrl, '/resources/ppt-1-1/access?lectureNumber=15', {
      token: studentAToken,
      istDate: '2027-05-10',
    });
    assert.equal(
      wrongMapping.status,
      403,
      'TEST C FAILED: Requesting Unit 1 PPT-1.1 via Lecture 15 must return 403'
    );
    console.log('✓ TEST C passed: Strict lecture-to-resource mapping rejects mismatched lecture queries (403)');

    // =========================================================================
    // TEST D: Future Lecture Locking (Asia/Kolkata IST Calendar)
    // =========================================================================
    // Lecture 1 planned date is 13/01/2027 (2027-01-13). Test on 2027-01-12:
    const futureLecture = await req(baseUrl, '/courses/CSE407/lectures/1', {
      token: studentAToken,
      istDate: '2027-01-12',
    });
    assert.equal(futureLecture.status, 200);
    assert.equal(futureLecture.data.locked, true, 'TEST D FAILED: Lecture 1 must be locked on 2027-01-12');
    assert.equal(futureLecture.data.unitResources.length, 0, 'Locked lecture must return zero resources');

    const futureResource = await req(baseUrl, '/resources/ppt-1-1/access?lectureNumber=1', {
      token: studentAToken,
      istDate: '2027-01-12',
    });
    assert.equal(futureResource.status, 403, 'TEST D FAILED: Future lecture resource access must return 403');
    console.log('✓ TEST D passed: Future lectures and their materials are strictly locked before IST release date');

    // =========================================================================
    // TEST E: Past / Released Lecture Access & Honest Scope Labeling
    // =========================================================================
    const pastLecture = await req(baseUrl, '/courses/CSE407/lectures/1', {
      token: studentAToken,
      istDate: '2027-01-20',
    });
    assert.equal(pastLecture.status, 200);
    assert.equal(pastLecture.data.locked, false, 'TEST E FAILED: Lecture 1 must be unlocked on 2027-01-20');
    assert.ok(pastLecture.data.unitResources.length > 0, 'Unlocked lecture returns mapped Unit Resources');
    assert.equal(
      pastLecture.data.emptySeparateMessage,
      'No separate material has been uploaded for this lecture yet.',
      'Honest empty message shown when no dedicated single-lecture file exists'
    );
    for (const r of pastLecture.data.unitResources) {
      assert.ok(
        r.resourceScope === 'unit' || r.resourceScope === 'course',
        'Multi-lecture material must be labeled as Unit Resource or Course Resource (never single-lecture)'
      );
      if (r.resourceType === 'lecture_note' || r.resourceType === 'ppt') {
        assert.equal(r.resourceScope, 'unit', 'Multi-lecture Notes/PPTs must be labeled Unit Resource');
      }
    }
    console.log('✓ TEST E passed: Past/released lectures unlock cleanly with honest Unit Resource labeling');

    // =========================================================================
    // TEST I: Draft Test Protection (Before Faculty Approval → 403)
    // =========================================================================
    const draftLectureTest = await req(baseUrl, '/tests/cse407-lec-01', {
      token: studentAToken,
      istDate: '2027-01-20',
    });
    assert.equal(
      draftLectureTest.status,
      403,
      'TEST I FAILED: Unapproved/unpublished lecture test must be blocked with 403'
    );

    const draftUnitTest = await req(baseUrl, '/tests/cse407-unit-1', {
      token: studentAToken,
      istDate: '2027-05-10',
    });
    assert.equal(
      draftUnitTest.status,
      403,
      'TEST I FAILED: Unapproved/unpublished unit test must be blocked with 403'
    );
    console.log('✓ TEST I passed: Draft lecture & unit tests cannot be accessed until faculty approves and publishes');

    // =========================================================================
    // TEST F: Lecture Test Submission & Server-Side Grading (Zero Client Answer Keys)
    // =========================================================================
    const approveL1 = await req(baseUrl, '/faculty/tests/cse407-lec-01', {
      method: 'PATCH',
      token: facultyToken,
      body: { approvalStatus: 'faculty_approved', isPublished: true },
    });
    assert.equal(approveL1.status, 200);

    // Even when approved, future date still blocks Lecture 1 test!
    const futureTestBlocked = await req(baseUrl, '/tests/cse407-lec-01', {
      token: studentAToken,
      istDate: '2027-01-12',
    });
    assert.equal(futureTestBlocked.status, 403, 'Published test for future lecture remains locked before IST date');

    // Fetch unlocked published test as Student A
    const fetchedTest = await req(baseUrl, '/tests/cse407-lec-01', {
      token: studentAToken,
      istDate: '2027-01-20',
    });
    assert.equal(fetchedTest.status, 200);
    const questions = fetchedTest.data.test.questions;
    assert.ok(questions.length >= 3);
    for (const q of questions) {
      assert.equal('correctOptionIndex' in q, false, 'TEST F FAILED: Answer key MUST NEVER be sent to student');
      assert.equal('explanation' in q, false, 'TEST F FAILED: Explanation must not leak before submit');
    }

    // Submit answers as Student A
    const answerMap: Record<string, number> = {};
    for (const q of questions) answerMap[q.id] = 0;

    const submitA = await req(baseUrl, '/tests/cse407-lec-01/submit', {
      method: 'POST',
      token: studentAToken,
      istDate: '2027-01-20',
      body: { answers: answerMap, idempotencyKey: 'sec-test-lec1-sub-a-01' },
    });
    assert.equal(submitA.status, 201);
    const attemptAId: string = submitA.data.attempt.id;
    assert.equal(typeof submitA.data.attempt.score, 'number');
    assert.equal(typeof submitA.data.attempt.percentage, 'number');

    // Attempt score editing must be blocked
    const tamperScore = await req(baseUrl, `/attempts/${attemptAId}`, {
      method: 'PATCH',
      token: studentAToken,
      body: { score: 999 },
    });
    assert.equal(tamperScore.status, 403, 'TEST F FAILED: Student cannot edit submitted score');
    console.log('✓ TEST F passed: Server-side grading works, zero answer keys leaked, attempt record is immutable');

    // =========================================================================
    // TEST G: Student Assessment Isolation (Student B cannot view Student A)
    // =========================================================================
    const crossRead = await req(baseUrl, `/attempts/${attemptAId}`, {
      token: studentBToken,
    });
    assert.equal(crossRead.status, 403, 'TEST G FAILED: Student B must receive 403 on Student A attempt');

    const dashB = await req(baseUrl, '/assessments/my', {
      token: studentBToken,
      istDate: '2027-01-20',
    });
    assert.equal(dashB.status, 200);
    assert.equal(dashB.data.attempts.length, 0, 'TEST G FAILED: Student B dashboard must contain zero Student A attempts');
    console.log('✓ TEST G passed: Strict student isolation blocks cross-student attempt and dashboard access');

    // =========================================================================
    // TEST H: Role Authorization (Student blocked from ALL Faculty Controls)
    // =========================================================================
    for (const [method, route, body] of [
      ['PATCH', '/faculty/schedule/CSE407/1', { releaseOverride: 'released' }],
      ['PATCH', '/faculty/tests/cse407-lec-02', { isPublished: true }],
      ['POST', '/faculty/roster', { universityRollNumber: '23DS999', fullName: 'Fake', courseCode: 'CSE407', section: 'A' }],
      ['GET', '/faculty/students', undefined],
      ['GET', '/faculty/performance', undefined],
    ] as const) {
      const r = await req(baseUrl, route, { method, token: studentAToken, body });
      assert.equal(r.status, 403, `TEST H FAILED: Student must get 403 on ${method} ${route}`);
    }
    console.log('✓ TEST H passed: Student accounts receive 403 on all faculty schedule, test, roster, and admin routes');

    // =========================================================================
    // TEST J: Schedule Integrity (Actual Date Preserves Immutable Planned Date)
    // =========================================================================
    const updateSched = await req(baseUrl, '/faculty/schedule/CSE407/1', {
      method: 'PATCH',
      token: facultyToken,
      body: { actualDateISO: '2027-01-15', isConducted: true },
    });
    assert.equal(updateSched.status, 200);
    assert.equal(
      updateSched.data.override.plannedDate,
      '13/01/2027',
      'TEST J FAILED: Planned date DD/MM/YYYY must remain immutable'
    );
    assert.equal(
      updateSched.data.override.plannedDateISO,
      '2027-01-13',
      'TEST J FAILED: Planned date ISO must remain immutable'
    );
    assert.equal(
      updateSched.data.override.actualDateISO,
      '2027-01-15',
      'TEST J FAILED: Actual date must be saved separately'
    );
    console.log('✓ TEST J passed: Updating Actual Delivery Date preserves immutable Planned Date (13/01/2027)');

    // =========================================================================
    // TEST K: Responsive Layout & Static Security Hygiene Verification
    // =========================================================================
    const uiFilesToInspect = [
      'src/pages/academics/CourseLoginPage.tsx',
      'src/pages/academics/StudentLoginPage.tsx',
      'src/pages/academics/FacultyLoginPage.tsx',
      'src/components/academics/genai/RequireCourseAuth.tsx',
      'src/components/academics/genai/CourseSwitcherBar.tsx',
      'src/pages/academics/GenerativeAiAssessmentsPage.tsx',
      'src/pages/academics/FacultyPortalPage.tsx',
      'src/components/academics/genai/ProtectedDocumentViewer.tsx',
      'src/components/academics/genai/CourseCalendarView.tsx',
      'src/components/academics/genai/AssessmentRunner.tsx',
      'src/components/academics/genai/ResourceRow.tsx',
      'src/components/academics/genai/LectureRowCard.tsx',
      'src/components/academics/genai/LearningDashboard.tsx',
      'src/context/LmsAuthContext.tsx',
    ];

    for (const rel of uiFilesToInspect) {
      const fullPath = path.resolve(process.cwd(), rel);
      const src = fs.readFileSync(fullPath, 'utf-8');
      assert.equal(
        src.includes('dangerouslySetInnerHTML'),
        false,
        `Security check failed: dangerouslySetInnerHTML found in ${rel}`
      );
      assert.equal(
        src.includes('localStorage.setItem'),
        false,
        `Security check failed: localStorage token/data storage found in ${rel}`
      );
      assert.equal(
        /href=\{[^}]*\.url\}/.test(src),
        false,
        `TEST B/K Security check failed: raw resource.url anchor found in ${rel}`
      );
    }

    // Confirm responsive table wrappers & flexible grids exist across calendar, assessments, faculty
    for (const rel of [
      'src/components/academics/genai/CourseCalendarView.tsx',
      'src/pages/academics/GenerativeAiAssessmentsPage.tsx',
      'src/pages/academics/FacultyPortalPage.tsx',
    ]) {
      const src = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf-8');
      assert.ok(src.includes('overflow-x-auto'), `TEST K FAILED: ${rel} must wrap wide tables in overflow-x-auto`);
    }
    console.log('✓ TEST K passed: Mobile-responsive overflow/grid classes and zero raw edit URLs/localStorage tokens verified');

    // =========================================================================
    // TEST L: Private 'content-files' Bucket & Short-Lived Signed URL Verification
    // =========================================================================
    const signedUrlCalls: Array<{ bucket: string; path: string; ttl: number }> = [];
    const mockStorageSb = {
      storage: {
        from(bucket: string) {
          return {
            async createSignedUrl(objectPath: string, ttl: number) {
              signedUrlCalls.push({ bucket, path: objectPath, ttl });
              return {
                data: {
                  signedUrl: `https://mock-project.supabase.co/storage/v1/object/sign/${bucket}/${objectPath}?token=short-lived-${ttl}`,
                },
                error: null,
              };
            },
          };
        },
      },
    };

    const storageStore = new LmsStore({
      repository: new InMemoryPgHarness(),
      supabaseClient: mockStorageSb,
    });
    const storageApp = express();
    storageApp.use(express.json());
    storageApp.use('/api/lms', createLmsRouter(storageStore));
    const storageServer = http.createServer(storageApp);
    await new Promise<void>((resolve) => storageServer.listen(0, '127.0.0.1', resolve));
    const storageAddr = storageServer.address();
    assert.ok(storageAddr && typeof storageAddr === 'object');
    const storageBaseUrl = `http://127.0.0.1:${storageAddr.port}/api/lms`;

    try {
      const sFac = await req(storageBaseUrl, '/auth/faculty-claim', {
        method: 'POST',
        body: {
          fullName: 'Prof. Hemant Kr. Kushwaha',
          email: 'faculty-storage@hemantkrkushwaha.com',
          mobileNumber: '+919999000001',
          password: 'FacultyStorage!2026',
        },
      });
      const sFacToken: string = sFac.data.token;

      await req(storageBaseUrl, '/faculty/roster/csv', {
        method: 'POST',
        token: sFacToken,
        body: {
          csvText: [
            'roll_number,full_name,course_code,section,expected_email',
            '23DS101,Riya Gupta,CSE407,A,riya@student.edu',
            '23DS102,Kabir Rao,CSE407P,A1,kabir@student.edu',
          ].join('\n'),
        },
      });

      const r1 = await req(storageBaseUrl, '/auth/register', {
        method: 'POST',
        body: {
          universityRollNumber: '23DS101',
          fullName: 'Riya Gupta',
          email: 'riya@student.edu',
          mobileNumber: '+919800000101',
          password: 'StudentPassword!26',
        },
      });
      const v1 = await req(storageBaseUrl, '/auth/verify-email', {
        method: 'POST',
        body: { email: 'riya@student.edu', code: r1.data.previewVerificationCode },
      });
      const riyaToken: string = v1.data.token;

      const r2 = await req(storageBaseUrl, '/auth/register', {
        method: 'POST',
        body: {
          universityRollNumber: '23DS102',
          fullName: 'Kabir Rao',
          email: 'kabir@student.edu',
          mobileNumber: '+919800000102',
          password: 'StudentPassword!26',
        },
      });
      const v2 = await req(storageBaseUrl, '/auth/verify-email', {
        method: 'POST',
        body: { email: 'kabir@student.edu', code: r2.data.previewVerificationCode },
      });
      const kabirToken: string = v2.data.token;

      // Traversal / bucket-prefixed paths must be rejected
      const badPathRes = await req(storageBaseUrl, '/faculty/resources/ppt-1-1', {
        method: 'PATCH',
        token: sFacToken,
        body: { storageObjectPath: '../secret.pdf' },
      });
      assert.equal(badPathRes.status, 400, 'TEST L FAILED: Traversal path must be rejected');

      const bucketPrefixRes = await req(storageBaseUrl, '/faculty/resources/ppt-1-1', {
        method: 'PATCH',
        token: sFacToken,
        body: { storageObjectPath: 'content-files/genai-lms/cse407/unit-1.pdf' },
      });
      assert.equal(bucketPrefixRes.status, 400, 'TEST L FAILED: Bucket-prefixed path must be rejected');

      // Assign clean relative path inside private 'content-files' bucket
      const assignRes = await req(storageBaseUrl, '/faculty/resources/ppt-1-1', {
        method: 'PATCH',
        token: sFacToken,
        body: { storageObjectPath: 'genai-lms/cse407/unit-1/ppt-1-1.pdf' },
      });
      assert.equal(assignRes.status, 200);

      // Unauthenticated, unenrolled (Kabir is only in CSE407P), and future-locked requests must NOT issue signed URLs
      const unauthSigned = await req(storageBaseUrl, '/resources/ppt-1-1/access?lectureNumber=1', {
        istDate: '2027-01-20',
      });
      assert.equal(unauthSigned.status, 401);

      const unenrolledSigned = await req(storageBaseUrl, '/resources/ppt-1-1/access?lectureNumber=1', {
        token: kabirToken,
        istDate: '2027-01-20',
      });
      assert.equal(unenrolledSigned.status, 403);

      const lockedSigned = await req(storageBaseUrl, '/resources/ppt-1-1/access?lectureNumber=1', {
        token: riyaToken,
        istDate: '2027-01-12',
      });
      assert.equal(lockedSigned.status, 403);
      assert.equal(signedUrlCalls.length, 0, 'TEST L FAILED: Blocked requests must never call createSignedUrl');

      // Authenticated + enrolled + unlocked student gets short-lived (120s) signed URL from 'content-files'
      const prevBucketEnv = process.env.SUPABASE_COURSE_MATERIALS_BUCKET;
      delete process.env.SUPABASE_COURSE_MATERIALS_BUCKET;
      const allowedSigned = await req(storageBaseUrl, '/resources/ppt-1-1/access?lectureNumber=1', {
        token: riyaToken,
        istDate: '2027-01-20',
      });
      if (prevBucketEnv !== undefined) process.env.SUPABASE_COURSE_MATERIALS_BUCKET = prevBucketEnv;

      assert.equal(allowedSigned.status, 200);
      assert.equal(allowedSigned.data.access.viewerKind, 'supabase_signed_pdf');
      assert.ok(
        allowedSigned.data.access.protectedViewUrl.includes('/object/sign/content-files/genai-lms/cse407/unit-1/ppt-1-1.pdf'),
        'TEST L FAILED: Signed URL must target private content-files bucket'
      );
      assert.equal(signedUrlCalls.length, 1);
      assert.equal(signedUrlCalls[0].bucket, 'content-files');
      assert.equal(signedUrlCalls[0].ttl, 120);

      // Verify LMS SQL migration does not create a separate bucket or alter storage.objects policies
      const migrationSql = fs.readFileSync(
        path.resolve(process.cwd(), 'supabase/migrations/20261215000000_generative_ai_lms_schema.sql'),
        'utf-8'
      );
      assert.equal(
        /INSERT\s+INTO\s+storage\.buckets/i.test(migrationSql),
        false,
        'TEST L FAILED: Migration must not create a separate storage bucket'
      );
      assert.equal(
        /CREATE\s+POLICY.*ON\s+storage\.objects/i.test(migrationSql),
        false,
        'TEST L FAILED: Migration must not create or alter storage.objects policies'
      );
      console.log('✓ TEST L passed: Private content-files bucket default, 120s signed URL gating, and non-destructive migration verified');

      // =========================================================================
      // TEST M: learning_resources Column Isolation, security_invoker & Student Profile Protections
      // =========================================================================
      // 1. Safe view uses WITH (security_invoker = true) & projects zero sensitive URL/path columns
      const safeViewMatch = migrationSql.match(
        /CREATE\s+OR\s+REPLACE\s+VIEW\s+public\.student_learning_resources_safe\s+WITH\s*\(\s*security_invoker\s*=\s*true\s*\)\s+AS([\s\S]*?)FROM\s+public\.learning_resources/i
      );
      assert.ok(
        safeViewMatch,
        'TEST M FAILED: Restricted view student_learning_resources_safe must use WITH (security_invoker = true)'
      );
      for (const forbiddenCol of ['original_file_ref', 'storage_object_path', 'protected_view_ref']) {
        assert.equal(
          safeViewMatch[1].includes(forbiddenCol),
          false,
          `TEST M FAILED: Safe view must NOT project ${forbiddenCol}`
        );
      }

      // 2. Column-level GRANT on learning_resources excludes sensitive URL/path columns & preserves RLS
      assert.ok(
        migrationSql.includes('REVOKE ALL ON public.learning_resources FROM PUBLIC, anon, authenticated;') &&
          migrationSql.includes('CREATE POLICY "resources_select_safe_or_faculty" ON public.learning_resources'),
        'TEST M FAILED: learning_resources must use column-level GRANT SELECT + RLS resources_select_safe_or_faculty'
      );
      const colGrantMatch = migrationSql.match(
        /GRANT\s+SELECT\s*\(([\s\S]*?)\)\s*ON\s+public\.learning_resources\s+TO\s+authenticated;/i
      );
      assert.ok(colGrantMatch, 'TEST M FAILED: Explicit column-level GRANT SELECT on learning_resources is required');
      for (const forbiddenCol of ['original_file_ref', 'storage_object_path', 'protected_view_ref']) {
        assert.equal(
          colGrantMatch[1].includes(forbiddenCol),
          false,
          `TEST M FAILED: Column GRANT on learning_resources must NOT include ${forbiddenCol}`
        );
      }

      // 3. student_profiles column-level UPDATE & trigger lock down privileged fields
      assert.ok(
        migrationSql.includes('REVOKE ALL ON public.student_profiles FROM PUBLIC, anon, authenticated;') &&
          migrationSql.includes('GRANT UPDATE (full_name, mobile_number) ON public.student_profiles TO authenticated;') &&
          migrationSql.includes('CREATE TRIGGER trg_student_profiles_protect_fields'),
        'TEST M FAILED: student_profiles must restrict student updates to full_name/mobile_number and protect role/roll/status/verified fields via trigger'
      );

      // 4. Attempt tables revoke write privileges from authenticated
      for (const attTable of ['test_attempts', 'unit_test_attempts', 'lab_assessment_attempts']) {
        assert.ok(
          migrationSql.includes(`REVOKE ALL ON public.${attTable} FROM PUBLIC, anon, authenticated;`),
          `TEST M FAILED: ${attTable} must revoke direct write grants from authenticated`
        );
      }

      // 5. Course resource list hides future-locked resources & strips internal refs
      const lockedList = await req(storageBaseUrl, '/courses/CSE407/resources', {
        token: riyaToken,
        istDate: '2027-01-12',
      });
      assert.equal(lockedList.status, 200);
      assert.equal(
        lockedList.data.resources.some((r: any) => r.resourceId === 'ppt-1-1'),
        false,
        'TEST M FAILED: Future-locked lecture resource must not be returned to students'
      );
      const unlockedList = await req(storageBaseUrl, '/courses/CSE407/resources', {
        token: riyaToken,
        istDate: '2027-01-20',
      });
      assert.equal(unlockedList.status, 200);
      for (const item of unlockedList.data.resources) {
        assert.equal('originalFileRef' in item, false, 'Student resource list must not expose originalFileRef');
        assert.equal('storageObjectPath' in item, false, 'Student resource list must not expose storageObjectPath');
        assert.equal('protectedViewRef' in item, false, 'Student resource list must not expose protectedViewRef');
      }

      // 6. Cross-course progress write & locked lecture progress write blocked
      const crossProgressTheory = await req(storageBaseUrl, '/progress/lecture/1', {
        method: 'PUT',
        token: kabirToken, // Kabir is enrolled ONLY in CSE407P
        istDate: '2027-01-20',
        body: { status: 'studied' },
      });
      assert.equal(crossProgressTheory.status, 403, 'TEST M FAILED: Unenrolled student cannot update CSE407 progress');

      const crossProgressLab = await req(storageBaseUrl, '/progress/lab/1', {
        method: 'PUT',
        token: riyaToken, // Riya is enrolled ONLY in CSE407
        istDate: '2027-01-20',
        body: { status: 'studied' },
      });
      assert.equal(crossProgressLab.status, 403, 'TEST M FAILED: Unenrolled student cannot update CSE407P progress');

      const lockedProgressTheory = await req(storageBaseUrl, '/progress/lecture/1', {
        method: 'PUT',
        token: riyaToken,
        istDate: '2027-01-12',
        body: { status: 'studied' },
      });
      assert.equal(lockedProgressTheory.status, 403, 'TEST M FAILED: Student cannot record progress on locked future lecture');

      // 7. Assessment dashboard filters strictly by enrolled course
      const riyaDash = await req(storageBaseUrl, '/assessments/my', {
        token: riyaToken,
        istDate: '2027-01-20',
      });
      assert.equal(riyaDash.status, 200);
      assert.equal(riyaDash.data.labAssessments.length, 0, 'CSE407-only student must not see CSE407P lab assessments');

      const kabirDash = await req(storageBaseUrl, '/assessments/my', {
        token: kabirToken,
        istDate: '2027-01-20',
      });
      assert.equal(kabirDash.status, 200);
      assert.equal(kabirDash.data.lectureTests.length, 0, 'CSE407P-only student must not see CSE407 lecture tests');
      assert.equal(kabirDash.data.unitTests.length, 0, 'CSE407P-only student must not see CSE407 unit tests');

      // 8. Faculty can manage originalFileRef safely (rejecting javascript: URIs)
      const jsUrlReject = await req(storageBaseUrl, '/faculty/resources/ppt-1-1', {
        method: 'PATCH',
        token: sFacToken,
        body: { originalFileRef: 'javascript:alert(1)' },
      });
      assert.equal(jsUrlReject.status, 400, 'TEST M FAILED: Unsafe protocol URL must be rejected');

      const facResources = await req(storageBaseUrl, '/faculty/resources', {
        token: sFacToken,
      });
      assert.equal(facResources.status, 200);
      assert.ok(
        facResources.data.resources.some((r: any) => typeof r.originalFileRef === 'string'),
        'Faculty portal must retain originalFileRef visibility'
      );
      console.log('✓ TEST M passed: security_invoker view, column-level GRANTs, profile/attempt protections, and faculty URL checks verified');

      // =========================================================================
      // TEST N: Assessment Input Hardening & Production Faculty-Claim Lockdown
      // =========================================================================
      // 1. Array-shaped answers payload rejected with 400; tampered score/passed fields ignored
      await req(storageBaseUrl, '/faculty/tests/cse407-lec-01', {
        method: 'PATCH',
        token: sFacToken,
        body: { approvalStatus: 'faculty_approved', isPublished: true },
      });

      const arrayAnswersRes = await req(storageBaseUrl, '/tests/cse407-lec-01/submit', {
        method: 'POST',
        token: riyaToken,
        istDate: '2027-01-20',
        body: { answers: [0, 1], idempotencyKey: 'sec-test-array-key-01' },
      });
      assert.equal(arrayAnswersRes.status, 400, 'TEST N FAILED: Array-shaped answers payload must be rejected with 400');

      const tamperedSubmitRes = await req(storageBaseUrl, '/tests/cse407-lec-01/submit', {
        method: 'POST',
        token: riyaToken,
        istDate: '2027-01-20',
        body: {
          answers: { wrong: 99 },
          score: 100,
          marks: 100,
          percentage: 100,
          passed: true,
          idempotencyKey: 'sec-test-tamper-key-01',
        },
      });
      assert.equal(tamperedSubmitRes.status, 201);
      assert.equal(tamperedSubmitRes.data.attempt.score, 0, 'TEST N FAILED: Client-supplied score/marks must be ignored');
      assert.equal(tamperedSubmitRes.data.attempt.passed, false, 'TEST N FAILED: Client-supplied passed flag must be ignored');

      // 2. Faculty claim endpoint permanently disabled when NODE_ENV=production
      const prevNodeEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      try {
        const prodStatusRes = await req(storageBaseUrl, '/auth/status');
        assert.equal(prodStatusRes.status, 200);
        assert.equal(
          prodStatusRes.data.facultySetupRequired,
          false,
          'TEST N FAILED: Production auth status must never advertise open faculty claim'
        );

        const prodClaimRes = await req(storageBaseUrl, '/auth/faculty-claim', {
          method: 'POST',
          body: {
            fullName: 'Prod Intruder',
            email: 'intruder@example.com',
            mobileNumber: '+919999999999',
            password: 'IntruderPassword!26',
          },
        });
        assert.equal(
          prodClaimRes.status,
          403,
          'TEST N FAILED: /auth/faculty-claim must return 403 in production'
        );
      } finally {
        process.env.NODE_ENV = prevNodeEnv;
      }
      console.log('✓ TEST N passed: Malformed answer arrays rejected, tampered scores ignored, and production faculty claim locked (403)');

      // =========================================================================
      // TEST O: Faculty Authorization Consistency (Unverified/Inactive Blocked)
      // =========================================================================
      // 1. SQL lms_current_role() and lms_is_faculty() require auth.uid() IS NOT NULL, account_status='active', email_verified=true
      assert.ok(
        /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.lms_current_role\(\)[\s\S]*?auth\.uid\(\)\s+IS\s+NOT\s+NULL[\s\S]*?account_status\s*=\s*'active'[\s\S]*?email_verified\s*=\s*true/i.test(
          migrationSql
        ),
        'TEST O FAILED: lms_current_role() must require auth.uid() IS NOT NULL, active status, and email_verified = true'
      );
      assert.ok(
        /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.lms_is_faculty\(\)[\s\S]*?public\.lms_current_role\(\)\s+IN\s*\('faculty',\s*'admin'\)/i.test(
          migrationSql
        ),
        'TEST O FAILED: lms_is_faculty() must be strictly consistent with lms_current_role()'
      );

      // 2. Supabase Auth path rejects inactive or unverified faculty accounts on API routes
      const mockProfilesByToken: Record<string, any> = {
        'jwt-unverified-faculty': {
          id: 'fac-unv',
          auth_user_id: 'auth-unv',
          role: 'faculty',
          university_roll_number: null,
          full_name: 'Unverified Faculty',
          email: 'unverified-fac@hemantkrkushwaha.com',
          mobile_number: '+919999000010',
          account_status: 'active',
          email_verified: false,
          mobile_verified: false,
          registered_at: '2026-12-01T00:00:00Z',
          course_enrollments: [],
        },
        'jwt-inactive-faculty': {
          id: 'fac-inact',
          auth_user_id: 'auth-inact',
          role: 'faculty',
          university_roll_number: null,
          full_name: 'Inactive Faculty',
          email: 'inactive-fac@hemantkrkushwaha.com',
          mobile_number: '+919999000011',
          account_status: 'inactive',
          email_verified: true,
          mobile_verified: false,
          registered_at: '2026-12-01T00:00:00Z',
          course_enrollments: [],
        },
        'jwt-active-verified-faculty': {
          id: 'fac-ok',
          auth_user_id: 'auth-ok',
          role: 'faculty',
          university_roll_number: null,
          full_name: 'Verified Faculty',
          email: 'verified-fac@hemantkrkushwaha.com',
          mobile_number: '+919999000012',
          account_status: 'active',
          email_verified: true,
          mobile_verified: false,
          registered_at: '2026-12-01T00:00:00Z',
          course_enrollments: [],
        },
        'jwt-active-student': {
          id: 'stu-jwt',
          auth_user_id: 'auth-stu',
          role: 'student',
          university_roll_number: '23DS888',
          full_name: 'Student JWT',
          email: 'stu-jwt@student.edu',
          mobile_number: '+919800000888',
          account_status: 'active',
          email_verified: true,
          mobile_verified: false,
          registered_at: '2026-12-01T00:00:00Z',
          course_enrollments: [],
        },
      };

      const mockAuthSb = {
        auth: {
          async getUser(jwt: string) {
            const prof = mockProfilesByToken[jwt];
            if (!prof) return { data: { user: null }, error: new Error('Invalid JWT') };
            return { data: { user: { id: prof.auth_user_id } }, error: null };
          },
        },
        from(table: string) {
          return {
            select(_cols: string, opts?: any) {
              if (table === 'approved_student_roster') {
                return {
                  order(_c: string, _opts?: any) {
                    return {
                      async limit(_n: number) {
                        return { data: [], error: null };
                      },
                    };
                  },
                };
              }
              if (table === 'student_profiles') {
                return {
                  eq(_col: string, authUserId: string) {
                    const findProf = async () => {
                      const prof = Object.values(mockProfilesByToken).find(
                        (p: any) => p.auth_user_id === authUserId
                      );
                      return { data: prof ?? null, error: null };
                    };
                    return {
                      single: findProf,
                      maybeSingle: findProf,
                    };
                  },
                };
              }
              if (table === 'faculty_announcements' && opts?.head) {
                return Promise.resolve({ count: 1, error: null });
              }
              return Promise.resolve({ data: [], error: null });
            },
            upsert() {
              return Promise.resolve({ data: [], error: null });
            },
            insert() {
              return Promise.resolve({ data: [], error: null });
            },
          };
        },
      };

      const authTestStore = new LmsStore({ supabaseClient: mockAuthSb });
      const authTestApp = express();
      authTestApp.use(express.json());
      authTestApp.use('/api/lms', createLmsRouter(authTestStore));
      const authTestServer = http.createServer(authTestApp);
      await new Promise<void>((resolve) => authTestServer.listen(0, '127.0.0.1', resolve));
      const authAddr = authTestServer.address();
      assert.ok(authAddr && typeof authAddr === 'object');
      const authBaseUrl = `http://127.0.0.1:${authAddr.port}/api/lms`;

      try {
        const unverifiedFacRes = await req(authBaseUrl, '/faculty/roster', {
          token: 'jwt-unverified-faculty',
        });
        assert.equal(unverifiedFacRes.status, 401, 'TEST O FAILED: Unverified faculty JWT must be rejected');

        const inactiveFacRes = await req(authBaseUrl, '/faculty/roster', {
          token: 'jwt-inactive-faculty',
        });
        assert.equal(inactiveFacRes.status, 401, 'TEST O FAILED: Inactive faculty JWT must be rejected');

        const studentJwtRes = await req(authBaseUrl, '/faculty/roster', {
          token: 'jwt-active-student',
        });
        assert.equal(studentJwtRes.status, 403, 'TEST O FAILED: Verified student JWT must get 403 on faculty routes');

        const verifiedFacRes = await req(authBaseUrl, '/faculty/roster', {
          token: 'jwt-active-verified-faculty',
        });
        assert.equal(verifiedFacRes.status, 200, 'TEST O FAILED: Active email-verified faculty JWT must be authorized');

        // Direct store-level check: unverified/inactive faculty object never treated as enrolled/faculty
        assert.equal(
          authTestStore.isEnrolled(
            {
              accountId: 'x',
              role: 'faculty',
              universityRollNumber: null,
              fullName: 'Unverified',
              email: 'u@x.com',
              mobileNumber: '9999999999',
              accountStatus: 'active',
              emailVerified: false,
              mobileVerified: false,
              registeredAt: '',
              enrollments: [],
            },
            'CSE407'
          ),
          false,
          'TEST O FAILED: isEnrolled must return false for emailVerified=false faculty'
        );
      } finally {
        await new Promise<void>((resolve) => authTestServer.close(() => resolve()));
      }
      console.log('✓ TEST O passed: lms_is_faculty() consistency & unverified/inactive faculty rejection verified');

      // =========================================================================
      // TEST P: SECURITY INVOKER Trigger, Explicit 19-Table+View Privileges & Profile Tamper Guard
      // =========================================================================
      // 1. Trigger lms_protect_student_profile_fields() must be SECURITY INVOKER (never SECURITY DEFINER!)
      const triggerFnMatch = migrationSql.match(
        /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.lms_protect_student_profile_fields\(\)([\s\S]*?)\$\$;/i
      );
      assert.ok(triggerFnMatch, 'TEST P FAILED: lms_protect_student_profile_fields() not found');
      assert.ok(
        /SECURITY\s+INVOKER/i.test(triggerFnMatch[1]),
        'TEST P FAILED: lms_protect_student_profile_fields() must use SECURITY INVOKER so current_user is accurate'
      );
      assert.equal(
        /SECURITY\s+DEFINER/i.test(triggerFnMatch[1]),
        false,
        'TEST P FAILED: lms_protect_student_profile_fields() must NOT use SECURITY DEFINER'
      );
      for (const immutableCol of [
        'NEW.id',
        'NEW.auth_user_id',
        'NEW.role',
        'NEW.university_roll_number',
        'NEW.email',
        'NEW.account_status',
        'NEW.email_verified',
        'NEW.mobile_verified',
        'NEW.registered_at',
      ]) {
        assert.ok(
          triggerFnMatch[1].includes(immutableCol),
          `TEST P FAILED: Profile trigger must guard ${immutableCol}`
        );
      }

      // 2. Explicit REVOKE/GRANT coverage across all 19 LMS tables and the safe view
      const all19Tables = [
        'courses',
        'approved_student_roster',
        'student_profiles',
        'course_enrollments',
        'course_units',
        'lectures',
        'lab_sessions',
        'learning_resources',
        'lecture_resource_mappings',
        'lecture_tests',
        'unit_tests',
        'lab_assessments',
        'test_questions',
        'test_attempts',
        'unit_test_attempts',
        'lab_assessment_attempts',
        'student_lecture_progress',
        'student_revision_notes',
        'faculty_announcements',
      ];
      for (const tbl of all19Tables) {
        assert.ok(
          migrationSql.includes(`REVOKE ALL ON public.${tbl} FROM PUBLIC, anon, authenticated;`),
          `TEST P FAILED: Missing explicit REVOKE ALL FROM PUBLIC, anon, authenticated on ${tbl}`
        );
        assert.ok(
          migrationSql.includes(`GRANT ALL ON public.${tbl} TO service_role;`),
          `TEST P FAILED: Missing explicit GRANT ALL TO service_role on ${tbl}`
        );
      }
      assert.ok(
        migrationSql.includes('REVOKE ALL ON public.student_learning_resources_safe FROM PUBLIC, anon;') &&
          migrationSql.includes('GRANT SELECT ON public.student_learning_resources_safe TO authenticated, service_role;'),
        'TEST P FAILED: Missing explicit grants on student_learning_resources_safe'
      );

      // 3. API profile update: student can update fullName & mobileNumber ONLY; immutable fields rejected with 403
      const safeProfilePatch = await req(storageBaseUrl, '/auth/profile', {
        method: 'PATCH',
        token: riyaToken,
        body: { fullName: 'Riya Gupta Updated', mobileNumber: '+919800000199' },
      });
      assert.equal(safeProfilePatch.status, 200, 'TEST P FAILED: Student should be able to update fullName & mobileNumber');
      assert.equal(safeProfilePatch.data.user.fullName, 'Riya Gupta Updated');
      assert.equal(safeProfilePatch.data.user.mobileNumber, '+919800000199');
      assert.equal(safeProfilePatch.data.user.role, 'student');
      assert.equal(safeProfilePatch.data.user.universityRollNumber, '23DS101');

      for (const tamperPayload of [
        { role: 'faculty' },
        { role: 'admin' },
        { universityRollNumber: '23DS999' },
        { email: 'spoofed@evil.test' },
        { accountStatus: 'inactive' },
        { emailVerified: false },
        { mobileVerified: true },
        { authUserId: '00000000-0000-0000-0000-000000000000' },
        { registeredAt: '2020-01-01T00:00:00Z' },
        { fullName: 'Ok Name', role: 'faculty' },
      ]) {
        const tamperRes = await req(storageBaseUrl, '/auth/profile', {
          method: 'PATCH',
          token: riyaToken,
          body: tamperPayload,
        });
        assert.equal(
          tamperRes.status,
          403,
          `TEST P FAILED: Student profile tamper attempt ${JSON.stringify(tamperPayload)} must return 403`
        );
      }
      console.log('✓ TEST P passed: SECURITY INVOKER trigger, 19-table+view privilege coverage, and profile tamper blocking verified');

      // =========================================================================
      // TEST Q: Student-to-Faculty Privilege Escalation Prevention & Server Identity
      // =========================================================================
      // 1. Existing student cannot be converted to faculty via /auth/faculty-claim
      const escalationHarness = new InMemoryPgHarness();
      escalationHarness.seedTestAccountForAuth({
        role: 'student',
        email: 'existing.student@university.edu',
        password: 'StudentPassword!26',
        fullName: 'Existing Student',
        universityRollNumber: '23DS777',
        accountStatus: 'active',
        emailVerified: true,
      });
      const escalationStore = new LmsStore({ repository: escalationHarness });
      const escApp = express();
      escApp.use(express.json());
      escApp.use('/api/lms', createLmsRouter(escalationStore));
      const escSrv = http.createServer(escApp);
      await new Promise<void>((resolve) => escSrv.listen(0, '127.0.0.1', resolve));
      const escAddr = escSrv.address();
      assert.ok(escAddr && typeof escAddr === 'object');
      const escBaseUrl = `http://127.0.0.1:${escAddr.port}/api/lms`;

      const prevEnvEmail = process.env.FACULTY_ADMIN_EMAIL;
      const prevEnvPass = process.env.FACULTY_ADMIN_PASSWORD;
      try {
        // Attempt 1: /auth/faculty-claim targeting existing student email -> 403 SECURITY_ERROR
        const claimEscalation = await req(escBaseUrl, '/auth/faculty-claim', {
          method: 'POST',
          body: {
            fullName: 'Escalated Faculty',
            email: 'existing.student@university.edu',
            mobileNumber: '+919800000777',
            password: 'NewFacultyPassword!26',
          },
        });
        assert.equal(claimEscalation.status, 403, 'TEST Q FAILED: Student email cannot be claimed as faculty');
        assert.ok(String(claimEscalation.data.error).includes('SECURITY_ERROR'));

        // Attempt 2: Even if FACULTY_ADMIN_EMAIL/PASSWORD match an existing student, login refuses escalation (403)
        process.env.FACULTY_ADMIN_EMAIL = 'existing.student@university.edu';
        process.env.FACULTY_ADMIN_PASSWORD = 'StudentPassword!26';
        const envEscalation = await req(escBaseUrl, '/auth/faculty/login', {
          method: 'POST',
          body: {
            email: 'existing.student@university.edu',
            password: 'StudentPassword!26',
          },
        });
        assert.equal(envEscalation.status, 403, 'TEST Q FAILED: Env bootstrap must never escalate existing student to faculty');

        // Confirm student's role remains strictly 'student' and can still sign in on student portal
        const stuStillStudent = await req(escBaseUrl, '/auth/student/login', {
          method: 'POST',
          body: { identifier: '23DS777', password: 'StudentPassword!26' },
        });
        assert.equal(stuStillStudent.status, 200);
        assert.equal(stuStillStudent.data.user.role, 'student');

        // Attempt 3: Verified student calling /auth/faculty/login -> 403 & faculty routes -> 403
        const stuOnFacPortal = await req(escBaseUrl, '/auth/faculty/login', {
          method: 'POST',
          body: { email: 'existing.student@university.edu', password: 'StudentPassword!26' },
        });
        assert.equal(stuOnFacPortal.status, 403);
        const stuOnFacRoster = await req(escBaseUrl, '/faculty/roster', {
          token: stuStillStudent.data.token,
        });
        assert.equal(stuOnFacRoster.status, 403);

        // Attempt 4: Verify repository & migration SQL contain zero unsafe ON CONFLICT role escalation
        const repoSrc = fs.readFileSync(
          path.resolve(process.cwd(), 'src/server/services/lmsPgRepository.ts'),
          'utf-8'
        );
        const rpcSql = fs.readFileSync(
          path.resolve(process.cwd(), 'supabase/migrations/20261216000000_lms_atomic_idempotent_submit.sql'),
          'utf-8'
        );
        assert.equal(
          /ON\s+CONFLICT\s*\(\s*auth_user_id\s*\)\s*DO\s+UPDATE\s+SET\s+role\s*=/i.test(repoSrc + migrationSql + rpcSql),
          false,
          'TEST Q FAILED: Unsafe ON CONFLICT DO UPDATE SET role found in codebase or migrations'
        );
      } finally {
        if (prevEnvEmail !== undefined) process.env.FACULTY_ADMIN_EMAIL = prevEnvEmail;
        else delete process.env.FACULTY_ADMIN_EMAIL;
        if (prevEnvPass !== undefined) process.env.FACULTY_ADMIN_PASSWORD = prevEnvPass;
        else delete process.env.FACULTY_ADMIN_PASSWORD;
        await new Promise<void>((resolve) => escSrv.close(() => resolve()));
      }
      console.log('✓ TEST Q passed: Student-to-faculty privilege escalation permanently blocked across all code paths');
    } finally {
      await new Promise<void>((resolve) => storageServer.close(() => resolve()));
    }

    console.log('\nALL 17 MANDATORY SECURITY & FUNCTIONAL TESTS (TEST A – TEST Q) PASSED!');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

runTests().catch((err) => {
  console.error('LMS SECURITY TEST SUITE FAILED:', err);
  process.exit(1);
});
