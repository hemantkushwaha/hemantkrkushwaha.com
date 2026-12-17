/**
 * Express API Routes for the Secure Generative AI Learning Hub (`/api/lms/*`)
 *
 * Enforces:
 * - Server-side Bearer token authentication on every protected endpoint (401 when missing/invalid)
 * - Fail-closed HTTP 503 when PostgreSQL / Supabase persistence is unavailable
 * - Role-Based Access Control (STUDENT vs FACULTY/ADMIN) with 403 on unauthorized actions
 * - Enrollment verification, IST calendar unlocking, lecture-to-resource binding,
 *   and strict student isolation on attempts, progress, and private revision notes.
 * - Client-generated idempotency keys for test submission retries.
 */

import { Router, Request, Response, NextFunction } from 'express';
import {
  isValidIdempotencyKey,
  LmsStore,
  lmsStore as defaultStore,
} from '../services/lmsStore.js';
import type { StoredProfileRecord } from '../services/lmsPgRepository.js';
import type { CourseCode } from '../../types/generativeAiCourse.js';

declare global {
  namespace Express {
    interface Request {
      lmsUser?: StoredProfileRecord;
      lmsAuthToken?: string;
    }
  }
}

const SESSION_COOKIE_NAME = 'lms_session';
const REFRESH_COOKIE_NAME = 'lms_refresh';

function parseCookies(cookieHeader?: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const rawVal = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      result[key] = rawVal;
    }
  }
  return result;
}

function isHttpsRequest(req: Request): boolean {
  return (
    req.secure ||
    String(req.headers['x-forwarded-proto'] || '')
      .split(',')[0]
      .trim()
      .toLowerCase() === 'https'
  );
}

function setSessionCookies(
  req: Request,
  res: Response,
  token: string,
  refreshToken?: string
) {
  const secure = isHttpsRequest(req);
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/api/lms',
    secure,
    maxAge: 60 * 60 * 1000,
  });
  if (refreshToken) {
    res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/api/lms',
      secure,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
  }
}

function clearSessionCookies(req: Request, res: Response) {
  const secure = isHttpsRequest(req);
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/api/lms',
    secure,
  });
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/api/lms',
    secure,
  });
}

