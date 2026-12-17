/**
 * Server-Authoritative LMS Store, Authentication & Access Control Service
 *
 * Security & Persistence Guarantees:
 * - Zero runtime in-memory state fallback: defaults strictly to `SupabaseLmsRepository`
 *   (PostgreSQL + Supabase Auth), failing closed with HTTP 503 (`LmsDbUnavailableError`)
 *   whenever the database is unconfigured or unavailable.
 * - Optional `repository` / `storageClient` constructor injection is provided exclusively
 *   for isolated unit/integration test harnesses.
 * - Derives student/faculty identity strictly from the server-verified Supabase Auth
 *   session (`authUserId`), never trusting client-supplied student IDs, roles, or scores.
 * - Original Google `/edit` URLs stay strictly server-side; students only ever receive
 *   sanitized view-only preview/embed URLs or short-lived (120s) Supabase private
 *   `content-files` signed URLs.
 * - All test submissions run atomically & idempotently through PostgreSQL RPC
 *   `public.lms_submit_attempt_atomic`.
 */

import type { CourseCode, LectureStatus } from '../../types/generativeAiCourse.js';
import type {
  ApprovedRosterEntry,
  AssessmentAttemptRecord,
  AssessmentDefinition,
  AssessmentQuestion,
  CourseEnrollmentRecord,
  FacultyAnnouncement,
  LectureScheduleOverride,
  LmsUserProfile,
  ProtectedResourceAccessPayload,
  ProtectedResourceMapping,
  ReleaseOverride,
  StudentProgressSyncPayload,
  TestSettings,
} from '../../types/lms.js';
import { THEORY_LECTURES, THEORY_UNITS } from '../../data/generativeAiTheoryData.js';
import { LAB_SESSIONS } from '../../data/generativeAiLabData.js';
import {
  buildProtectedViewUrl,
  computeOfficialWhatsNext,
  evaluateLectureCalendarEntry,
  getTodayIST,
} from '../../lib/calendarClock.js';
import { getLmsServerSupabaseClient } from '../lib/lmsSupabaseServer.js';
import { validateStoragePath } from '../../services/storageService.js';
import {
  type InternalResourceRecord,
  LmsHttpError,
  type LmsRepository,
  type StoredProfileRecord,
  SupabaseLmsRepository,
} from './lmsPgRepository.js';

const IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9._:-]{8,128}$/;

export function isValidIdempotencyKey(value: unknown): value is string {
  return typeof value === 'string' && IDEMPOTENCY_KEY_RE.test(value.trim());
}

export class LmsStore {
  private readonly repo: LmsRepository;
  private readonly storageClientOverride?: any;

  constructor(options?: { repository?: LmsRepository; supabaseClient?: any }) {
    this.storageClientOverride = options?.supabaseClient;
    this.repo = options?.repository ?? new SupabaseLmsRepository(options?.supabaseClient);
  }

  public toPublicProfile(acc: LmsUserProfile | StoredProfileRecord): LmsUserProfile {
    return {
      accountId: acc.accountId,
      role: acc.role,
      universityRollNumber: acc.universityRollNumber,
      fullName: acc.fullName,
      email: acc.email,
      mobileNumber: acc.mobileNumber,
      accountStatus: acc.accountStatus,
      emailVerified: acc.emailVerified,
      mobileVerified: acc.mobileVerified,
      registeredAt: acc.registeredAt,
      enrollments: acc.enrollments,
    };
  }

  public async getAuthStatus() {
    const allowPreviewClaim = process.env.NODE_ENV !== 'production';
    if (!this.repo.isConfigured()) {
      return {
        supabaseAuthConfigured: false,
        supabaseConfigured: false,
        databaseConfigured: false,
        migrationsRequired: false,
        smsOtpConfigured: false,
        facultySetupRequired: false,
        rosterCount: 0,
        timezone: 'Asia/Kolkata',
        todayIST: getTodayIST(),
      };
    }

    try {
      const authConfigured = this.repo.isAuthConfigured ? this.repo.isAuthConfigured() : true;
      const [hasFaculty, rosterCount] = await Promise.all([
        this.repo.hasFacultyAccount(),
        this.repo.countRoster(),
      ]);
      return {
        supabaseAuthConfigured: authConfigured,
        supabaseConfigured: true,
        databaseConfigured: true,
        migrationsRequired: false,
        smsOtpConfigured: false,
        facultySetupRequired: allowPreviewClaim && authConfigured && !hasFaculty,
        rosterCount,
        timezone: 'Asia/Kolkata',
        todayIST: getTodayIST(),
      };
    } catch {
      return {
        supabaseAuthConfigured: true,
        supabaseConfigured: true,
        databaseConfigured: false,
        migrationsRequired: true,
        smsOtpConfigured: false,
        facultySetupRequired: false,
        rosterCount: 0,
        timezone: 'Asia/Kolkata',
        todayIST: getTodayIST(),
      };
    }
  }

  public async claimFacultyAccount(input: {
    fullName: string;
    email: string;
    mobileNumber: string;
    password: string;
  }) {
    if (process.env.NODE_ENV === 'production') {
      throw new LmsHttpError(
        403,
        'Faculty administrator setup is disabled in production; configure FACULTY_ADMIN_EMAIL and FACULTY_ADMIN_PASSWORD on the server.'
      );
    }

    const email = input.email.trim().toLowerCase();
    const fullName = input.fullName.trim();
    const mobileNumber = input.mobileNumber.trim();
    if (!email || !email.includes('@') || !fullName || input.password.length < 8) {
      throw new LmsHttpError(
        400,
        'Valid name, email, and a password of at least 8 characters are required.'
      );
    }

    const res = await this.repo.claimFacultyAccount({
      fullName,
      email,
      mobileNumber: mobileNumber || 'Faculty Office',
      password: input.password,
    });
    return { token: res.token, refreshToken: res.refreshToken, user: this.toPublicProfile(res.user) };
  }

  // ---------------------------------------------------------------------------
  // Faculty-Controlled Approved Student Roster
  // ---------------------------------------------------------------------------
  public async listRoster(): Promise<ApprovedRosterEntry[]> {
    await this.repo.ensureCatalogSeeded();
    return this.repo.listRoster();
  }

