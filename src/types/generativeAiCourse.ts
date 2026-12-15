/**
 * Type definitions for the Generative AI Interactive Learning Hub
 * Covers CSE407 (Theory) and CSE407P (Laboratory) as separate academic entities.
 */

export type CourseCode = 'CSE407' | 'CSE407P';
export type CourseType = 'Theory' | 'Laboratory';
export type UnitRoman = 'I' | 'II' | 'III' | 'IV' | 'V';
export type BloomsLevel = 'I' | 'II' | 'III' | 'IV' | 'V' | 'VI';

export type LectureStatus = 'not_started' | 'in_progress' | 'studied' | 'needs_revision';

export type ResourceCategory =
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

export type ResourceVerificationStatus = 'verified_from_pdf' | 'pending_url';

export interface CourseMetadata {
  courseCode: CourseCode;
  courseTitle: string;
  credits: string; // e.g. '3-0-0-3' or '0-0-2-1'
  creditBreakdown: {
    lectures: number;
    tutorials: number;
    practicals: number;
    totalCredits: number;
  };
  courseType: CourseType;
  semester: string;
  section: string;
  program: string;
  academicYear: string;
  batch: string;
  facultyName: string;
  facultyDesignation: string;
  department: string;
  school: string;
  institution: string;
  prerequisite?: string;
  antirequisite?: string;
  version?: string;
  route: string;
  modeOfEvaluationSummary: string;
}

export interface CourseOutcome {
  code: 'CO1' | 'CO2' | 'CO3' | 'CO4' | 'CO5';
  statement: string;
}

export interface ProgramOutcomeDefinition {
  code: string;
  title: string;
  description: string;
  kind: 'PO' | 'PSO';
}

export interface CoPoMappingRow {
  co: 'CO1' | 'CO2' | 'CO3' | 'CO4' | 'CO5';
  PO1: number | null;
  PO2: number | null;
  PO3: number | null;
  PO4: number | null;
  PO5: number | null;
  PO6: number | null;
  PO7: number | null;
  PO8: number | null;
  PO9: number | null;
  PO10: number | null;
  PO11: number | null;
  PO12: number | null;
  PSO1: number | null;
  PSO2: number | null;
  PSO3: number | null;
}

export interface TheoryUnit {
  unitNumber: 1 | 2 | 3 | 4 | 5;
  roman: UnitRoman;
  slug: string; // e.g. 'unit-1'
  title: string;
  hours: number;
  officialSyllabusText: string;
  keyTopics: string[];
  primaryCOs: string[];
  lectureRange: [number, number];
}

export interface TheoryLecture {
  lectureNumber: number; // 1..45
  plannedDate: string; // DD/MM/YYYY as in course file
  plannedDateISO: string; // YYYY-MM-DD for sorting/comparison
  isExtraLecture?: boolean;
  actualDate: string | null; // null until faculty records actual delivery date
  unitNumber: 1 | 2 | 3 | 4 | 5;
  unitRoman: UnitRoman;
  topic: string;
  coMapped: string;
  bloomsLevel: BloomsLevel;
  bloomsLabel: string;
  teachingMethod: string;
  keyConcepts: string[];
  studyFocus: string;
}

export interface ResourceRegistryItem {
  id: string;
  courseCode: CourseCode;
  unit: number | number[] | 'all';
  lectureNumbers: number[];
  title: string;
  shortCode?: string;
  type: ResourceCategory;
  formatLabel: string;
  pagesOrSlides?: string;
  keyTopics?: string;
  authorOrPublisher?: string;
  url: string | null;
  sourceDocument: string;
  sourcePage: number;
  verificationStatus: ResourceVerificationStatus;
  notes?: string;
}

export interface TheoryAssessmentItem {
  id: string;
  name: string;
  coMapped: string;
  weightagePercent: number;
  scheduledDate: string;
  sourceNote?: string;
}

export interface AssignmentProblem {
  id: string;
  assignmentNumber: 1 | 2;
  unitRoman: UnitRoman;
  unitNumber: 1 | 2 | 3 | 4 | 5;
  problemStatement: string;
  coMapped: string;
  bloomsLevel: BloomsLevel;
  submissionDate: string;
}

export interface TheoryQuizItem {
  id: string;
  quizNumber: 1 | 2;
  title: string;
  unitsCovered: number[];
  coMapped: string;
  scheduledDate: string;
  url: string | null;
  verificationStatus: ResourceVerificationStatus;
  sourceNote?: string;
}

export interface CaseStudyItem {
  id: string;
  title: string;
  unitsCovered: number[];
  unitLabel: string;
  learningObjective: string;
  coMapped: string;
  toolsAndStack: string;
  url: string | null;
}

export interface MiniProjectItem {
  id: string;
  title: string;
  objective: string;
  teamSize: string;
  duration: string;
  coMapped: string;
  evaluationCriteria: { criterion: string; weight: string }[];
  unitsCovered: number[];
}

export interface SyllabusTextbook {
  id: string;
  title: string;
  authors: string;
  publisherAndYear: string;
  type: 'Text Book' | 'Reference Book';
  url: string | null;
}

export interface PyqQuestion {
  code: string;
  text: string;
  marks: number;
}

export interface PyqUnitGroup {
  unitLabel: string;
  questions: {
    questionNumber: number;
    orGroup?: boolean;
    parts: { label: 'A' | 'B'; text: string; marks: number }[];
  }[];
}

export interface InnovativePractice {
  practice: string;
  unitAndTopic: string;
  description: string;
  outcomeImpact: string;
}

export interface LabSyllabusWeek {
  weekNumber: number; // 1..12
  title: string;
  topics: string[];
  labTask: string;
  relatedLabNumbers: number[];
}

export interface LabSession {
  labNumber: number; // 1..15
  plannedDate: string;
  plannedDateISO: string;
  actualDate: string | null;
  unitLabel: string;
  experimentTitle: string;
  coMapped: string;
  bloomsLevel: BloomsLevel;
  bloomsLabel: string;
  relatedWeek: number;
  toolsSuggested: string[];
  sourceNote?: string;
}

export interface LabEquipmentItem {
  srNo: number;
  name: string;
  specification: string;
  quantity: string;
}

export interface LabRubricComponent {
  component: string;
  weightage: string;
  description: string;
  needsFacultyVerification?: boolean;
  verificationNote?: string;
}

export interface BeyondSyllabusExperiment {
  srNo: number;
  title: string;
  coAddressed: string;
  skillsAddressed: string;
  sourceNote?: string;
}

/**
 * Student Learning Progress Types
 * Designed to persist locally via localStorage now, while matching a clean
 * serializable schema for future authenticated Supabase synchronization.
 */
export interface LecturePersonalNotes {
  understood: string;
  questions: string;
  toRevise: string;
  examples: string;
}

export interface LectureProgressRecord {
  lectureNumber: number;
  status: LectureStatus;
  notes: LecturePersonalNotes;
  updatedAt: string;
}

export interface LabProgressRecord {
  labNumber: number;
  status: LectureStatus;
  observations: string;
  revisionNotes: string;
  updatedAt: string;
}

export interface StudentCourseProgressState {
  schemaVersion: 1;
  storageMode: 'browser_local_storage';
  lastOpenedLecture: number | null;
  lastOpenedLab: number | null;
  theoryLectures: Record<number, LectureProgressRecord>;
  labSessions: Record<number, LabProgressRecord>;
  updatedAt: string;
}
