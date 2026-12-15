/**
 * Dedicated Unit Workspace Page for CSE407 (Generative AI — Theory)
 * Route: /academics/courses/generative-ai/unit/:unitSlug (unit-1 .. unit-5)
 *
 * Displays:
 * - Official syllabus description, contact hours, COs, and unit progress bar
 * - All lectures in this unit with status toggles & quick links
 * - Unit-scoped Lecture Notes, PPTs, External References, Assignments, Case Studies & Mini Projects
 */

import { ArrowLeft, ArrowRight, BookOpen, FileText, Presentation } from 'lucide-react';
import { Container } from '../../components/common/Container';
import { AcademicBreadcrumbs } from '../../components/academics/AcademicBreadcrumbs';
import { CourseSwitcherBar } from '../../components/academics/genai/CourseSwitcherBar';
import { LectureRowCard } from '../../components/academics/genai/LectureRowCard';
import { ResourceRow } from '../../components/academics/genai/ResourceRow';
import {
  getTheoryLecturesByUnit,
  getTheoryUnitBySlug,
  THEORY_ASSIGNMENTS,
  THEORY_CASE_STUDIES,
  THEORY_MINI_PROJECTS,
  THEORY_UNITS,
} from '../../data/generativeAiTheoryData';
import { getResourcesForUnit } from '../../data/generativeAiResources';
import { useCourseProgress } from '../../hooks/useCourseProgress';
import { Link } from '../../router/RouterContext';
import { usePageMetadata } from '../../hooks/usePageMetadata';