  public async addRosterEntry(input: {
    universityRollNumber: string;
    fullName: string;
    courseCode: CourseCode;
    section: string;
    expectedEmail?: string;
  }): Promise<ApprovedRosterEntry> {
    const roll = input.universityRollNumber.trim().toUpperCase();
    const fullName = input.fullName.trim().replace(/\s+/g, ' ');
    const section = input.section.trim() || (input.courseCode === 'CSE407' ? 'A' : 'A1');
    if (!roll || !fullName || (input.courseCode !== 'CSE407' && input.courseCode !== 'CSE407P')) {
      throw new LmsHttpError(
        400,
        'Valid roll number, full name, and course code (CSE407 or CSE407P) are required.'
      );
    }
    await this.repo.ensureCatalogSeeded();
    return this.repo.upsertRosterEntry({
      universityRollNumber: roll,
      fullName,
      courseCode: input.courseCode,
      section,
      expectedEmail: input.expectedEmail?.trim().toLowerCase() || undefined,
    });
  }

  public async importRosterCsv(csvText: string): Promise<{
    importedCount: number;
    entries: ApprovedRosterEntry[];
    errors: string[];
  }> {
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const entries: ApprovedRosterEntry[] = [];
    const errors: string[] = [];

    for (let idx = 0; idx < lines.length; idx++) {
      const line = lines[idx];
      if (idx === 0 && /roll/i.test(line) && /name/i.test(line)) continue;
      const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
      const [roll, name, courseRaw, sectionRaw, emailRaw] = cols;
      const courseCode = (courseRaw?.toUpperCase() || 'CSE407') as CourseCode;
      if (!roll || !name || (courseCode !== 'CSE407' && courseCode !== 'CSE407P')) {
        errors.push(
          `Line ${idx + 1}: expected roll_number,full_name,course_code(CSE407|CSE407P),section[,email]`
        );
        continue;
      }
      entries.push(
        await this.addRosterEntry({
          universityRollNumber: roll,
          fullName: name,
          courseCode,
          section: sectionRaw || (courseCode === 'CSE407' ? 'A' : 'A1'),
          expectedEmail: emailRaw,
        })
      );
    }

    return { importedCount: entries.length, entries, errors };
  }

  public async removeRosterEntry(rosterId: string): Promise<boolean> {
    return this.repo.deleteRosterEntry(rosterId);
  }

  // ---------------------------------------------------------------------------
  // Student Registration (Roster-Verified), Email Verification & Login
  // ---------------------------------------------------------------------------
  public async registerStudent(input: {
    universityRollNumber: string;
    fullName: string;
    email: string;
    mobileNumber: string;
    password: string;
  }) {
    const roll = (input.universityRollNumber || '').trim().toUpperCase();
    const fullName = (input.fullName || '').trim().replace(/\s+/g, ' ');
    const email = (input.email || '').trim().toLowerCase();
    const mobileNumber = (input.mobileNumber || '').trim();
    const password = input.password || '';

    if (!roll || !fullName || !email || !email.includes('@') || !mobileNumber) {
      throw new LmsHttpError(
        400,
        'All 4 mandatory student profile fields (Roll Number, Full Name, Email, Mobile Number) are required.'
      );
    }
    if (!/^[+\d][\d\s-]{8,16}$/.test(mobileNumber)) {
      throw new LmsHttpError(400, 'Please enter a valid mobile number (10–15 digits).');
    }
    if (password.length < 8) {
      throw new LmsHttpError(400, 'Password must be at least 8 characters long.');
    }

    const rosterMatches = await this.repo.findActiveRosterMatches(roll, fullName);
    if (rosterMatches.length === 0) {
      throw new LmsHttpError(
        403,
        'Your University Roll Number and Full Name do not match the faculty-approved enrollment roster. Please contact your course faculty.'
      );
    }

    const emailMismatch = rosterMatches.some(
      (r) => r.expectedEmail && r.expectedEmail.toLowerCase() !== email
    );
    if (emailMismatch) {
      throw new LmsHttpError(
        403,
        'Email address does not match the approved roster record for this roll number.'
      );
    }

    const enrollments: CourseEnrollmentRecord[] = rosterMatches.map((r) => ({
      courseCode: r.courseCode,
      section: r.section,
      status: 'active',
      enrolledAt: new Date().toISOString(),
    }));

    const regRes = await this.repo.registerStudentAccount({
      universityRollNumber: roll,
      fullName,
      email,
      mobileNumber,
      password,
      enrollments,
    });

    return {
      user: this.toPublicProfile(regRes.user),
      verificationRequired: true,
      previewVerificationCode: regRes.previewVerificationCode,
    };
  }

  public async verifyStudentEmail(emailRaw: string, codeRaw: string) {
    const email = (emailRaw || '').trim().toLowerCase();
    const code = (codeRaw || '').trim();
    if (!email || !code) {
      throw new LmsHttpError(400, 'Email address and 6-digit verification code are required.');
    }
    const res = await this.repo.verifyStudentEmail(email, code);
    return { token: res.token, refreshToken: res.refreshToken, user: this.toPublicProfile(res.user) };
  }

  public async loginStudent(identifierRaw: string, password: string) {
    const identifier = (identifierRaw || '').trim();
    if (!identifier || !password) {
      throw new LmsHttpError(
        400,
        'University Roll Number or Email and password are required.'
      );
    }

    let email = identifier.toLowerCase();
    if (!identifier.includes('@')) {
      const resolved = await this.repo.findStudentLoginEmailByRoll(identifier);
      if (!resolved) {
        throw new LmsHttpError(401, 'Invalid roll number/email or password.');
      }
      email = resolved;
    }

    let res: { token: string; refreshToken?: string; user: StoredProfileRecord };
    try {
      res = await this.repo.loginWithPassword(email, password, {
        allowFacultyEnvBootstrap: false,
      });
    } catch (err) {
      if (err instanceof LmsHttpError && err.status === 401) {
        throw new LmsHttpError(401, 'Invalid roll number/email or password.');
      }
      throw err;
    }

    if (res.user.role !== 'student') {
      throw new LmsHttpError(
        403,
        'Faculty and administrator accounts must sign in through the dedicated Faculty Login portal.'
      );
    }

    const hasActiveEnrollment = res.user.enrollments.some(
      (e) => e.status === 'active' && (e.courseCode === 'CSE407' || e.courseCode === 'CSE407P')
    );
    if (!hasActiveEnrollment) {
      throw new LmsHttpError(
        403,
        'No active course enrollment was found for your student account. Please contact your instructor.'
      );
    }

    return {
      token: res.token,
      refreshToken: res.refreshToken,
      user: this.toPublicProfile(res.user),
    };
  }

