/**
 * Shared LMS Security, Authentication, Calendar, Resource & Assessment Types
 * Used across both Express server routes and React client views.
 */

import type { CourseCode, LectureStatus } from './generativeAiCourse.js';

export type LmsRole = 'student' | 'faculty' | 'admin';
export type AccountStatus = 'active' | 'inactive' | 'pending_verification';
export type ReleaseOverride = 'calendar' | 'released' | 'locked';
export type QuestionType = 'mcq' | 'conceptual' | 'application' | 'numerical' | 'code' | 'observation';
export type QuestionSourceOrigin = 'official_course_material' | 'faculty_created' | 'ai_assisted_draft';
export type ApprovalStatus = 'pending_faculty_approval' | 'faculty_approved';

export interface CourseEnrollmentRecord {
  courseCode: CourseCode;
  section: string;
  status: 'active' | 'inactive';
  enrolledAt: string;
}

export interface LmsUserProfile {
  accountId: string;
  role: LmsRole;
  universityRollNumber: string | null;
  fullName: string;
  email: string;
  mobileNumber: string;
  accountStatus: AccountStatus;
  emailVerified: boolean;
  mobileVerified: boolean;
  registeredAt: string;
  enrollments: CourseEnrollmentRecord[];
}

export interface ApprovedRosterEntry {
  id: string;
  universityRollNumber: string;
  fullName: string;
  courseCode: CourseCode;
  section: string;
  expectedEmail?: string;
  isActive: boolean;
  createdAt: string;
}

export interface LectureScheduleOverride {
  courseCode: CourseCode;
  lectureNumber: number;
  plannedDate: string; // immutable DD/MM/YYYY
  plannedDateISO: string; // immutable YYYY-MM-DD
  rescheduledDateISO: string | null;
  actualDateISO: string | null;
  isConducted: boolean;
  releaseOverride: ReleaseOverride;
  updatedAt: string;
}

export interface LectureCalendarEntry {
  lectureNumber: number;
  unitNumber: 1 | 2 | 3 | 4 | 5;
  unitRoman: 'I' | 'II' | 'III' | 'IV' | 'V';
  topic: string;
  coMapped: string;
  bloomsLevel: string;
  teachingMethod: string;
  plannedDate: string;
  plannedDateISO: string;
  effectiveReleaseDateISO: string;
  rescheduledDateISO: string | null;
  actualDateISO: string | null;
  isConducted: boolean;
  releaseOverride: ReleaseOverride;
  isUnlocked: boolean;
  availabilityState: 'past_available' | 'today_available' | 'upcoming_locked' | 'faculty_released' | 'faculty_locked';
}

export interface FacultyAnnouncement {
  id: string;
  courseCode: CourseCode;
  title: string;
  body: string;
  createdByName: string;
  createdAt: string;
}

export interface ProtectedResourceMapping {
  resourceId: string;
  courseCode: CourseCode;
  unitNumber: number;
  lectureNumbers: number[];
  resourceTitle: string;
  shortCode?: string;
  resourceType:
    | 'lecture_note'
    | 'ppt'
    | 'reference_material'
    | 'question_bank'
    | 'quiz_bank'
    | 'quiz'
    | 'case_study'
    | 'mini_project'
    | 'lab_manual'
    | 'external_reference';
  resourceScope: 'lecture' | 'unit' | 'course';
  formatLabel: string;
  pagesOrSlides?: string;
  availabilityDateISO: string;
  verificationStatus: 'verified_view_only' | 'pending_permission_fix' | 'pending_url';
  isPublished: boolean;
  viewerKind: 'google_slides_embed' | 'google_docs_preview' | 'google_drive_pdf_preview' | 'google_sheets_preview' | 'external_readonly' | 'supabase_signed_pdf' | 'pending';
  hasSeparateFile: boolean;
  notes?: string;
}

export interface ProtectedResourceAccessPayload {
  resourceId: string;
  resourceTitle: string;
  resourceType: ProtectedResourceMapping['resourceType'];
  resourceScope: ProtectedResourceMapping['resourceScope'];
  viewerKind: ProtectedResourceMapping['viewerKind'];
  protectedViewUrl: string;
  watermarkText: string;
  issuedAt: string;
  expiresAt: string;
  securityNotice: string;
}

export interface AssessmentQuestion {
  id: string;
  questionOrder: number;
  questionType: QuestionType;
  prompt: string;
  options: string[];
  correctOptionIndex: number; // NEVER returned to students prior to submission!
  marks: number;
  explanation: string;
  coMapped: string;
  sourceOrigin: QuestionSourceOrigin;
  isApproved: boolean;
}

export type StudentSafeQuestion = Omit<AssessmentQuestion, 'correctOptionIndex' | 'explanation'>;

export interface TestSettings {
  maxMarks: number;
  durationMinutes: number;
  passingPercentage: number;
  maxAttempts: number;
  retakePolicy: 'best_score' | 'latest_score' | 'single_attempt';
  resultVisibility: 'immediate_with_explanations' | 'score_only' | 'after_faculty_release';
  requireLectureTestsCompleted?: boolean; // For unit tests
}

export interface AssessmentDefinition {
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
  approvalStatus: ApprovalStatus;
  isPublished: boolean;
  questions: AssessmentQuestion[];
  updatedAt: string;
}

export interface StudentAttemptQuestionFeedback {
  questionId: string;
  selectedOptionIndex: number;
  correctOptionIndex?: number;
  isCorrect: boolean;
  marksAwarded: number;
  maxMarks: number;
  explanation?: string;
  coMapped: string;
}

export interface AssessmentAttemptRecord {
  id: string;
  studentAccountId: string;
  studentName?: string; // populated only for faculty summary
  studentRollNumber?: string; // populated only for faculty summary
  courseCode: CourseCode;
  testKind: 'lecture' | 'unit' | 'lab';
  testId: string;
  testTitle: string;
  unitNumber?: number;
  lectureNumber?: number;
  labNumber?: number;
  attemptNumber: number;
  score: number;
  maxMarks: number;
  percentage: number;
  passed: boolean;
  weakTopics: string[];
  feedback: StudentAttemptQuestionFeedback[];
  submittedAt: string;
  idempotencyKey?: string;
  idempotentReplay?: boolean;
}

export interface StudentProgressSyncPayload {
  lastOpenedLecture: number | null;
  lastOpenedLab: number | null;
  lectureStatuses: Record<number, LectureStatus>;
  lectureNotes: Record<
    number,
    { understood: string; questions: string; toRevise: string; examples: string; updatedAt: string }
  >;
  labStatuses: Record<number, LectureStatus>;
  labNotes: Record<number, { observations: string; revisionNotes: string; updatedAt: string }>;
}
