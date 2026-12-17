/**
 * In-Process PostgreSQL-Contract Test Harness (TEST-ONLY — NEVER imported in src/)
 *
 * Simulates the exact constraints, triggers, advisory-locked RPC semantics,
 * idempotency unique indexes, ON CONFLICT DO NOTHING catalog bootstrap, and
 * cross-restart durability of the 19-table PostgreSQL schema so automated tests
 * can verify persistence across server restarts, concurrent race conditions, and
 * idempotent retries even in environments without a local PostgreSQL binary.
 */

import crypto from 'node:crypto';
import type { CourseCode, LectureStatus } from '../../src/types/generativeAiCourse';
import type {
  ApprovedRosterEntry,
  AssessmentAttemptRecord,
  AssessmentDefinition,
  AssessmentQuestion,
  CourseEnrollmentRecord,
  FacultyAnnouncement,
  LectureScheduleOverride,
  LmsRole,
  ProtectedResourceMapping,
  ReleaseOverride,
  StudentAttemptQuestionFeedback,
  StudentProgressSyncPayload,
  TestSettings,
} from '../../src/types/lms';
import { THEORY_LECTURES, THEORY_UNITS } from '../../src/data/generativeAiTheoryData';
import { LAB_SESSIONS } from '../../src/data/generativeAiLabData';
import { GENERATIVE_AI_RESOURCES } from '../../src/data/generativeAiResources';
import { buildProtectedViewUrl, getTodayIST } from '../../src/lib/calendarClock';
import { buildInitialAssessments } from '../../src/server/data/lmsAssessmentBank';
import {
  type InternalResourceRecord,
  LmsHttpError,
  type LmsRepository,
  type StoredProfileRecord,
} from '../../src/server/services/lmsPgRepository';

interface AuthAccountRow {
  profile: StoredProfileRecord;
  passwordHash: string;
  verificationCodeHash: string | null;
  verificationExpiresAt: number | null;
}

function hashSecret(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  return `${salt}:${crypto.scryptSync(password, salt, 64).toString('hex')}`;
}