  public async loginFaculty(emailRaw: string, password: string) {
    const email = (emailRaw || '').trim().toLowerCase();
    if (!email || !email.includes('@') || !password) {
      throw new LmsHttpError(400, 'Institutional email address and password are required.');
    }

    let res: { token: string; refreshToken?: string; user: StoredProfileRecord };
    try {
      res = await this.repo.loginWithPassword(email, password, {
        allowFacultyEnvBootstrap: true,
      });
    } catch (err) {
      if (err instanceof LmsHttpError && err.status === 401) {
        throw new LmsHttpError(401, 'Invalid institutional email or password.');
      }
      throw err;
    }

    if (res.user.role !== 'faculty' && res.user.role !== 'admin') {
      throw new LmsHttpError(
        403,
        'Access denied: Faculty or Administrator privileges are required for this portal.'
      );
    }

    if (!this.isActiveFaculty(res.user)) {
      throw new LmsHttpError(
        403,
        'Access denied: Active, email-verified Faculty or Administrator privileges are required for this portal.'
      );
    }

    // Seed initial course catalog ONLY after faculty authentication and role authorization succeed.
    await this.repo.ensureCatalogSeeded();

    return {
      token: res.token,
      refreshToken: res.refreshToken,
      user: this.toPublicProfile(res.user),
    };
  }

  public async login(emailRaw: string, password: string, portal?: 'student' | 'faculty') {
    if (portal === 'student') {
      return this.loginStudent(emailRaw, password);
    }
    if (portal === 'faculty') {
      return this.loginFaculty(emailRaw, password);
    }
    const email = (emailRaw || '').trim().toLowerCase();
    if (!email || !password) {
      throw new LmsHttpError(
        400,
        'Email and password are required. Roll number alone is not a login credential.'
      );
    }
    const res = await this.repo.loginWithPassword(email, password, {
      allowFacultyEnvBootstrap: true,
    });
    if (this.isActiveFaculty(res.user)) {
      await this.repo.ensureCatalogSeeded();
    }
    return { token: res.token, refreshToken: res.refreshToken, user: this.toPublicProfile(res.user) };
  }

  public async requestPasswordReset(emailRaw: string, redirectTo?: string) {
    const email = (emailRaw || '').trim().toLowerCase();
    if (!email || !email.includes('@')) {
      throw new LmsHttpError(400, 'Please enter a valid registered email address.');
    }
    await this.repo.requestPasswordReset(email, redirectTo);
    return {
      message:
        'If an active account is registered with that email address, password reset instructions have been sent.',
    };
  }

  public async refreshSession(refreshToken: string) {
    if (!refreshToken || typeof this.repo.refreshAuthSession !== 'function') {
      return null;
    }
    return this.repo.refreshAuthSession(refreshToken);
  }

  public async logout(token: string) {
    await this.repo.revokeBearerToken(token);
  }

  public async authenticateBearer(authHeader?: string): Promise<StoredProfileRecord | null> {
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice(7).trim();
    if (!token) return null;
    return this.repo.authenticateBearerToken(token);
  }

  private isActiveFaculty(user: LmsUserProfile): boolean {
    return (
      user.accountStatus === 'active' &&
      user.emailVerified &&
      (user.role === 'faculty' || user.role === 'admin')
    );
  }

  public isEnrolled(user: LmsUserProfile, courseCode: CourseCode): boolean {
    if (this.isActiveFaculty(user)) return true;
    if (user.accountStatus !== 'active' || !user.emailVerified) return false;
    return user.enrollments.some((e) => e.courseCode === courseCode && e.status === 'active');
  }

  public async updateOwnProfile(
    user: LmsUserProfile,
    input: { fullName?: string; mobileNumber?: string }
  ): Promise<LmsUserProfile> {
    if (user.accountStatus !== 'active' || !user.emailVerified) {
      throw new LmsHttpError(403, 'Active verified account not found.');
    }

    const patch: { fullName?: string; mobileNumber?: string } = {};
    if (input.fullName !== undefined) {
      const cleaned = input.fullName.trim().replace(/\s+/g, ' ');
      if (cleaned.length < 2 || cleaned.length > 120) {
        throw new LmsHttpError(400, 'Full name must be between 2 and 120 characters.');
      }
      patch.fullName = cleaned;
    }
    if (input.mobileNumber !== undefined) {
      const cleanedMobile = input.mobileNumber.trim();
      if (!/^[+\d][\d\s-]{8,16}$/.test(cleanedMobile)) {
        throw new LmsHttpError(400, 'Please enter a valid mobile number (10–15 digits).');
      }
      patch.mobileNumber = cleanedMobile;
    }

    const updated = await this.repo.updateProfileSafeFields(user.accountId, patch);
    return this.toPublicProfile(updated);
  }

  public async listStudentsForFaculty(): Promise<LmsUserProfile[]> {
    const profiles = await this.repo.listStudentProfiles();
    return profiles.map((p) => this.toPublicProfile(p));
  }

  public async setStudentAccountStatus(
    accountId: string,
    status: 'active' | 'inactive'
  ): Promise<LmsUserProfile> {
    const updated = await this.repo.setStudentStatus(accountId, status);
    return this.toPublicProfile(updated);
  }

  // ---------------------------------------------------------------------------
  // Official IST Calendar & Faculty Schedule Controls
  // ---------------------------------------------------------------------------
  public async getTheoryCalendar(todayIST: string = getTodayIST()) {
    const overrides = await this.repo.listLectureScheduleOverrides();
    const entries = THEORY_LECTURES.map((lec) => {
      const ov = overrides.get(`CSE407::${lec.lectureNumber}`);
      return evaluateLectureCalendarEntry(lec, ov, todayIST);
    });
    const officialWhatsNext = computeOfficialWhatsNext(entries, todayIST);
    const todayLec = entries.find((e) => e.availabilityState === 'today_available') ?? null;
    const latestUnlocked = [...entries].reverse().find((e) => e.isUnlocked) ?? null;
    const firstUpcoming = entries.find((e) => !e.isUnlocked) ?? null;
    const currentLecture = todayLec ?? latestUnlocked;
    const nextLecture = firstUpcoming ?? officialWhatsNext;
    const summaryLabel = todayLec
      ? `Today's Scheduled Lecture (IST): Lecture ${todayLec.lectureNumber} — ${todayLec.topic}`
      : latestUnlocked
        ? `Latest Released Lecture: Lecture ${latestUnlocked.lectureNumber} (${latestUnlocked.plannedDate})`
        : firstUpcoming
          ? `Course begins ${firstUpcoming.plannedDate} (IST) with Lecture ${firstUpcoming.lectureNumber}`
          : 'All 45 planned lectures are unlocked for revision.';

    return {
      todayIST,
      timezone: 'Asia/Kolkata',
      entries,
      lectures: entries,
      officialWhatsNext,
      whatsNext: {
        currentLecture,
        nextLecture,
        summaryLabel,
      },
    };
  }

