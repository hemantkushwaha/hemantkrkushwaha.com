/**
 * Automated Verification Suite for Generative AI Learning Hub (CSE407 + CSE407P)
 * Verifies data fidelity, strict Theory/Lab separation, resource mapping accuracy,
 * deterministic progress derivation, and zero private student/staff data leakage.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  THEORY_ASSESSMENT_PLAN,
  THEORY_ASSIGNMENTS,
  THEORY_CASE_STUDIES,
  THEORY_COURSE_METADATA,
  THEORY_COURSE_OBJECTIVES,
  THEORY_COURSE_OUTCOMES,
  THEORY_CO_PO_MATRIX,
  THEORY_LECTURES,
  THEORY_MINI_PROJECTS,
  THEORY_QUIZZES,
  THEORY_UNITS,
  PYQ_MODEL_PAPER,
  SAMPLE_QUESTION_PAPER_TEMPLATE,
} from '../src/data/generativeAiTheoryData';
import {
  LAB_BEYOND_SYLLABUS,
  LAB_COURSE_METADATA,
  LAB_CO_PO_MATRIX,
  LAB_EQUIPMENT_LIST,
  LAB_RUBRIC_COMPONENTS,
  LAB_SAFETY_DONTS,
  LAB_SAFETY_DOS,
  LAB_SESSIONS,
  LAB_SYLLABUS_WEEKS,
} from '../src/data/generativeAiLabData';
import {
  GENERATIVE_AI_RESOURCES,
  getResourcesByType,
  getResourcesForLecture,
  getVerifiedResourceLinksCount,
} from '../src/data/generativeAiResources';
import {
  computeLabMetrics,
  computeTheoryMetrics,
  createInitialProgressState,
  EMPTY_LECTURE_NOTES,
} from '../src/hooks/useCourseProgress';

function collectSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(full));
    } else if (/\.(ts|tsx|js|jsx|css|html)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

// 1. Strict Theory vs Lab Course Separation
assert.equal(THEORY_COURSE_METADATA.courseCode, 'CSE407');
assert.equal(THEORY_COURSE_METADATA.credits, '3-0-0-3');
assert.equal(THEORY_COURSE_METADATA.courseType, 'Theory');
assert.equal(THEORY_COURSE_METADATA.section, 'A');
assert.equal(THEORY_COURSE_METADATA.route, '/academics/courses/generative-ai');

assert.equal(LAB_COURSE_METADATA.courseCode, 'CSE407P');
assert.equal(LAB_COURSE_METADATA.credits, '0-0-2-1');
assert.equal(LAB_COURSE_METADATA.courseType, 'Laboratory');
assert.equal(LAB_COURSE_METADATA.section, 'A1');
assert.equal(LAB_COURSE_METADATA.route, '/academics/courses/generative-ai-lab');

// Distinct CO-PO matrices (e.g., CO1 PO1 is 3 in Theory vs 2 in Lab; CO1 PO5 is 1 in Theory vs 3 in Lab)
assert.equal(THEORY_CO_PO_MATRIX[0].PO1, 3);
assert.equal(LAB_CO_PO_MATRIX[0].PO1, 2);
assert.equal(THEORY_CO_PO_MATRIX[0].PO5, 1);
assert.equal(LAB_CO_PO_MATRIX[0].PO5, 3);

// 2. Authoritative Theory Data Completeness
assert.equal(THEORY_COURSE_OBJECTIVES.length, 5);
assert.equal(THEORY_COURSE_OUTCOMES.length, 5);
assert.equal(THEORY_UNITS.length, 5);
assert.equal(
  THEORY_UNITS.reduce((sum, u) => sum + u.hours, 0),
  45,
  'Units must sum to 45 contact hours'
);
assert.equal(THEORY_LECTURES.length, 45, 'Must contain all 45 planned lectures');
assert.equal(
  THEORY_LECTURES.every((l, i) => l.lectureNumber === i + 1),
  true,
  'Lecture numbers must be sequential 1..45'
);
assert.equal(
  THEORY_LECTURES.every((l) => l.actualDate === null),
  true,
  'Actual delivery dates must remain null until faculty records them'
);
assert.equal(THEORY_ASSESSMENT_PLAN.reduce((sum, a) => sum + a.weightagePercent, 0), 100);
assert.equal(THEORY_ASSIGNMENTS.length, 6);
assert.equal(THEORY_QUIZZES.length, 2);
assert.equal(THEORY_CASE_STUDIES.length, 2);
assert.equal(THEORY_MINI_PROJECTS.length, 2);
assert.equal(PYQ_MODEL_PAPER.partA.length, 10);
assert.equal(PYQ_MODEL_PAPER.partB.length, 5);
assert.equal(SAMPLE_QUESTION_PAPER_TEMPLATE.maxMarks, 24);

// 3. Authoritative Lab Data Completeness & Rubric Verification Flag
assert.equal(LAB_SYLLABUS_WEEKS.length, 12);
assert.equal(LAB_SESSIONS.length, 15);
assert.equal(
  LAB_SESSIONS.every((s, i) => s.labNumber === i + 1 && s.actualDate === null),
  true
);
assert.equal(LAB_EQUIPMENT_LIST.length, 10);
assert.equal(LAB_SAFETY_DOS.length, 8);
assert.equal(LAB_SAFETY_DONTS.length, 8);
assert.equal(LAB_BEYOND_SYLLABUS.length, 5);
assert.equal(
  LAB_RUBRIC_COMPONENTS.some((r) => r.needsFacultyVerification && r.description.includes('Tableau')),
  true,
  'Lab rubric must preserve and flag the Tableau wording inconsistency for faculty review'
);

// 4. Verified PDF Hyperlink Registry & Topic-Based Mapping Accuracy
const notes = getResourcesByType('lecture_note');
const ppts = getResourcesByType('ppt');
assert.equal(notes.length, 10, 'Must have 10 lecture notes docs');
assert.equal(ppts.length, 15, 'Must have 15 PPT slide decks');
assert.equal(notes.every((n) => n.url?.startsWith('https://docs.google.com/document/d/')), true);
assert.equal(ppts.every((p) => p.url?.startsWith('https://docs.google.com/presentation/d/')), true);
assert.equal(getVerifiedResourceLinksCount(), 38, 'Must have 38 verified authentic PDF links');

// Ensure no false-positive http://s.no auto-link slipped in
assert.equal(
  GENERATIVE_AI_RESOURCES.some((r) => r.url?.includes('http://s.no')),
  false,
  'Must exclude Google Docs auto-linked http://s.no artifact'
);

// Ensure topic-based mapping (never attaching all 15 PPTs to every lecture)
for (let n = 1; n <= 45; n++) {
  const mapped = getResourcesForLecture(n);
  const mappedPpts = mapped.filter((r) => r.type === 'ppt');
  const mappedNotes = mapped.filter((r) => r.type === 'lecture_note');
  assert.ok(
    mappedPpts.length >= 1 && mappedPpts.length <= 3,
    `Lecture ${n} should map to 1–3 relevant PPTs (found ${mappedPpts.length})`
  );
  assert.ok(
    mappedNotes.length >= 1 && mappedNotes.length <= 2,
    `Lecture ${n} should map to 1–2 relevant Notes (found ${mappedNotes.length})`
  );
}

// 5. Deterministic Progress & "What's Next?" Logic
const emptyState = createInitialProgressState();
const initialTheory = computeTheoryMetrics(emptyState);
assert.equal(initialTheory.totalLectures, 45);
assert.equal(initialTheory.studiedCount, 0, 'Must NEVER auto-mark lectures as completed by date');
assert.equal(initialTheory.progressPercent, 0);
assert.equal(initialTheory.nextUpLecture?.lectureNumber, 1);

// Mark Lecture 1 Studied and Lecture 2 Needs Revision -> What's Next must advance to Lecture 3,
// while Lecture 2 stays in the separate Revision Queue.
const midState = {
  ...emptyState,
  lastOpenedLecture: 2,
  theoryLectures: {
    1: { lectureNumber: 1, status: 'studied' as const, notes: EMPTY_LECTURE_NOTES, updatedAt: '2026-12-15T00:00:00Z' },
    2: { lectureNumber: 2, status: 'needs_revision' as const, notes: { ...EMPTY_LECTURE_NOTES, toRevise: 'Revisit AI Winters' }, updatedAt: '2026-12-15T00:00:00Z' },
  },
  labSessions: {
    1: { labNumber: 1, status: 'studied' as const, observations: 'Setup verified', revisionNotes: '', updatedAt: '2026-12-15T00:00:00Z' },
  },
};
const midTheory = computeTheoryMetrics(midState);
assert.equal(midTheory.studiedCount, 1);
assert.equal(midTheory.needsRevisionCount, 1);
assert.equal(midTheory.revisionQueue.length, 1);
assert.equal(midTheory.revisionQueue[0].lecture.lectureNumber, 2);
assert.equal(midTheory.nextUpLecture?.lectureNumber, 3, 'Revision items must not block forward UP NEXT progression');
assert.equal(midTheory.continueLecture?.lectureNumber, 2);

const midLab = computeLabMetrics(midState);
assert.equal(midLab.studiedCount, 1);
assert.equal(midLab.nextLab?.labNumber, 2);

// 6. Strict Privacy Audit across entire src/ directory
const srcFiles = collectSourceFiles(path.resolve(process.cwd(), 'src'));
const forbiddenPatterns = [
  /24203[89]\d/, // Student roll numbers 2420380-2420399
  /24204[0-3]\d/, // Student roll numbers 2420400-2420439
  /\bj5177\b/i,
  /\bj3017\b/i,
  /\bj4400\b/i,
  /Abhay Vishwakarma/i,
  /ASHISH KUMAR/i,
];

for (const file of srcFiles) {
  const content = fs.readFileSync(file, 'utf8');
  for (const pat of forbiddenPatterns) {
    assert.equal(
      pat.test(content),
      false,
      `Privacy violation: pattern ${pat} matched in ${file}`
    );
  }
}

console.log('ALL GENERATIVE AI HUB VERIFICATION CHECKS PASSED (including strict privacy audit)!');
