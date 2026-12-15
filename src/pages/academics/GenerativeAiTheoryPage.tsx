/**
 * Generative AI — Theory Course Space (CSE407)
 * Route: /academics/courses/generative-ai
 *
 * Includes:
 * 1. Authoritative CSE407 course header & switcher bar
 * 2. Student-Centric Learning Dashboard ("Your Generative AI Learning Journey")
 * 3. Interactive 45-Lecture & 5-Unit Plan Browser (filter by unit, status, search)
 * 4. Complete Course Resources Hub (all 11 categories)
 * 5. Outcomes, CO-PO/PSO Matrix, Assessment Plan & Teaching Practices
 */

import { useMemo, useState } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import { Container } from '../../components/common/Container';
import { AcademicBreadcrumbs } from '../../components/academics/AcademicBreadcrumbs';
import { CourseSwitcherBar } from '../../components/academics/genai/CourseSwitcherBar';
import { LearningDashboard } from '../../components/academics/genai/LearningDashboard';
import { LectureRowCard } from '../../components/academics/genai/LectureRowCard';
import { CourseResourcesHub } from '../../components/academics/genai/CourseResourcesHub';
import { TheoryAcademicReferenceSection } from '../../components/academics/genai/OutcomesAndAssessmentSection';
import {
  INNOVATIVE_TEACHING_PRACTICES,
  THEORY_ASSESSMENT_PLAN,
  THEORY_COURSE_METADATA,
  THEORY_COURSE_OBJECTIVES,
  THEORY_COURSE_OUTCOMES,
  THEORY_CO_PO_MATRIX,
  THEORY_LECTURES,
  THEORY_UNITS,
} from '../../data/generativeAiTheoryData';
import { useCourseProgress } from '../../hooks/useCourseProgress';
import type { LectureStatus } from '../../types/generativeAiCourse';
import { Link } from '../../router/RouterContext';
import { usePageMetadata } from '../../hooks/usePageMetadata';