  public async getLabCalendar(todayIST: string = getTodayIST()) {
    const overrides = await this.repo.listLabScheduleOverrides();
    return LAB_SESSIONS.map((lab) => {
      const ov = overrides.get(`CSE407P::${lab.labNumber}`);
      const effectiveReleaseDateISO = ov?.rescheduledDateISO || lab.plannedDateISO;
      const releaseOverride: ReleaseOverride = ov?.releaseOverride ?? 'calendar';
      const isUnlocked =
        releaseOverride === 'locked'
          ? false
          : releaseOverride === 'released'
          ? true
          : todayIST >= effectiveReleaseDateISO;
      const availabilityState =
        releaseOverride === 'released'
          ? ('faculty_released' as const)
          : releaseOverride === 'locked'
          ? ('faculty_locked' as const)
          : todayIST > effectiveReleaseDateISO
          ? ('past_available' as const)
          : todayIST === effectiveReleaseDateISO
          ? ('today_available' as const)
          : ('upcoming_locked' as const);

      return {
        ...lab,
        plannedDate: lab.plannedDate,
        plannedDateISO: lab.plannedDateISO,
        effectiveReleaseDateISO,
        rescheduledDateISO: ov?.rescheduledDateISO ?? null,
        actualDateISO: ov?.actualDateISO ?? null,
        isConducted: ov?.isConducted ?? false,
        releaseOverride,
        isUnlocked,
        availabilityState,
      };
    });
  }

  public async updateLectureSchedule(
    courseCode: CourseCode,
    lectureNumber: number,
    patch: {
      rescheduledDateISO?: string | null;
      actualDateISO?: string | null;
      isConducted?: boolean;
      releaseOverride?: ReleaseOverride;
    }
  ): Promise<LectureScheduleOverride> {
    const base =
      courseCode === 'CSE407'
        ? THEORY_LECTURES.find((l) => l.lectureNumber === lectureNumber)
        : LAB_SESSIONS.find((l) => l.labNumber === lectureNumber);
    if (!base) {
      throw new LmsHttpError(404, 'Lecture or lab session not found.');
    }
    await this.repo.ensureCatalogSeeded();
    return this.repo.updateScheduleOverride(courseCode, lectureNumber, patch);
  }

  // ---------------------------------------------------------------------------
  // Announcements
  // ---------------------------------------------------------------------------
  public async listAnnouncements(courseCode?: CourseCode): Promise<FacultyAnnouncement[]> {
    return this.repo.listAnnouncements(courseCode);
  }

  public async addAnnouncement(
    courseCode: CourseCode,
    title: string,
    body: string,
    facultyAccountId: string,
    facultyName: string
  ): Promise<FacultyAnnouncement> {
    if (!title.trim() || !body.trim()) {
      throw new LmsHttpError(400, 'Announcement title and message body are required.');
    }
    await this.repo.ensureCatalogSeeded();
    return this.repo.createAnnouncement({
      courseCode,
      title: title.trim(),
      body: body.trim(),
      createdByAccountId: facultyAccountId,
      createdByName: facultyName,
    });
  }

  // ---------------------------------------------------------------------------
  // Strict Lecture-Wise Protected View-Only Resource Delivery
  // ---------------------------------------------------------------------------
  private stripInternalResource(r: InternalResourceRecord): ProtectedResourceMapping {
    const { originalFileRef: _o, storageObjectPath: _s, protectedViewRef: _p, ...safe } = r;
    return safe;
  }

  public async getResourcesForLectureProtected(
    user: LmsUserProfile,
    lectureNumber: number,
    todayIST: string = getTodayIST()
  ) {
    const [cal, lectureTest, allResources] = await Promise.all([
      this.getTheoryCalendar(todayIST),
      this.repo.getAssessmentById(`cse407-lec-${String(lectureNumber).padStart(2, '0')}`),
      this.repo.listResources(),
    ]);

    const entry = cal.entries.find((e) => e.lectureNumber === lectureNumber);
    if (!entry) {
      throw new LmsHttpError(404, 'Lecture not found.');
    }

    const lectureTestSummary = lectureTest
      ? {
          id: lectureTest.id,
          title: lectureTest.title,
          approvalStatus: lectureTest.approvalStatus,
          isPublished: lectureTest.isPublished,
          maxMarks: lectureTest.settings.maxMarks,
          durationMinutes: lectureTest.settings.durationMinutes,
          passingPercentage: lectureTest.settings.passingPercentage,
          questionCount: lectureTest.questions.length,
        }
      : null;

    const isFaculty = this.isActiveFaculty(user);
    if (!isFaculty && !entry.isUnlocked) {
      const lockedMsg = `This lecture is scheduled for ${entry.plannedDate} (IST) and remains locked until its release date or faculty release.`;
      return {
        locked: true,
        entry,
        calendar: entry,
        lockedMessage: lockedMsg,
        lectureSpecificResources: [] as ProtectedResourceMapping[],
        separateLectureResources: [] as ProtectedResourceMapping[],
        unitResources: [] as ProtectedResourceMapping[],
        emptyLectureMaterialMessage: lockedMsg,
        emptySeparateMessage: lockedMsg,
        lectureTestSummary: null,
      };
    }

    const mapped = allResources.filter(
      (r) =>
        r.courseCode === 'CSE407' &&
        r.lectureNumbers.includes(lectureNumber) &&
        (isFaculty || (r.isPublished && r.verificationStatus === 'verified_view_only'))
    );

    const lectureSpecific = mapped
      .filter((r) => r.resourceScope === 'lecture')
      .map((r) => this.stripInternalResource(r));
    const unitResources = mapped
      .filter((r) => r.resourceScope !== 'lecture')
      .map((r) => this.stripInternalResource(r));

    const emptyMsg =
      lectureSpecific.length === 0
        ? 'No separate material has been uploaded for this lecture yet.'
        : null;

    return {
      locked: false,
      entry,
      calendar: entry,
      lockedMessage: null,
      lectureSpecificResources: lectureSpecific,
      separateLectureResources: lectureSpecific,
      unitResources,
      emptyLectureMaterialMessage: emptyMsg,
      emptySeparateMessage: emptyMsg,
      lectureTestSummary,
    };
  }

