/**
 * Typed Client API Helper for `/api/lms/*`
 *
 * Sends the authenticated Bearer token strictly from React memory (never localStorage).
 */

import type { CourseCode, LectureStatus } from '../types/generativeAiCourse';
import type {
  ApprovedRosterEntry,
  AssessmentAttemptRecord,
  AssessmentDefinition,
  AssessmentQuestion,
  FacultyAnnouncement,
  LectureCalendarEntry,
  LectureScheduleOverride,
  LmsUserProfile,
  ProtectedResourceAccessPayload,
  ProtectedResourceMapping,
  ReleaseOverride,
  StudentProgressSyncPayload,
  StudentSafeQuestion,
  TestSettings,
} from '../types/lms';

export interface LmsAuthStatusResponse {
  success: true;
  facultySetupRequired: boolean;
  supabaseConfigured: boolean;
  supabaseAuthConfigured?: boolean;
  databaseConfigured?: boolean;
  migrationsRequired?: boolean;
  smsOtpConfigured: boolean;
  rosterCount: number;
  timezone: string;
  todayIST?: string;
}

export interface LmsTheoryCalendarResponse {
  success: true;
  timezone: string;
  todayIST: string;
  lectures: LectureCalendarEntry[];
  whatsNext: {
    currentLecture: LectureCalendarEntry | null;
    nextLecture: LectureCalendarEntry | null;
    summaryLabel: string;
  };
}

export interface LmsLabSessionCalendarItem {
  labNumber: number;
  experimentTitle: string;
  relatedWeek: number;
  unitLabel: string;
  coMapped: string;
  bloomsLevel: string;
  bloomsLabel: string;
  plannedDate: string;
  plannedDateISO: string;
  rescheduledDateISO: string | null;
  actualDateISO: string | null;
  isConducted: boolean;
  releaseOverride: ReleaseOverride;
  effectiveReleaseDateISO: string;
  isUnlocked: boolean;
  availabilityState: 'past_available' | 'today_available' | 'upcoming_locked' | 'faculty_released' | 'faculty_locked';
}

export interface LmsLectureProtectedPayload {
  success: true;
  calendar: LectureCalendarEntry;
  locked: boolean;
  lockedMessage: string | null;
  separateLectureResources: ProtectedResourceMapping[];
  unitResources: ProtectedResourceMapping[];
  emptySeparateMessage: string | null;
  lectureTestSummary: {
    id: string;
    title: string;
    approvalStatus: AssessmentDefinition['approvalStatus'];
    isPublished: boolean;
    maxMarks: number;
    durationMinutes: number;
    passingPercentage: number;
    questionCount: number;
  } | null;
}

export interface LmsStudentTestPayload {
  id: string;
  kind: 'lecture' | 'unit' | 'lab';
  courseCode: CourseCode;
  unitNumber?: number;
  lectureNumber?: number;
  labNumber?: number;
  title: string;
  subtitle: string;
  topicsCovered: string[];
  instructions: string;
  settings: TestSettings;
  approvalStatus: AssessmentDefinition['approvalStatus'];
  attemptsUsed: number;
  remainingAttempts: number;
  questions: StudentSafeQuestion[];
}

export interface LmsMyAssessmentsDashboard {
  success: true;
  todayIST: string;
  timezone: string;
  lectureTests: {
    testId: string;
    lectureNumber: number;
    unitNumber: number;
    title: string;
    plannedDate: string;
    plannedDateISO: string;
    status: 'completed' | 'available' | 'awaiting_faculty_approval' | 'locked_upcoming';
    approvalStatus: AssessmentDefinition['approvalStatus'];
    isPublished: boolean;
    maxMarks: number;
    attemptsCount: number;
    bestPercentage: number | null;
    passed: boolean;
    latestAttemptId: string | null;
  }[];
  unitTests: {
    testId: string;
    unitNumber: number;
    title: string;
    status: 'completed' | 'available' | 'locked_prerequisites' | 'awaiting_faculty_approval';
    unlockReason: string | null;
    approvalStatus: AssessmentDefinition['approvalStatus'];
    isPublished: boolean;
    maxMarks: number;
    attemptsCount: number;
    bestPercentage: number | null;
    passed: boolean;
    latestAttemptId: string | null;
  }[];
  labAssessments: {
    testId: string;
    labNumber?: number;
    title: string;
    status: 'completed' | 'available' | 'awaiting_faculty_approval' | 'locked_upcoming';
    approvalStatus: AssessmentDefinition['approvalStatus'];
    isPublished: boolean;
    maxMarks: number;
    attemptsCount: number;
    bestPercentage: number | null;
    passed: boolean;
    latestAttemptId: string | null;
  }[];
  performance: {
    totalAttempts: number;
    averagePercentage: number | null;
    passedTestsCount: number;
    unitWisePerformance: {
      unitNumber: number;
      averagePercentage: number | null;
      completedLectureTests: number;
      totalLectureTests: number;
      unitTestBestPercentage: number | null;
    }[];
    weakAreas: string[];
    revisionTopics: string[];
  };
  upcomingAssessments: {
    testId: string;
    title: string;
    scheduledDate: string;
    kind: 'lecture' | 'unit';
  }[];
  attempts: AssessmentAttemptRecord[];
}

