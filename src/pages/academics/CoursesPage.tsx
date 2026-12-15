/**
 * Courses & Subjects Hub Page
 * Route: /academics/courses
 *
 * Displays the Generative AI Interactive Learning Hub with two distinct course cards:
 *   Card A — Generative AI — Theory (CSE407, 3-0-0-3, Section A)
 *   Card B — Generative AI Lab (CSE407P, 0-0-2-1, Section A1)
 * plus a cross-link to other active lecture subjects under /academics/lectures.
 */

import { ArrowRight, BookOpen, GraduationCap } from 'lucide-react';
import { Container } from '../../components/common/Container';
import { Card } from '../../components/common/Card';
import { AcademicBreadcrumbs } from '../../components/academics/AcademicBreadcrumbs';
import { CourseOverviewCards } from '../../components/academics/genai/CourseOverviewCards';
import { CourseSwitcherBar } from '../../components/academics/genai/CourseSwitcherBar';
import { useCourseProgress } from '../../hooks/useCourseProgress';
import { getAcademicSubjects } from '../../data/academicData';
import { Link } from '../../router/RouterContext';
import { usePageMetadata } from '../../hooks/usePageMetadata';

export function CoursesPage() {
  usePageMetadata({
    title: 'Courses & Subjects | Academics | Hemant Kumar Kushwaha',
    description:
      'Interactive university courses taught by Hemant Kumar Kushwaha — featuring Generative AI Theory (CSE407) and Generative AI Lab (CSE407P).',
  });

  const { theoryMetrics, labMetrics } = useCourseProgress();
  const otherSubjects = getAcademicSubjects();

  const breadcrumbs = [
    { label: 'Academics', href: '/academics' },
    { label: 'Courses & Subjects', href: '/academics/courses', isCurrent: true },
  ];

  return (
    <div className="space-y-12 sm:space-y-16 pb-20">
      {/* Header */}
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
                  Follow your university coursework lecture by lecture, open verified notes and slides, track your own progress, and prepare for laboratory sessions. Theory (CSE407) and Laboratory (CSE407P) are maintained as separate academic workspaces.
                </p>
              </div>

              <CourseSwitcherBar active="hub" />
            </div>
          </div>
        </Container>
      </header>

      {/* Main Content */}
      <Container size="xl">
        <div className="space-y-14">
          {/* Generative AI: Two Separate Course Cards (Theory + Lab) */}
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
                  Select either course space below. Metadata, credits, outcomes, and progress tracking are kept strictly separate.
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

          {/* Other Active Academic Subjects (from /academics/lectures) */}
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