  public async listCourseResourcesSafe(
    user: LmsUserProfile,
    courseCode: CourseCode,
    todayIST: string = getTodayIST()
  ) {
    const isFaculty = this.isActiveFaculty(user);
    const [cal, labCal, allResources] = await Promise.all([
      this.getTheoryCalendar(todayIST),
      this.getLabCalendar(todayIST),
      this.repo.listResources(),
    ]);

    const unlockedLectureNums = new Set(
      cal.entries.filter((e) => e.isUnlocked).map((e) => e.lectureNumber)
    );
    const unlockedLabNums = new Set(labCal.filter((l) => l.isUnlocked).map((l) => l.labNumber));

    return allResources
      .filter((r) => r.courseCode === courseCode)
      .filter((r) => isFaculty || (r.isPublished && r.verificationStatus === 'verified_view_only'))
      .map((r) => {
        const anySessionUnlocked =
          r.lectureNumbers.length === 0 ||
          (r.courseCode === 'CSE407'
            ? r.lectureNumbers.some((n) => unlockedLectureNums.has(n))
            : r.lectureNumbers.some((n) => unlockedLabNums.has(n)));
        return {
          ...this.stripInternalResource(r),
          isUnlockedNow: isFaculty || anySessionUnlocked,
        };
      })
      .filter((r) => isFaculty || r.isUnlockedNow);
  }

  public async issueProtectedResourceView(
    user: LmsUserProfile,
    resourceId: string,
    requestedLectureNumber?: number,
    todayIST: string = getTodayIST()
  ): Promise<ProtectedResourceAccessPayload> {
    const res = await this.repo.getResourceById(resourceId);
    if (!res) {
      throw new LmsHttpError(404, 'Resource not found.');
    }
    if (!this.isEnrolled(user, res.courseCode)) {
      throw new LmsHttpError(403, 'You are not enrolled in this course.');
    }

    const isFaculty = this.isActiveFaculty(user);
    if (!isFaculty && (!res.isPublished || res.verificationStatus !== 'verified_view_only')) {
      throw new LmsHttpError(
        403,
        'This resource is not currently published in verified view-only mode.'
      );
    }

    if (!isFaculty && res.courseCode === 'CSE407' && res.lectureNumbers.length > 0) {
      const cal = await this.getTheoryCalendar(todayIST);
      if (requestedLectureNumber !== undefined) {
        if (!res.lectureNumbers.includes(requestedLectureNumber)) {
          throw new LmsHttpError(
            403,
            'Access denied: This resource is not mapped to the requested lecture.'
          );
        }
        const entry = cal.entries.find((e) => e.lectureNumber === requestedLectureNumber);
        if (!entry || !entry.isUnlocked) {
          throw new LmsHttpError(
            403,
            'Access denied: This lecture is locked until its official release date (Asia/Kolkata).'
          );
        }
      } else {
        const anyUnlocked = res.lectureNumbers.some(
          (n) => cal.entries.find((e) => e.lectureNumber === n)?.isUnlocked
        );
        if (!anyUnlocked) {
          throw new LmsHttpError(
            403,
            'Access denied: Associated lecture(s) have not reached their official release date yet.'
          );
        }
      }
    }

    let finalViewUrl = res.protectedViewRef;
    let viewerKind = res.viewerKind;
    let signedTtlSeconds = 300;
    const sb = this.storageClientOverride ?? getLmsServerSupabaseClient();
    const bucket = (process.env.SUPABASE_COURSE_MATERIALS_BUCKET || 'content-files').trim() || 'content-files';

    if (sb?.storage && res.storageObjectPath) {
      const pathCheck = validateStoragePath(res.storageObjectPath);
      const lowerObj = res.storageObjectPath.toLowerCase();
      if (!pathCheck.valid || lowerObj.startsWith(`${bucket.toLowerCase()}/`)) {
        throw new LmsHttpError(400, pathCheck.error || 'Invalid course storage object path.');
      }
      const ttlSeconds = 120;
      const { data, error } = await sb.storage
        .from(bucket)
        .createSignedUrl(res.storageObjectPath, ttlSeconds);
      if (!error && data?.signedUrl) {
        finalViewUrl = data.signedUrl;
        viewerKind = 'supabase_signed_pdf';
        signedTtlSeconds = ttlSeconds;
      }
    }

    if (!finalViewUrl) {
      throw new LmsHttpError(404, 'No view-only file reference is available for this resource yet.');
    }

    if (/docs\.google\.com\/.+\/edit/i.test(finalViewUrl)) {
      throw new LmsHttpError(403, 'Security policy blocked an editable document URL.');
    }

    const now = new Date();
    const expires = new Date(now.getTime() + signedTtlSeconds * 1000);
    const watermarkText = user.universityRollNumber
      ? `${user.fullName} · ${user.universityRollNumber} · View Only`
      : `${user.fullName} · Faculty Preview`;

    return {
      resourceId: res.resourceId,
      resourceTitle: res.resourceTitle,
      resourceType: res.resourceType,
      resourceScope: res.resourceScope,
      viewerKind,
      protectedViewUrl: finalViewUrl,
      watermarkText,
      issuedAt: now.toISOString(),
      expiresAt: expires.toISOString(),
      securityNotice:
        'Protected View-Only Mode: Original editing controls and owner links are disabled. Note that browser-based viewing uses best-effort protections and cannot physically prevent external photography or screenshots.',
    };
  }

  public async listResourcesForFaculty() {
    await this.repo.ensureCatalogSeeded();
    const resources = await this.repo.listResources();
    return resources.map((r) => ({
      ...this.stripInternalResource(r),
      hasOriginalRef: Boolean(r.originalFileRef),
      originalFileRef: r.originalFileRef,
      storageObjectPath: r.storageObjectPath,
    }));
  }

