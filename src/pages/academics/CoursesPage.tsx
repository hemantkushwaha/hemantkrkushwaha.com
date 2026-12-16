/**
 * Courses & Subjects Hub Page
 * Route: /academics/courses
 *
 * Security Rule:
 * - Unauthenticated visitors see ONLY high-level course catalog cards (CSE407 & CSE407P)
 *   with a mandatory Student / Faculty Sign In gate — ZERO notes, PPTs, tests, or internal links.
 * - Signed-in students and faculty see their account-synced progress and direct course links.
 */

import { ArrowRight, BookOpen, GraduationCap, Lock, ShieldCheck } from 'lucide-react';
import { Container } from '../../components/common/Container';
import { Card } from '../../components/common/Card';
import { AcademicBreadcrumbs } from '../../components/academics/AcademicBreadcrumbs';
import { CourseOverviewCards } from '../../components/academics/genai/CourseOverviewCards';
import { CourseSwitcherBar } from '../../components/academics/genai/CourseSwitcherBar';
import { useCourseProgress } from '../../hooks/useCourseProgress';
import { useLmsAuth } from '../../context/LmsAuthContext';
import { getAcademicSubjects } from '../../data/academicData';
import { Link } from '../../router/RouterContext';
import { usePageMetadata } from '../../hooks/usePageMetadata';