export function GenerativeAiUnitPage({ unitSlug }: { unitSlug: string }) {
  const unit = getTheoryUnitBySlug(unitSlug) ?? THEORY_UNITS[0];
  const lectures = getTheoryLecturesByUnit(unit.unitNumber);
  const unitResources = getResourcesForUnit(unit.unitNumber);

  const unitNotes = unitResources.filter((r) => r.type === 'lecture_note');
  const unitPpts = unitResources.filter((r) => r.type === 'ppt');
  const unitRefs = unitResources.filter(
    (r) => r.type === 'reference_material' || r.type === 'external_reference'
  );
  const unitAssignments = THEORY_ASSIGNMENTS.filter((a) => a.unitNumber === unit.unitNumber);
  const unitCaseStudies = THEORY_CASE_STUDIES.filter((cs) =>
    cs.unitsCovered.includes(unit.unitNumber)
  );
  const unitMiniProjects = THEORY_MINI_PROJECTS.filter((mp) =>
    mp.unitsCovered.includes(unit.unitNumber)
  );

  const { theoryMetrics, getLectureStatus, setLectureStatus } = useCourseProgress();
  const unitMetric = theoryMetrics.unitMetrics.find((m) => m.unitNumber === unit.unitNumber);

  usePageMetadata({
    title: `Unit ${unit.roman}: ${unit.title} | CSE407 Generative AI | Hemant Kumar Kushwaha`,
    description: `Unit ${unit.roman} workspace for CSE407 Generative AI (${unit.hours} hours): lectures, verified notes, slides, assignments, and references.`,
  });

  const breadcrumbs = [
    { label: 'Academics', href: '/academics' },
    { label: 'Courses & Subjects', href: '/academics/courses' },
    { label: 'Generative AI (CSE407)', href: '/academics/courses/generative-ai' },
    {
      label: `Unit ${unit.roman}`,
      href: `/academics/courses/generative-ai/unit/${unit.slug}`,
      isCurrent: true,
    },
  ];

  const prevUnit = THEORY_UNITS.find((u) => u.unitNumber === unit.unitNumber - 1);
  const nextUnit = THEORY_UNITS.find((u) => u.unitNumber === unit.unitNumber + 1);

  return (
    <div className="space-y-12 pb-20">
      {/* Header */}
      <header className="border-b border-stone-200/80 bg-stone-100/40 py-10 sm:py-12">
        <Container size="xl">
          <div className="space-y-5">
            <AcademicBreadcrumbs items={breadcrumbs} />

            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
              <div className="space-y-3 max-w-3xl">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono text-stone-600">
                  <span className="font-semibold text-stone-950">CSE407 · Unit {unit.roman}</span>
                  <span aria-hidden="true">&middot;</span>
                  <span>{unit.hours} Contact Hours</span>
                  <span aria-hidden="true">&middot;</span>
                  <span>
                    Lectures {unit.lectureRange[0]}–{unit.lectureRange[1]}
                  </span>
                  <span aria-hidden="true">&middot;</span>
                  <span>Primary {unit.primaryCOs.join(', ')}</span>
                </div>

                <h1 className="font-serif text-3xl sm:text-4xl font-medium tracking-tight text-stone-950">
                  Unit {unit.roman}: {unit.title}
                </h1>

                <p className="text-sm sm:text-base text-stone-600 leading-relaxed">
                  {unit.officialSyllabusText}
                </p>
              </div>

              <CourseSwitcherBar active="theory" />
            </div>

            {/* Unit Switcher Strip */}
            <nav
              aria-label="Switch syllabus unit"
              className="flex flex-wrap items-center gap-1.5 pt-3 border-t border-stone-200/70"
            >
              {THEORY_UNITS.map((u) => (
                <Link
                  key={u.slug}
                  href={`/academics/courses/generative-ai/unit/${u.slug}`}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                    u.slug === unit.slug
                      ? 'bg-stone-900 text-white'
                      : 'bg-white border border-stone-200 text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  Unit {u.roman}: {u.title.split(' ').slice(0, 3).join(' ')}
                </Link>
              ))}
            </nav>
          </div>
        </Container>
      </header>

      <Container size="xl">
        <div className="space-y-12">
          {/* Unit Progress Bar */}
          {unitMetric && (
            <div className="rounded-xl border border-stone-200 bg-white p-5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-stone-900">
                  Unit {unit.roman} Study Progress
                </span>
                <span className="font-mono text-stone-600 tabular-nums">
                  {unitMetric.studied} studied &middot; {unitMetric.inProgress} in progress &middot;{' '}
                  {unitMetric.needsRevision} needs revision ({unitMetric.percent}%)
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-stone-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-stone-900 transition-all duration-300"
                  style={{ width: `${unitMetric.percent}%` }}
                />
              </div>
            </div>
          )}

          {/* Unit Lectures */}
          <section aria-labelledby="unit-lectures-heading" className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2
                id="unit-lectures-heading"
                className="font-serif text-2xl font-medium text-stone-950"
              >
                Unit {unit.roman} Lectures ({lectures.length})
              </h2>
              <Link
                href="/academics/courses/generative-ai"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-700 hover:text-stone-950"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Back to Dashboard</span>
              </Link>
            </div>

            <div className="space-y-3">
              {lectures.map((lecture) => (
                <LectureRowCard
                  key={lecture.lectureNumber}
                  lecture={lecture}
                  status={getLectureStatus(lecture.lectureNumber)}
                  onStatusChange={(next) => setLectureStatus(lecture.lectureNumber, next)}
                  isNextUp={theoryMetrics.nextUpLecture?.lectureNumber === lecture.lectureNumber}
                />
              ))}
            </div>
          </section>

          {/* Unit-Mapped Study Material */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <section className="space-y-3">
              <h2 className="font-serif text-xl font-medium text-stone-950 flex items-center gap-2">
                <FileText className="w-4 h-4 text-stone-600" aria-hidden="true" />
                <span>Unit {unit.roman} Lecture Notes ({unitNotes.length})</span>
              </h2>
              <div className="space-y-2.5">
                {unitNotes.map((note) => (
                  <ResourceRow key={note.id} resource={note} />
                ))}
              </div>
            </section>

            <section className="space-y-3">
              <h2 className="font-serif text-xl font-medium text-stone-950 flex items-center gap-2">
                <Presentation className="w-4 h-4 text-stone-600" aria-hidden="true" />
                <span>Unit {unit.roman} Presentations ({unitPpts.length})</span>
              </h2>
              <div className="space-y-2.5">
                {unitPpts.map((ppt) => (
                  <ResourceRow key={ppt.id} resource={ppt} />
                ))}
              </div>
            </section>
          </div>

          {/* Unit References */}
          {unitRefs.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-serif text-xl font-medium text-stone-950 flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-stone-600" aria-hidden="true" />
                <span>Recommended References for Unit {unit.roman}</span>
              </h2>
              <div className="space-y-2.5">
                {unitRefs.map((ref) => (
                  <ResourceRow key={ref.id} resource={ref} compact />
                ))}
              </div>
            </section>
          )}

          {/* Unit Assignments, Case Studies & Mini Projects */}
          {(unitAssignments.length > 0 || unitCaseStudies.length > 0 || unitMiniProjects.length > 0) && (
            <section className="space-y-5">
              <h2 className="font-serif text-2xl font-medium text-stone-950">
                Applied Practice for Unit {unit.roman}
              </h2>

              {unitAssignments.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-xs font-mono uppercase tracking-wider text-stone-500">
                    Assignment Problems
                  </h3>
                  {unitAssignments.map((a) => (
                    <div
                      key={a.id}
                      className="rounded-xl border border-stone-200 bg-white p-5 space-y-2"
                    >
                      <div className="flex flex-wrap items-center gap-x-2.5 text-xs font-mono text-stone-500">
                        <span className="font-semibold text-stone-900">
                          Assignment {a.assignmentNumber}
                        </span>
                        <span aria-hidden="true">&middot;</span>
                        <span>{a.coMapped}</span>
                        <span aria-hidden="true">&middot;</span>
                        <span>Bloom&apos;s {a.bloomsLevel}</span>
                        <span aria-hidden="true">&middot;</span>
                        <span>Due: {a.submissionDate}</span>
                      </div>
                      <p className="text-sm text-stone-800 leading-relaxed">{a.problemStatement}</p>
                    </div>
                  ))}
                </div>
              )}

              {(unitCaseStudies.length > 0 || unitMiniProjects.length > 0) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {unitCaseStudies.map((cs) => (
                    <div
                      key={cs.id}
                      className="rounded-xl border border-stone-200 bg-white p-5 space-y-2"
                    >
                      <span className="font-mono text-xs text-stone-500">
                        Case Study &middot; {cs.coMapped}
                      </span>
                      <h4 className="font-serif text-lg font-medium text-stone-950">{cs.title}</h4>
                      <p className="text-sm text-stone-600 leading-relaxed">{cs.learningObjective}</p>
                      <p className="text-xs text-stone-500">Tools: {cs.toolsAndStack}</p>
                    </div>
                  ))}
                  {unitMiniProjects.map((mp) => (
                    <div
                      key={mp.id}
                      className="rounded-xl border border-stone-200 bg-white p-5 space-y-2"
                    >
                      <span className="font-mono text-xs text-stone-500">
                        Mini Project &middot; {mp.teamSize} &middot; {mp.duration}
                      </span>
                      <h4 className="font-serif text-lg font-medium text-stone-950">{mp.title}</h4>
                      <p className="text-sm text-stone-600 leading-relaxed">{mp.objective}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Unit Navigation Footer */}
          <div className="pt-6 border-t border-stone-200 flex flex-wrap items-center justify-between gap-4">
            {prevUnit ? (
              <Link
                href={`/academics/courses/generative-ai/unit/${prevUnit.slug}`}
                className="inline-flex items-center gap-2 text-sm font-medium text-stone-800 hover:text-stone-950"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>
                  Unit {prevUnit.roman}: {prevUnit.title}
                </span>
              </Link>
            ) : (
              <Link
                href="/academics/courses/generative-ai"
                className="inline-flex items-center gap-2 text-sm font-medium text-stone-800 hover:text-stone-950"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>Return to Course Dashboard</span>
              </Link>
            )}

            {nextUnit && (
              <Link
                href={`/academics/courses/generative-ai/unit/${nextUnit.slug}`}
                className="inline-flex items-center gap-2 text-sm font-medium text-stone-900 hover:text-stone-600"
              >
                <span>
                  Unit {nextUnit.roman}: {nextUnit.title}
                </span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            )}
          </div>
        </div>
      </Container>
    </div>
  );
}