  public async updateResourceForFaculty(
    resourceId: string,
    patch: {
      isPublished?: boolean;
      verificationStatus?: ProtectedResourceMapping['verificationStatus'];
      resourceScope?: ProtectedResourceMapping['resourceScope'];
      lectureNumbers?: number[];
      storageObjectPath?: string | null;
      originalFileRef?: string | null;
      notes?: string;
    }
  ) {
    const repoPatch: Parameters<LmsRepository['updateResource']>[1] = {
      isPublished: patch.isPublished,
      verificationStatus: patch.verificationStatus,
      resourceScope: patch.resourceScope,
      lectureNumbers: patch.lectureNumbers,
      notes: patch.notes,
    };

    if (patch.originalFileRef !== undefined) {
      if (patch.originalFileRef === null || patch.originalFileRef.trim() === '') {
        repoPatch.originalFileRef = null;
        repoPatch.protectedViewRef = null;
        repoPatch.viewerKind = 'pending';
      } else {
        const rawUrl = patch.originalFileRef.trim();
        let parsed: URL;
        try {
          parsed = new URL(rawUrl);
        } catch {
          throw new LmsHttpError(400, 'Invalid resource URL.');
        }
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
          throw new LmsHttpError(400, 'Resource URL must use http or https protocol.');
        }
        const view = buildProtectedViewUrl(rawUrl);
        repoPatch.originalFileRef = rawUrl;
        repoPatch.protectedViewRef = view.protectedViewUrl;
        repoPatch.viewerKind = view.viewerKind;
      }
    }

    if (patch.storageObjectPath !== undefined) {
      if (patch.storageObjectPath === null || patch.storageObjectPath.trim() === '') {
        repoPatch.storageObjectPath = null;
      } else {
        const cleanPath = patch.storageObjectPath.trim();
        const bucket = (process.env.SUPABASE_COURSE_MATERIALS_BUCKET || 'content-files').trim() || 'content-files';
        const pathCheck = validateStoragePath(cleanPath);
        if (!pathCheck.valid || cleanPath.toLowerCase().startsWith(`${bucket.toLowerCase()}/`)) {
          throw new LmsHttpError(
            400,
            pathCheck.error || 'Storage object path must be relative without bucket prefix.'
          );
        }
        repoPatch.storageObjectPath = cleanPath;
      }
    }