export function GenerativeAiTheoryPage() {
  usePageMetadata({
    title: 'CSE407 Generative AI (Theory) | Hemant Kumar Kushwaha',
    description:
      'Interactive Learning Hub for CSE407 Generative AI (Theory) — 5 syllabus units, 45 planned lectures, verified lecture notes, slide decks, assignments, quizzes, and exam archives.',
  });

  const {
    theoryMetrics,
    labMetrics,
    getLectureStatus,
    setLectureStatus,
    resetProgress,
  } = useCourseProgress();

  const [selectedUnit, setSelectedUnit] = useState<number | 'all'>('all');
  const [selectedStatus, setSelectedStatus] = useState<LectureStatus | 'all'>('all');
  const [query, setQuery] = useState('');

  const filteredLectures = useMemo(() => {
    const q = query.trim().toLowerCase();
    return THEORY_LECTURES.filter((lecture) => {
      if (selectedUnit !== 'all' && lecture.unitNumber !== selectedUnit) return false;
      const st = getLectureStatus(lecture.lectureNumber);
      if (selectedStatus !== 'all' && st !== selectedStatus) return false;
      if (q) {
        const hay = `${lecture.lectureNumber} ${lecture.topic} ${lecture.coMapped} ${lecture.teachingMethod} ${lecture.plannedDate} ${lecture.keyConcepts.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [selectedUnit, selectedStatus, query, getLectureStatus]);

  const breadcrumbs = [
    { label: 'Academics', href: '/academics' },
    { label: 'Courses & Subjects', href: '/academics/courses' },
    { label: 'Generative AI (CSE407)', href: '/academics/courses/generative-ai', isCurrent: true },
  ];

  return (
    <div className="space-y-12 sm:space-y-16 pb-20">
      {/* Course Header */}
      <header className="border-b border-stone-200/80 bg-stone-100/40 py-10 sm:py-12">
        <Container size="xl">
          <div className="space-y-5">
            <AcademicBreadcrumbs items={breadcrumbs} />

            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
              <div className="space-y-3 max-w-3xl">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono text-stone-600">
                  <span className="font-semibold text-stone-950">{THEORY_COURSE_METADATA.courseCode}</span>
                  <span aria-hidden="true">&middot;</span>
                  <span>{THEORY_COURSE_METADATA.courseType}</span>
                  <span aria-hidden="true">&middot;</span>
                  <span>Credits {THEORY_COURSE_METADATA.credits}</span>
                  <span aria-hidden="true">&middot;</span>
                  <span>
                    Semester {THEORY_COURSE_METADATA.semester} (Section {THEORY_COURSE_METADATA.section})
                  </span>
                  <span aria-hidden="true">&middot;</span>
                  <span>{THEORY_COURSE_METADATA.academicYear}</span>
                </div>

                <h1 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-medium tracking-tight text-stone-950">
                  Generative AI — Theory
                </h1>

                <p className="text-sm sm:text-base text-stone-600 leading-relaxed">
                  {THEORY_COURSE_METADATA.program} &middot; {THEORY_COURSE_METADATA.facultyName} (
                  {THEORY_COURSE_METADATA.facultyDesignation}) &middot; Pre-requisite:{' '}
                  {THEORY_COURSE_METADATA.prerequisite}
                </p>
              </div>

              <CourseSwitcherBar active="theory" />
            </div>

            {/* Section Jump Anchors */}
            <div className="pt-2 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs sm:text-sm font-medium border-t border-stone-200/70">
              <a href="#learning-journey-heading" className="text-stone-900 hover:text-stone-600 py-1">
                Dashboard
              </a>
              <a href="#lecture-plan" className="text-stone-700 hover:text-stone-950 py-1">
                All 45 Lectures
              </a>
              <a href="#course-resources" className="text-stone-700 hover:text-stone-950 py-1">
                Course Resources
              </a>
              <a href="#outcomes-assessment" className="text-stone-700 hover:text-stone-950 py-1">
                Outcomes &amp; Assessment
              </a>
              <Link
                href="/academics/courses/generative-ai-lab"
                className="text-stone-700 hover:text-stone-950 py-1 inline-flex items-center gap-1"
              >
                <span>Switch to Lab (CSE407P)</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </Container>
      </header>

      {/* Main Content */}
      <Container size="xl">
        <div className="space-y-16">
          {/* 1. Student-Centric Learning Dashboard */}
          <LearningDashboard
            theoryMetrics={theoryMetrics}
            labMetrics={labMetrics}
            getLectureStatus={getLectureStatus}
            onSetLectureStatus={setLectureStatus}
            onResetProgress={resetProgress}
          />

          {/* 2. Interactive 45-Lecture & Unit-Wise Lesson Plan */}
          <section id="lecture-plan" aria-labelledby="lecture-plan-heading" className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-stone-200">
              <div className="space-y-1">
                <h2
                  id="lecture-plan-heading"
                  className="font-serif text-2xl sm:text-3xl font-medium text-stone-950"
                >
                  Interactive Lesson Plan (45 Planned Lectures)
                </h2>
                <p className="text-sm text-stone-600">
                  Filter by unit, study status, or keyword — or enter any dedicated Unit Workspace for syllabus descriptions and unit-scoped materials.
                </p>
              </div>
              <span className="font-mono text-xs text-stone-500 tabular-nums">
                Showing {filteredLectures.length} of {THEORY_LECTURES.length} lectures
              </span>
            </div>

            {/* Filters Bar */}
            <div className="rounded-xl border border-stone-200 bg-white p-4 space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                {/* Unit Filter Tabs */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedUnit('all')}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                      selectedUnit === 'all'
                        ? 'bg-stone-900 text-white'
                        : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                    }`}
                  >
                    All Units (45)
                  </button>
                  {THEORY_UNITS.map((u) => (
                    <button
                      key={u.slug}
                      type="button"
                      onClick={() => setSelectedUnit(u.unitNumber)}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                        selectedUnit === u.unitNumber
                          ? 'bg-stone-900 text-white'
                          : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                      }`}
                    >
                      Unit {u.roman} ({u.hours}h)
                    </button>
                  ))}
                </div>

                {/* Search Input */}
                <div className="relative w-full md:w-72">
                  <Search
                    className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search topic, CO, date..."
                    aria-label="Search lectures"
                    className="w-full pl-9 pr-3 py-1.5 rounded-md border border-stone-200 bg-stone-50 text-xs sm:text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:bg-white focus:border-stone-400"
                  />
                </div>
              </div>

              {/* Status Filter */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-stone-100">
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="text-stone-500 mr-1">Status:</span>
                  {(
                    [
                      ['all', 'All'],
                      ['not_started', 'Not Started'],
                      ['in_progress', 'In Progress'],
                      ['studied', 'Studied'],
                      ['needs_revision', 'Needs Revision'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setSelectedStatus(val)}
                      className={`px-2.5 py-1 rounded-md border transition-colors cursor-pointer ${
                        selectedStatus === val
                          ? 'bg-stone-900 text-white border-stone-900'
                          : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-50'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {selectedUnit !== 'all' && (
                  <Link
                    href={`/academics/courses/generative-ai/unit/unit-${selectedUnit}`}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-900 hover:text-stone-600"
                  >
                    <span>Open Full Unit {THEORY_UNITS[selectedUnit - 1]?.roman} Workspace</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </Link>
                )}
              </div>
            </div>

            {/* Lecture Cards List */}
            {filteredLectures.length === 0 ? (
              <div className="rounded-xl border border-dashed border-stone-300 bg-stone-50 p-8 text-center space-y-2">
                <p className="text-sm font-medium text-stone-800">
                  No lectures match the active filter.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedUnit('all');
                    setSelectedStatus('all');
                    setQuery('');
                  }}
                  className="text-xs font-medium text-stone-900 underline cursor-pointer"
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredLectures.map((lecture) => (
                  <LectureRowCard
                    key={lecture.lectureNumber}
                    lecture={lecture}
                    status={getLectureStatus(lecture.lectureNumber)}
                    onStatusChange={(next) => setLectureStatus(lecture.lectureNumber, next)}
                    isNextUp={theoryMetrics.nextUpLecture?.lectureNumber === lecture.lectureNumber}
                  />
                ))}
              </div>
            )}
          </section>

          {/* 3. Complete Course Resources Hub */}
          <CourseResourcesHub />

          {/* 4. Outcomes, CO-PO Matrix & Official Assessment Plan */}
          <TheoryAcademicReferenceSection
            objectives={THEORY_COURSE_OBJECTIVES}
            outcomes={THEORY_COURSE_OUTCOMES}
            coPoMatrix={THEORY_CO_PO_MATRIX}
            assessmentPlan={THEORY_ASSESSMENT_PLAN}
            innovativePractices={INNOVATIVE_TEACHING_PRACTICES}
          />
        </div>
      </Container>
    </div>
  );
}
