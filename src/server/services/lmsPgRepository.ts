/**
 * PostgreSQL / Supabase Repository for the Generative AI LMS (`/api/lms/*`)
 *
 * Security & Persistence Guarantees:
 * - Uses ONLY the isolated LMS server-side Supabase client (`getLmsServerSupabaseClient()`
 *   configured via `LMS_SUPABASE_URL`, `LMS_SUPABASE_ANON_KEY`, `LMS_SUPABASE_SERVICE_ROLE_KEY`).
 * - Never falls back silently to in-memory storage when the database is unconfigured
 *   or unavailable — throws `LmsDbUnavailableError` (HTTP 503).
 * - Preserves `planned_date` immutability on `lectures` and `lab_sessions`.
 * - Idempotent catalog seeding uses `ignoreDuplicates: true` (ON CONFLICT DO NOTHING)
 *   so faculty edits to schedules, resources, tests, and questions survive restarts.
 * - Executes test submissions strictly through the hardened PostgreSQL RPC
 *   `public.lms_submit_attempt_atomic`, deriving student identity from `authUserId`.
 */

import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { CourseCode, LectureStatus, ResourceRegistryItem } from '../../types/generativeAiCourse.js';
import type {
  ApprovedRosterEntry,
  AssessmentAttemptRecord,
  AssessmentDefinition,
  AssessmentQuestion,
  CourseEnrollmentRecord,
  FacultyAnnouncement,
  LectureScheduleOverride,
  LmsRole,
  LmsUserProfile,
  ProtectedResourceMapping,
  ReleaseOverride,
  StudentAttemptQuestionFeedback,
  StudentProgressSyncPayload,
  TestSettings,
} from '../../types/lms.js';
import {
  THEORY_COURSE_METADATA,
  THEORY_LECTURES,
  THEORY_UNITS,
} from '../../data/generativeAiTheoryData.js';
import { LAB_COURSE_METADATA, LAB_SESSIONS } from '../../data/generativeAiLabData.js';
import { GENERATIVE_AI_RESOURCES } from '../../data/generativeAiResources.js';
import { buildProtectedViewUrl } from '../../lib/calendarClock.js';
import { buildInitialAssessments } from '../data/lmsAssessmentBank.js';
import {
  createFreshLmsAuthSupabaseClient,
  getLmsServerSupabaseClient,
  getLmsSupabaseConfigErrorMessage,
  isLmsSupabaseAuthConfigured,
} from '../lib/lmsSupabaseServer.js';

export class LmsDbUnavailableError extends Error {
  status = 503;
  code = 'LMS_DATABASE_UNAVAILABLE';
  constructor(message = 'LMS PostgreSQL database is unavailable or not configured.') {
    super(message);
    this.name = 'LmsDbUnavailableError';
  }
}

export class LmsHttpError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.name = 'LmsHttpError';
  }
}

export interface InternalResourceRecord extends ProtectedResourceMapping {
  originalFileRef: string | null;
  storageObjectPath: string | null;
  protectedViewRef: string | null;
}

export interface StoredProfileRecord extends LmsUserProfile {
  authUserId: string;
}

export interface LmsRepository {
  isConfigured(): boolean;
  isAuthConfigured?(): boolean;
  ensureCatalogSeeded(): Promise<void>;
  hasFacultyAccount(): Promise<boolean>;
  countRoster(): Promise<number>;

  claimFacultyAccount(input: {
    fullName: string;
    email: string;
    mobileNumber: string;
    password: string;
  }): Promise<{ token: string; refreshToken?: string; user: StoredProfileRecord }>;

  registerStudentAccount(input: {
    universityRollNumber: string;
    fullName: string;
    email: string;
    mobileNumber: string;
    password: string;
    enrollments: CourseEnrollmentRecord[];
  }): Promise<{ user: StoredProfileRecord; previewVerificationCode?: string }>;

  verifyStudentEmail(email: string, code: string): Promise<{ token: string; refreshToken?: string; user: StoredProfileRecord }>;

  loginWithPassword(
    email: string,
    password: string,
    options?: { allowFacultyEnvBootstrap?: boolean }
  ): Promise<{ token: string; refreshToken?: string; user: StoredProfileRecord }>;

  findStudentLoginEmailByRoll(rollNumber: string): Promise<string | null>;

  requestPasswordReset(email: string, redirectTo?: string): Promise<void>;

  refreshAuthSession?(
    refreshToken: string
  ): Promise<{ token: string; refreshToken?: string; user: StoredProfileRecord } | null>;

  authenticateBearerToken(token: string): Promise<StoredProfileRecord | null>;

  revokeBearerToken(token: string): Promise<void>;

  getProfileByAccountId(accountId: string): Promise<StoredProfileRecord | null>;

  updateProfileSafeFields(
    accountId: string,
    patch: { fullName?: string; mobileNumber?: string }
  ): Promise<StoredProfileRecord>;

  listStudentProfiles(): Promise<StoredProfileRecord[]>;

  setStudentStatus(accountId: string, status: 'active' | 'inactive'): Promise<StoredProfileRecord>;

  listRoster(): Promise<ApprovedRosterEntry[]>;

  findActiveRosterMatches(rollNumber: string, fullName: string): Promise<ApprovedRosterEntry[]>;

  upsertRosterEntry(input: {
    universityRollNumber: string;
    fullName: string;
    courseCode: CourseCode;
    section: string;
    expectedEmail?: string;
  }): Promise<ApprovedRosterEntry>;

  deleteRosterEntry(rosterId: string): Promise<boolean>;

  listLectureScheduleOverrides(): Promise<Map<string, LectureScheduleOverride>>;

  listLabScheduleOverrides(): Promise<Map<string, LectureScheduleOverride>>;

  updateScheduleOverride(
    courseCode: CourseCode,
    lectureOrLabNumber: number,
    patch: {
      rescheduledDateISO?: string | null;
      actualDateISO?: string | null;
      isConducted?: boolean;
      releaseOverride?: ReleaseOverride;
    }
  ): Promise<LectureScheduleOverride>;

  listAnnouncements(courseCode?: CourseCode): Promise<FacultyAnnouncement[]>;

  createAnnouncement(input: {
    courseCode: CourseCode;
    title: string;
    body: string;
    createdByAccountId: string;
    createdByName: string;
  }): Promise<FacultyAnnouncement>;

  listResources(): Promise<InternalResourceRecord[]>;

  getResourceById(resourceId: string): Promise<InternalResourceRecord | null>;

  updateResource(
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
  ): Promise<InternalResourceRecord>;

  listAssessments(): Promise<AssessmentDefinition[]>;

  getAssessmentById(testId: string): Promise<AssessmentDefinition | null>;

  updateAssessment(
    testId: string,
    patch: {
      isPublished?: boolean;
      approvalStatus?: AssessmentDefinition['approvalStatus'];
      settings?: Partial<TestSettings>;
      instructions?: string;
      title?: string;
    }
  ): Promise<AssessmentDefinition>;

  updateAssessmentQuestion(
    testId: string,
    questionId: string,
    patch: Partial<
      Pick<
        AssessmentQuestion,
        'prompt' | 'options' | 'correctOptionIndex' | 'explanation' | 'marks' | 'sourceOrigin' | 'isApproved'
      >
    >
  ): Promise<AssessmentQuestion>;

  approveAndPublishBatch(filter: {
    kind?: 'lecture' | 'unit' | 'lab';
    unitNumber?: number;
    publish: boolean;
  }): Promise<{ updatedCount: number }>;

  submitAttemptAtomic(input: {
    authUserId: string;
    testId: string;
    answers: Record<string, number>;
    idempotencyKey: string;
    todayIST?: string;
  }): Promise<AssessmentAttemptRecord>;

  listAttemptsForStudent(studentAccountId: string): Promise<AssessmentAttemptRecord[]>;

  listAttemptsForStudentAndTest(studentAccountId: string, testId: string): Promise<AssessmentAttemptRecord[]>;

  getAttemptById(attemptId: string): Promise<AssessmentAttemptRecord | null>;

  listAllAttemptsWithStudentSummary(): Promise<AssessmentAttemptRecord[]>;

  getStudentProgress(studentAccountId: string): Promise<StudentProgressSyncPayload>;

  upsertLectureProgress(
    studentAccountId: string,
    lectureNumber: number,
    patch: {
      status?: LectureStatus;
      notes?: { understood?: string; questions?: string; toRevise?: string; examples?: string };
      markOpened?: boolean;
    }
  ): Promise<StudentProgressSyncPayload>;

  upsertLabProgress(
    studentAccountId: string,
    labNumber: number,
    patch: { status?: LectureStatus; observations?: string; revisionNotes?: string }
  ): Promise<StudentProgressSyncPayload>;
}

const RESOURCE_STATIC_BY_ID = new Map<string, ResourceRegistryItem>(
  GENERATIVE_AI_RESOURCES.map((r) => [r.id, r])
);

const LECTURE_TOPIC_BY_NUMBER = new Map<number, string>(
  THEORY_LECTURES.map((l) => [l.lectureNumber, l.topic])
);
const LECTURE_DATE_BY_NUMBER = new Map<number, { plannedDate: string; plannedDateISO: string }>(
  THEORY_LECTURES.map((l) => [l.lectureNumber, { plannedDate: l.plannedDate, plannedDateISO: l.plannedDateISO }])
);
const LAB_DATE_BY_NUMBER = new Map<number, { plannedDate: string; plannedDateISO: string }>(
  LAB_SESSIONS.map((l) => [l.labNumber, { plannedDate: l.plannedDate, plannedDateISO: l.plannedDateISO }])
);
const UNIT_TITLE_BY_NUMBER = new Map<number, string>(
  THEORY_UNITS.map((u) => [u.unitNumber, u.title])
);
const LAB_TITLE_BY_NUMBER = new Map<number, string>(
  LAB_SESSIONS.map((l) => [l.labNumber, l.experimentTitle])
);