    await this.repo.ensureCatalogSeeded();
    const updated = await this.repo.updateResource(resourceId, repoPatch);
    return this.stripInternalResource(updated);
  }

  // ---------------------------------------------------------------------------
  // Assessments (45 Lecture Tests + 5 Unit Tests + 15 Lab Practicals + Capstone)
  // ---------------------------------------------------------------------------
  private evaluateAssessmentAvailabilitySync(
    test: AssessmentDefinition,
    user: LmsUserProfile,
    context: {
      theoryEntries: Awaited<ReturnType<LmsStore['getTheoryCalendar']>>['entries'];
      labEntries: Awaited<ReturnType<LmsStore['getLabCalendar']>>;
      allAssessments: AssessmentDefinition[];
      myAttempts: AssessmentAttemptRecord[];
    }
  ): { isAvailable: boolean; reason: string | null } {
    if (this.isActiveFaculty(user)) return { isAvailable: true, reason: null };

    if (!this.isEnrolled(user, test.courseCode)) {
      return { isAvailable: false, reason: 'Not enrolled in this course.' };
    }

    if (!test.isPublished || test.approvalStatus !== 'faculty_approved') {
      return { isAvailable: false, reason: 'Awaiting faculty approval and publication.' };
    }

    if (test.kind === 'lecture' && test.lectureNumber) {
      const entry = context.theoryEntries.find((e) => e.lectureNumber === test.lectureNumber);
      if (!entry || !entry.isUnlocked) {
        return {
          isAvailable: false,
          reason: `Locked until Lecture ${test.lectureNumber} releases on ${entry?.plannedDate ?? 'its planned date'} (IST).`,
        };
      }
    }

    if (test.kind === 'unit' && test.unitNumber) {
      const unit = THEORY_UNITS.find((u) => u.unitNumber === test.unitNumber);
      if (unit) {
        const unitEntries = context.theoryEntries.filter((e) => e.unitNumber === unit.unitNumber);
        const allLecturesReleased = unitEntries.every((e) => e.isUnlocked);
        if (!allLecturesReleased) {
          return {
            isAvailable: false,
            reason: `Unit ${unit.roman} assessment unlocks after all scheduled lectures in Unit ${unit.roman} reach their release dates.`,
          };
        }

        if (test.settings.requireLectureTestsCompleted) {
          const unitLectureTests = context.allAssessments.filter(
            (a) =>
              a.kind === 'lecture' &&
              a.unitNumber === unit.unitNumber &&
              a.isPublished &&
              a.approvalStatus === 'faculty_approved'
          );
          const myCompletedIds = new Set(
            context.myAttempts.filter((at) => at.testKind === 'lecture').map((at) => at.testId)
          );
          const missing = unitLectureTests.filter((lt) => !myCompletedIds.has(lt.id));
          if (missing.length > 0) {
            return {
              isAvailable: false,
              reason: `Complete ${missing.length} remaining lecture test(s) in Unit ${unit.roman} before attempting this unit test.`,
            };
          }
        }
      }
    }

    if (test.kind === 'lab') {
      if (test.labNumber) {
        const labEntry = context.labEntries.find((l) => l.labNumber === test.labNumber);
        if (!labEntry || !labEntry.isUnlocked) {
          return {
            isAvailable: false,
            reason: `Locked until Lab ${test.labNumber} releases on ${labEntry?.plannedDate ?? 'its planned date'} (IST).`,
          };
        }
      } else {
        const allUnlocked = context.labEntries.every((l) => l.isUnlocked);
        if (!allUnlocked) {
          return {
            isAvailable: false,
            reason: 'Laboratory Capstone unlocks after all scheduled lab sessions reach their release dates.',
          };
        }
      }
    }

    return { isAvailable: true, reason: null };
  }

  public async evaluateAssessmentAvailability(
    test: AssessmentDefinition,
    user: LmsUserProfile,
    todayIST: string = getTodayIST()
  ): Promise<{ isAvailable: boolean; reason: string | null }> {
    const [cal, labCal, allAssessments, myAttempts] = await Promise.all([
      this.getTheoryCalendar(todayIST),
      this.getLabCalendar(todayIST),
      this.repo.listAssessments(),
      this.repo.listAttemptsForStudent(user.accountId),
    ]);
    return this.evaluateAssessmentAvailabilitySync(test, user, {
      theoryEntries: cal.entries,
      labEntries: labCal,
      allAssessments,
      myAttempts,
    });
  }

  public async getTestForStudent(
    user: LmsUserProfile,
    testId: string,
    todayIST: string = getTodayIST()
  ) {
    const test = await this.repo.getAssessmentById(testId);
    if (!test) throw new LmsHttpError(404, 'Assessment not found.');

    const availability = await this.evaluateAssessmentAvailability(test, user, todayIST);
    if (!availability.isAvailable) {
      throw new LmsHttpError(403, availability.reason || 'Assessment is not available.');
    }

    const myAttempts = await this.repo.listAttemptsForStudentAndTest(user.accountId, testId);

    // Strip correctOptionIndex & explanation so students NEVER see answers before submission!
    const safeQuestions = test.questions.map(({ correctOptionIndex: _c, explanation: _e, ...q }) => q);

    return {
      id: test.id,
      kind: test.kind,
      courseCode: test.courseCode,
      unitNumber: test.unitNumber,
      lectureNumber: test.lectureNumber,
      labNumber: test.labNumber,
      title: test.title,
      subtitle: test.subtitle,
      topicsCovered: test.topicsCovered,
      instructions: test.instructions,
      settings: test.settings,
      approvalStatus: test.approvalStatus,
      questions: safeQuestions,
      attemptsUsed: myAttempts.length,
      attemptsRemaining: Math.max(0, test.settings.maxAttempts - myAttempts.length),
      remainingAttempts: Math.max(0, test.settings.maxAttempts - myAttempts.length),
      myAttempts,
    };
  }

  public async submitTestAttempt(
    user: StoredProfileRecord,
    testId: string,
    answers: Record<string, number>,
    idempotencyKey: string,
    todayIST?: string
  ): Promise<AssessmentAttemptRecord> {
    if (user.role !== 'student') {
      throw new LmsHttpError(
        403,
        'Only active, email-verified student profiles may submit assessment attempts.'
      );
    }
    if (!isValidIdempotencyKey(idempotencyKey)) {
      throw new LmsHttpError(
        400,
        'Valid client idempotencyKey (8–128 alphanumeric, dot, underscore, colon, or hyphen characters) is required.'
      );
    }
    if (!answers || typeof answers !== 'object' || Array.isArray(answers)) {
      throw new LmsHttpError(400, 'Answers object is required.');
    }

    let authUserId = user.authUserId;
    if (!authUserId) {
      const profile = await this.repo.getProfileByAccountId(user.accountId);
      if (!profile) {
        throw new LmsHttpError(401, 'Verified session profile not found.');
      }
      authUserId = profile.authUserId;
    }

    return this.repo.submitAttemptAtomic({
      authUserId,
      testId,
      answers,
      idempotencyKey: idempotencyKey.trim(),
      todayIST,
    });
  }

  public async getAttemptById(
    user: LmsUserProfile,
    attemptId: string
  ): Promise<AssessmentAttemptRecord> {
    const attempt = await this.repo.getAttemptById(attemptId);
    if (!attempt) throw new LmsHttpError(404, 'Attempt record not found.');
    const isFaculty = this.isActiveFaculty(user);
    if (!isFaculty && attempt.studentAccountId !== user.accountId) {
      throw new LmsHttpError(403, 'Access denied: You can only view your own assessment results.');
    }
    return attempt;
  }

  public async getMyAssessmentsDashboard(
    user: LmsUserProfile,
    todayIST: string = getTodayIST()
  ) {
    const [allAssessments, myAttempts, cal, labEntries] = await Promise.all([
      this.repo.listAssessments(),
      this.repo.listAttemptsForStudent(user.accountId),
      this.getTheoryCalendar(todayIST),
      this.getLabCalendar(todayIST),
    ]);

    const enrolledTests = allAssessments.filter((t) => this.isEnrolled(user, t.courseCode));
    const ctx = {
      theoryEntries: cal.entries,
      labEntries,
      allAssessments,
      myAttempts,
    };

    const lectureTests = enrolledTests
      .filter((t) => t.kind === 'lecture')
      .map((t) => {
        const avail = this.evaluateAssessmentAvailabilitySync(t, user, ctx);
        const tAttempts = myAttempts.filter((a) => a.testId === t.id);
        const bestPercentage =
          tAttempts.length > 0 ? Math.max(...tAttempts.map((a) => a.percentage)) : null;
        const latest = tAttempts[tAttempts.length - 1] ?? null;
        const calEntry = cal.entries.find((e) => e.lectureNumber === t.lectureNumber);

        let status: 'completed' | 'available' | 'awaiting_faculty_approval' | 'locked_upcoming' =
          'locked_upcoming';
        if (tAttempts.length > 0) status = 'completed';
        else if (avail.isAvailable) status = 'available';
        else if (!t.isPublished || t.approvalStatus !== 'faculty_approved')
          status = 'awaiting_faculty_approval';

        return {
          testId: t.id,
          lectureNumber: t.lectureNumber ?? 1,
          unitNumber: t.unitNumber ?? 1,
          title: t.title,
          plannedDate: calEntry?.plannedDate ?? '',
          plannedDateISO: calEntry?.plannedDateISO ?? '',
          status,
          approvalStatus: t.approvalStatus,
          isPublished: t.isPublished,
          maxMarks: t.settings.maxMarks,
          attemptsCount: tAttempts.length,
          bestPercentage,
          passed: tAttempts.some((a) => a.passed),
          latestAttemptId: latest?.id ?? null,
        };
      });

    const unitTests = enrolledTests
      .filter((t) => t.kind === 'unit')
      .map((t) => {
        const avail = this.evaluateAssessmentAvailabilitySync(t, user, ctx);
        const tAttempts = myAttempts.filter((a) => a.testId === t.id);
        const bestPercentage =
          tAttempts.length > 0 ? Math.max(...tAttempts.map((a) => a.percentage)) : null;
        const latest = tAttempts[tAttempts.length - 1] ?? null;

        let status:
          | 'completed'
          | 'available'
          | 'locked_prerequisites'
          | 'awaiting_faculty_approval' = 'locked_prerequisites';
        if (tAttempts.length > 0) status = 'completed';
        else if (avail.isAvailable) status = 'available';
        else if (!t.isPublished || t.approvalStatus !== 'faculty_approved')
          status = 'awaiting_faculty_approval';

        return {
          testId: t.id,
          unitNumber: t.unitNumber ?? 1,
          title: t.title,
          status,
          unlockReason: avail.isAvailable ? null : avail.reason,
          approvalStatus: t.approvalStatus,
          isPublished: t.isPublished,
          maxMarks: t.settings.maxMarks,
          attemptsCount: tAttempts.length,
          bestPercentage,
          passed: tAttempts.some((a) => a.passed),
          latestAttemptId: latest?.id ?? null,
        };
      });

    const labAssessments = enrolledTests
      .filter((t) => t.kind === 'lab')
      .map((t) => {
        const avail = this.evaluateAssessmentAvailabilitySync(t, user, ctx);
        const tAttempts = myAttempts.filter((a) => a.testId === t.id);
        const bestPercentage =
          tAttempts.length > 0 ? Math.max(...tAttempts.map((a) => a.percentage)) : null;
        const latest = tAttempts[tAttempts.length - 1] ?? null;

        let status: 'completed' | 'available' | 'awaiting_faculty_approval' | 'locked_upcoming' =
          'locked_upcoming';
        if (tAttempts.length > 0) status = 'completed';
        else if (avail.isAvailable) status = 'available';
        else if (!t.isPublished || t.approvalStatus !== 'faculty_approved')
          status = 'awaiting_faculty_approval';

        return {
          testId: t.id,
          labNumber: t.labNumber,
          title: t.title,
          status,
          approvalStatus: t.approvalStatus,
          isPublished: t.isPublished,
          maxMarks: t.settings.maxMarks,
          attemptsCount: tAttempts.length,
          bestPercentage,
          passed: tAttempts.some((a) => a.passed),
          latestAttemptId: latest?.id ?? null,
        };
      });

    const weakSet = new Set<string>();
    for (const att of myAttempts) {
      for (const wt of att.weakTopics) weakSet.add(wt);
    }
    const weakAreas = Array.from(weakSet);

    const averagePercentage =
      myAttempts.length > 0
        ? Math.round(myAttempts.reduce((sum, a) => sum + a.percentage, 0) / myAttempts.length)
        : null;

    const unitWisePerformance = THEORY_UNITS.map((u) => {
      const uAttempts = myAttempts.filter((a) => a.unitNumber === u.unitNumber);
      const avg =
        uAttempts.length > 0
          ? Math.round(uAttempts.reduce((s, a) => s + a.percentage, 0) / uAttempts.length)
          : null;
      const uLecTests = lectureTests.filter((lt) => lt.unitNumber === u.unitNumber);
      const ut = unitTests.find((t) => t.unitNumber === u.unitNumber);
      return {
        unitNumber: u.unitNumber,
        averagePercentage: avg,
        completedLectureTests: uLecTests.filter((lt) => lt.attemptsCount > 0).length,
        totalLectureTests: uLecTests.length,
        unitTestBestPercentage: ut?.bestPercentage ?? null,
      };
    });

    const upcomingAssessments = lectureTests
      .filter((t) => t.plannedDateISO > todayIST)
      .slice(0, 10)
      .map((t) => ({
        testId: t.testId,
        title: t.title,
        scheduledDate: t.plannedDate,
        kind: 'lecture' as const,
      }));

    return {
      todayIST,
      timezone: 'Asia/Kolkata',
      lectureTests,
      unitTests,
      labAssessments,
      performance: {
        totalAttempts: myAttempts.length,
        averagePercentage,
        passedTestsCount: myAttempts.filter((a) => a.passed).length,
        unitWisePerformance,
        weakAreas,
        revisionTopics: weakAreas,
      },
      upcomingAssessments,
      attempts: myAttempts,
    };
  }

  // ---------------------------------------------------------------------------
  // Faculty Test Review, Editing, Approval & Publishing
  // ---------------------------------------------------------------------------
  public async listAllTestsForFaculty(): Promise<AssessmentDefinition[]> {
    await this.repo.ensureCatalogSeeded();
    return this.repo.listAssessments();
  }

  public async updateTestForFaculty(
    testId: string,
    patch: {
      isPublished?: boolean;
      approvalStatus?: AssessmentDefinition['approvalStatus'];
      settings?: Partial<TestSettings>;
      instructions?: string;
      title?: string;
    }
  ): Promise<AssessmentDefinition> {
    await this.repo.ensureCatalogSeeded();
    return this.repo.updateAssessment(testId, patch);
  }

  public async updateTestQuestionForFaculty(
    testId: string,
    questionId: string,
    patch: Partial<
      Pick<
        AssessmentQuestion,
        'prompt' | 'options' | 'correctOptionIndex' | 'explanation' | 'marks' | 'sourceOrigin' | 'isApproved'
      >
    >
  ): Promise<AssessmentQuestion> {
    await this.repo.ensureCatalogSeeded();
    return this.repo.updateAssessmentQuestion(testId, questionId, patch);
  }

  public async approveAndPublishBatch(filter: {
    kind?: 'lecture' | 'unit' | 'lab';
    unitNumber?: number;
    publish: boolean;
  }) {
    await this.repo.ensureCatalogSeeded();
    return this.repo.approveAndPublishBatch(filter);
  }

  public async getFacultyPerformanceSummary() {
    return this.repo.listAllAttemptsWithStudentSummary();
  }

  // ---------------------------------------------------------------------------
  // Student Progress & Private Revision Notes (strictly scoped to studentAccountId)
  // ---------------------------------------------------------------------------
  public async getStudentProgress(accountId: string): Promise<StudentProgressSyncPayload> {
    return this.repo.getStudentProgress(accountId);
  }

  public async updateStudentLectureProgress(
    accountId: string,
    lectureNumber: number,
    patch: {
      status?: LectureStatus;
      notes?: { understood?: string; questions?: string; toRevise?: string; examples?: string };
      markOpened?: boolean;
    }
  ): Promise<StudentProgressSyncPayload> {
    return this.repo.upsertLectureProgress(accountId, lectureNumber, patch);
  }

  public async updateStudentLabProgress(
    accountId: string,
    labNumber: number,
    patch: { status?: LectureStatus; observations?: string; revisionNotes?: string }
  ): Promise<StudentProgressSyncPayload> {
    return this.repo.upsertLabProgress(accountId, labNumber, patch);
  }
}

export const lmsStore = new LmsStore();