function verifyPasswordScrypt(password: string, stored: string): boolean {
  const [salt, hex] = stored.split(':');
  if (!salt || !hex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const actual = Buffer.from(hex, 'hex');
  return derived.length === actual.length && crypto.timingSafeEqual(derived, actual);
}

function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

function normalizeRoll(roll: string): string {
  return roll.trim().toUpperCase();
}

export class InMemoryPgHarness implements LmsRepository {
  private profiles = new Map<string, AuthAccountRow>(); // key = accountId
  private sessions = new Map<string, string>(); // token -> authUserId
  private roster = new Map<string, ApprovedRosterEntry>(); // key = roll::courseCode
  private lectureSchedules = new Map<string, LectureScheduleOverride>();
  private labSchedules = new Map<string, LectureScheduleOverride>();
  private resources = new Map<string, InternalResourceRecord>();
  private assessments = new Map<string, AssessmentDefinition>();
  private attempts: AssessmentAttemptRecord[] = [];
  private announcements: FacultyAnnouncement[] = [];
  private lectureProgress = new Map<string, { status: LectureStatus; updatedAt: string }>();
  private revisionNotes = new Map<
    string,
    { understood: string; questions: string; toRevise: string; examples: string; updatedAt: string }
  >();
  private advisoryLocks = new Map<string, Promise<void>>();
  private seeded = false;

  public isConfigured(): boolean {
    return true;
  }

  public async ensureCatalogSeeded(): Promise<void> {
    if (this.seeded) return;

    // Seed courses/lectures schedule base rows ONLY IF NOT PRESENT (ON CONFLICT DO NOTHING)
    for (const l of THEORY_LECTURES) {
      const k = `CSE407::${l.lectureNumber}`;
      if (!this.lectureSchedules.has(k)) {
        this.lectureSchedules.set(k, {
          courseCode: 'CSE407',
          lectureNumber: l.lectureNumber,
          plannedDate: l.plannedDate,
          plannedDateISO: l.plannedDateISO,
          rescheduledDateISO: null,
          actualDateISO: null,
          isConducted: false,
          releaseOverride: 'calendar',
          updatedAt: new Date().toISOString(),
        });
      }
    }

    for (const lab of LAB_SESSIONS) {
      const k = `CSE407P::${lab.labNumber}`;
      if (!this.labSchedules.has(k)) {
        this.labSchedules.set(k, {
          courseCode: 'CSE407P',
          lectureNumber: lab.labNumber,
          plannedDate: lab.plannedDate,
          plannedDateISO: lab.plannedDateISO,
          rescheduledDateISO: null,
          actualDateISO: null,
          isConducted: false,
          releaseOverride: 'calendar',
          updatedAt: new Date().toISOString(),
        });
      }
    }

    for (const item of GENERATIVE_AI_RESOURCES) {
      if (this.resources.has(item.id)) continue;
      const { protectedViewUrl, viewerKind } = buildProtectedViewUrl(item.url);
      const firstLectureNo = item.lectureNumbers[0];
      const firstLecture = firstLectureNo
        ? THEORY_LECTURES.find((l) => l.lectureNumber === firstLectureNo)
        : undefined;
      const unitNo = Array.isArray(item.unit) ? item.unit[0] : item.unit === 'all' ? 0 : item.unit;
      const scope: ProtectedResourceMapping['resourceScope'] =
        item.lectureNumbers.length === 1
          ? 'lecture'
          : item.unit === 'all'
          ? 'course'
          : 'unit';

      this.resources.set(item.id, {
        resourceId: item.id,
        courseCode: item.courseCode,
        unitNumber: unitNo,
        lectureNumbers: [...item.lectureNumbers],
        resourceTitle: item.title,
        shortCode: item.shortCode,
        resourceType: item.type,
        resourceScope: scope,
        formatLabel: item.formatLabel,
        pagesOrSlides: item.pagesOrSlides,
        availabilityDateISO: firstLecture?.plannedDateISO ?? '2027-01-13',
        originalFileRef: item.url,
        storageObjectPath: null,
        protectedViewRef: protectedViewUrl,
        viewerKind,
        hasSeparateFile: item.lectureNumbers.length === 1 && Boolean(protectedViewUrl),
        verificationStatus: !item.url ? 'pending_url' : 'verified_view_only',
        isPublished: Boolean(protectedViewUrl),
        notes: item.notes,
      });
    }

    for (const def of buildInitialAssessments()) {
      if (!this.assessments.has(def.id)) {
        this.assessments.set(def.id, {
          ...def,
          questions: def.questions.map((q) => ({ ...q, options: [...q.options] })),
          settings: { ...def.settings },
          topicsCovered: [...def.topicsCovered],
        });
      }
    }

    if (this.announcements.length === 0) {
      this.announcements.push({
        id: 'ann-initial-welcome',
        courseCode: 'CSE407',
        title: 'Welcome to CSE407 Generative AI (Academic Year 2026–2027)',
        body: 'Lectures unlock strictly according to the official CSE407 calendar in Asia/Kolkata (IST) time.',
        createdByName: 'Mr. Hemant Kr. Kushwaha',
        createdAt: new Date().toISOString(),
      });
    }

    this.seeded = true;
  }

  /**
   * Simulates an app/server restart wiping in-memory singletons while preserving
   * persisted database rows (and re-running ON CONFLICT DO NOTHING seeding on next boot).
   */
  public resetRuntimeCacheForRestartSimulation(): void {
    this.seeded = false;
  }

  public async hasFacultyAccount(): Promise<boolean> {
    for (const row of this.profiles.values()) {
      if (row.profile.role === 'faculty' || row.profile.role === 'admin') return true;
    }
    return false;
  }

  public async countRoster(): Promise<number> {
    return this.roster.size;
  }

  public async getProfileByAccountId(accountId: string): Promise<StoredProfileRecord | null> {
    const row = this.profiles.get(accountId);
    return row ? structuredClone(row.profile) : null;
  }

  public async claimFacultyAccount(input: {
    fullName: string;
    email: string;
    mobileNumber: string;
    password: string;
  }): Promise<{ token: string; user: StoredProfileRecord }> {
    const email = input.email.trim().toLowerCase();
    for (const row of this.profiles.values()) {
      if (row.profile.email === email) {
        if (row.profile.role === 'student') {
          throw new LmsHttpError(
            403,
            'SECURITY_ERROR: Existing student account cannot be escalated to faculty.'
          );
        }
        throw new LmsHttpError(409, 'An institutional account with this email already exists.');
      }
    }
    if (await this.hasFacultyAccount()) {
      throw new LmsHttpError(409, 'Faculty administrator account is already configured.');
    }
    const accountId = crypto.randomUUID();
    const authUserId = crypto.randomUUID();
    const profile: StoredProfileRecord = {
      accountId,
      authUserId,
      role: 'faculty',
      universityRollNumber: null,
      fullName: input.fullName.trim(),
      email,
      mobileNumber: input.mobileNumber.trim() || 'Faculty Office',
      accountStatus: 'active',
      emailVerified: true,
      mobileVerified: false,
      registeredAt: new Date().toISOString(),
      enrollments: [],
    };
    this.profiles.set(accountId, {
      profile,
      passwordHash: hashPasswordScrypt(input.password),
      verificationCodeHash: null,
      verificationExpiresAt: null,
    });
    const token = `pg-jwt-${crypto.randomUUID()}`;
    this.sessions.set(token, authUserId);
    await this.ensureCatalogSeeded();
    return { token, user: structuredClone(profile) };
  }

  public async registerStudentAccount(input: {
    universityRollNumber: string;
    fullName: string;
    email: string;
    mobileNumber: string;
    password: string;
    enrollments: CourseEnrollmentRecord[];
  }): Promise<{ user: StoredProfileRecord; previewVerificationCode?: string }> {
    const roll = normalizeRoll(input.universityRollNumber);
    const email = input.email.trim().toLowerCase();

    for (const row of this.profiles.values()) {
      if (row.profile.email === email || row.profile.universityRollNumber === roll) {
        throw new LmsHttpError(
          409,
          'An account with this University Roll Number or Email already exists. Please sign in.'
        );
      }
    }

    const code = String(crypto.randomInt(100000, 999999));
    const accountId = crypto.randomUUID();
    const authUserId = crypto.randomUUID();
    const profile: StoredProfileRecord = {
      accountId,
      authUserId,
      role: 'student',
      universityRollNumber: roll,
      fullName: input.fullName,
      email,
      mobileNumber: input.mobileNumber,
      accountStatus: 'pending_verification',
      emailVerified: false,
      mobileVerified: false,
      registeredAt: new Date().toISOString(),
      enrollments: structuredClone(input.enrollments),
    };

    this.profiles.set(accountId, {
      profile,
      passwordHash: hashPasswordScrypt(input.password),
      verificationCodeHash: hashSecret(code),
      verificationExpiresAt: Date.now() + 30 * 60 * 1000,
    });

    return {
      user: structuredClone(profile),
      previewVerificationCode: process.env.NODE_ENV !== 'production' ? code : undefined,
    };
  }

  public async verifyStudentEmail(
    emailRaw: string,
    codeRaw: string
  ): Promise<{ token: string; user: StoredProfileRecord }> {
    const email = emailRaw.trim().toLowerCase();
    const code = codeRaw.trim();
    const entry = Array.from(this.profiles.values()).find((r) => r.profile.email === email);
    if (!entry || !entry.verificationCodeHash || !entry.verificationExpiresAt) {
      throw new LmsHttpError(400, 'Invalid or expired verification request.');
    }
    if (Date.now() > entry.verificationExpiresAt) {
      throw new LmsHttpError(400, 'Verification code expired.');
    }
    if (hashSecret(code) !== entry.verificationCodeHash) {
      throw new LmsHttpError(400, 'Invalid email verification code.');
    }

    entry.profile.emailVerified = true;
    entry.profile.accountStatus = 'active';
    entry.verificationCodeHash = null;
    entry.verificationExpiresAt = null;

    const token = `pg-jwt-${crypto.randomUUID()}`;
    this.sessions.set(token, entry.profile.authUserId);
    return { token, user: structuredClone(entry.profile) };
  }

  public async findStudentLoginEmailByRoll(rollNumber: string): Promise<string | null> {
    const roll = normalizeRoll(rollNumber);
    if (!roll) return null;
    for (const row of this.profiles.values()) {
      if (row.profile.role === 'student' && row.profile.universityRollNumber === roll) {
        return row.profile.email;
      }
    }
    return null;
  }

  public async requestPasswordReset(_email: string, _redirectTo?: string): Promise<void> {
    return;
  }

  /**
   * Test-only helper to seed faculty/admin/missing-profile/inactive/unverified accounts directly
   * so tests can verify separate portal rules without hitting live Supabase Auth.
   */
  public seedTestAccountForAuth(input: {
    role: LmsRole;
    email: string;
    password: string;
    fullName: string;
    universityRollNumber?: string | null;
    accountStatus?: 'active' | 'inactive' | 'pending_verification';
    emailVerified?: boolean;
    enrollments?: CourseEnrollmentRecord[];
    skipProfileRow?: boolean;
  }): { accountId: string; authUserId: string } {
    const email = input.email.trim().toLowerCase();
    const accountId = crypto.randomUUID();
    const authUserId = crypto.randomUUID();
    const profile: StoredProfileRecord = {
      accountId,
      authUserId,
      role: input.role,
      universityRollNumber: input.universityRollNumber ?? null,
      fullName: input.fullName,
      email,
      mobileNumber: 'Faculty Office',
      accountStatus: input.accountStatus ?? 'active',
      emailVerified: input.emailVerified ?? true,
      mobileVerified: false,
      registeredAt: new Date().toISOString(),
      enrollments:
        input.enrollments ??
        (input.role === 'student'
          ? [
              { courseCode: 'CSE407', section: 'A', status: 'active', enrolledAt: new Date().toISOString() },
              { courseCode: 'CSE407P', section: 'A1', status: 'active', enrolledAt: new Date().toISOString() },
            ]
          : []),
    };
    this.profiles.set(accountId, {
      profile,
      passwordHash: hashPasswordScrypt(input.password),
      verificationCodeHash: null,
      verificationExpiresAt: null,
    });
    if (input.skipProfileRow) {
      // Simulate auth user with missing DB profile row
      this.orphanedAuthCredentials.set(email, hashPasswordScrypt(input.password));
      this.profiles.delete(accountId);
    }
    return { accountId, authUserId };
  }

  private orphanedAuthCredentials = new Map<string, string>();

  public async loginWithPassword(
    emailRaw: string,
    password: string,
    options?: { allowFacultyEnvBootstrap?: boolean }
  ): Promise<{ token: string; refreshToken?: string; user: StoredProfileRecord }> {
    const allowBootstrap = options?.allowFacultyEnvBootstrap !== false;
    const email = emailRaw.trim().toLowerCase();
    const entry = Array.from(this.profiles.values()).find((r) => r.profile.email === email);

    const envEmail = process.env.FACULTY_ADMIN_EMAIL?.trim().toLowerCase();
    const envPass = process.env.FACULTY_ADMIN_PASSWORD?.trim();
    const matchesEnvBootstrap =
      allowBootstrap &&
      Boolean(envEmail && envPass && envPass.length >= 8 && email === envEmail && password === envPass);

    if (!entry) {
      const orphanHash = this.orphanedAuthCredentials.get(email);
      if (orphanHash && verifyPasswordScrypt(password, orphanHash)) {
        throw new LmsHttpError(403, 'Account profile is not initialized in the LMS database.');
      }
      if (matchesEnvBootstrap && !(await this.hasFacultyAccount())) {
        const accountId = crypto.randomUUID();
        const authUserId = crypto.randomUUID();
        const profile: StoredProfileRecord = {
          accountId,
          authUserId,
          role: 'faculty',
          universityRollNumber: null,
          fullName: 'Mr. Hemant Kr. Kushwaha',
          email,
          mobileNumber: 'Faculty Office',
          accountStatus: 'active',
          emailVerified: true,
          mobileVerified: false,
          registeredAt: new Date().toISOString(),
          enrollments: [],
        };
        this.profiles.set(accountId, {
          profile,
          passwordHash: hashPasswordScrypt(password),
          verificationCodeHash: null,
          verificationExpiresAt: null,
        });
        const token = `pg-jwt-${crypto.randomUUID()}`;
        this.sessions.set(token, authUserId);
        return { token, user: structuredClone(profile) };
      }
      throw new LmsHttpError(401, 'Invalid email or password.');
    }

    if (matchesEnvBootstrap && entry.profile.role === 'student') {
      throw new LmsHttpError(
        403,
        'SECURITY_ERROR: Existing student account cannot be escalated to faculty.'
      );
    }

    if (!verifyPasswordScrypt(password, entry.passwordHash)) {
      throw new LmsHttpError(401, 'Invalid email or password.');
    }
    if (!entry.profile.emailVerified || entry.profile.accountStatus === 'pending_verification') {
      throw new LmsHttpError(403, 'Please verify your email address before signing in.');
    }
    if (entry.profile.accountStatus !== 'active') {
      throw new LmsHttpError(
        403,
        'Your account has been deactivated by faculty. Please contact your instructor.'
      );
    }
    const token = `pg-jwt-${crypto.randomUUID()}`;
    this.sessions.set(token, entry.profile.authUserId);
    return { token, user: structuredClone(entry.profile) };
  }

  public async authenticateBearerToken(token: string): Promise<StoredProfileRecord | null> {
    const authUserId = this.sessions.get(token);
    if (!authUserId) return null;
    const row = Array.from(this.profiles.values()).find(
      (r) => r.profile.authUserId === authUserId
    );
    if (!row || row.profile.accountStatus !== 'active' || !row.profile.emailVerified) {
      return null;
    }
    return structuredClone(row.profile);
  }

  public async revokeBearerToken(token: string): Promise<void> {
    this.sessions.delete(token);
  }

  public async updateProfileSafeFields(
    accountId: string,
    patch: { fullName?: string; mobileNumber?: string }
  ): Promise<StoredProfileRecord> {
    const row = this.profiles.get(accountId);
    if (!row || row.profile.accountStatus !== 'active' || !row.profile.emailVerified) {
      throw new LmsHttpError(403, 'Active verified account not found.');
    }
    if (patch.fullName !== undefined) row.profile.fullName = patch.fullName;
    if (patch.mobileNumber !== undefined) row.profile.mobileNumber = patch.mobileNumber;
    return structuredClone(row.profile);
  }

  public async listStudentProfiles(): Promise<StoredProfileRecord[]> {
    return Array.from(this.profiles.values())
      .filter((r) => r.profile.role === 'student')
      .map((r) => structuredClone(r.profile));
  }

  public async setStudentStatus(
    accountId: string,
    status: 'active' | 'inactive'
  ): Promise<StoredProfileRecord> {
    const row = this.profiles.get(accountId);
    if (!row || row.profile.role !== 'student') {
      throw new LmsHttpError(404, 'Student account not found.');
    }
    row.profile.accountStatus = status;
    return structuredClone(row.profile);
  }

  public async listRoster(): Promise<ApprovedRosterEntry[]> {
    return Array.from(this.roster.values())
      .map((r) => structuredClone(r))
      .sort((a, b) => a.universityRollNumber.localeCompare(b.universityRollNumber));
  }

  public async findActiveRosterMatches(
    rollNumber: string,
    fullName: string
  ): Promise<ApprovedRosterEntry[]> {
    const roll = normalizeRoll(rollNumber);
    const target = normalizeName(fullName);
    return Array.from(this.roster.values())
      .filter(
        (r) =>
          r.isActive &&
          r.universityRollNumber === roll &&
          normalizeName(r.fullName) === target
      )
      .map((r) => structuredClone(r));
  }

  public async upsertRosterEntry(input: {
    universityRollNumber: string;
    fullName: string;
    courseCode: CourseCode;
    section: string;
    expectedEmail?: string;
  }): Promise<ApprovedRosterEntry> {
    await this.ensureCatalogSeeded();
    const roll = normalizeRoll(input.universityRollNumber);
    const key = `${roll}::${input.courseCode}`;
    const existing = this.roster.get(key);
    const entry: ApprovedRosterEntry = {
      id: existing?.id ?? crypto.randomUUID(),
      universityRollNumber: roll,
      fullName: input.fullName,
      courseCode: input.courseCode,
      section: input.section,
      expectedEmail: input.expectedEmail,
      isActive: true,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };
    this.roster.set(key, entry);

    for (const row of this.profiles.values()) {
      if (
        row.profile.role === 'student' &&
        row.profile.universityRollNumber === roll &&
        !row.profile.enrollments.some((e) => e.courseCode === input.courseCode)
      ) {
        row.profile.enrollments.push({
          courseCode: input.courseCode,
          section: input.section,
          status: 'active',
          enrolledAt: new Date().toISOString(),
        });
      }
    }
    return structuredClone(entry);
  }

  public async deleteRosterEntry(rosterId: string): Promise<boolean> {
    for (const [k, v] of this.roster.entries()) {
      if (v.id === rosterId) {
        this.roster.delete(k);
        return true;
      }
    }
    return false;
  }

  public async listLectureScheduleOverrides(): Promise<Map<string, LectureScheduleOverride>> {
    return new Map(
      Array.from(this.lectureSchedules.entries()).map(([k, v]) => [k, structuredClone(v)])
    );
  }

  public async listLabScheduleOverrides(): Promise<Map<string, LectureScheduleOverride>> {
    return new Map(
      Array.from(this.labSchedules.entries()).map(([k, v]) => [k, structuredClone(v)])
    );
  }

  public async updateScheduleOverride(
    courseCode: CourseCode,
    lectureOrLabNumber: number,
    patch: {
      rescheduledDateISO?: string | null;
      actualDateISO?: string | null;
      isConducted?: boolean;
      releaseOverride?: ReleaseOverride;
    }
  ): Promise<LectureScheduleOverride> {
    await this.ensureCatalogSeeded();
    const map = courseCode === 'CSE407' ? this.lectureSchedules : this.labSchedules;
    const key = `${courseCode}::${lectureOrLabNumber}`;
    const existing = map.get(key);
    if (!existing) throw new LmsHttpError(404, 'Lecture or lab session not found.');

    const updated: LectureScheduleOverride = {
      ...existing,
      rescheduledDateISO:
        patch.rescheduledDateISO !== undefined
          ? patch.rescheduledDateISO
          : existing.rescheduledDateISO,
      actualDateISO:
        patch.actualDateISO !== undefined ? patch.actualDateISO : existing.actualDateISO,
      isConducted: patch.isConducted !== undefined ? patch.isConducted : existing.isConducted,
      releaseOverride:
        patch.releaseOverride !== undefined ? patch.releaseOverride : existing.releaseOverride,
      updatedAt: new Date().toISOString(),
    };
    map.set(key, updated);
    return structuredClone(updated);
  }

  public async listAnnouncements(courseCode?: CourseCode): Promise<FacultyAnnouncement[]> {
    return this.announcements
      .filter((a) => !courseCode || a.courseCode === courseCode)
      .map((a) => structuredClone(a))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  public async createAnnouncement(input: {
    courseCode: CourseCode;
    title: string;
    body: string;
    createdByAccountId: string;
    createdByName: string;
  }): Promise<FacultyAnnouncement> {
    await this.ensureCatalogSeeded();
    const ann: FacultyAnnouncement = {
      id: crypto.randomUUID(),
      courseCode: input.courseCode,
      title: input.title,
      body: input.body,
      createdByName: input.createdByName,
      createdAt: new Date().toISOString(),
    };
    this.announcements.unshift(ann);
    return structuredClone(ann);
  }

  public async listResources(): Promise<InternalResourceRecord[]> {
    return Array.from(this.resources.values()).map((r) => structuredClone(r));
  }

  public async getResourceById(resourceId: string): Promise<InternalResourceRecord | null> {
    const res = this.resources.get(resourceId);
    return res ? structuredClone(res) : null;
  }

  public async updateResource(
    resourceId: string,
    patch: {
      isPublished?: boolean;
      verificationStatus?: ProtectedResourceMapping['verificationStatus'];
      resourceScope?: ProtectedResourceMapping['resourceScope'];
      lectureNumbers?: number[];
      storageObjectPath?: string | null;
      originalFileRef?: string | null;
      protectedViewRef?: string | null;
      viewerKind?: ProtectedResourceMapping['viewerKind'];
      notes?: string;
    }
  ): Promise<InternalResourceRecord> {
    await this.ensureCatalogSeeded();
    const res = this.resources.get(resourceId);
    if (!res) throw new LmsHttpError(404, 'Resource not found.');
    if (patch.isPublished !== undefined) res.isPublished = patch.isPublished;
    if (patch.verificationStatus !== undefined) res.verificationStatus = patch.verificationStatus;
    if (patch.resourceScope !== undefined) res.resourceScope = patch.resourceScope;
    if (patch.lectureNumbers !== undefined) res.lectureNumbers = [...patch.lectureNumbers];
    if (patch.originalFileRef !== undefined) res.originalFileRef = patch.originalFileRef;
    if (patch.protectedViewRef !== undefined) res.protectedViewRef = patch.protectedViewRef;
    if (patch.viewerKind !== undefined) res.viewerKind = patch.viewerKind;
    if (patch.storageObjectPath !== undefined) res.storageObjectPath = patch.storageObjectPath;
    if (patch.notes !== undefined) res.notes = patch.notes;
    return structuredClone(res);
  }

  public async listAssessments(): Promise<AssessmentDefinition[]> {
    return Array.from(this.assessments.values()).map((a) => structuredClone(a));
  }

  public async getAssessmentById(testId: string): Promise<AssessmentDefinition | null> {
    const t = this.assessments.get(testId);
    return t ? structuredClone(t) : null;
  }

  public async updateAssessment(
    testId: string,
    patch: {
      isPublished?: boolean;
      approvalStatus?: AssessmentDefinition['approvalStatus'];
      settings?: Partial<TestSettings>;
      instructions?: string;
      title?: string;
    }
  ): Promise<AssessmentDefinition> {
    await this.ensureCatalogSeeded();
    const test = this.assessments.get(testId);
    if (!test) throw new LmsHttpError(404, 'Assessment not found.');
    if (patch.approvalStatus) {
      test.approvalStatus = patch.approvalStatus;
      if (patch.approvalStatus === 'faculty_approved') {
        test.questions.forEach((q) => (q.isApproved = true));
      }
    }
    if (patch.isPublished !== undefined) {
      if (patch.isPublished && test.approvalStatus !== 'faculty_approved') {
        throw new LmsHttpError(
          400,
          'Faculty must approve the assessment questions before publishing to students.'
        );
      }
      test.isPublished = patch.isPublished;
    }
    if (patch.settings) test.settings = { ...test.settings, ...patch.settings };
    if (patch.instructions !== undefined) test.instructions = patch.instructions;
    if (patch.title !== undefined) test.title = patch.title;
    test.updatedAt = new Date().toISOString();
    return structuredClone(test);
  }

  public async updateAssessmentQuestion(
    testId: string,
    questionId: string,
    patch: Partial<
      Pick<
        AssessmentQuestion,
        'prompt' | 'options' | 'correctOptionIndex' | 'explanation' | 'marks' | 'sourceOrigin' | 'isApproved'
      >
    >
  ): Promise<AssessmentQuestion> {
    await this.ensureCatalogSeeded();
    const test = this.assessments.get(testId);
    if (!test) throw new LmsHttpError(404, 'Assessment not found.');
    const q = test.questions.find((item) => item.id === questionId);
    if (!q) throw new LmsHttpError(404, 'Question not found.');
    if (patch.prompt !== undefined) q.prompt = patch.prompt;
    if (patch.options !== undefined && patch.options.length >= 2) q.options = [...patch.options];
    if (patch.correctOptionIndex !== undefined) q.correctOptionIndex = patch.correctOptionIndex;
    if (patch.explanation !== undefined) q.explanation = patch.explanation;
    if (patch.marks !== undefined) q.marks = patch.marks;
    if (patch.sourceOrigin !== undefined) q.sourceOrigin = patch.sourceOrigin;
    if (patch.isApproved !== undefined) q.isApproved = patch.isApproved;
    test.settings.maxMarks = test.questions.reduce((s, item) => s + item.marks, 0);
    test.updatedAt = new Date().toISOString();
    return structuredClone(q);
  }

  public async approveAndPublishBatch(filter: {
    kind?: 'lecture' | 'unit' | 'lab';
    unitNumber?: number;
    publish: boolean;
  }): Promise<{ updatedCount: number }> {
    await this.ensureCatalogSeeded();
    let updatedCount = 0;
    for (const test of this.assessments.values()) {
      if (filter.kind && test.kind !== filter.kind) continue;
      if (filter.unitNumber !== undefined && test.unitNumber !== filter.unitNumber) continue;
      test.approvalStatus = 'faculty_approved';
      test.questions.forEach((q) => (q.isApproved = true));
      test.isPublished = filter.publish;
      test.updatedAt = new Date().toISOString();
      updatedCount++;
    }
    return { updatedCount };
  }

  private async withAdvisoryLock<T>(lockKey: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.advisoryLocks.get(lockKey) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    this.advisoryLocks.set(lockKey, prev.then(() => current));
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  }

  public async submitAttemptAtomic(input: {
    authUserId: string;
    testId: string;
    answers: Record<string, number>;
    idempotencyKey: string;
    todayIST?: string;
  }): Promise<AssessmentAttemptRecord> {
    const row = Array.from(this.profiles.values()).find(
      (r) => r.profile.authUserId === input.authUserId
    );
    if (!row) {
      throw new LmsHttpError(401, 'UNAUTHORIZED_PROFILE: No profile matches this session.');
    }
    if (row.profile.accountStatus !== 'active' || !row.profile.emailVerified) {
      throw new LmsHttpError(
        403,
        'FORBIDDEN_INACTIVE_ACCOUNT: Active and email-verified account required.'
      );
    }

    if (row.profile.role !== 'student') {
      throw new LmsHttpError(
        403,
        'FORBIDDEN_ROLE: Only active, email-verified student profiles may submit assessment attempts.'
      );
    }

    const profile = row.profile;
    const lockKey = `${profile.accountId}::${input.testId.trim()}`;

    return this.withAdvisoryLock(lockKey, async () => {
      // Simulate micro-tick yield inside PostgreSQL lock so concurrency tests exercise serialization
      await new Promise((r) => setTimeout(r, 5));

      const test = this.assessments.get(input.testId.trim());
      if (!test) {
        throw new LmsHttpError(404, `TEST_NOT_FOUND: Assessment ${input.testId} not found.`);
      }

      const todayIST = input.todayIST ?? getTodayIST();

      const enrolled = profile.enrollments.some(
        (e) => e.courseCode === test.courseCode && e.status === 'active'
      );
      if (!enrolled) {
        throw new LmsHttpError(403, `FORBIDDEN_NOT_ENROLLED: Not enrolled in ${test.courseCode}.`);
      }
      if (!test.isPublished || test.approvalStatus !== 'faculty_approved') {
        throw new LmsHttpError(
          403,
          'FORBIDDEN_NOT_PUBLISHED: Awaiting faculty approval and publication.'
        );
      }

      if (test.kind === 'lecture' && test.lectureNumber) {
        const ov = this.lectureSchedules.get(`CSE407::${test.lectureNumber}`);
        const unlocked =
          ov?.releaseOverride === 'released' ||
          (ov?.releaseOverride === 'calendar' &&
            (ov.rescheduledDateISO || ov.plannedDateISO) <= todayIST);
        if (!unlocked) {
          throw new LmsHttpError(403, 'FORBIDDEN_LOCKED: Lecture assessment is locked.');
        }
      } else if (test.kind === 'unit' && test.unitNumber) {
        const unitLecs = THEORY_LECTURES.filter((l) => l.unitNumber === test.unitNumber);
        const allUnlocked = unitLecs.every((l) => {
          const ov = this.lectureSchedules.get(`CSE407::${l.lectureNumber}`);
          return (
            ov?.releaseOverride === 'released' ||
            (ov?.releaseOverride === 'calendar' &&
              (ov.rescheduledDateISO || ov.plannedDateISO) <= todayIST)
          );
        });
        if (!allUnlocked) {
          throw new LmsHttpError(403, 'FORBIDDEN_LOCKED: Unit assessment is locked.');
        }
        if (test.settings.requireLectureTestsCompleted) {
          const unitLecTests = Array.from(this.assessments.values()).filter(
            (a) =>
              a.kind === 'lecture' &&
              a.unitNumber === test.unitNumber &&
              a.isPublished &&
              a.approvalStatus === 'faculty_approved'
          );
          const completed = new Set(
            this.attempts
              .filter((at) => at.studentAccountId === profile.accountId && at.testKind === 'lecture')
              .map((at) => at.testId)
          );
          if (unitLecTests.some((lt) => !completed.has(lt.id))) {
            throw new LmsHttpError(
              403,
              'FORBIDDEN_PREREQUISITE: Complete remaining lecture tests in this unit first.'
            );
          }
        }
      } else if (test.kind === 'lab') {
        if (test.labNumber) {
          const ov = this.labSchedules.get(`CSE407P::${test.labNumber}`);
          const unlocked =
            ov?.releaseOverride === 'released' ||
            (ov?.releaseOverride === 'calendar' &&
              (ov.rescheduledDateISO || ov.plannedDateISO) <= todayIST);
          if (!unlocked) {
            throw new LmsHttpError(403, 'FORBIDDEN_LOCKED: Lab assessment is locked.');
          }
        }
      }

      // Idempotent replay check (BEFORE max_attempts check!)
      const existing = this.attempts.find(
        (a) =>
          a.studentAccountId === profile.accountId &&
          a.testId === test.id &&
          a.idempotencyKey === input.idempotencyKey
      );
      if (existing) {
        return {
          ...structuredClone(existing),
          idempotentReplay: true,
        };
      }

      // Atomic max_attempts enforcement under advisory lock
      const priorCount = this.attempts.filter(
        (a) => a.studentAccountId === profile.accountId && a.testId === test.id
      ).length;
      if (priorCount >= test.settings.maxAttempts) {
        throw new LmsHttpError(
          400,
          `MAX_ATTEMPTS_EXCEEDED: Maximum attempts (${test.settings.maxAttempts}) already used for this assessment.`
        );
      }

      // Server-side grading against test_questions
      let score = 0;
      let maxMarks = 0;
      const weakSet = new Set<string>();
      const feedback: StudentAttemptQuestionFeedback[] = [];

      for (const q of test.questions) {
        maxMarks += q.marks;
        const raw = input.answers[q.id];
        const selected = typeof raw === 'number' && Number.isInteger(raw) ? raw : -1;
        const isCorrect = selected === q.correctOptionIndex;
        const marksAwarded = isCorrect ? q.marks : 0;
        score += marksAwarded;
        if (!isCorrect) weakSet.add(`${test.subtitle} (${q.coMapped})`);
        const fb: StudentAttemptQuestionFeedback = {
          questionId: q.id,
          selectedOptionIndex: selected,
          isCorrect,
          marksAwarded,
          maxMarks: q.marks,
          coMapped: q.coMapped,
        };
        if (test.settings.resultVisibility === 'immediate_with_explanations') {
          fb.correctOptionIndex = q.correctOptionIndex;
          fb.explanation = q.explanation;
        }
        feedback.push(fb);
      }

      const percentage = maxMarks > 0 ? Math.round((score / maxMarks) * 100) : 0;
      const passed = percentage >= test.settings.passingPercentage;

      const record: AssessmentAttemptRecord = {
        id: crypto.randomUUID(),
        studentAccountId: profile.accountId,
        courseCode: test.courseCode,
        testKind: test.kind,
        testId: test.id,
        testTitle: `${test.title}: ${test.subtitle}`,
        unitNumber: test.unitNumber,
        lectureNumber: test.lectureNumber,
        labNumber: test.labNumber,
        attemptNumber: priorCount + 1,
        score,
        maxMarks,
        percentage,
        passed,
        weakTopics: Array.from(weakSet),
        feedback,
        submittedAt: new Date().toISOString(),
        idempotencyKey: input.idempotencyKey,
        idempotentReplay: false,
      };

      this.attempts.push(record);
      return structuredClone(record);
    });
  }

  public async listAttemptsForStudent(studentAccountId: string): Promise<AssessmentAttemptRecord[]> {
    return this.attempts
      .filter((a) => a.studentAccountId === studentAccountId)
      .map((a) => structuredClone(a));
  }

  public async listAttemptsForStudentAndTest(
    studentAccountId: string,
    testId: string
  ): Promise<AssessmentAttemptRecord[]> {
    return this.attempts
      .filter((a) => a.studentAccountId === studentAccountId && a.testId === testId)
      .map((a) => structuredClone(a));
  }

  public async getAttemptById(attemptId: string): Promise<AssessmentAttemptRecord | null> {
    const found = this.attempts.find((a) => a.id === attemptId);
    return found ? structuredClone(found) : null;
  }

  public async listAllAttemptsWithStudentSummary(): Promise<AssessmentAttemptRecord[]> {
    return this.attempts.map((a) => {
      const stu = this.profiles.get(a.studentAccountId)?.profile;
      return {
        ...structuredClone(a),
        studentName: stu?.fullName ?? 'Unknown',
        studentRollNumber: stu?.universityRollNumber ?? '—',
      };
    });
  }

  public async getStudentProgress(studentAccountId: string): Promise<StudentProgressSyncPayload> {
    const payload: StudentProgressSyncPayload = {
      lastOpenedLecture: null,
      lastOpenedLab: null,
      lectureStatuses: {},
      lectureNotes: {},
      labStatuses: {},
      labNotes: {},
    };
    let latestLecTs = '';
    let latestLabTs = '';

    for (const [key, val] of this.lectureProgress.entries()) {
      const [sid, course, numStr] = key.split('::');
      if (sid !== studentAccountId) continue;
      const num = Number(numStr);
      if (course === 'CSE407') {
        payload.lectureStatuses[num] = val.status;
        if (val.updatedAt >= latestLecTs) {
          latestLecTs = val.updatedAt;
          payload.lastOpenedLecture = num;
        }
      } else if (course === 'CSE407P') {
        payload.labStatuses[num] = val.status;
        if (val.updatedAt >= latestLabTs) {
          latestLabTs = val.updatedAt;
          payload.lastOpenedLab = num;
        }
      }
    }

    for (const [key, val] of this.revisionNotes.entries()) {
      const [sid, course, numStr] = key.split('::');
      if (sid !== studentAccountId) continue;
      const num = Number(numStr);
      if (course === 'CSE407') {
        payload.lectureNotes[num] = {
          understood: val.understood,
          questions: val.questions,
          toRevise: val.toRevise,
          examples: val.examples,
          updatedAt: val.updatedAt,
        };
        if (val.updatedAt >= latestLecTs) {
          latestLecTs = val.updatedAt;
          payload.lastOpenedLecture = num;
        }
      } else if (course === 'CSE407P') {
        payload.labNotes[num] = {
          observations: val.understood,
          revisionNotes: val.toRevise,
          updatedAt: val.updatedAt,
        };
        if (val.updatedAt >= latestLabTs) {
          latestLabTs = val.updatedAt;
          payload.lastOpenedLab = num;
        }
      }
    }

    return payload;
  }

  public async upsertLectureProgress(
    studentAccountId: string,
    lectureNumber: number,
    patch: {
      status?: LectureStatus;
      notes?: { understood?: string; questions?: string; toRevise?: string; examples?: string };
      markOpened?: boolean;
    }
  ): Promise<StudentProgressSyncPayload> {
    const now = new Date().toISOString();
    const progKey = `${studentAccountId}::CSE407::${lectureNumber}`;
    if (patch.status !== undefined || patch.markOpened) {
      const cur = this.lectureProgress.get(progKey);
      this.lectureProgress.set(progKey, {
        status: patch.status ?? cur?.status ?? 'not_started',
        updatedAt: now,
      });
    }
    if (patch.notes) {
      const noteKey = `${studentAccountId}::CSE407::${lectureNumber}`;
      const cur = this.revisionNotes.get(noteKey) ?? {
        understood: '',
        questions: '',
        toRevise: '',
        examples: '',
        updatedAt: now,
      };
      this.revisionNotes.set(noteKey, {
        understood: patch.notes.understood ?? cur.understood,
        questions: patch.notes.questions ?? cur.questions,
        toRevise: patch.notes.toRevise ?? cur.toRevise,
        examples: patch.notes.examples ?? cur.examples,
        updatedAt: now,
      });
    }
    return this.getStudentProgress(studentAccountId);
  }

  public async upsertLabProgress(
    studentAccountId: string,
    labNumber: number,
    patch: { status?: LectureStatus; observations?: string; revisionNotes?: string }
  ): Promise<StudentProgressSyncPayload> {
    const now = new Date().toISOString();
    const progKey = `${studentAccountId}::CSE407P::${labNumber}`;
    const curProg = this.lectureProgress.get(progKey);
    this.lectureProgress.set(progKey, {
      status: patch.status ?? curProg?.status ?? 'in_progress',
      updatedAt: now,
    });

    if (patch.observations !== undefined || patch.revisionNotes !== undefined) {
      const noteKey = `${studentAccountId}::CSE407P::${labNumber}`;
      const cur = this.revisionNotes.get(noteKey) ?? {
        understood: '',
        questions: '',
        toRevise: '',
        examples: '',
        updatedAt: now,
      };
      this.revisionNotes.set(noteKey, {
        understood: patch.observations ?? cur.understood,
        questions: '',
        toRevise: patch.revisionNotes ?? cur.toRevise,
        examples: '',
        updatedAt: now,
      });
    }
    return this.getStudentProgress(studentAccountId);
  }
}