export function createLmsRouter(store: LmsStore = defaultStore): Router {
  const router = Router();

  const getClockDate = (req: Request): string | undefined => {
    if (process.env.NODE_ENV === 'test' && typeof req.headers['x-test-ist-date'] === 'string') {
      return req.headers['x-test-ist-date'];
    }
    return undefined;
  };

  const handleErr = (res: Response, err: unknown) => {
    const e = err as { status?: number; message?: unknown; code?: string };
    const status = typeof e?.status === 'number' ? e.status : 500;
    const rawMsg = e?.message;
    const msg =
      typeof rawMsg === 'string' && rawMsg.trim()
        ? rawMsg.trim()
        : rawMsg && typeof rawMsg === 'object'
          ? JSON.stringify(rawMsg)
          : 'Unexpected server error.';
    res.status(status).json({
      success: false,
      ...(e?.code ? { code: e.code } : {}),
      error: msg,
    });
  };

  // Auth middleware (supports Authorization: Bearer OR HttpOnly session cookie)
  const requireAuth = async (req: Request, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    const cookies = parseCookies(req.headers.cookie);

    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const token = authHeader.slice(7).trim();
        const user = await store.authenticateBearer(authHeader);
        if (!user) {
          res.status(401).json({
            success: false,
            error: 'Authentication required. Please sign in with your verified student or faculty account.',
          });
          return;
        }
        req.lmsUser = user;
        req.lmsAuthToken = token;
        next();
        return;
      } catch (err) {
        handleErr(res, err);
        return;
      }
    }

    const cookieToken = cookies[SESSION_COOKIE_NAME];
    const refreshCookie = cookies[REFRESH_COOKIE_NAME];

    if (!cookieToken && !refreshCookie) {
      res.status(401).json({
        success: false,
        error: 'Authentication required. Please sign in with your verified student or faculty account.',
      });
      return;
    }

    try {
      if (cookieToken) {
        const user = await store.authenticateBearer(`Bearer ${cookieToken}`);
        if (user) {
          req.lmsUser = user;
          req.lmsAuthToken = cookieToken;
          next();
          return;
        }
      }

      if (refreshCookie) {
        const refreshed = await store.refreshSession(refreshCookie);
        if (refreshed) {
          setSessionCookies(req, res, refreshed.token, refreshed.refreshToken);
          req.lmsUser = refreshed.user;
          req.lmsAuthToken = refreshed.token;
          next();
          return;
        }
      }

      clearSessionCookies(req, res);
      res.status(401).json({
        success: false,
        error: 'Your session has expired or is no longer active. Please sign in again.',
      });
    } catch (err) {
      handleErr(res, err);
    }
  };

  // Faculty/Admin RBAC middleware (requires authenticated, active, email-verified faculty/admin)
  const requireFaculty = (req: Request, res: Response, next: NextFunction) => {
    if (
      !req.lmsUser ||
      req.lmsUser.accountStatus !== 'active' ||
      !req.lmsUser.emailVerified ||
      (req.lmsUser.role !== 'faculty' && req.lmsUser.role !== 'admin')
    ) {
      res.status(403).json({
        success: false,
        error: 'Forbidden: Verified active Faculty or Administrator privileges are required for this action.',
      });
      return;
    }
    next();
  };

  // ===========================================================================
  // 1. PUBLIC AUTH ENDPOINTS (Zero course content or student PII exposed here!)
  // ===========================================================================
  router.get('/auth/status', async (_req, res) => {
    try {
      const status = await store.getAuthStatus();
      res.json({ success: true, ...status });
    } catch (err) {
      handleErr(res, err);
    }
  });

  router.post('/auth/faculty-claim', async (req, res) => {
    try {
      const result = await store.claimFacultyAccount({
        fullName: String(req.body?.fullName || ''),
        email: String(req.body?.email || ''),
        mobileNumber: String(req.body?.mobileNumber || ''),
        password: String(req.body?.password || ''),
      });
      setSessionCookies(req, res, result.token, result.refreshToken);
      res.status(201).json({ success: true, token: result.token, user: result.user });
    } catch (err) {
      handleErr(res, err);
    }
  });

  router.post('/auth/register', async (req, res) => {
    try {
      const result = await store.registerStudent({
        universityRollNumber: String(req.body?.universityRollNumber || ''),
        fullName: String(req.body?.fullName || ''),
        email: String(req.body?.email || ''),
        mobileNumber: String(req.body?.mobileNumber || ''),
        password: String(req.body?.password || ''),
      });
      res.status(201).json({ success: true, ...result });
    } catch (err) {
      handleErr(res, err);
    }
  });

  router.post('/auth/verify-email', async (req, res) => {
    try {
      const result = await store.verifyStudentEmail(
        String(req.body?.email || ''),
        String(req.body?.code || '')
      );
      setSessionCookies(req, res, result.token, result.refreshToken);
      res.json({ success: true, token: result.token, user: result.user });
    } catch (err) {
      handleErr(res, err);
    }
  });

  router.post('/auth/student/login', async (req, res) => {
    try {
      const identifier = String(req.body?.identifier ?? req.body?.email ?? '');
      const result = await store.loginStudent(identifier, String(req.body?.password || ''));
      setSessionCookies(req, res, result.token, result.refreshToken);
      res.json({ success: true, token: result.token, user: result.user });
    } catch (err) {
      handleErr(res, err);
    }
  });

  router.post('/auth/faculty/login', async (req, res) => {
    try {
      const result = await store.loginFaculty(
        String(req.body?.email || ''),
        String(req.body?.password || '')
      );
      setSessionCookies(req, res, result.token, result.refreshToken);
      res.json({ success: true, token: result.token, user: result.user });
    } catch (err) {
      handleErr(res, err);
    }
  });

  router.post('/auth/login', async (req, res) => {
    try {
      const portalRaw = req.body?.portal;
      const portal =
        portalRaw === 'student' || portalRaw === 'faculty' ? portalRaw : undefined;
      const identifier = String(req.body?.identifier ?? req.body?.email ?? '');
      const result = await store.login(identifier, String(req.body?.password || ''), portal);
      setSessionCookies(req, res, result.token, result.refreshToken);
      res.json({ success: true, token: result.token, user: result.user });
    } catch (err) {
      handleErr(res, err);
    }
  });

  router.post('/auth/forgot-password', async (req, res) => {
    try {
      const email = String(req.body?.email || '');
      const portal = req.body?.portal === 'faculty' ? 'faculty' : 'student';
      const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : '';
      const redirectTo = originHeader
        ? `${originHeader}/${portal}/login`
        : undefined;
      const result = await store.requestPasswordReset(email, redirectTo);
      res.json({ success: true, ...result });
    } catch (err) {
      handleErr(res, err);
    }
  });

  router.post('/auth/logout', requireAuth, async (req, res) => {
    try {
      const token =
        req.lmsAuthToken || req.headers.authorization?.slice(7).trim();
      if (token) await store.logout(token);
      clearSessionCookies(req, res);
      res.json({ success: true });
    } catch (err) {
      clearSessionCookies(req, res);
      handleErr(res, err);
    }
  });

  router.get('/auth/me', requireAuth, (req, res) => {
    res.json({ success: true, user: store.toPublicProfile(req.lmsUser!) });
  });

  // Allow authenticated active/verified users to update ONLY fullName and mobileNumber
  router.patch('/auth/profile', requireAuth, async (req, res) => {
    try {
      const body = (req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {}) as Record<string, unknown>;
      const forbiddenFields = [
        'id',
        'accountId',
        'authUserId',
        'auth_user_id',
        'role',
        'universityRollNumber',
        'university_roll_number',
        'email',
        'accountStatus',
        'account_status',
        'emailVerified',
        'email_verified',
        'mobileVerified',
        'mobile_verified',
        'registeredAt',
        'registered_at',
        'enrollments',
      ];
      const attempted = forbiddenFields.filter((f) => f in body);
      if (attempted.length > 0) {
        res.status(403).json({
          success: false,
          error: `Students cannot modify protected profile fields (${attempted.join(', ')}).`,
        });
        return;
      }

      const updated = await store.updateOwnProfile(req.lmsUser!, {
        fullName: typeof body.fullName === 'string' ? body.fullName : undefined,
        mobileNumber: typeof body.mobileNumber === 'string' ? body.mobileNumber : undefined,
      });
      res.json({ success: true, user: updated });
    } catch (err) {
      handleErr(res, err);
    }
  });

  // ===========================================================================
  // 2. PROTECTED COURSE CALENDAR, ANNOUNCEMENTS, LECTURES & VIEW-ONLY RESOURCES
  // ===========================================================================
  router.get('/courses/:courseCode/calendar', requireAuth, async (req, res) => {
    try {
      const courseCode = req.params.courseCode.toUpperCase() as CourseCode;
      if (courseCode !== 'CSE407' && courseCode !== 'CSE407P') {
        res.status(404).json({ success: false, error: 'Unknown course code.' });
        return;
      }
      if (!store.isEnrolled(req.lmsUser!, courseCode)) {
        res.status(403).json({ success: false, error: 'Not enrolled in this course.' });
        return;
      }
      if (courseCode === 'CSE407') {
        const cal = await store.getTheoryCalendar(getClockDate(req));
        res.json({ success: true, ...cal });
      } else {
        const sessions = await store.getLabCalendar(getClockDate(req));
        res.json({
          success: true,
          timezone: 'Asia/Kolkata',
          sessions,
        });
      }
    } catch (err) {
      handleErr(res, err);
    }
  });

  router.get('/courses/:courseCode/announcements', requireAuth, async (req, res) => {
    try {
      const courseCode = req.params.courseCode.toUpperCase() as CourseCode;
      if (courseCode !== 'CSE407' && courseCode !== 'CSE407P') {
        res.status(404).json({ success: false, error: 'Unknown course code.' });
        return;
      }
      if (!store.isEnrolled(req.lmsUser!, courseCode)) {
        res.status(403).json({ success: false, error: 'Not enrolled in this course.' });
        return;
      }
      const announcements = await store.listAnnouncements(courseCode);
      res.json({ success: true, announcements });
    } catch (err) {
      handleErr(res, err);
    }
  });

  router.get('/courses/CSE407/lectures/:lectureNumber', requireAuth, async (req, res) => {
    try {
      if (!store.isEnrolled(req.lmsUser!, 'CSE407')) {
        res.status(403).json({ success: false, error: 'Not enrolled in CSE407.' });
        return;
      }
      const lectureNumber = Number.parseInt(req.params.lectureNumber, 10);
      if (!Number.isInteger(lectureNumber) || lectureNumber < 1 || lectureNumber > 45) {
        res.status(400).json({ success: false, error: 'Invalid lecture number (1–45).' });
        return;
      }
      const payload = await store.getResourcesForLectureProtected(
        req.lmsUser!,
        lectureNumber,
        getClockDate(req)
      );
      res.json({ success: true, ...payload });
    } catch (err) {
      handleErr(res, err);
    }
  });

  router.get('/courses/:courseCode/resources', requireAuth, async (req, res) => {
    try {
      const courseCode = req.params.courseCode.toUpperCase() as CourseCode;
      if (courseCode !== 'CSE407' && courseCode !== 'CSE407P') {
        res.status(404).json({ success: false, error: 'Unknown course code.' });
        return;
      }
      if (!store.isEnrolled(req.lmsUser!, courseCode)) {
        res.status(403).json({ success: false, error: 'Not enrolled in this course.' });
        return;
      }
      const resources = await store.listCourseResourcesSafe(req.lmsUser!, courseCode, getClockDate(req));
      res.json({ success: true, resources });
    } catch (err) {
      handleErr(res, err);
    }
  });

  router.get('/resources/:resourceId/access', requireAuth, async (req, res) => {
    try {
      const lecParam = req.query.lectureNumber
        ? Number.parseInt(String(req.query.lectureNumber), 10)
        : undefined;
      const access = await store.issueProtectedResourceView(
        req.lmsUser!,
        req.params.resourceId,
        Number.isInteger(lecParam) ? lecParam : undefined,
        getClockDate(req)
      );
      res.json({ success: true, access });
    } catch (err) {
      handleErr(res, err);
    }
  });

  // ===========================================================================
  // 3. PROTECTED ASSESSMENTS & MY ASSESSMENTS DASHBOARD
  // ===========================================================================
  router.get('/assessments/my', requireAuth, async (req, res) => {
    try {
      const dashboard = await store.getMyAssessmentsDashboard(req.lmsUser!, getClockDate(req));
      res.json({ success: true, ...dashboard });
    } catch (err) {
      handleErr(res, err);
    }
  });

  router.get('/tests/:testId', requireAuth, async (req, res) => {
    try {
      const test = await store.getTestForStudent(req.lmsUser!, req.params.testId, getClockDate(req));
      res.json({ success: true, test });
    } catch (err) {
      handleErr(res, err);
    }
  });

  router.post('/tests/:testId/submit', requireAuth, async (req, res) => {
    try {
      const rawAnswers = req.body?.answers;
      if (!rawAnswers || typeof rawAnswers !== 'object' || Array.isArray(rawAnswers)) {
        res.status(400).json({ success: false, error: 'Answers object is required.' });
        return;
      }
      const idempotencyKey = req.body?.idempotencyKey;
      if (!isValidIdempotencyKey(idempotencyKey)) {
        res.status(400).json({
          success: false,
          error:
            'Valid client idempotencyKey (8–128 alphanumeric, dot, underscore, colon, or hyphen characters) is required.',
        });
        return;
      }
      const attempt = await store.submitTestAttempt(
        req.lmsUser!,
        req.params.testId,
        rawAnswers as Record<string, number>,
        idempotencyKey,
        getClockDate(req)
      );
      res.status(attempt.idempotentReplay ? 200 : 201).json({ success: true, attempt });
    } catch (err) {
      handleErr(res, err);
    }
  });

  router.get('/attempts/:attemptId', requireAuth, async (req, res) => {
    try {
      const attempt = await store.getAttemptById(req.lmsUser!, req.params.attemptId);
      res.json({ success: true, attempt });
    } catch (err) {
      handleErr(res, err);
    }
  });

  // Explicitly block any attempt modification by students
  router.patch('/attempts/:attemptId', requireAuth, (_req, res) => {
    res.status(403).json({
      success: false,
      error: 'Submitted assessment scores and answers are immutable and cannot be edited.',
    });
  });

  // ===========================================================================
  // 4. PROTECTED STUDENT PROGRESS & PRIVATE REVISION NOTES
  // ===========================================================================
  router.get('/progress', requireAuth, async (req, res) => {
    try {
      const progress = await store.getStudentProgress(req.lmsUser!.accountId);
      res.json({ success: true, progress });
    } catch (err) {
      handleErr(res, err);
    }
  });

  router.put('/progress/lecture/:lectureNumber', requireAuth, async (req, res) => {
    try {
      if (!store.isEnrolled(req.lmsUser!, 'CSE407')) {
        res.status(403).json({ success: false, error: 'Not enrolled in CSE407.' });
        return;
      }
      const lectureNumber = Number.parseInt(req.params.lectureNumber, 10);
      if (!Number.isInteger(lectureNumber) || lectureNumber < 1 || lectureNumber > 45) {
        res.status(400).json({ success: false, error: 'Invalid lecture number.' });
        return;
      }
      const isFaculty =
        req.lmsUser!.accountStatus === 'active' &&
        req.lmsUser!.emailVerified &&
        (req.lmsUser!.role === 'faculty' || req.lmsUser!.role === 'admin');
      if (!isFaculty) {
        const cal = await store.getTheoryCalendar(getClockDate(req));
        const entry = cal.entries.find((e) => e.lectureNumber === lectureNumber);
        if (!entry || !entry.isUnlocked) {
          res.status(403).json({
            success: false,
            error: 'Cannot update progress or notes for a lecture that is still locked (Asia/Kolkata).',
          });
          return;
        }
      }
      const validStatuses = new Set(['not_started', 'in_progress', 'studied', 'needs_revision']);
      if (req.body?.status !== undefined && !validStatuses.has(req.body.status)) {
        res.status(400).json({ success: false, error: 'Invalid lecture progress status.' });
        return;
      }
      const progress = await store.updateStudentLectureProgress(
        req.lmsUser!.accountId,
        lectureNumber,
        {
          status: req.body?.status,
          notes: req.body?.notes,
          markOpened: Boolean(req.body?.markOpened),
        }
      );
      res.json({ success: true, progress });
    } catch (err) {
      handleErr(res, err);
    }
  });

  router.put('/progress/lab/:labNumber', requireAuth, async (req, res) => {
    try {
      if (!store.isEnrolled(req.lmsUser!, 'CSE407P')) {
        res.status(403).json({ success: false, error: 'Not enrolled in CSE407P.' });
        return;
      }
      const labNumber = Number.parseInt(req.params.labNumber, 10);
      if (!Number.isInteger(labNumber) || labNumber < 1 || labNumber > 15) {
        res.status(400).json({ success: false, error: 'Invalid lab session number.' });
        return;
      }
      const isFaculty =
        req.lmsUser!.accountStatus === 'active' &&
        req.lmsUser!.emailVerified &&
        (req.lmsUser!.role === 'faculty' || req.lmsUser!.role === 'admin');
      if (!isFaculty) {
        const labCal = await store.getLabCalendar(getClockDate(req));
        const labEntry = labCal.find((l) => l.labNumber === labNumber);
        if (!labEntry || !labEntry.isUnlocked) {
          res.status(403).json({
            success: false,
            error: 'Cannot update progress or notes for a lab session that is still locked (Asia/Kolkata).',
          });
          return;
        }
      }
      const validStatuses = new Set(['not_started', 'in_progress', 'studied', 'needs_revision']);
      if (req.body?.status !== undefined && !validStatuses.has(req.body.status)) {
        res.status(400).json({ success: false, error: 'Invalid lab progress status.' });
        return;
      }
      const progress = await store.updateStudentLabProgress(req.lmsUser!.accountId, labNumber, {
        status: req.body?.status,
        observations: req.body?.observations,
        revisionNotes: req.body?.revisionNotes,
      });
      res.json({ success: true, progress });
    } catch (err) {
      handleErr(res, err);
    }
  });

  // ===========================================================================
  // 5. FACULTY / ADMIN PROTECTED ENDPOINTS (RBAC ENFORCED)
  // ===========================================================================
  router.get('/faculty/roster', requireAuth, requireFaculty, async (_req, res) => {
    try {
      const roster = await store.listRoster();
      res.json({ success: true, roster });
    } catch (err) {
      handleErr(res, err);
    }
  });

  router.post('/faculty/roster', requireAuth, requireFaculty, async (req, res) => {
    try {
      const entry = await store.addRosterEntry({
        universityRollNumber: String(req.body?.universityRollNumber || ''),
        fullName: String(req.body?.fullName || ''),
        courseCode: String(req.body?.courseCode || 'CSE407').toUpperCase() as CourseCode,
        section: String(req.body?.section || 'A'),
        expectedEmail: req.body?.expectedEmail ? String(req.body.expectedEmail) : undefined,
      });
      res.status(201).json({ success: true, entry });
    } catch (err) {
      handleErr(res, err);
    }
  });

  router.post('/faculty/roster/csv', requireAuth, requireFaculty, async (req, res) => {
    try {
      const csvText = String(req.body?.csvText || '');
      if (!csvText.trim()) {
        res.status(400).json({ success: false, error: 'CSV content is required.' });
        return;
      }
      const result = await store.importRosterCsv(csvText);
      res.status(201).json({ success: true, ...result });
    } catch (err) {
      handleErr(res, err);
    }
  });

  router.delete('/faculty/roster/:rosterId', requireAuth, requireFaculty, async (req, res) => {
    try {
      const removed = await store.removeRosterEntry(req.params.rosterId);
      res.json({ success: removed });
    } catch (err) {
      handleErr(res, err);
    }
  });

  router.get('/faculty/students', requireAuth, requireFaculty, async (_req, res) => {
    try {
      const students = await store.listStudentsForFaculty();
      res.json({ success: true, students });
    } catch (err) {
      handleErr(res, err);
    }
  });

  router.patch('/faculty/students/:accountId/status', requireAuth, requireFaculty, async (req, res) => {
    try {
      const status = req.body?.status === 'inactive' ? 'inactive' : 'active';
      const student = await store.setStudentAccountStatus(req.params.accountId, status);
      res.json({ success: true, student });
    } catch (err) {
      handleErr(res, err);
    }
  });

  router.patch('/faculty/schedule/:courseCode/:lectureNumber', requireAuth, requireFaculty, async (req, res) => {
    try {
      const courseCode = req.params.courseCode.toUpperCase() as CourseCode;
      const lectureNumber = Number.parseInt(req.params.lectureNumber, 10);
      const override = await store.updateLectureSchedule(courseCode, lectureNumber, {
        rescheduledDateISO: req.body?.rescheduledDateISO,
        actualDateISO: req.body?.actualDateISO,
        isConducted: req.body?.isConducted,
        releaseOverride: req.body?.releaseOverride,
      });
      res.json({ success: true, override });
    } catch (err) {
      handleErr(res, err);
    }
  });

  router.post('/faculty/announcements', requireAuth, requireFaculty, async (req, res) => {
    try {
      const courseCode = String(req.body?.courseCode || 'CSE407').toUpperCase() as CourseCode;
      const announcement = await store.addAnnouncement(
        courseCode,
        String(req.body?.title || ''),
        String(req.body?.body || ''),
        req.lmsUser!.accountId,
        req.lmsUser!.fullName
      );
      res.status(201).json({ success: true, announcement });
    } catch (err) {
      handleErr(res, err);
    }
  });

  router.get('/faculty/resources', requireAuth, requireFaculty, async (_req, res) => {
    try {
      const resources = await store.listResourcesForFaculty();
      res.json({ success: true, resources });
    } catch (err) {
      handleErr(res, err);
    }
  });

  router.patch('/faculty/resources/:resourceId', requireAuth, requireFaculty, async (req, res) => {
    try {
      const body = req.body || {};
      const updated = await store.updateResourceForFaculty(req.params.resourceId, {
        isPublished: typeof body.isPublished === 'boolean' ? body.isPublished : undefined,
        verificationStatus: body.verificationStatus,
        resourceScope: body.resourceScope,
        lectureNumbers: Array.isArray(body.lectureNumbers) ? body.lectureNumbers : undefined,
        storageObjectPath:
          body.storageObjectPath === null || typeof body.storageObjectPath === 'string'
            ? body.storageObjectPath
            : undefined,
        originalFileRef:
          body.originalFileRef === null || typeof body.originalFileRef === 'string'
            ? body.originalFileRef
            : undefined,
        notes: typeof body.notes === 'string' ? body.notes : undefined,
      });
      res.json({ success: true, resource: updated });
    } catch (err) {
      handleErr(res, err);
    }
  });

  router.get('/faculty/tests', requireAuth, requireFaculty, async (_req, res) => {
    try {
      const tests = await store.listAllTestsForFaculty();
      res.json({ success: true, tests });
    } catch (err) {
      handleErr(res, err);
    }
  });

  router.patch('/faculty/tests/:testId', requireAuth, requireFaculty, async (req, res) => {
    try {
      const updated = await store.updateTestForFaculty(req.params.testId, req.body || {});
      res.json({ success: true, test: updated });
    } catch (err) {
      handleErr(res, err);
    }
  });

  router.patch('/faculty/tests/:testId/questions/:questionId', requireAuth, requireFaculty, async (req, res) => {
    try {
      const updated = await store.updateTestQuestionForFaculty(
        req.params.testId,
        req.params.questionId,
        req.body || {}
      );
      res.json({ success: true, question: updated });
    } catch (err) {
      handleErr(res, err);
    }
  });

  router.post('/faculty/tests/approve-batch', requireAuth, requireFaculty, async (req, res) => {
    try {
      const result = await store.approveAndPublishBatch({
        kind: req.body?.kind,
        unitNumber: typeof req.body?.unitNumber === 'number' ? req.body.unitNumber : undefined,
        publish: Boolean(req.body?.publish),
      });
      res.json({ success: true, ...result });
    } catch (err) {
      handleErr(res, err);
    }
  });

  router.get('/faculty/performance', requireAuth, requireFaculty, async (_req, res) => {
    try {
      const attempts = await store.getFacultyPerformanceSummary();
      res.json({ success: true, attempts });
    } catch (err) {
      handleErr(res, err);
    }
  });

  return router;
}

export const lmsRouter = createLmsRouter();