function isoToDDMMYYYY(iso: string): string {
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

function normalizeRoll(roll: string): string {
  return roll.trim().toUpperCase();
}

function sha256Hex(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function timingSafeTextEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function isDatabaseConnectivityFailure(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || err.details || err.hint || '').toLowerCase();
  if (code.startsWith('08') || code.startsWith('57') || code === 'PGRST000' || code === '42P01' || code === '42883') {
    return true;
  }
  return (
    msg.includes('fetch failed') ||
    msg.includes('econnrefused') ||
    msg.includes('enotfound') ||
    msg.includes('etimedout') ||
    msg.includes('network') ||
    msg.includes('connection') ||
    msg.includes('502 bad gateway') ||
    msg.includes('503 service unavailable') ||
    msg.includes('504 gateway timeout') ||
    msg.includes('schema cache') ||
    msg.includes('does not exist')
  );
}

function mapSupabaseDbError(err: any, fallbackMessage: string): never {
  if (err instanceof LmsDbUnavailableError || err instanceof LmsHttpError) {
    throw err;
  }
  if (isDatabaseConnectivityFailure(err)) {
    const rawMsg = String(err?.message || fallbackMessage);
    if (
      rawMsg.includes('Could not find the table') ||
      rawMsg.includes('schema cache') ||
      rawMsg.includes('does not exist')
    ) {
      throw new LmsDbUnavailableError(
        `LMS PostgreSQL database tables are not created yet (${rawMsg}). Please run the approved LMS SQL migrations in Supabase first.`
      );
    }
    throw new LmsDbUnavailableError(`LMS PostgreSQL database error: ${rawMsg}`);
  }
  const code = String(err?.code || '');
  if (code === '23505') {
    throw new LmsHttpError(409, err?.message || 'Duplicate record conflicts with existing database constraint.');
  }
  if (code === '23503' || code === '22P02' || code === '23514' || code === '22023') {
    throw new LmsHttpError(400, err?.message || fallbackMessage);
  }
  throw new LmsDbUnavailableError(err?.message || fallbackMessage);
}

function mapRpcError(err: any): never {
  const msg = String(err?.message || 'Assessment submission failed.');
  if (msg.includes('TEST_NOT_FOUND')) {
    throw new LmsHttpError(404, msg);
  }
  if (msg.includes('UNAUTHORIZED_')) {
    throw new LmsHttpError(401, msg);
  }
  if (msg.includes('FORBIDDEN_')) {
    throw new LmsHttpError(403, msg);
  }
  if (
    msg.includes('MAX_ATTEMPTS_EXCEEDED') ||
    msg.includes('INVALID_INPUT') ||
    msg.includes('INVALID_TEST_STATE')
  ) {
    throw new LmsHttpError(400, msg);
  }
  mapSupabaseDbError(err, 'Unable to submit assessment to PostgreSQL.');
}

function mapProfileRow(row: any): StoredProfileRecord {
  return {
    accountId: String(row.id),
    authUserId: String(row.auth_user_id),
    role: row.role as LmsRole,
    universityRollNumber: row.university_roll_number ?? null,
    fullName: String(row.full_name),
    email: String(row.email).toLowerCase(),
    mobileNumber: String(row.mobile_number),
    accountStatus: row.account_status,
    emailVerified: Boolean(row.email_verified),
    mobileVerified: Boolean(row.mobile_verified),
    registeredAt: String(row.registered_at),
    enrollments: (row.course_enrollments || []).map((e: any) => ({
      courseCode: e.course_code as CourseCode,
      section: String(e.section),
      status: e.enrollment_status as 'active' | 'inactive',
      enrolledAt: String(e.enrolled_at),
    })),
  };
}

function mapRosterRow(row: any): ApprovedRosterEntry {
  return {
    id: String(row.id),
    universityRollNumber: String(row.university_roll_number),
    fullName: String(row.full_name),
    courseCode: row.course_code as CourseCode,
    section: String(row.section),
    expectedEmail: row.expected_email ? String(row.expected_email).toLowerCase() : undefined,
    isActive: Boolean(row.is_active),
    createdAt: String(row.created_at),
  };
}

export class SupabaseLmsRepository implements LmsRepository {
  private readonly injectedClient?: SupabaseClient;
  private seedPromise: Promise<void> | null = null;
  private catalogSeeded = false;
  // Bounded short-term revocation cache to ensure immediate Bearer logout invalidation
  private revokedTokenHashes = new Set<string>();

  constructor(injectedClient?: SupabaseClient) {
    this.injectedClient = injectedClient;
  }

  private requireClient(): SupabaseClient {
    const client = this.injectedClient ?? getLmsServerSupabaseClient();
    if (!client) {
      throw new LmsDbUnavailableError(
        getLmsSupabaseConfigErrorMessage(['LMS_SUPABASE_URL', 'LMS_SUPABASE_SERVICE_ROLE_KEY'])
      );
    }
    return client;
  }

  private requireFreshAuthClient(): SupabaseClient {
    if (this.injectedClient) {
      return this.injectedClient;
    }
    const client = createFreshLmsAuthSupabaseClient();
    if (!client) {
      throw new LmsDbUnavailableError(
        getLmsSupabaseConfigErrorMessage(['LMS_SUPABASE_URL', 'LMS_SUPABASE_ANON_KEY'])
      );
    }
    return client;
  }

  public isConfigured(): boolean {
    return Boolean(this.injectedClient ?? getLmsServerSupabaseClient());
  }

  public isAuthConfigured(): boolean {
    return Boolean(this.injectedClient ?? isLmsSupabaseAuthConfigured());
  }

  public async ensureCatalogSeeded(): Promise<void> {
    const sb = this.requireClient();
    if (this.catalogSeeded) return;
    if (this.seedPromise) {
      await this.seedPromise;
      return;
    }

    this.seedPromise = (async () => {
      try {
        // 1. Courses
        const coursesPayload = [
          {
            course_code: THEORY_COURSE_METADATA.courseCode,
            course_title: THEORY_COURSE_METADATA.courseTitle,
            course_type: THEORY_COURSE_METADATA.courseType,
            credits: THEORY_COURSE_METADATA.credits,
            semester: THEORY_COURSE_METADATA.semester,
            default_section: THEORY_COURSE_METADATA.section,
            program: THEORY_COURSE_METADATA.program,
            academic_year: THEORY_COURSE_METADATA.academicYear,
            faculty_name: THEORY_COURSE_METADATA.facultyName,
            faculty_designation: THEORY_COURSE_METADATA.facultyDesignation,
          },
          {
            course_code: LAB_COURSE_METADATA.courseCode,
            course_title: LAB_COURSE_METADATA.courseTitle,
            course_type: LAB_COURSE_METADATA.courseType,
            credits: LAB_COURSE_METADATA.credits,
            semester: LAB_COURSE_METADATA.semester,
            default_section: LAB_COURSE_METADATA.section,
            program: LAB_COURSE_METADATA.program,
            academic_year: LAB_COURSE_METADATA.academicYear,
            faculty_name: LAB_COURSE_METADATA.facultyName,
            faculty_designation: LAB_COURSE_METADATA.facultyDesignation,
          },
        ];
        const cRes = await sb
          .from('courses')
          .upsert(coursesPayload, { onConflict: 'course_code', ignoreDuplicates: true });
        if (cRes.error) throw cRes.error;

        // 2. Course Units
        const unitsPayload = THEORY_UNITS.map((u) => ({
          course_code: 'CSE407',
          unit_number: u.unitNumber,
          unit_roman: u.roman,
          title: u.title,
          contact_hours: u.hours,
          syllabus_description: u.officialSyllabusText,
        }));
        const uRes = await sb
          .from('course_units')
          .upsert(unitsPayload, { onConflict: 'course_code,unit_number', ignoreDuplicates: true });
        if (uRes.error) throw uRes.error;

        // 3. Lectures (45)
        const lecturesPayload = THEORY_LECTURES.map((l) => ({
          course_code: 'CSE407',
          unit_number: l.unitNumber,
          lecture_number: l.lectureNumber,
          topic: l.topic,
          co_mapped: l.coMapped,
          blooms_level: l.bloomsLevel,
          teaching_method: l.teachingMethod,
          planned_date: l.plannedDateISO,
        }));
        const lRes = await sb
          .from('lectures')
          .upsert(lecturesPayload, { onConflict: 'course_code,lecture_number', ignoreDuplicates: true });
        if (lRes.error) throw lRes.error;

        // 4. Lab Sessions (15)
        const labsPayload = LAB_SESSIONS.map((s) => ({
          course_code: 'CSE407P',
          lab_number: s.labNumber,
          related_week: s.relatedWeek,
          unit_label: s.unitLabel,
          experiment_title: s.experimentTitle,
          co_mapped: s.coMapped,
          blooms_level: s.bloomsLevel,
          planned_date: s.plannedDateISO,
        }));
        const labRes = await sb
          .from('lab_sessions')
          .upsert(labsPayload, { onConflict: 'course_code,lab_number', ignoreDuplicates: true });
        if (labRes.error) throw labRes.error;

        // 5. Learning Resources (track existing IDs first so faculty-edited lecture mappings are never overwritten)
        const existingResourcesRes = await sb.from('learning_resources').select('id');
        if (existingResourcesRes.error) throw existingResourcesRes.error;
        const existingResourceIds = new Set(
          (existingResourcesRes.data ?? []).map((r: any) => String(r.id))
        );

        const resourcesPayload = GENERATIVE_AI_RESOURCES.map((item) => {
          const { protectedViewUrl } = buildProtectedViewUrl(item.url);
          const firstLectureNo = item.lectureNumbers[0];
          const firstLecture = firstLectureNo
            ? THEORY_LECTURES.find((l) => l.lectureNumber === firstLectureNo)
            : undefined;
          const unitNo = Array.isArray(item.unit) ? item.unit[0] : item.unit === 'all' ? null : item.unit;
          const scope: ProtectedResourceMapping['resourceScope'] =
            item.lectureNumbers.length === 1
              ? 'lecture'
              : item.unit === 'all'
              ? 'course'
              : 'unit';

          return {
            id: item.id,
            course_code: item.courseCode,
            unit_number: unitNo,
            resource_title: item.title,
            resource_type: item.type,
            resource_scope: scope,
            original_file_ref: item.url,
            storage_object_path: null,
            protected_view_ref: protectedViewUrl,
            availability_date: firstLecture?.plannedDateISO ?? '2027-01-13',
            verification_status: !item.url ? 'pending_url' : 'verified_view_only',
            is_published: Boolean(protectedViewUrl),
          };
        });
        const rRes = await sb
          .from('learning_resources')
          .upsert(resourcesPayload, { onConflict: 'id', ignoreDuplicates: true });
        if (rRes.error) throw rRes.error;

        // 6. Lecture-Resource Mappings (seed ONLY for brand-new resources so faculty edits are preserved)
        const mappingRows: any[] = [];
        for (const item of GENERATIVE_AI_RESOURCES) {
          if (existingResourceIds.has(item.id)) continue;
          if (item.courseCode !== 'CSE407' || item.lectureNumbers.length === 0) continue;
          for (const lecNo of item.lectureNumbers) {
            const lec = THEORY_LECTURES.find((l) => l.lectureNumber === lecNo);
            if (!lec) continue;
            mappingRows.push({
              resource_id: item.id,
              course_code: 'CSE407',
              unit_number: lec.unitNumber,
              lecture_number: lec.lectureNumber,
              lecture_title: lec.topic,
              availability_date: lec.plannedDateISO,
            });
          }
        }
        if (mappingRows.length > 0) {
          const mRes = await sb
            .from('lecture_resource_mappings')
            .upsert(mappingRows, {
              onConflict: 'resource_id,course_code,lecture_number',
              ignoreDuplicates: true,
            });
          if (mRes.error) throw mRes.error;
        }

        // 7. Assessments & Questions
        const initialAssessments = buildInitialAssessments();
        const lecTestsPayload: any[] = [];
        const unitTestsPayload: any[] = [];
        const labTestsPayload: any[] = [];
        const questionsPayload: any[] = [];

        for (const def of initialAssessments) {
          if (def.kind === 'lecture' && def.lectureNumber && def.unitNumber) {
            lecTestsPayload.push({
              id: def.id,
              course_code: def.courseCode,
              unit_number: def.unitNumber,
              lecture_number: def.lectureNumber,
              title: def.title,
              instructions: def.instructions,
              max_marks: def.settings.maxMarks,
              duration_minutes: def.settings.durationMinutes,
              passing_percentage: def.settings.passingPercentage,
              max_attempts: def.settings.maxAttempts,
              retake_policy: def.settings.retakePolicy,
              result_visibility: def.settings.resultVisibility,
              approval_status: def.approvalStatus,
              is_published: def.isPublished,
            });
          } else if (def.kind === 'unit' && def.unitNumber) {
            unitTestsPayload.push({
              id: def.id,
              course_code: def.courseCode,
              unit_number: def.unitNumber,
              title: def.title,
              topics_covered: def.topicsCovered,
              instructions: def.instructions,
              max_marks: def.settings.maxMarks,
              duration_minutes: def.settings.durationMinutes,
              passing_percentage: def.settings.passingPercentage,
              max_attempts: def.settings.maxAttempts,
              require_lecture_tests_completed: Boolean(def.settings.requireLectureTestsCompleted ?? true),
              result_visibility: def.settings.resultVisibility,
              approval_status: def.approvalStatus,
              is_published: def.isPublished,
            });
          } else if (def.kind === 'lab') {
            labTestsPayload.push({
              id: def.id,
              course_code: def.courseCode,
              lab_number: def.labNumber ?? null,
              assessment_scope: def.labNumber ? 'session' : 'course_capstone',
              title: def.title,
              instructions: def.instructions,
              max_marks: def.settings.maxMarks,
              duration_minutes: def.settings.durationMinutes,
              passing_percentage: def.settings.passingPercentage,
              max_attempts: def.settings.maxAttempts,
              approval_status: def.approvalStatus,
              is_published: def.isPublished,
            });
          }

          for (const q of def.questions) {
            questionsPayload.push({
              id: q.id,
              test_kind: def.kind,
              test_id: def.id,
              course_code: def.courseCode,
              question_order: q.questionOrder,
              question_type: q.questionType,
              prompt: q.prompt,
              options: q.options,
              correct_option_index: q.correctOptionIndex,
              marks: q.marks,
              explanation: q.explanation,
              co_mapped: q.coMapped,
              source_origin: q.sourceOrigin,
              is_approved: q.isApproved,
            });
          }
        }

        const existingTestIdsRes = await sb
          .from('test_questions')
          .select('test_id');
        if (existingTestIdsRes.error) throw existingTestIdsRes.error;
        const seededTestIds = new Set(
          (existingTestIdsRes.data ?? []).map((r: any) => String(r.test_id))
        );

        const existingLabAssessmentsRes = await sb
          .from('lab_assessments')
          .select('id, lab_number');
        if (existingLabAssessmentsRes.error) throw existingLabAssessmentsRes.error;
        const existingLabAssessmentIds = new Set(
          (existingLabAssessmentsRes.data ?? []).map((r: any) => String(r.id))
        );
        const existingLabNumbers = new Set(
          (existingLabAssessmentsRes.data ?? [])
            .map((r: any) => r.lab_number)
            .filter((n: unknown) => typeof n === 'number')
        );

        const ltRes = await sb
          .from('lecture_tests')
          .upsert(lecTestsPayload, {
            onConflict: 'course_code,lecture_number',
            ignoreDuplicates: true,
          });
        if (ltRes.error) throw ltRes.error;

        const utRes = await sb
          .from('unit_tests')
          .upsert(unitTestsPayload, {
            onConflict: 'course_code,unit_number',
            ignoreDuplicates: true,
          });
        if (utRes.error) throw utRes.error;

        const missingLabTests = labTestsPayload.filter((t) => {
          if (existingLabAssessmentIds.has(t.id)) return false;
          if (typeof t.lab_number === 'number' && existingLabNumbers.has(t.lab_number)) return false;
          return true;
        });
        if (missingLabTests.length > 0) {
          const laRes = await sb
            .from('lab_assessments')
            .upsert(missingLabTests, { onConflict: 'id', ignoreDuplicates: true });
          if (laRes.error) throw laRes.error;
        }

        const missingQuestions = questionsPayload.filter((q) => !seededTestIds.has(q.test_id));
        if (missingQuestions.length > 0) {
          const qRes = await sb
            .from('test_questions')
            .upsert(missingQuestions, { onConflict: 'id', ignoreDuplicates: true });
          if (qRes.error) throw qRes.error;
        }

        // 8. Initial Welcome Announcement ONLY if announcements table is completely empty
        const annCountRes = await sb
          .from('faculty_announcements')
          .select('id', { count: 'exact', head: true });
        if (annCountRes.error) throw annCountRes.error;
        if ((annCountRes.count ?? 0) === 0) {
          const annInsert = await sb.from('faculty_announcements').insert({
            course_code: 'CSE407',
            title: 'Welcome to CSE407 Generative AI (Academic Year 2026–2027)',
            body: 'Lectures unlock strictly according to the official CSE407 calendar in Asia/Kolkata (IST) time. Complete each lecture’s view-only study material and its faculty-published assessment as sessions progress.',
            created_by: null,
          });
          if (annInsert.error) throw annInsert.error;
        }

        this.catalogSeeded = true;
      } catch (err) {
        this.seedPromise = null;
        this.catalogSeeded = false;
        mapSupabaseDbError(err, 'Failed to seed LMS PostgreSQL catalog.');
      }
    })();

    await this.seedPromise;
  }

  public async hasFacultyAccount(): Promise<boolean> {
    const sb = this.requireClient();
    const { data, error } = await sb
      .from('student_profiles')
      .select('id')
      .in('role', ['faculty', 'admin'])
      .limit(1);
    if (error) mapSupabaseDbError(error, 'Failed to check faculty account state.');
    return (data?.length ?? 0) > 0;
  }

  public async countRoster(): Promise<number> {
    const sb = this.requireClient();
    const { count, error } = await sb
      .from('approved_student_roster')
      .select('id', { count: 'exact', head: true });
    if (error) mapSupabaseDbError(error, 'Failed to count approved student roster.');
    return count ?? 0;
  }

  private async fetchProfileByAuthUserId(authUserId: string): Promise<StoredProfileRecord | null> {
    const sb = this.requireClient();
    const { data, error } = await sb
      .from('student_profiles')
      .select('*, course_enrollments(course_code, section, enrollment_status, enrolled_at)')
      .eq('auth_user_id', authUserId)
      .maybeSingle();
    if (error) mapSupabaseDbError(error, 'Failed to query student_profiles.');
    return data ? mapProfileRow(data) : null;
  }

  private async fetchProfileByEmail(email: string): Promise<StoredProfileRecord | null> {
    const sb = this.requireClient();
    const { data, error } = await sb
      .from('student_profiles')
      .select('*, course_enrollments(course_code, section, enrollment_status, enrolled_at)')
      .eq('email', email.trim().toLowerCase())
      .maybeSingle();
    if (error) mapSupabaseDbError(error, 'Failed to query profile by email.');
    return data ? mapProfileRow(data) : null;
  }

  public async getProfileByAccountId(accountId: string): Promise<StoredProfileRecord | null> {
    const sb = this.requireClient();
    const { data, error } = await sb
      .from('student_profiles')
      .select('*, course_enrollments(course_code, section, enrollment_status, enrolled_at)')
      .eq('id', accountId)
      .maybeSingle();
    if (error) mapSupabaseDbError(error, 'Failed to load profile.');
    return data ? mapProfileRow(data) : null;
  }

  public async findStudentLoginEmailByRoll(rollNumber: string): Promise<string | null> {
    const sb = this.requireClient();
    const roll = normalizeRoll(rollNumber);
    if (!roll) return null;
    const { data, error } = await sb
      .from('student_profiles')
      .select('email')
      .eq('university_roll_number', roll)
      .eq('role', 'student')
      .maybeSingle();
    if (error) mapSupabaseDbError(error, 'Failed to resolve student account.');
    return data?.email ? String(data.email).toLowerCase() : null;
  }

  public async requestPasswordReset(emailRaw: string, redirectTo?: string): Promise<void> {
    this.requireClient();
    const email = emailRaw.trim().toLowerCase();
    const authClient = this.requireFreshAuthClient();
    try {
      const { error } = await authClient.auth.resetPasswordForEmail(
        email,
        redirectTo ? { redirectTo } : undefined
      );
      if (error && isDatabaseConnectivityFailure(error)) {
        throw new LmsDbUnavailableError('Password reset service is temporarily unavailable.');
      }
      // Deliberately ignore user-not-found / rate-limit details so arbitrary email existence is never revealed.
    } catch (err) {
      if (err instanceof LmsDbUnavailableError) throw err;
      if (isDatabaseConnectivityFailure(err)) {
        throw new LmsDbUnavailableError('Password reset service is temporarily unavailable.');
      }
    }
  }

  public async claimFacultyAccount(input: {
    fullName: string;
    email: string;
    mobileNumber: string;
    password: string;
  }): Promise<{ token: string; refreshToken?: string; user: StoredProfileRecord }> {
    const sb = this.requireClient();

    if (await this.hasFacultyAccount()) {
      throw new LmsHttpError(409, 'Faculty administrator account is already configured.');
    }

    const email = input.email.trim().toLowerCase();
    const envFacultyEmail = process.env.FACULTY_ADMIN_EMAIL?.trim().toLowerCase();
    if (envFacultyEmail && email !== envFacultyEmail) {
      throw new LmsHttpError(
        403,
        'SECURITY_ERROR: Arbitrary email addresses cannot provision a faculty account.'
      );
    }

    const existingByEmail = await this.fetchProfileByEmail(email);
    if (existingByEmail) {
      if (existingByEmail.role === 'student') {
        throw new LmsHttpError(
          403,
          'SECURITY_ERROR: Existing student account cannot be escalated to faculty.'
        );
      }
      throw new LmsHttpError(409, 'An institutional account with this email already exists.');
    }

    const fullName = input.fullName.trim();
    const mobileNumber = input.mobileNumber.trim() || 'Faculty Office';

    const { data: authData, error: authErr } = await sb.auth.admin.createUser({
      email,
      password: input.password,
      email_confirm: true,
      user_metadata: { role: 'faculty', full_name: fullName },
    });
    if (authErr || !authData.user) {
      throw new LmsHttpError(409, authErr?.message || 'Unable to provision faculty Supabase Auth user.');
    }

    const { data: profData, error: profErr } = await sb
      .from('student_profiles')
      .insert({
        auth_user_id: authData.user.id,
        role: 'faculty',
        university_roll_number: null,
        full_name: fullName,
        email,
        mobile_number: mobileNumber,
        account_status: 'active',
        email_verified: true,
        mobile_verified: false,
      })
      .select('*')
      .single();
    if (profErr) {
      await sb.auth.admin.deleteUser(authData.user.id).catch(() => {});
      mapSupabaseDbError(profErr, 'Failed to persist faculty profile.');
    }

    const authClient = this.requireFreshAuthClient();
    const { data: signInData, error: signInErr } = await authClient.auth.signInWithPassword({
      email,
      password: input.password,
    });
    if (signInErr || !signInData.session?.access_token) {
      throw new LmsDbUnavailableError(signInErr?.message || 'Faculty sign-in session could not be established.');
    }

    // Seed catalog ONLY after faculty identity & session are established
    await this.ensureCatalogSeeded();

    const profile = await this.getProfileByAccountId(profData.id);
    return {
      token: signInData.session.access_token,
      refreshToken: signInData.session.refresh_token,
      user: profile!,
    };
  }

  public async registerStudentAccount(input: {
    universityRollNumber: string;
    fullName: string;
    email: string;
    mobileNumber: string;
    password: string;
    enrollments: CourseEnrollmentRecord[];
  }): Promise<{ user: StoredProfileRecord; previewVerificationCode?: string }> {
    const sb = this.requireClient();

    const roll = normalizeRoll(input.universityRollNumber);
    const email = input.email.trim().toLowerCase();

    const { data: existing, error: existingErr } = await sb
      .from('student_profiles')
      .select('id, email, university_roll_number')
      .or(`email.eq.${email},university_roll_number.eq.${roll}`)
      .limit(1);
    if (existingErr) mapSupabaseDbError(existingErr, 'Failed checking existing student profiles.');
    if (existing && existing.length > 0) {
      throw new LmsHttpError(
        409,
        'An account with this University Roll Number or Email already exists. Please sign in.'
      );
    }

    const authClient = this.requireFreshAuthClient();
    const { data: signUpData, error: signUpErr } = await authClient.auth.signUp({
      email,
      password: input.password,
      options: {
        data: {
          role: 'student',
          full_name: input.fullName,
          university_roll_number: roll,
        },
      },
    });
    if (signUpErr || !signUpData.user) {
      const msg = signUpErr?.message || 'Registration failed.';
      if (msg.toLowerCase().includes('already registered')) {
        throw new LmsHttpError(409, 'An account with this email already exists. Please sign in.');
      }
      throw new LmsHttpError(400, msg);
    }

    // If project auto-confirmed signup without sending a signup OTP, trigger a real email OTP
    if (signUpData.session) {
      await authClient.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: false },
      });
    }

    const { data: profData, error: profErr } = await sb
      .from('student_profiles')
      .insert({
        auth_user_id: signUpData.user.id,
        role: 'student',
        university_roll_number: roll,
        full_name: input.fullName,
        email,
        mobile_number: input.mobileNumber,
        account_status: 'pending_verification',
        email_verified: false,
        mobile_verified: false,
      })
      .select('*')
      .single();
    if (profErr) {
      await sb.auth.admin.deleteUser(signUpData.user.id).catch(() => {});
      mapSupabaseDbError(profErr, 'Failed to persist student profile.');
    }

    if (input.enrollments.length > 0) {
      const { error: enrollErr } = await sb.from('course_enrollments').insert(
        input.enrollments.map((e) => ({
          student_id: profData.id,
          course_code: e.courseCode,
          section: e.section,
          enrollment_status: e.status,
        }))
      );
      if (enrollErr) mapSupabaseDbError(enrollErr, 'Failed to persist course enrollments.');
    }

    const profile = await this.getProfileByAccountId(profData.id);
    return { user: profile! };
  }

  public async verifyStudentEmail(
    emailRaw: string,
    codeRaw: string
  ): Promise<{ token: string; refreshToken?: string; user: StoredProfileRecord }> {
    const sb = this.requireClient();
    const email = emailRaw.trim().toLowerCase();
    const code = codeRaw.trim();

    const existingProfile = await this.fetchProfileByEmail(email);
    if (!existingProfile) {
      throw new LmsHttpError(400, 'Invalid or expired verification request.');
    }

    const authClient = this.requireFreshAuthClient();
    let verifyRes = await authClient.auth.verifyOtp({ email, token: code, type: 'signup' });
    if (verifyRes.error || !verifyRes.data.session?.access_token) {
      verifyRes = await authClient.auth.verifyOtp({ email, token: code, type: 'email' });
    }
    if (verifyRes.error || !verifyRes.data.session?.access_token) {
      throw new LmsHttpError(400, 'Invalid or expired email verification code.');
    }

    const { error: updateErr } = await sb
      .from('student_profiles')
      .update({ email_verified: true, account_status: 'active' })
      .eq('id', existingProfile.accountId);
    if (updateErr) mapSupabaseDbError(updateErr, 'Failed to activate verified student profile.');

    const updated = await this.getProfileByAccountId(existingProfile.accountId);
    if (!updated) throw new LmsDbUnavailableError('Profile vanished after verification.');

    return {
      token: verifyRes.data.session.access_token,
      refreshToken: verifyRes.data.session.refresh_token,
      user: updated,
    };
  }

  public async loginWithPassword(
    emailRaw: string,
    password: string,
    options?: { allowFacultyEnvBootstrap?: boolean }
  ): Promise<{ token: string; refreshToken?: string; user: StoredProfileRecord }> {
    const sb = this.requireClient();

    const allowBootstrap = options?.allowFacultyEnvBootstrap !== false;
    const email = emailRaw.trim().toLowerCase();
    const authClient = this.requireFreshAuthClient();
    const signInRes = await authClient.auth.signInWithPassword({ email, password });

    if (!signInRes.error && signInRes.data.session?.access_token && signInRes.data.user) {
      let profile = await this.fetchProfileByAuthUserId(signInRes.data.user.id);

      // Supabase Auth is the source of truth for email confirmation. Keep the LMS
      // profile in sync on login, but only activate a still-pending student account.
      // This deliberately does not reactivate accounts deactivated by faculty.
      if (
        profile?.role === 'student' &&
        profile.email === email &&
        Boolean(signInRes.data.user.email_confirmed_at) &&
        profile.accountStatus === 'pending_verification'
      ) {
        const { error: syncErr } = await sb
          .from('student_profiles')
          .update({ email_verified: true, account_status: 'active' })
          .eq('id', profile.accountId)
          .eq('role', 'student')
          .eq('email', email)
          .eq('email_verified', false)
          .eq('account_status', 'pending_verification');

        if (syncErr) {
          mapSupabaseDbError(syncErr, 'Failed to sync confirmed student email.');
        }

        // Re-read the authoritative row (also handles a concurrent verification).
        profile = await this.fetchProfileByAuthUserId(signInRes.data.user.id);
      }

      const envEmail = process.env.FACULTY_ADMIN_EMAIL?.trim().toLowerCase();
      const envPass = process.env.FACULTY_ADMIN_PASSWORD?.trim();
      if (
        allowBootstrap &&
        !profile &&
        envEmail &&
        envPass &&
        envPass.length >= 8 &&
        email === envEmail &&
        timingSafeTextEqual(password, envPass)
      ) {
        const existingByEmail = await this.fetchProfileByEmail(email);
        if (existingByEmail) {
          if (existingByEmail.role === 'student') {
            throw new LmsHttpError(
              403,
              'SECURITY_ERROR: Existing student account cannot be escalated to faculty.'
            );
          }
          throw new LmsHttpError(403, 'Account profile identity mismatch.');
        }

        if (!(await this.hasFacultyAccount())) {
          const { data: inserted, error: insErr } = await sb
            .from('student_profiles')
            .insert({
              auth_user_id: signInRes.data.user.id,
              role: 'faculty',
              university_roll_number: null,
              full_name: 'Mr. Hemant Kr. Kushwaha',
              email,
              mobile_number: 'Faculty Office',
              account_status: 'active',
              email_verified: true,
              mobile_verified: false,
            })
            .select('*')
            .single();
          if (insErr) mapSupabaseDbError(insErr, 'Failed creating faculty profile.');
          profile = await this.getProfileByAccountId(inserted.id);
        }
      }

      if (!profile) {
        throw new LmsHttpError(403, 'Account profile is not initialized in the LMS database.');
      }
      if (!profile.emailVerified || profile.accountStatus === 'pending_verification') {
        throw new LmsHttpError(403, 'Please verify your email address before signing in.');
      }
      if (profile.accountStatus !== 'active') {
        throw new LmsHttpError(
          403,
          'Your account has been deactivated by faculty. Please contact your instructor.'
        );
      }
      return {
        token: signInRes.data.session.access_token,
        refreshToken: signInRes.data.session.refresh_token,
        user: profile,
      };
    }

    // Check first-time faculty admin env bootstrap ONLY if allowed and NO faculty/student profile exists
    const envEmail = process.env.FACULTY_ADMIN_EMAIL?.trim().toLowerCase();
    const envPass = process.env.FACULTY_ADMIN_PASSWORD?.trim();
    if (
      allowBootstrap &&
      envEmail &&
      envPass &&
      envPass.length >= 8 &&
      email === envEmail &&
      timingSafeTextEqual(password, envPass)
    ) {
      const existingProfile = await this.fetchProfileByEmail(email);
      if (existingProfile) {
        if (existingProfile.role === 'student') {
          throw new LmsHttpError(
            403,
            'SECURITY_ERROR: Existing student account cannot be escalated to faculty.'
          );
        }
        if (!existingProfile.emailVerified || existingProfile.accountStatus === 'pending_verification') {
          throw new LmsHttpError(403, 'Please verify your email address before signing in.');
        }
        if (existingProfile.accountStatus !== 'active') {
          throw new LmsHttpError(
            403,
            'Your account has been deactivated by faculty. Please contact your instructor.'
          );
        }
        throw new LmsHttpError(401, 'Invalid email or password.');
      }

      if (await this.hasFacultyAccount()) {
        throw new LmsHttpError(401, 'Invalid email or password.');
      }

      const { data: created, error: createErr } = await sb.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { role: 'faculty', full_name: 'Mr. Hemant Kr. Kushwaha' },
      });
      if (createErr || !created.user) {
        throw new LmsHttpError(401, 'Invalid email or password.');
      }
      const { data: inserted, error: insErr } = await sb
        .from('student_profiles')
        .insert({
          auth_user_id: created.user.id,
          role: 'faculty',
          university_roll_number: null,
          full_name: 'Mr. Hemant Kr. Kushwaha',
          email,
          mobile_number: 'Faculty Office',
          account_status: 'active',
          email_verified: true,
          mobile_verified: false,
        })
        .select('*')
        .single();
      if (insErr) mapSupabaseDbError(insErr, 'Failed bootstrapping faculty profile.');
      const retry = await authClient.auth.signInWithPassword({ email, password });
      if (retry.error || !retry.data.session?.access_token) {
        throw new LmsDbUnavailableError('Faculty Auth session failed after bootstrap.');
      }
      const prof = await this.getProfileByAccountId(inserted.id);
      return {
        token: retry.data.session.access_token,
        refreshToken: retry.data.session.refresh_token,
        user: prof!,
      };
    }

    if (signInRes.error && isDatabaseConnectivityFailure(signInRes.error)) {
      throw new LmsDbUnavailableError('Supabase Auth service is unavailable.');
    }
    throw new LmsHttpError(401, 'Invalid email or password.');
  }

  public async refreshAuthSession(
    refreshToken: string
  ): Promise<{ token: string; refreshToken?: string; user: StoredProfileRecord } | null> {
    if (!refreshToken) return null;
    try {
      const authClient = this.requireFreshAuthClient();
      const { data, error } = await authClient.auth.refreshSession({
        refresh_token: refreshToken,
      });
      if (error) {
        if (isDatabaseConnectivityFailure(error)) {
          throw new LmsDbUnavailableError('Authentication service unavailable.');
        }
        return null;
      }
      const accessToken = data.session?.access_token;
      const userId = data.user?.id || data.session?.user?.id;
      if (!accessToken || !userId) return null;
      const profile = await this.fetchProfileByAuthUserId(userId);
      if (!profile || profile.accountStatus !== 'active' || !profile.emailVerified) {
        return null;
      }
      return {
        token: accessToken,
        refreshToken: data.session?.refresh_token ?? refreshToken,
        user: profile,
      };
    } catch (err) {
      if (err instanceof LmsDbUnavailableError) throw err;
      if (isDatabaseConnectivityFailure(err)) {
        throw new LmsDbUnavailableError('Authentication service unavailable.');
      }
      return null;
    }
  }

  public async authenticateBearerToken(token: string): Promise<StoredProfileRecord | null> {
    if (!token) return null;
    if (this.revokedTokenHashes.has(sha256Hex(token))) return null;

    const sb = this.requireClient();
    let userData: { user: { id: string } | null } | null = null;
    try {
      const res = await sb.auth.getUser(token);
      if (res.error) {
        if (isDatabaseConnectivityFailure(res.error)) {
          throw new LmsDbUnavailableError('Authentication service unavailable.');
        }
        return null;
      }
      userData = res.data;
    } catch (err) {
      if (err instanceof LmsDbUnavailableError) throw err;
      if (isDatabaseConnectivityFailure(err)) {
        throw new LmsDbUnavailableError('Authentication service unavailable.');
      }
      return null;
    }

    if (!userData?.user?.id) return null;

    const profile = await this.fetchProfileByAuthUserId(userData.user.id);
    if (!profile || profile.accountStatus !== 'active' || !profile.emailVerified) {
      return null;
    }
    return profile;
  }

  public async revokeBearerToken(token: string): Promise<void> {
    if (!token) return;
    if (this.revokedTokenHashes.size >= 5000) {
      this.revokedTokenHashes.clear();
    }
    this.revokedTokenHashes.add(sha256Hex(token));
    const sb = this.injectedClient ?? getLmsServerSupabaseClient();
    if (sb?.auth?.admin && typeof (sb.auth.admin as any).signOut === 'function') {
      let signOutRes: { error?: any } | undefined;
      try {
        signOutRes = await (sb.auth.admin as any).signOut(token, 'local');
      } catch (err: any) {
        if (isDatabaseConnectivityFailure(err)) {
          throw new LmsDbUnavailableError('Authentication service unavailable during logout.');
        }
        throw new LmsHttpError(
          502,
          'Unable to complete server-side session revocation.',
          'LOGOUT_REVOCATION_FAILED'
        );
      }

      if (signOutRes?.error) {
        const errMsg = String(signOutRes.error?.message || '').toLowerCase();
        const errCode = String(signOutRes.error?.code || '').toLowerCase();
        const alreadyInvalid =
          signOutRes.error?.status === 401 ||
          signOutRes.error?.status === 404 ||
          errCode === 'session_not_found' ||
          errMsg.includes('session_not_found') ||
          errMsg.includes('session from session_id claim in jwt does not exist') ||
          errMsg.includes('invalid jwt');
        if (!alreadyInvalid) {
          if (isDatabaseConnectivityFailure(signOutRes.error)) {
            throw new LmsDbUnavailableError('Authentication service unavailable during logout.');
          }
          throw new LmsHttpError(
            502,
            'Unable to complete server-side session revocation.',
            'LOGOUT_REVOCATION_FAILED'
          );
        }
      }
    }
  }

  public async updateProfileSafeFields(
    accountId: string,
    patch: { fullName?: string; mobileNumber?: string }
  ): Promise<StoredProfileRecord> {
    const sb = this.requireClient();
    const updateBody: Record<string, string> = {};
    if (patch.fullName !== undefined) updateBody.full_name = patch.fullName;
    if (patch.mobileNumber !== undefined) updateBody.mobile_number = patch.mobileNumber;

    if (Object.keys(updateBody).length > 0) {
      const { error } = await sb
        .from('student_profiles')
        .update(updateBody)
        .eq('id', accountId)
        .eq('account_status', 'active')
        .eq('email_verified', true);
      if (error) mapSupabaseDbError(error, 'Failed updating profile.');
    }

    const updated = await this.getProfileByAccountId(accountId);
    if (!updated || updated.accountStatus !== 'active' || !updated.emailVerified) {
      throw new LmsHttpError(403, 'Active verified account not found.');
    }
    return updated;
  }

  public async listStudentProfiles(): Promise<StoredProfileRecord[]> {
    const sb = this.requireClient();
    const { data, error } = await sb
      .from('student_profiles')
      .select('*, course_enrollments(course_code, section, enrollment_status, enrolled_at)')
      .eq('role', 'student')
      .order('registered_at', { ascending: false })
      .limit(2000);
    if (error) mapSupabaseDbError(error, 'Failed to list student profiles.');
    return (data || []).map(mapProfileRow);
  }

  public async setStudentStatus(
    accountId: string,
    status: 'active' | 'inactive'
  ): Promise<StoredProfileRecord> {
    const sb = this.requireClient();
    const { data, error } = await sb
      .from('student_profiles')
      .update({ account_status: status })
      .eq('id', accountId)
      .eq('role', 'student')
      .select('*, course_enrollments(course_code, section, enrollment_status, enrolled_at)')
      .maybeSingle();
    if (error) mapSupabaseDbError(error, 'Failed to update student account status.');
    if (!data) throw new LmsHttpError(404, 'Student account not found.');
    return mapProfileRow(data);
  }

  public async listRoster(): Promise<ApprovedRosterEntry[]> {
    const sb = this.requireClient();
    await this.ensureCatalogSeeded();
    const { data, error } = await sb
      .from('approved_student_roster')
      .select('*')
      .order('university_roll_number', { ascending: true })
      .limit(5000);
    if (error) mapSupabaseDbError(error, 'Failed to load approved student roster.');
    return (data || []).map(mapRosterRow);
  }

  public async findActiveRosterMatches(
    rollNumber: string,
    fullName: string
  ): Promise<ApprovedRosterEntry[]> {
    const sb = this.requireClient();
    const roll = normalizeRoll(rollNumber);
    const { data, error } = await sb
      .from('approved_student_roster')
      .select('*')
      .eq('university_roll_number', roll)
      .eq('is_active', true);
    if (error) mapSupabaseDbError(error, 'Failed checking approved roster.');
    const targetName = normalizeName(fullName);
    return (data || [])
      .map(mapRosterRow)
      .filter((r) => normalizeName(r.fullName) === targetName);
  }

  public async upsertRosterEntry(input: {
    universityRollNumber: string;
    fullName: string;
    courseCode: CourseCode;
    section: string;
    expectedEmail?: string;
  }): Promise<ApprovedRosterEntry> {
    const sb = this.requireClient();
    await this.ensureCatalogSeeded();

    const roll = normalizeRoll(input.universityRollNumber);
    const { data, error } = await sb
      .from('approved_student_roster')
      .upsert(
        {
          university_roll_number: roll,
          full_name: input.fullName,
          course_code: input.courseCode,
          section: input.section,
          expected_email: input.expectedEmail ?? null,
          is_active: true,
        },
        { onConflict: 'university_roll_number,course_code' }
      )
      .select('*')
      .single();
    if (error) mapSupabaseDbError(error, 'Failed saving roster entry.');

    // Sync enrollment ONLY if this student already registered a student profile
    const { data: stuData, error: stuErr } = await sb
      .from('student_profiles')
      .select('id')
      .eq('university_roll_number', roll)
      .eq('role', 'student')
      .maybeSingle();
    if (stuErr) mapSupabaseDbError(stuErr, 'Failed checking student account for roster sync.');

    if (stuData?.id) {
      const { error: enrErr } = await sb
        .from('course_enrollments')
        .upsert(
          {
            student_id: stuData.id,
            course_code: input.courseCode,
            section: input.section,
            enrollment_status: 'active',
          },
          { onConflict: 'student_id,course_code', ignoreDuplicates: true }
        );
      if (enrErr) mapSupabaseDbError(enrErr, 'Failed syncing course enrollment.');
    }

    return mapRosterRow(data);
  }

  public async deleteRosterEntry(rosterId: string): Promise<boolean> {
    const sb = this.requireClient();
    const { data, error } = await sb
      .from('approved_student_roster')
      .delete()
      .eq('id', rosterId)
      .select('id');
    if (error) mapSupabaseDbError(error, 'Failed removing roster entry.');
    return (data?.length ?? 0) > 0;
  }

  public async listLectureScheduleOverrides(): Promise<Map<string, LectureScheduleOverride>> {
    const sb = this.requireClient();
    const { data, error } = await sb
      .from('lectures')
      .select('course_code, lecture_number, planned_date, rescheduled_date, actual_date, is_conducted, release_override, updated_at')
      .eq('course_code', 'CSE407')
      .order('lecture_number', { ascending: true });
    if (error) mapSupabaseDbError(error, 'Failed loading theory lecture calendar.');

    const map = new Map<string, LectureScheduleOverride>();
    for (const row of data || []) {
      const lecNum = Number(row.lecture_number);
      const staticDate = LECTURE_DATE_BY_NUMBER.get(lecNum);
      const plannedISO = String(row.planned_date || staticDate?.plannedDateISO || '');
      map.set(`CSE407::${lecNum}`, {
        courseCode: 'CSE407',
        lectureNumber: lecNum,
        plannedDate: staticDate?.plannedDate ?? isoToDDMMYYYY(plannedISO),
        plannedDateISO: plannedISO,
        rescheduledDateISO: row.rescheduled_date ?? null,
        actualDateISO: row.actual_date ?? null,
        isConducted: Boolean(row.is_conducted),
        releaseOverride: row.release_override as ReleaseOverride,
        updatedAt: String(row.updated_at || new Date().toISOString()),
      });
    }
    return map;
  }

  public async listLabScheduleOverrides(): Promise<Map<string, LectureScheduleOverride>> {
    const sb = this.requireClient();
    const { data, error } = await sb
      .from('lab_sessions')
      .select('course_code, lab_number, planned_date, rescheduled_date, actual_date, is_conducted, release_override')
      .eq('course_code', 'CSE407P')
      .order('lab_number', { ascending: true });
    if (error) mapSupabaseDbError(error, 'Failed loading lab calendar.');

    const map = new Map<string, LectureScheduleOverride>();
    for (const row of data || []) {
      const labNum = Number(row.lab_number);
      const staticDate = LAB_DATE_BY_NUMBER.get(labNum);
      const plannedISO = String(row.planned_date || staticDate?.plannedDateISO || '');
      map.set(`CSE407P::${labNum}`, {
        courseCode: 'CSE407P',
        lectureNumber: labNum,
        plannedDate: staticDate?.plannedDate ?? isoToDDMMYYYY(plannedISO),
        plannedDateISO: plannedISO,
        rescheduledDateISO: row.rescheduled_date ?? null,
        actualDateISO: row.actual_date ?? null,
        isConducted: Boolean(row.is_conducted),
        releaseOverride: row.release_override as ReleaseOverride,
        updatedAt: new Date().toISOString(),
      });
    }
    return map;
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
    const sb = this.requireClient();
    await this.ensureCatalogSeeded();

    // Note: NEVER send planned_date in UPDATE payload — planned_date is immutable!
    const updateCols: Record<string, unknown> = {};
    if (patch.rescheduledDateISO !== undefined) updateCols.rescheduled_date = patch.rescheduledDateISO;
    if (patch.actualDateISO !== undefined) updateCols.actual_date = patch.actualDateISO;
    if (patch.isConducted !== undefined) updateCols.is_conducted = patch.isConducted;
    if (patch.releaseOverride !== undefined) updateCols.release_override = patch.releaseOverride;

    if (courseCode === 'CSE407') {
      if (Object.keys(updateCols).length > 0) {
        updateCols.updated_at = new Date().toISOString();
        const { error } = await sb
          .from('lectures')
          .update(updateCols)
          .eq('course_code', 'CSE407')
          .eq('lecture_number', lectureOrLabNumber);
        if (error) mapSupabaseDbError(error, 'Failed updating lecture schedule.');
      }
      const { data, error } = await sb
        .from('lectures')
        .select('course_code, lecture_number, planned_date, rescheduled_date, actual_date, is_conducted, release_override, updated_at')
        .eq('course_code', 'CSE407')
        .eq('lecture_number', lectureOrLabNumber)
        .maybeSingle();
      if (error) mapSupabaseDbError(error, 'Failed loading updated lecture schedule.');
      if (!data) throw new LmsHttpError(404, 'Lecture not found.');

      const staticDate = LECTURE_DATE_BY_NUMBER.get(lectureOrLabNumber);
      const plannedISO = String(data.planned_date || staticDate?.plannedDateISO || '');
      return {
        courseCode: 'CSE407',
        lectureNumber: lectureOrLabNumber,
        plannedDate: staticDate?.plannedDate ?? isoToDDMMYYYY(plannedISO),
        plannedDateISO: plannedISO,
        rescheduledDateISO: data.rescheduled_date ?? null,
        actualDateISO: data.actual_date ?? null,
        isConducted: Boolean(data.is_conducted),
        releaseOverride: data.release_override as ReleaseOverride,
        updatedAt: String(data.updated_at || new Date().toISOString()),
      };
    } else {
      if (Object.keys(updateCols).length > 0) {
        const { error } = await sb
          .from('lab_sessions')
          .update(updateCols)
          .eq('course_code', 'CSE407P')
          .eq('lab_number', lectureOrLabNumber);
        if (error) mapSupabaseDbError(error, 'Failed updating lab schedule.');
      }
      const { data, error } = await sb
        .from('lab_sessions')
        .select('course_code, lab_number, planned_date, rescheduled_date, actual_date, is_conducted, release_override')
        .eq('course_code', 'CSE407P')
        .eq('lab_number', lectureOrLabNumber)
        .maybeSingle();
      if (error) mapSupabaseDbError(error, 'Failed loading updated lab schedule.');
      if (!data) throw new LmsHttpError(404, 'Lab session not found.');

      const staticDate = LAB_DATE_BY_NUMBER.get(lectureOrLabNumber);
      const plannedISO = String(data.planned_date || staticDate?.plannedDateISO || '');
      return {
        courseCode: 'CSE407P',
        lectureNumber: lectureOrLabNumber,
        plannedDate: staticDate?.plannedDate ?? isoToDDMMYYYY(plannedISO),
        plannedDateISO: plannedISO,
        rescheduledDateISO: data.rescheduled_date ?? null,
        actualDateISO: data.actual_date ?? null,
        isConducted: Boolean(data.is_conducted),
        releaseOverride: data.release_override as ReleaseOverride,
        updatedAt: new Date().toISOString(),
      };
    }
  }

  public async listAnnouncements(courseCode?: CourseCode): Promise<FacultyAnnouncement[]> {
    const sb = this.requireClient();

    let query = sb
      .from('faculty_announcements')
      .select('id, course_code, title, body, created_at, student_profiles(full_name)')
      .order('created_at', { ascending: false })
      .limit(200);
    if (courseCode) {
      query = query.eq('course_code', courseCode);
    }

    const { data, error } = await query;
    if (error) mapSupabaseDbError(error, 'Failed loading announcements.');

    return (data || []).map((row: any) => ({
      id: String(row.id),
      courseCode: row.course_code as CourseCode,
      title: String(row.title),
      body: String(row.body),
      createdByName: row.student_profiles?.full_name || 'Mr. Hemant Kr. Kushwaha',
      createdAt: String(row.created_at),
    }));
  }

  public async createAnnouncement(input: {
    courseCode: CourseCode;
    title: string;
    body: string;
    createdByAccountId: string;
    createdByName: string;
  }): Promise<FacultyAnnouncement> {
    const sb = this.requireClient();
    await this.ensureCatalogSeeded();

    const { data, error } = await sb
      .from('faculty_announcements')
      .insert({
        course_code: input.courseCode,
        title: input.title,
        body: input.body,
        created_by: input.createdByAccountId,
      })
      .select('*')
      .single();
    if (error) mapSupabaseDbError(error, 'Failed saving announcement.');

    return {
      id: String(data.id),
      courseCode: data.course_code as CourseCode,
      title: String(data.title),
      body: String(data.body),
      createdByName: input.createdByName,
      createdAt: String(data.created_at),
    };
  }

  private mapResourceRow(row: any, lectureNumbers: number[]): InternalResourceRecord {
    const staticMeta = RESOURCE_STATIC_BY_ID.get(row.id);
    const viewInfo = buildProtectedViewUrl(row.original_file_ref ?? row.protected_view_ref ?? null);
    const viewerKind: ProtectedResourceMapping['viewerKind'] = row.storage_object_path
      ? 'supabase_signed_pdf'
      : viewInfo.viewerKind;

    return {
      resourceId: String(row.id),
      courseCode: row.course_code as CourseCode,
      unitNumber: Number(row.unit_number ?? 0),
      lectureNumbers,
      resourceTitle: String(row.resource_title),
      shortCode: staticMeta?.shortCode,
      resourceType: row.resource_type,
      resourceScope: row.resource_scope,
      formatLabel: staticMeta?.formatLabel ?? String(row.resource_type),
      pagesOrSlides: staticMeta?.pagesOrSlides,
      availabilityDateISO: String(row.availability_date ?? '2027-01-13'),
      verificationStatus: row.verification_status,
      isPublished: Boolean(row.is_published),
      viewerKind,
      hasSeparateFile:
        lectureNumbers.length === 1 && Boolean(row.protected_view_ref || row.storage_object_path),
      notes: staticMeta?.notes,
      originalFileRef: row.original_file_ref ?? null,
      storageObjectPath: row.storage_object_path ?? null,
      protectedViewRef: row.protected_view_ref ?? viewInfo.protectedViewUrl ?? null,
    };
  }

  public async listResources(): Promise<InternalResourceRecord[]> {
    const sb = this.requireClient();

    const [resQ, mapQ] = await Promise.all([
      sb.from('learning_resources').select('*').order('id', { ascending: true }),
      sb.from('lecture_resource_mappings').select('resource_id, lecture_number').order('lecture_number', { ascending: true }),
    ]);
    if (resQ.error) mapSupabaseDbError(resQ.error, 'Failed loading learning resources.');
    if (mapQ.error) mapSupabaseDbError(mapQ.error, 'Failed loading resource mappings.');

    const mapByRes = new Map<string, number[]>();
    for (const m of mapQ.data || []) {
      const arr = mapByRes.get(m.resource_id) ?? [];
      arr.push(Number(m.lecture_number));
      mapByRes.set(m.resource_id, arr);
    }

    return (resQ.data || []).map((row) =>
      this.mapResourceRow(row, mapByRes.get(row.id) ?? [])
    );
  }

  public async getResourceById(resourceId: string): Promise<InternalResourceRecord | null> {
    const sb = this.requireClient();

    const [resQ, mapQ] = await Promise.all([
      sb.from('learning_resources').select('*').eq('id', resourceId).maybeSingle(),
      sb
        .from('lecture_resource_mappings')
        .select('lecture_number')
        .eq('resource_id', resourceId)
        .order('lecture_number', { ascending: true }),
    ]);
    if (resQ.error) mapSupabaseDbError(resQ.error, 'Failed loading resource.');
    if (mapQ.error) mapSupabaseDbError(mapQ.error, 'Failed loading resource mapping.');
    if (!resQ.data) return null;

    return this.mapResourceRow(
      resQ.data,
      (mapQ.data || []).map((m) => Number(m.lecture_number))
    );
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
    const sb = this.requireClient();
    await this.ensureCatalogSeeded();

    const existing = await this.getResourceById(resourceId);
    if (!existing) throw new LmsHttpError(404, 'Resource not found.');

    const updateCols: Record<string, unknown> = {};
    if (patch.isPublished !== undefined) updateCols.is_published = patch.isPublished;
    if (patch.verificationStatus !== undefined) updateCols.verification_status = patch.verificationStatus;
    if (patch.resourceScope !== undefined) updateCols.resource_scope = patch.resourceScope;
    if (patch.originalFileRef !== undefined) updateCols.original_file_ref = patch.originalFileRef;
    if (patch.protectedViewRef !== undefined) updateCols.protected_view_ref = patch.protectedViewRef;
    if (patch.storageObjectPath !== undefined) updateCols.storage_object_path = patch.storageObjectPath;

    if (Object.keys(updateCols).length > 0) {
      const { error } = await sb
        .from('learning_resources')
        .update(updateCols)
        .eq('id', resourceId);
      if (error) mapSupabaseDbError(error, 'Failed updating learning resource.');
    }

    if (patch.lectureNumbers !== undefined && existing.courseCode === 'CSE407') {
      const { error: delErr } = await sb
        .from('lecture_resource_mappings')
        .delete()
        .eq('resource_id', resourceId);
      if (delErr) mapSupabaseDbError(delErr, 'Failed replacing lecture resource mappings.');

      const newMappings = patch.lectureNumbers
        .map((lecNo) => {
          const lec = THEORY_LECTURES.find((l) => l.lectureNumber === lecNo);
          if (!lec) return null;
          return {
            resource_id: resourceId,
            course_code: 'CSE407',
            unit_number: lec.unitNumber,
            lecture_number: lec.lectureNumber,
            lecture_title: lec.topic,
            availability_date: lec.plannedDateISO,
          };
        })
        .filter(Boolean);

      if (newMappings.length > 0) {
        const { error: insErr } = await sb
          .from('lecture_resource_mappings')
          .insert(newMappings);
        if (insErr) mapSupabaseDbError(insErr, 'Failed inserting updated lecture mappings.');
      }
    }

    const updated = await this.getResourceById(resourceId);
    return updated!;
  }

  private mapQuestionRow(q: any): AssessmentQuestion {
    return {
      id: String(q.id),
      questionOrder: Number(q.question_order),
      questionType: q.question_type,
      prompt: String(q.prompt),
      options: Array.isArray(q.options) ? q.options.map(String) : [],
      correctOptionIndex: Number(q.correct_option_index),
      marks: Number(q.marks),
      explanation: String(q.explanation),
      coMapped: String(q.co_mapped),
      sourceOrigin: q.source_origin,
      isApproved: Boolean(q.is_approved),
    };
  }

  public async listAssessments(): Promise<AssessmentDefinition[]> {
    const sb = this.requireClient();

    const [ltRes, utRes, laRes, qRes] = await Promise.all([
      sb.from('lecture_tests').select('*').order('lecture_number', { ascending: true }),
      sb.from('unit_tests').select('*').order('unit_number', { ascending: true }),
      sb.from('lab_assessments').select('*').order('id', { ascending: true }),
      sb.from('test_questions').select('*').order('question_order', { ascending: true }).limit(5000),
    ]);

    if (ltRes.error) mapSupabaseDbError(ltRes.error, 'Failed loading lecture tests.');
    if (utRes.error) mapSupabaseDbError(utRes.error, 'Failed loading unit tests.');
    if (laRes.error) mapSupabaseDbError(laRes.error, 'Failed loading lab assessments.');
    if (qRes.error) mapSupabaseDbError(qRes.error, 'Failed loading test questions.');

    const qMap = new Map<string, AssessmentQuestion[]>();
    for (const row of qRes.data || []) {
      const key = `${row.test_kind}::${row.test_id}`;
      const list = qMap.get(key) ?? [];
      list.push(this.mapQuestionRow(row));
      qMap.set(key, list);
    }

    const result: AssessmentDefinition[] = [];

    for (const lt of ltRes.data || []) {
      const topic = LECTURE_TOPIC_BY_NUMBER.get(Number(lt.lecture_number)) ?? lt.title;
      result.push({
        id: String(lt.id),
        kind: 'lecture',
        courseCode: lt.course_code as CourseCode,
        unitNumber: Number(lt.unit_number),
        lectureNumber: Number(lt.lecture_number),
        title: String(lt.title),
        subtitle: topic,
        topicsCovered: [topic],
        instructions: String(lt.instructions),
        settings: {
          maxMarks: Number(lt.max_marks),
          durationMinutes: Number(lt.duration_minutes),
          passingPercentage: Number(lt.passing_percentage),
          maxAttempts: Number(lt.max_attempts),
          retakePolicy: lt.retake_policy,
          resultVisibility: lt.result_visibility,
        },
        approvalStatus: lt.approval_status,
        isPublished: Boolean(lt.is_published),
        questions: qMap.get(`lecture::${lt.id}`) ?? [],
        updatedAt: String(lt.updated_at),
      });
    }

    for (const ut of utRes.data || []) {
      const unitTitle = UNIT_TITLE_BY_NUMBER.get(Number(ut.unit_number)) ?? ut.title;
      result.push({
        id: String(ut.id),
        kind: 'unit',
        courseCode: ut.course_code as CourseCode,
        unitNumber: Number(ut.unit_number),
        title: String(ut.title),
        subtitle: unitTitle,
        topicsCovered: Array.isArray(ut.topics_covered) ? ut.topics_covered.map(String) : [],
        instructions: String(ut.instructions),
        settings: {
          maxMarks: Number(ut.max_marks),
          durationMinutes: Number(ut.duration_minutes),
          passingPercentage: Number(ut.passing_percentage),
          maxAttempts: Number(ut.max_attempts),
          retakePolicy: 'best_score',
          resultVisibility: ut.result_visibility,
          requireLectureTestsCompleted: Boolean(ut.require_lecture_tests_completed),
        },
        approvalStatus: ut.approval_status,
        isPublished: Boolean(ut.is_published),
        questions: qMap.get(`unit::${ut.id}`) ?? [],
        updatedAt: String(ut.updated_at),
      });
    }

    for (const la of laRes.data || []) {
      const labNum = la.lab_number !== null && la.lab_number !== undefined ? Number(la.lab_number) : undefined;
      const subtitle =
        labNum !== undefined
          ? LAB_TITLE_BY_NUMBER.get(labNum) ?? la.title
          : 'Comprehensive CSE407P Laboratory Capstone';
      result.push({
        id: String(la.id),
        kind: 'lab',
        courseCode: la.course_code as CourseCode,
        labNumber: labNum,
        title: String(la.title),
        subtitle,
        topicsCovered: [subtitle],
        instructions: String(la.instructions),
        settings: {
          maxMarks: Number(la.max_marks),
          durationMinutes: Number(la.duration_minutes),
          passingPercentage: Number(la.passing_percentage),
          maxAttempts: Number(la.max_attempts),
          retakePolicy: 'best_score',
          resultVisibility: 'immediate_with_explanations',
        },
        approvalStatus: la.approval_status,
        isPublished: Boolean(la.is_published),
        questions: qMap.get(`lab::${la.id}`) ?? [],
        updatedAt: String(la.updated_at),
      });
    }

    return result;
  }

  public async getAssessmentById(testId: string): Promise<AssessmentDefinition | null> {
    const all = await this.listAssessments();
    return all.find((a) => a.id === testId) ?? null;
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
    const sb = this.requireClient();
    await this.ensureCatalogSeeded();
    const existing = await this.getAssessmentById(testId);
    if (!existing) throw new LmsHttpError(404, 'Assessment not found.');

    const nextApproval = patch.approvalStatus ?? existing.approvalStatus;
    if (patch.isPublished === true && nextApproval !== 'faculty_approved') {
      throw new LmsHttpError(
        400,
        'Faculty must approve the assessment questions before publishing to students.'
      );
    }

    const table =
      existing.kind === 'lecture'
        ? 'lecture_tests'
        : existing.kind === 'unit'
        ? 'unit_tests'
        : 'lab_assessments';

    const updateCols: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (patch.approvalStatus !== undefined) updateCols.approval_status = patch.approvalStatus;
    if (patch.isPublished !== undefined) updateCols.is_published = patch.isPublished;
    if (patch.instructions !== undefined) updateCols.instructions = patch.instructions;
    if (patch.title !== undefined) updateCols.title = patch.title;

    if (patch.settings) {
      if (patch.settings.maxMarks !== undefined) updateCols.max_marks = patch.settings.maxMarks;
      if (patch.settings.durationMinutes !== undefined) {
        updateCols.duration_minutes = patch.settings.durationMinutes;
      }
      if (patch.settings.passingPercentage !== undefined) {
        updateCols.passing_percentage = patch.settings.passingPercentage;
      }
      if (patch.settings.maxAttempts !== undefined) {
        updateCols.max_attempts = patch.settings.maxAttempts;
      }
      if (existing.kind === 'lecture' && patch.settings.retakePolicy !== undefined) {
        updateCols.retake_policy = patch.settings.retakePolicy;
      }
      if (existing.kind !== 'lab' && patch.settings.resultVisibility !== undefined) {
        updateCols.result_visibility = patch.settings.resultVisibility;
      }
      if (
        existing.kind === 'unit' &&
        patch.settings.requireLectureTestsCompleted !== undefined
      ) {
        updateCols.require_lecture_tests_completed =
          patch.settings.requireLectureTestsCompleted;
      }
    }

    const { error: updErr } = await sb.from(table).update(updateCols).eq('id', testId);
    if (updErr) mapSupabaseDbError(updErr, 'Failed updating assessment.');

    if (patch.approvalStatus === 'faculty_approved') {
      const { error: qUpdErr } = await sb
        .from('test_questions')
        .update({ is_approved: true })
        .eq('test_kind', existing.kind)
        .eq('test_id', testId);
      if (qUpdErr) mapSupabaseDbError(qUpdErr, 'Failed approving assessment questions.');
    }

    return (await this.getAssessmentById(testId))!;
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
    const sb = this.requireClient();
    await this.ensureCatalogSeeded();
    const existing = await this.getAssessmentById(testId);
    if (!existing) throw new LmsHttpError(404, 'Assessment not found.');
    const q = existing.questions.find((item) => item.id === questionId);
    if (!q) throw new LmsHttpError(404, 'Question not found.');

    const updateCols: Record<string, unknown> = {};
    if (patch.prompt !== undefined) updateCols.prompt = patch.prompt;
    if (patch.options !== undefined && patch.options.length >= 2) updateCols.options = patch.options;
    if (patch.correctOptionIndex !== undefined) updateCols.correct_option_index = patch.correctOptionIndex;
    if (patch.explanation !== undefined) updateCols.explanation = patch.explanation;
    if (patch.marks !== undefined) updateCols.marks = patch.marks;
    if (patch.sourceOrigin !== undefined) updateCols.source_origin = patch.sourceOrigin;
    if (patch.isApproved !== undefined) updateCols.is_approved = patch.isApproved;

    if (Object.keys(updateCols).length > 0) {
      const { error } = await sb
        .from('test_questions')
        .update(updateCols)
        .eq('id', questionId)
        .eq('test_id', testId);
      if (error) mapSupabaseDbError(error, 'Failed updating question.');
    }

    const refreshed = await this.getAssessmentById(testId);
    const updatedQ = refreshed!.questions.find((item) => item.id === questionId)!;
    const totalMarks = refreshed!.questions.reduce((s, item) => s + item.marks, 0);
    const table =
      existing.kind === 'lecture'
        ? 'lecture_tests'
        : existing.kind === 'unit'
        ? 'unit_tests'
        : 'lab_assessments';
    const { error: mErr } = await sb
      .from(table)
      .update({ max_marks: totalMarks, updated_at: new Date().toISOString() })
      .eq('id', testId);
    if (mErr) mapSupabaseDbError(mErr, 'Failed updating assessment max_marks.');

    return updatedQ;
  }

  public async approveAndPublishBatch(filter: {
    kind?: 'lecture' | 'unit' | 'lab';
    unitNumber?: number;
    publish: boolean;
  }): Promise<{ updatedCount: number }> {
    const sb = this.requireClient();
    await this.ensureCatalogSeeded();
    const all = await this.listAssessments();
    const matching = all.filter((t) => {
      if (filter.kind && t.kind !== filter.kind) return false;
      if (filter.unitNumber !== undefined && t.unitNumber !== filter.unitNumber) return false;
      return true;
    });

    const now = new Date().toISOString();
    const lectureIds = matching.filter((m) => m.kind === 'lecture').map((m) => m.id);
    const unitIds = matching.filter((m) => m.kind === 'unit').map((m) => m.id);
    const labIds = matching.filter((m) => m.kind === 'lab').map((m) => m.id);

    const payload = {
      approval_status: 'faculty_approved',
      is_published: filter.publish,
      updated_at: now,
    };

    if (lectureIds.length > 0) {
      const { error } = await sb.from('lecture_tests').update(payload).in('id', lectureIds);
      if (error) mapSupabaseDbError(error, 'Failed batch updating lecture tests.');
    }
    if (unitIds.length > 0) {
      const { error } = await sb.from('unit_tests').update(payload).in('id', unitIds);
      if (error) mapSupabaseDbError(error, 'Failed batch updating unit tests.');
    }
    if (labIds.length > 0) {
      const { error } = await sb.from('lab_assessments').update(payload).in('id', labIds);
      if (error) mapSupabaseDbError(error, 'Failed batch updating lab assessments.');
    }

    const matchingIds = matching.map((m) => m.id);
    if (matchingIds.length > 0) {
      const { error } = await sb
        .from('test_questions')
        .update({ is_approved: true })
        .in('test_id', matchingIds);
      if (error) mapSupabaseDbError(error, 'Failed batch approving questions.');
    }

    return { updatedCount: matching.length };
  }

  public async submitAttemptAtomic(input: {
    authUserId: string;
    testId: string;
    answers: Record<string, number>;
    idempotencyKey: string;
    todayIST?: string;
  }): Promise<AssessmentAttemptRecord> {
    const sb = this.requireClient();

    const { data, error } = await sb.rpc('lms_submit_attempt_atomic', {
      p_auth_user_id: input.authUserId,
      p_test_id: input.testId,
      p_answers: input.answers,
      p_idempotency_key: input.idempotencyKey,
    });

    if (error) {
      mapRpcError(error);
    }
    if (!data || typeof data !== 'object') {
      throw new LmsDbUnavailableError('Unexpected empty response from atomic submission RPC.');
    }

    const r = data as Record<string, any>;
    return {
      id: String(r.id),
      studentAccountId: String(r.studentAccountId),
      courseCode: r.courseCode as CourseCode,
      testKind: r.testKind as 'lecture' | 'unit' | 'lab',
      testId: String(r.testId),
      testTitle: String(r.testTitle),
      unitNumber: r.unitNumber !== null && r.unitNumber !== undefined ? Number(r.unitNumber) : undefined,
      lectureNumber: r.lectureNumber !== null && r.lectureNumber !== undefined ? Number(r.lectureNumber) : undefined,
      labNumber: r.labNumber !== null && r.labNumber !== undefined ? Number(r.labNumber) : undefined,
      attemptNumber: Number(r.attemptNumber),
      score: Number(r.score),
      maxMarks: Number(r.maxMarks),
      percentage: Number(r.percentage),
      passed: Boolean(r.passed),
      weakTopics: Array.isArray(r.weakTopics) ? r.weakTopics.map(String) : [],
      feedback: Array.isArray(r.feedback) ? (r.feedback as StudentAttemptQuestionFeedback[]) : [],
      submittedAt: String(r.submittedAt),
      idempotencyKey: r.idempotencyKey ? String(r.idempotencyKey) : undefined,
      idempotentReplay: Boolean(r.idempotentReplay),
    };
  }

  private async queryAllAttemptRows(filter?: {
    studentId?: string;
    testId?: string;
    attemptId?: string;
  }): Promise<AssessmentAttemptRecord[]> {
    const sb = this.requireClient();

    let taQ = sb
      .from('test_attempts')
      .select('*, lecture_tests(title, unit_number, lecture_number), student_profiles(full_name, university_roll_number)');
    let utQ = sb
      .from('unit_test_attempts')
      .select('*, unit_tests(title, unit_number), student_profiles(full_name, university_roll_number)');
    let laQ = sb
      .from('lab_assessment_attempts')
      .select('*, lab_assessments(title, lab_number), student_profiles(full_name, university_roll_number)');

    if (filter?.studentId) {
      taQ = taQ.eq('student_id', filter.studentId);
      utQ = utQ.eq('student_id', filter.studentId);
      laQ = laQ.eq('student_id', filter.studentId);
    }
    if (filter?.testId) {
      taQ = taQ.eq('test_id', filter.testId);
      utQ = utQ.eq('unit_test_id', filter.testId);
      laQ = laQ.eq('lab_assessment_id', filter.testId);
    }
    if (filter?.attemptId) {
      taQ = taQ.eq('id', filter.attemptId);
      utQ = utQ.eq('id', filter.attemptId);
      laQ = laQ.eq('id', filter.attemptId);
    }

    const [taRes, utRes, laRes] = await Promise.all([
      taQ.order('submitted_at', { ascending: true }),
      utQ.order('submitted_at', { ascending: true }),
      laQ.order('submitted_at', { ascending: true }),
    ]);

    if (taRes.error) mapSupabaseDbError(taRes.error, 'Failed loading lecture test attempts.');
    if (utRes.error) mapSupabaseDbError(utRes.error, 'Failed loading unit test attempts.');
    if (laRes.error) mapSupabaseDbError(laRes.error, 'Failed loading lab assessment attempts.');

    const combined: AssessmentAttemptRecord[] = [];

    for (const row of taRes.data || []) {
      const lecNum = row.lecture_tests?.lecture_number !== undefined ? Number(row.lecture_tests.lecture_number) : undefined;
      const subtitle = lecNum !== undefined ? LECTURE_TOPIC_BY_NUMBER.get(lecNum) : undefined;
      const title = row.lecture_tests?.title || row.test_id;
      combined.push({
        id: String(row.id),
        studentAccountId: String(row.student_id),
        studentName: row.student_profiles?.full_name,
        studentRollNumber: row.student_profiles?.university_roll_number ?? '—',
        courseCode: row.course_code as CourseCode,
        testKind: 'lecture',
        testId: String(row.test_id),
        testTitle: subtitle ? `${title}: ${subtitle}` : title,
        unitNumber: row.lecture_tests?.unit_number !== undefined ? Number(row.lecture_tests.unit_number) : undefined,
        lectureNumber: lecNum,
        attemptNumber: Number(row.attempt_number),
        score: Number(row.score),
        maxMarks: Number(row.max_marks),
        percentage: Number(row.percentage),
        passed: Boolean(row.passed),
        weakTopics: Array.isArray(row.weak_topics) ? row.weak_topics.map(String) : [],
        feedback: Array.isArray(row.answers?.feedback) ? row.answers.feedback : [],
        submittedAt: String(row.submitted_at),
        idempotencyKey: row.idempotency_key ?? undefined,
      });
    }

    for (const row of utRes.data || []) {
      const uNum = row.unit_tests?.unit_number !== undefined ? Number(row.unit_tests.unit_number) : undefined;
      const subtitle = uNum !== undefined ? UNIT_TITLE_BY_NUMBER.get(uNum) : undefined;
      const title = row.unit_tests?.title || row.unit_test_id;
      combined.push({
        id: String(row.id),
        studentAccountId: String(row.student_id),
        studentName: row.student_profiles?.full_name,
        studentRollNumber: row.student_profiles?.university_roll_number ?? '—',
        courseCode: row.course_code as CourseCode,
        testKind: 'unit',
        testId: String(row.unit_test_id),
        testTitle: subtitle ? `${title}: ${subtitle}` : title,
        unitNumber: uNum,
        attemptNumber: Number(row.attempt_number),
        score: Number(row.score),
        maxMarks: Number(row.max_marks),
        percentage: Number(row.percentage),
        passed: Boolean(row.passed),
        weakTopics: Array.isArray(row.weak_topics) ? row.weak_topics.map(String) : [],
        feedback: Array.isArray(row.answers?.feedback) ? row.answers.feedback : [],
        submittedAt: String(row.submitted_at),
        idempotencyKey: row.idempotency_key ?? undefined,
      });
    }

    for (const row of laRes.data || []) {
      const labNum = row.lab_assessments?.lab_number !== null && row.lab_assessments?.lab_number !== undefined
        ? Number(row.lab_assessments.lab_number)
        : undefined;
      const subtitle = labNum !== undefined ? LAB_TITLE_BY_NUMBER.get(labNum) : undefined;
      const title = row.lab_assessments?.title || row.lab_assessment_id;
      combined.push({
        id: String(row.id),
        studentAccountId: String(row.student_id),
        studentName: row.student_profiles?.full_name,
        studentRollNumber: row.student_profiles?.university_roll_number ?? '—',
        courseCode: row.course_code as CourseCode,
        testKind: 'lab',
        testId: String(row.lab_assessment_id),
        testTitle: subtitle ? `${title}: ${subtitle}` : title,
        labNumber: labNum,
        attemptNumber: Number(row.attempt_number),
        score: Number(row.score),
        maxMarks: Number(row.max_marks),
        percentage: Number(row.percentage),
        passed: Boolean(row.passed),
        weakTopics: [],
        feedback: Array.isArray(row.answers?.feedback) ? row.answers.feedback : [],
        submittedAt: String(row.submitted_at),
        idempotencyKey: row.idempotency_key ?? undefined,
      });
    }

    return combined.sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));
  }

  public async listAttemptsForStudent(studentAccountId: string): Promise<AssessmentAttemptRecord[]> {
    return this.queryAllAttemptRows({ studentId: studentAccountId });
  }

  public async listAttemptsForStudentAndTest(
    studentAccountId: string,
    testId: string
  ): Promise<AssessmentAttemptRecord[]> {
    return this.queryAllAttemptRows({ studentId: studentAccountId, testId });
  }

  public async getAttemptById(attemptId: string): Promise<AssessmentAttemptRecord | null> {
    const rows = await this.queryAllAttemptRows({ attemptId });
    return rows[0] ?? null;
  }

  public async listAllAttemptsWithStudentSummary(): Promise<AssessmentAttemptRecord[]> {
    return this.queryAllAttemptRows();
  }

  public async getStudentProgress(studentAccountId: string): Promise<StudentProgressSyncPayload> {
    const sb = this.requireClient();
    const [progRes, noteRes] = await Promise.all([
      sb.from('student_lecture_progress').select('*').eq('student_id', studentAccountId),
      sb.from('student_revision_notes').select('*').eq('student_id', studentAccountId),
    ]);
    if (progRes.error) mapSupabaseDbError(progRes.error, 'Failed loading student progress.');
    if (noteRes.error) mapSupabaseDbError(noteRes.error, 'Failed loading student revision notes.');

    const payload: StudentProgressSyncPayload = {
      lastOpenedLecture: null,
      lastOpenedLab: null,
      lectureStatuses: {},
      lectureNotes: {},
      labStatuses: {},
      labNotes: {},
    };

    let latestLectureTs = '';
    let latestLabTs = '';

    for (const row of progRes.data || []) {
      const num = Number(row.lecture_number);
      const ts = String(row.updated_at || '');
      if (row.course_code === 'CSE407') {
        payload.lectureStatuses[num] = row.status as LectureStatus;
        if (ts >= latestLectureTs) {
          latestLectureTs = ts;
          payload.lastOpenedLecture = num;
        }
      } else if (row.course_code === 'CSE407P') {
        payload.labStatuses[num] = row.status as LectureStatus;
        if (ts >= latestLabTs) {
          latestLabTs = ts;
          payload.lastOpenedLab = num;
        }
      }
    }

    for (const row of noteRes.data || []) {
      const num = Number(row.lecture_number);
      const ts = String(row.updated_at || '');
      if (row.course_code === 'CSE407') {
        payload.lectureNotes[num] = {
          understood: String(row.understood ?? ''),
          questions: String(row.questions ?? ''),
          toRevise: String(row.to_revise ?? ''),
          examples: String(row.examples ?? ''),
          updatedAt: ts,
        };
        if (ts >= latestLectureTs) {
          latestLectureTs = ts;
          payload.lastOpenedLecture = num;
        }
      } else if (row.course_code === 'CSE407P') {
        payload.labNotes[num] = {
          observations: String(row.understood ?? ''),
          revisionNotes: String(row.to_revise ?? ''),
          updatedAt: ts,
        };
        if (ts >= latestLabTs) {
          latestLabTs = ts;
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
    const sb = this.requireClient();
    const now = new Date().toISOString();

    if (patch.status !== undefined || patch.markOpened) {
      const existingProg = await sb
        .from('student_lecture_progress')
        .select('status')
        .eq('student_id', studentAccountId)
        .eq('course_code', 'CSE407')
        .eq('lecture_number', lectureNumber)
        .maybeSingle();
      if (existingProg.error) mapSupabaseDbError(existingProg.error, 'Failed reading existing lecture progress.');

      const nextStatus: LectureStatus =
        patch.status ?? (existingProg.data?.status as LectureStatus | undefined) ?? 'not_started';

      const { error } = await sb.from('student_lecture_progress').upsert(
        {
          student_id: studentAccountId,
          course_code: 'CSE407',
          lecture_number: lectureNumber,
          status: nextStatus,
          updated_at: now,
        },
        { onConflict: 'student_id,course_code,lecture_number' }
      );
      if (error) mapSupabaseDbError(error, 'Failed saving lecture progress.');
    }

    if (patch.notes) {
      const existingNote = await sb
        .from('student_revision_notes')
        .select('*')
        .eq('student_id', studentAccountId)
        .eq('course_code', 'CSE407')
        .eq('lecture_number', lectureNumber)
        .maybeSingle();
      if (existingNote.error) mapSupabaseDbError(existingNote.error, 'Failed reading existing revision note.');

      const { error } = await sb.from('student_revision_notes').upsert(
        {
          student_id: studentAccountId,
          course_code: 'CSE407',
          lecture_number: lectureNumber,
          understood: patch.notes.understood ?? existingNote.data?.understood ?? '',
          questions: patch.notes.questions ?? existingNote.data?.questions ?? '',
          to_revise: patch.notes.toRevise ?? existingNote.data?.to_revise ?? '',
          examples: patch.notes.examples ?? existingNote.data?.examples ?? '',
          updated_at: now,
        },
        { onConflict: 'student_id,course_code,lecture_number' }
      );
      if (error) mapSupabaseDbError(error, 'Failed saving revision notes.');
    }

    return this.getStudentProgress(studentAccountId);
  }

  public async upsertLabProgress(
    studentAccountId: string,
    labNumber: number,
    patch: { status?: LectureStatus; observations?: string; revisionNotes?: string }
  ): Promise<StudentProgressSyncPayload> {
    const sb = this.requireClient();
    const now = new Date().toISOString();

    const existingProg = await sb
      .from('student_lecture_progress')
      .select('status')
      .eq('student_id', studentAccountId)
      .eq('course_code', 'CSE407P')
      .eq('lecture_number', labNumber)
      .maybeSingle();
    if (existingProg.error) mapSupabaseDbError(existingProg.error, 'Failed reading existing lab progress.');

    const nextStatus: LectureStatus =
      patch.status ?? (existingProg.data?.status as LectureStatus | undefined) ?? 'in_progress';

    const { error: progErr } = await sb.from('student_lecture_progress').upsert(
      {
        student_id: studentAccountId,
        course_code: 'CSE407P',
        lecture_number: labNumber,
        status: nextStatus,
        updated_at: now,
      },
      { onConflict: 'student_id,course_code,lecture_number' }
    );
    if (progErr) mapSupabaseDbError(progErr, 'Failed saving lab progress.');

    if (patch.observations !== undefined || patch.revisionNotes !== undefined) {
      const existingNote = await sb
        .from('student_revision_notes')
        .select('*')
        .eq('student_id', studentAccountId)
        .eq('course_code', 'CSE407P')
        .eq('lecture_number', labNumber)
        .maybeSingle();
      if (existingNote.error) mapSupabaseDbError(existingNote.error, 'Failed reading existing lab notes.');

      const { error: noteErr } = await sb.from('student_revision_notes').upsert(
        {
          student_id: studentAccountId,
          course_code: 'CSE407P',
          lecture_number: labNumber,
          understood: patch.observations ?? existingNote.data?.understood ?? '',
          questions: '',
          to_revise: patch.revisionNotes ?? existingNote.data?.to_revise ?? '',
          examples: '',
          updated_at: now,
        },
        { onConflict: 'student_id,course_code,lecture_number' }
      );
      if (noteErr) mapSupabaseDbError(noteErr, 'Failed saving lab notes.');
    }

    return this.getStudentProgress(studentAccountId);
  }
}