export class LmsApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

let unauthorizedHandler: (() => void) | null = null;

export function setLmsUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

function extractApiErrorMessage(data: any, status: number): string {
  const candidates = [data?.error, data?.message];
  for (const raw of candidates) {
    if (typeof raw === 'string' && raw.trim()) {
      return raw.trim();
    }
    if (raw && typeof raw === 'object') {
      if (typeof raw.message === 'string' && raw.message.trim()) return raw.message.trim();
      if (typeof raw.error === 'string' && raw.error.trim()) return raw.error.trim();
      if (typeof raw.details === 'string' && raw.details.trim()) return raw.details.trim();
      try {
        const serialized = JSON.stringify(raw);
        if (serialized && serialized !== '{}') return serialized;
      } catch {
        // ignore serialization error
      }
    }
  }
  if (status === 503) {
    return 'LMS PostgreSQL database tables are unavailable or not yet migrated. Please verify Supabase migrations.';
  }
  return `Request failed (${status})`;
}

async function requestJson<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    token?: string | null;
    body?: unknown;
    skipUnauthorizedNotify?: boolean;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (options.token && options.token !== 'cookie-session') {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`/api/lms${path}`, {
    method: options.method ?? 'GET',
    headers,
    credentials: 'include',
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && !options.skipUnauthorizedNotify && unauthorizedHandler) {
      unauthorizedHandler();
    }
    throw new LmsApiError(res.status, extractApiErrorMessage(data, res.status));
  }
  return data as T;
}