export function CoursesPage() {
  usePageMetadata({
    title: 'Courses & Subjects | Academics | Hemant Kumar Kushwaha',
    description:
      'Protected university courses taught by Hemant Kumar Kushwaha — Generative AI Theory (CSE407) and Generative AI Lab (CSE407P).',
  });

  const { isAuthenticated } = useLmsAuth();
  const { theoryMetrics, labMetrics } = useCourseProgress();
  const otherSubjects = getAcademicSubjects();

  const breadcrumbs = [
    { label: 'Academics', href: '/academics' },
    { label: 'Courses & Subjects', href: '/academics/courses', isCurrent: true },
  ];

  return (
    <div className="space-y-12 sm:space-y-16 pb-20">
      <header className="border-b border-stone-200/80 bg-stone-100/40 py-10 sm:py-14">
        <Container size="xl">
          <div className="space-y-5">
            <AcademicBreadcrumbs items={breadcrumbs} />

            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
              <div className="max-w-3xl space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-stone-500 uppercase tracking-wider">
                  <span>Academics &middot; Courses &amp; Subjects</span>
                  <span aria-hidden="true">&bull;</span>
                  <span>B.Tech DS CEC &middot; 2026–2027</span>
                </div>
                <h1 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-medium tracking-tight text-stone-950">
                  Generative AI Learning Hub
                </h1>
                <p className="text-base text-stone-600 leading-relaxed max-w-2xl">
                  Protected university learning portal for enrolled students. Access calendar-scheduled lectures, view-only notes and slides, mandatory lecture and unit assessments, and separate laboratory practicals after signing in.
                </p>
              </div>

              <CourseSwitcherBar active="hub" hideAuthLinksWhenSignedOut />
            </div>
          </div>
        </Container>
      </header>

      <Container size="xl">
        <div className="space-y-14">
          {!isAuthenticated ? (
            <section
              aria-labelledby="locked-portal-heading"
              className="rounded-xl border border-stone-200 bg-white p-6 sm:p-10 space-y-6"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="space-y-2.5 max-w-2xl">
                  <div className="inline-flex items-center gap-2 text-xs font-mono font-medium uppercase tracking-wider text-stone-700 bg-stone-100 border border-stone-200 rounded px-2.5 py-1">
                    <Lock className="w-3.5 h-3.5 text-stone-600" aria-hidden="true" />
                    <span>Protected Student &amp; Faculty Access</span>
                  </div>
                  <h2
                    id="locked-portal-heading"
                    className="font-serif text-2xl sm:text-3xl font-medium text-stone-950"
                  >
                    CSE407 (Theory) &amp; CSE407P (Laboratory) Portal
                  </h2>
                  <p className="text-sm text-stone-600 leading-relaxed">
                    To protect course study materials, view-only presentations, personal revision notes, and student assessment records, please sign in through your designated portal. Enrolled students use Student Login; course faculty and administrators use Faculty Login.
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
                  <Link
                    href="/student/login"
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-stone-900 text-white text-sm font-medium hover:bg-stone-800 transition-colors whitespace-nowrap"
                  >
                    <GraduationCap className="w-4 h-4" aria-hidden="true" />
                    <span>Student Login</span>
                  </Link>
                  <Link
                    href="/faculty/login"
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg border border-stone-300 bg-white text-stone-800 text-sm font-medium hover:bg-stone-50 hover:border-stone-400 transition-colors whitespace-nowrap"
                  >
                    <ShieldCheck className="w-4 h-4 text-stone-600" aria-hidden="true" />
                    <span>Faculty Login</span>
                  </Link>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-4 border-t border-stone-100">
                <div className="rounded-lg border border-stone-200 bg-stone-50/70 p-5 space-y-2">
                  <span className="font-mono text-xs font-semibold text-stone-900">
                    CSE407 &middot; Theory &middot; Credits 3-0-0-3 &middot; Section A
                  </span>
                  <h3 className="font-serif text-xl font-medium text-stone-950">
                    Generative AI — Theory
                  </h3>
                  <p className="text-xs text-stone-600">
                    5 syllabus units, 45 IST calendar-scheduled lectures, view-only notes &amp; slide decks, 45 lecture tests, and 5 unit-end tests.
                  </p>
                </div>

                <div className="rounded-lg border border-stone-200 bg-stone-50/70 p-5 space-y-2">
                  <span className="font-mono text-xs font-semibold text-stone-900">
                    CSE407P &middot; Laboratory &middot; Credits 0-0-2-1 &middot; Section A1
                  </span>
                  <h3 className="font-serif text-xl font-medium text-stone-950">
                    Generative AI Laboratory
                  </h3>
                  <p className="text-xs text-stone-600">
                    12-week hands-on practical syllabus, 15 scheduled lab sessions, safety &amp; equipment guide, practical assessments, and capstone evaluation.
                  </p>
                </div>
              </div>
            </section>
          ) : (
            <section aria-labelledby="genai-courses-heading" className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-stone-200">
                <div>
                  <h2
                    id="genai-courses-heading"
                    className="font-serif text-2xl sm:text-3xl font-medium text-stone-950"
                  >
                    Generative AI — Theory &amp; Laboratory
                  </h2>
                  <p className="text-sm text-stone-600 mt-1">
                    Select either course workspace below. Metadata, credits, calendar schedules, assessments, and progress are kept strictly separate.
                  </p>
                </div>
                <span className="font-mono text-xs text-stone-500">
                  Faculty: Mr. Hemant Kr. Kushwaha
                </span>
              </div>

              <CourseOverviewCards
                theoryStudiedCount={theoryMetrics.studiedCount}
                theoryTotalCount={theoryMetrics.totalLectures}
                theoryPercent={theoryMetrics.progressPercent}
                labStudiedCount={labMetrics.studiedCount}
                labTotalCount={labMetrics.totalLabs}
                labPercent={labMetrics.progressPercent}
              />
            </section>
          )}

          {/* Other Public Academic Subjects (from /academics/lectures) */}
          {otherSubjects.length > 0 && (
            <section aria-labelledby="other-subjects-heading" className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-stone-200">
                <div>
                  <h2
                    id="other-subjects-heading"
                    className="font-serif text-2xl font-medium text-stone-950"
                  >
                    Additional Lecture Subjects
                  </h2>
                  <p className="text-sm text-stone-600 mt-1">
                    Structured lecture syllabi and unit breakdowns available under Academics &rarr; Lectures.
                  </p>
                </div>
                <Link
                  href="/academics/lectures"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-900 hover:text-stone-600"
                >
                  <GraduationCap className="w-4 h-4 text-stone-500" aria-hidden="true" />
                  <span>Browse All Lectures</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Link>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {otherSubjects.map((subject) => (
                  <Card
                    key={subject.id}
                    className="p-5 sm:p-6 flex flex-col justify-between hover:border-stone-400 transition-colors"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between text-xs font-mono text-stone-500">
                        <span>{subject.code ?? 'Course'}</span>
                        <BookOpen className="w-4 h-4 text-stone-400" aria-hidden="true" />
                      </div>
                      <h3 className="font-serif text-xl font-medium text-stone-950">
                        <Link
                          href={`/academics/lectures/${subject.slug}`}
                          className="hover:text-stone-700"
                        >
                          {subject.title}
                        </Link>
                      </h3>
                      <p className="text-xs sm:text-sm text-stone-600 leading-relaxed line-clamp-3">
                        {subject.description}
                      </p>
                    </div>
                    <div className="pt-4 mt-4 border-t border-stone-100 flex items-center justify-between text-xs">
                      <span className="text-stone-500">
                        {subject.units.length} {subject.units.length === 1 ? 'Unit' : 'Units'}
                      </span>
                      <Link
                        href={`/academics/lectures/${subject.slug}`}
                        className="inline-flex items-center gap-1 font-medium text-stone-900 hover:text-stone-600"
                      >
                        <span>Open Syllabus</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  </Card>
                ))}
              </div>
            </section>
          )}
        </div>
      </Container>
    </div>
  );
}
