/**
 * Protected Generative AI — Theory Course Space (CSE407)
 * Route: /academics/courses/generative-ai
 *
 * Strictly protected behind RequireCourseAuth(CSE407).
 * Integrates:
 * 1. Authenticated Learning Dashboard + Official IST "What's Next?"
 * 2. Official Asia/Kolkata Calendar & Faculty Announcements
 * 3. Interactive 45-Lecture & 5-Unit Plan Browser (with IST unlock states & view-only viewer)
 * 4. Complete View-Only Course Resources Hub
 * 5. Outcomes, CO-PO/PSO Matrix, Assessment Plan & Teaching Practices
 */

import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import { Container } from '../../components/common/Container';
import { AcademicBreadcrumbs } from '../../components/academics/AcademicBreadcrumbs';
import { CourseSwitcherBar } from '../../components/academics/genai/CourseSwitcherBar';
import { LearningDashboard } from '../../components/academics/genai/LearningDashboard';
import { CourseCalendarView } from '../../components/academics/genai/CourseCalendarView';
import { LectureRowCard } from '../../components/academics/genai/LectureRowCard';
import { CourseResourcesHub } from '../../components/academics/genai/CourseResourcesHub';
import { TheoryAcademicReferenceSection } from '../../components/academics/genai/OutcomesAndAssessmentSection';
import { RequireCourseAuth } from '../../components/academics/genai/RequireCourseAuth';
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
import { useLmsAuth } from '../../context/LmsAuthContext';
import { lmsApi, type LmsTheoryCalendarResponse } from '../../lib/lmsApi';
import type { FacultyAnnouncement, LectureCalendarEntry } from '../../types/lms';
import type { LectureStatus } from '../../types/generativeAiCourse';
import { Link } from '../../router/RouterContext';
import { usePageMetadata } from '../../hooks/usePageMetadata';

function GenerativeAiTheoryContent() {
  const { token } = useLmsAuth();
  const { theoryMetrics, labMetrics, getLectureStatus, setLectureStatus } = useCourseProgress();

  const [calendarData, setCalendarData] = useState<LmsTheoryCalendarResponse | null>(null);
  const [announcements, setAnnouncements] = useState<FacultyAnnouncement[]>([]);
  const [selectedUnit, setSelectedUnit] = useState<number | 'all'>('all');
  const [selectedStatus, setSelectedStatus] = useState<LectureStatus | 'all'>('all');
  const [query, setQuery] = useState('');

  useEffect(() => {
    let active = true;
    if (!token) return;
    Promise.all([lmsApi.getTheoryCalendar(token), lmsApi.getAnnouncements(token, 'CSE407')])
      .then(([calRes, annRes]) => {
        if (active) {
          setCalendarData(calRes);
          setAnnouncements(annRes.announcements);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [token]);

  const calendarByLecture = useMemo(() => {
    const map = new Map<number, LectureCalendarEntry>();
    if (calendarData) {
      for (const l of calendarData.lectures) {
        map.set(l.lectureNumber, l);
      }
    }
    return map;
  }, [calendarData]);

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

  const officialNextNum =
    calendarData?.whatsNext.currentLecture?.lectureNumber ??
    calendarData?.whatsNext.nextLecture?.lectureNumber;

  return (
    <div className="space-y-12 sm:space-y-16 pb-20">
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

            <div className="pt-2 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs sm:text-sm font-medium border-t border-stone-200/70">
              <a href="#learning-journey-heading" className="text-stone-900 hover:text-stone-600 py-1">
                Dashboard
              </a>
              <a href="#course-calendar" className="text-stone-700 hover:text-stone-950 py-1">
                IST Calendar
              </a>
              <a href="#lecture-plan" className="text-stone-700 hover:text-stone-950 py-1">
                All 45 Lectures
              </a>
              <a href="#course-resources" className="text-stone-700 hover:text-stone-950 py-1">
                View-Only Resources
              </a>
              <Link
                href="/academics/courses/generative-ai/assessments"
                className="text-stone-900 hover:text-stone-600 py-1"
              >
                My Assessments
              </Link>
              <a href="#outcomes-assessment" className="text-stone-700 hover:text-stone-950 py-1">
                Outcomes &amp; Plan
              </a>
            </div>
          </div>
        </Container>
      </header>

      <Container size="xl">
        <div className="space-y-16">
          {/* 1. Authenticated Learning Dashboard + Official IST What's Next */}
          <LearningDashboard
            theoryMetrics={theoryMetrics}
            labMetrics={labMetrics}
            officialWhatsNext={calendarData?.whatsNext}
            todayIST={calendarData?.todayIST}
            getLectureStatus={getLectureStatus}
            onSetLectureStatus={setLectureStatus}
          />

          {/* 2. IST Calendar View & Announcements */}
          {calendarData && (
            <CourseCalendarView
              todayIST={calendarData.todayIST}
              lectures={calendarData.lectures}
              whatsNext={calendarData.whatsNext}
              announcements={announcements}
              getLectureStatus={getLectureStatus}
            />
          )}

          {/* 3. Interactive 45-Lecture & Unit-Wise Lesson Plan */}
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
                  Upcoming lectures remain locked until their Asia/Kolkata release date. Unlocked materials open strictly in View-Only mode.
                </p>
              </div>
              <span className="font-mono text-xs text-stone-500 tabular-nums">
                Showing {filteredLectures.length} of {THEORY_LECTURES.length} lectures
              </span>
            </div>

            <div className="rounded-xl border border-stone-200 bg-white p-4 space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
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
                    calendarEntry={calendarByLecture.get(lecture.lectureNumber)}
                    status={getLectureStatus(lecture.lectureNumber)}
                    onStatusChange={(next) => setLectureStatus(lecture.lectureNumber, next)}
                    isNextUp={officialNextNum === lecture.lectureNumber}
                  />
                ))}
              </div>
            )}
          </section>

          {/* 4. Complete View-Only Course Resources Hub */}
          <CourseResourcesHub />

          {/* 5. Outcomes, CO-PO Matrix & Official Assessment Plan */}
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

export function GenerativeAiTheoryPage() {
  usePageMetadata({
    title: 'CSE407 Generative AI (Theory) | Hemant Kumar Kushwaha',
    description:
      'Protected Interactive Learning Hub for CSE407 Generative AI (Theory) — IST calendar schedule, view-only lecture notes & slides, mandatory lecture & unit assessments.',
  });

  return (
    <RequireCourseAuth courseCode="CSE407">
      <GenerativeAiTheoryContent />
    </RequireCourseAuth>
  );
}