export const lmsApi = {
  // Public auth endpoints
  getAuthStatus: () => requestJson<LmsAuthStatusResponse>('/auth/status'),

  claimFaculty: (payload: {
    fullName: string;
    email: string;
    mobileNumber: string;
    password: string;
  }) =>
    requestJson<{ success: true; token: string; user: LmsUserProfile }>('/auth/faculty-claim', {
      method: 'POST',
      body: payload,
      skipUnauthorizedNotify: true,
    }),

  registerStudent: (payload: {
    universityRollNumber: string;
    fullName: string;
    email: string;
    mobileNumber: string;
    password: string;
  }) =>
    requestJson<{
      success: true;
      user: LmsUserProfile;
      verificationRequired: boolean;
      previewVerificationCode?: string;
      message?: string;
    }>('/auth/register', {
      method: 'POST',
      body: payload,
    }),

  verifyEmail: (email: string, code: string) =>
    requestJson<{ success: true; token: string; user: LmsUserProfile }>('/auth/verify-email', {
      method: 'POST',
      body: { email, code },
      skipUnauthorizedNotify: true,
    }),

  loginStudent: (identifier: string, password: string) =>
    requestJson<{ success: true; token: string; user: LmsUserProfile }>('/auth/student/login', {
      method: 'POST',
      body: { identifier, password },
      skipUnauthorizedNotify: true,
    }),

  loginFaculty: (email: string, password: string) =>
    requestJson<{ success: true; token: string; user: LmsUserProfile }>('/auth/faculty/login', {
      method: 'POST',
      body: { email, password },
      skipUnauthorizedNotify: true,
    }),

  login: (email: string, password: string, portal?: 'student' | 'faculty') =>
    requestJson<{ success: true; token: string; user: LmsUserProfile }>('/auth/login', {
      method: 'POST',
      body: portal ? { email, password, portal } : { email, password },
      skipUnauthorizedNotify: true,
    }),

  requestPasswordReset: (email: string, portal: 'student' | 'faculty') =>
    requestJson<{ success: true; message: string }>('/auth/forgot-password', {
      method: 'POST',
      body: { email, portal },
      skipUnauthorizedNotify: true,
    }),

  logout: (token?: string | null) =>
    requestJson<{ success: true }>('/auth/logout', {
      method: 'POST',
      token,
      skipUnauthorizedNotify: true,
    }),

  getMe: (token?: string | null) =>
    requestJson<{ success: true; user: LmsUserProfile }>('/auth/me', {
      token,
      skipUnauthorizedNotify: true,
    }),

  // Protected course calendar, lectures, announcements, resources
  getTheoryCalendar: (token: string) =>
    requestJson<LmsTheoryCalendarResponse>('/courses/CSE407/calendar', { token }),

  getLabCalendar: (token: string) =>
    requestJson<{ success: true; timezone: string; sessions: LmsLabSessionCalendarItem[] }>(
      '/courses/CSE407P/calendar',
      { token }
    ),

  getAnnouncements: (token: string, courseCode: CourseCode) =>
    requestJson<{ success: true; announcements: FacultyAnnouncement[] }>(
      `/courses/${courseCode}/announcements`,
      { token }
    ),

  getLectureProtected: (token: string, lectureNumber: number) =>
    requestJson<LmsLectureProtectedPayload>(`/courses/CSE407/lectures/${lectureNumber}`, { token }),

  getCourseResources: (token: string, courseCode: CourseCode) =>
    requestJson<{ success: true; resources: ProtectedResourceMapping[] }>(
      `/courses/${courseCode}/resources`,
      { token }
    ),

  getProtectedResourceAccess: (token: string, resourceId: string, lectureNumber?: number) => {
    const query = lectureNumber !== undefined ? `?lectureNumber=${lectureNumber}` : '';
    return requestJson<{ success: true; access: ProtectedResourceAccessPayload }>(
      `/resources/${encodeURIComponent(resourceId)}/access${query}`,
      { token }
    );
  },

  // Assessments
  getMyAssessments: (token: string) =>
    requestJson<LmsMyAssessmentsDashboard>('/assessments/my', { token }),

  getTest: (token: string, testId: string) =>
    requestJson<{ success: true; test: LmsStudentTestPayload }>(
      `/tests/${encodeURIComponent(testId)}`,
      { token }
    ),

  submitTest: (
    token: string,
    testId: string,
    answers: Record<string, number>,
    idempotencyKey?: string
  ) => {
    const key =
      idempotencyKey && idempotencyKey.trim().length >= 8
        ? idempotencyKey.trim()
        : typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `sub-${crypto.randomUUID()}`
          : `sub-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    return requestJson<{ success: true; attempt: AssessmentAttemptRecord }>(
      `/tests/${encodeURIComponent(testId)}/submit`,
      {
        method: 'POST',
        token,
        body: { answers, idempotencyKey: key },
      }
    );
  },

  getAttemptById: (token: string, attemptId: string) =>
    requestJson<{ success: true; attempt: AssessmentAttemptRecord }>(
      `/attempts/${encodeURIComponent(attemptId)}`,
      { token }
    ),

  // Student progress & private notes
  getProgress: (token: string) =>
    requestJson<{ success: true; progress: StudentProgressSyncPayload }>('/progress', { token }),

  updateLectureProgress: (
    token: string,
    lectureNumber: number,
    payload: {
      status?: LectureStatus;
      notes?: Partial<{ understood: string; questions: string; toRevise: string; examples: string }>;
      markOpened?: boolean;
    }
  ) =>
    requestJson<{ success: true; progress: StudentProgressSyncPayload }>(
      `/progress/lecture/${lectureNumber}`,
      { method: 'PUT', token, body: payload }
    ),

  updateLabProgress: (
    token: string,
    labNumber: number,
    payload: {
      status?: LectureStatus;
      observations?: string;
      revisionNotes?: string;
    }
  ) =>
    requestJson<{ success: true; progress: StudentProgressSyncPayload }>(
      `/progress/lab/${labNumber}`,
      { method: 'PUT', token, body: payload }
    ),

  // Faculty / Admin endpoints
  facultyListRoster: (token: string) =>
    requestJson<{ success: true; roster: ApprovedRosterEntry[] }>('/faculty/roster', { token }),

  facultyAddRoster: (
    token: string,
    payload: {
      universityRollNumber: string;
      fullName: string;
      courseCode: CourseCode;
      section: string;
      expectedEmail?: string;
    }
  ) =>
    requestJson<{ success: true; entry: ApprovedRosterEntry }>('/faculty/roster', {
      method: 'POST',
      token,
      body: payload,
    }),

  facultyImportRosterCsv: (token: string, csvText: string) =>
    requestJson<{ success: true; importedCount: number; entries: ApprovedRosterEntry[]; errors: string[] }>(
      '/faculty/roster/csv',
      { method: 'POST', token, body: { csvText } }
    ),

  facultyRemoveRoster: (token: string, rosterId: string) =>
    requestJson<{ success: boolean }>(`/faculty/roster/${encodeURIComponent(rosterId)}`, {
      method: 'DELETE',
      token,
    }),

  facultyListStudents: (token: string) =>
    requestJson<{ success: true; students: LmsUserProfile[] }>('/faculty/students', { token }),

  facultySetStudentStatus: (token: string, accountId: string, status: 'active' | 'inactive') =>
    requestJson<{ success: true; student: LmsUserProfile }>(
      `/faculty/students/${encodeURIComponent(accountId)}/status`,
      { method: 'PATCH', token, body: { status } }
    ),

  facultyUpdateSchedule: (
    token: string,
    courseCode: CourseCode,
    lectureNumber: number,
    patch: {
      rescheduledDateISO?: string | null;
      actualDateISO?: string | null;
      isConducted?: boolean;
      releaseOverride?: ReleaseOverride;
    }
  ) =>
    requestJson<{ success: true; override: LectureScheduleOverride }>(
      `/faculty/schedule/${courseCode}/${lectureNumber}`,
      { method: 'PATCH', token, body: patch }
    ),

  facultyPostAnnouncement: (
    token: string,
    payload: { courseCode: CourseCode; title: string; body: string }
  ) =>
    requestJson<{ success: true; announcement: FacultyAnnouncement }>('/faculty/announcements', {
      method: 'POST',
      token,
      body: payload,
    }),

  facultyListResources: (token: string) =>
    requestJson<{
      success: true;
      resources: (ProtectedResourceMapping & { storageObjectPath?: string })[];
    }>('/faculty/resources', { token }),

  facultyUpdateResource: (
    token: string,
    resourceId: string,
    patch: {
      isPublished?: boolean;
      verificationStatus?: ProtectedResourceMapping['verificationStatus'];
      storageObjectPath?: string;
    }
  ) =>
    requestJson<{ success: true; resource: ProtectedResourceMapping }>(
      `/faculty/resources/${encodeURIComponent(resourceId)}`,
      { method: 'PATCH', token, body: patch }
    ),

  facultyListTests: (token: string) =>
    requestJson<{ success: true; tests: AssessmentDefinition[] }>('/faculty/tests', { token }),

  facultyUpdateTest: (
    token: string,
    testId: string,
    patch: {
      title?: string;
      instructions?: string;
      approvalStatus?: AssessmentDefinition['approvalStatus'];
      isPublished?: boolean;
      settings?: Partial<TestSettings>;
    }
  ) =>
    requestJson<{ success: true; test: AssessmentDefinition }>(
      `/faculty/tests/${encodeURIComponent(testId)}`,
      { method: 'PATCH', token, body: patch }
    ),

  facultyUpdateQuestion: (
    token: string,
    testId: string,
    questionId: string,
    patch: Partial<AssessmentQuestion>
  ) =>
    requestJson<{ success: true; question: AssessmentQuestion }>(
      `/faculty/tests/${encodeURIComponent(testId)}/questions/${encodeURIComponent(questionId)}`,
      { method: 'PATCH', token, body: patch }
    ),

  facultyApproveBatch: (
    token: string,
    filter: { kind?: 'lecture' | 'unit' | 'lab'; unitNumber?: number; publish: boolean }
  ) =>
    requestJson<{ success: true; updatedCount: number }>('/faculty/tests/approve-batch', {
      method: 'POST',
      token,
      body: filter,
    }),

  facultyGetPerformance: (token: string) =>
    requestJson<{ success: true; attempts: AssessmentAttemptRecord[] }>('/faculty/performance', {
      token,
    }),
};
