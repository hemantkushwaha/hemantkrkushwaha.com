/**
 * Dedicated Lecture Detail Page for CSE407 (Generative AI — Theory)
 * Route: /academics/courses/generative-ai/lecture/:lectureNumber (1..45)
 *
 * Features:
 * - Authoritative metadata: Lecture #, Planned Date, Actual Date (not yet recorded),
 *   Unit, CO, Bloom's level, Teaching Method
 * - Interactive 4-state status selector (Not Started, In Progress, Studied, Needs Revision)
 * - Topic-matched Lecture Notes, PPTs, References, and Case Studies (only relevant resources)
 * - Structured personal revision notes saved in localStorage:
 *     1. What I understood
 *     2. Questions I still have
 *     3. Topics to revise
 *     4. Important examples / formulas
 * - Seamless Previous / Next Lecture, Back to Unit, and Return to Dashboard navigation
 */

import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, Calendar, Check, HardDrive, Layers } from 'lucide-react';
import { Container } from '../../components/common/Container';
import { AcademicBreadcrumbs } from '../../components/academics/AcademicBreadcrumbs';
import { CourseSwitcherBar } from '../../components/academics/genai/CourseSwitcherBar';
import { StatusSelector } from '../../components/academics/genai/StatusControl';
import { ResourceRow } from '../../components/academics/genai/ResourceRow';
import {
  getTheoryLectureByNumber,
  getTheoryUnitByNumber,
  THEORY_LECTURES,
} from '../../data/generativeAiTheoryData';
import { getResourcesForLecture } from '../../data/generativeAiResources';
import { useCourseProgress } from '../../hooks/useCourseProgress';
import { Link } from '../../router/RouterContext';
import { usePageMetadata } from '../../hooks/usePageMetadata';

export function GenerativeAiLecturePage({ lectureNumber }: { lectureNumber: number }) {
  const lecture = getTheoryLectureByNumber(lectureNumber) ?? THEORY_LECTURES[0];
  const unit = getTheoryUnitByNumber(lecture.unitNumber)!;
  const mappedResources = getResourcesForLecture(lecture.lectureNumber);

  const notesDocs = mappedResources.filter((r) => r.type === 'lecture_note');
  const pptDecks = mappedResources.filter((r) => r.type === 'ppt');
  const refsAndCases = mappedResources.filter(
    (r) =>
      r.type === 'reference_material' ||
      r.type === 'external_reference' ||
      r.type === 'case_study' ||
      r.type === 'quiz'
  );

  const {
    getLectureStatus,
    getLectureNotes,
    setLectureStatus,
    setLectureNotes,
    markLectureOpened,
  } = useCourseProgress();

  const status = getLectureStatus(lecture.lectureNumber);
  const notes = getLectureNotes(lecture.lectureNumber);
  const [justSaved, setJustSaved] = useState(false);

  // Track last opened lecture for Continue Learning (does NOT alter completion status)
  useEffect(() => {
    markLectureOpened(lecture.lectureNumber);
  }, [lecture.lectureNumber, markLectureOpened]);

  const handleNoteChange = (field: keyof typeof notes, value: string) => {
    setLectureNotes(lecture.lectureNumber, { [field]: value });
    setJustSaved(true);
    window.setTimeout(() => setJustSaved(false), 1200);
  };

  usePageMetadata({
    title: `Lecture ${lecture.lectureNumber}: ${lecture.topic} | CSE407 | Hemant Kumar Kushwaha`,
    description: `CSE407 Generative AI Lecture ${lecture.lectureNumber} (Unit ${lecture.unitRoman}): ${lecture.topic}. Access mapped notes, slides, and personal revision workspace.`,
  });

  const prevLecture = getTheoryLectureByNumber(lecture.lectureNumber - 1);
  const nextLecture = getTheoryLectureByNumber(lecture.lectureNumber + 1);

  const breadcrumbs = [
    { label: 'Academics', href: '/academics' },
    { label: 'Courses & Subjects', href: '/academics/courses' },
    { label: 'Generative AI (CSE407)', href: '/academics/courses/generative-ai' },
    { label: `Unit ${unit.roman}`, href: `/academics/courses/generative-ai/unit/${unit.slug}` },
    {
      label: `Lecture ${lecture.lectureNumber}`,
      href: `/academics/courses/generative-ai/lecture/${lecture.lectureNumber}`,
      isCurrent: true,
    },
  ];

  return (
    <div className="space-y-10 pb-20">
      {/* Header */}
      <header className="border-b border-stone-200/80 bg-stone-100/40 py-9 sm:py-11">
        <Container size="xl">
          <div className="space-y-5">
            <AcademicBreadcrumbs items={breadcrumbs} />

            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
              <div className="space-y-3 max-w-3xl">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono text-stone-600">
                  <span className="font-semibold text-stone-950 tabular-nums">
                    Lecture {String(lecture.lectureNumber).padStart(2, '0')} of {THEORY_LECTURES.length}
                  </span>
                  <span aria-hidden="true">&middot;</span>
                  <span>Unit {lecture.unitRoman}</span>
                  <span aria-hidden="true">&middot;</span>
                  <span>{lecture.coMapped}</span>
                  <span aria-hidden="true">&middot;</span>
                  <span>
                    Bloom&apos;s Level {lecture.bloomsLevel} ({lecture.bloomsLabel})
                  </span>
                  {lecture.isExtraLecture && (
                    <>
                      <span aria-hidden="true">&middot;</span>
                      <span className="font-semibold text-stone-800">Extra Lecture</span>
                    </>
                  )}
                </div>

                <h1 className="font-serif text-3xl sm:text-4xl font-medium tracking-tight text-stone-950 leading-tight">
                  {lecture.topic}
                </h1>

                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs sm:text-sm text-stone-600">
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <Calendar className="w-4 h-4 text-stone-400" aria-hidden="true" />
                    <span>Planned Date: {lecture.plannedDate}</span>
                  </span>
                  <span className="text-stone-500">
                    Actual Delivery Date: {lecture.actualDate ?? 'Not yet recorded'}
                  </span>
                  <span>Teaching Method: {lecture.teachingMethod}</span>
                </div>
              </div>

              <CourseSwitcherBar active="theory" />
            </div>

            {/* Study Status Control */}
            <div className="pt-4 border-t border-stone-200/70 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs font-medium text-stone-700">Your Study Status:</span>
                <StatusSelector
                  status={status}
                  onChange={(next) => setLectureStatus(lecture.lectureNumber, next)}
                />
              </div>

              <Link
                href={`/academics/courses/generative-ai/unit/${unit.slug}`}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-700 hover:text-stone-950"
              >
                <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Unit {unit.roman}: {unit.title}</span>
              </Link>
            </div>
          </div>
        </Container>
      </header>

      <Container size="xl">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Main Left Column: Concept Guide + Mapped Resources */}
          <div className="lg:col-span-7 space-y-8">
            {/* Study Focus & Key Concepts */}
            <section className="rounded-xl border border-stone-200 bg-white p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-2 text-xs font-mono text-stone-500 uppercase tracking-wider">
                <BookOpen className="w-4 h-4 text-stone-500" aria-hidden="true" />
                <span>Lecture Study Focus</span>
              </div>
              <p className="text-sm sm:text-base text-stone-700 leading-relaxed">
                {lecture.studyFocus}
              </p>

              <div className="pt-2 space-y-2">
                <h2 className="text-xs font-mono uppercase tracking-wider text-stone-500">
                  Core Concepts to Master
                </h2>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm text-stone-800">
                  {lecture.keyConcepts.map((concept) => (
                    <li
                      key={concept}
                      className="rounded-lg bg-stone-50 border border-stone-200/70 px-3 py-2 text-xs sm:text-sm"
                    >
                      {concept}
                    </li>
                  ))}
                </ul>
              </div>
            </section>

            {/* Mapped Lecture Notes */}
            <section className="space-y-3">
              <h2 className="font-serif text-xl sm:text-2xl font-medium text-stone-950">
                Relevant Lecture Notes
              </h2>
              {notesDocs.length > 0 ? (
                <div className="space-y-2.5">
                  {notesDocs.map((res) => (
                    <ResourceRow key={res.id} resource={res} />
                  ))}
                </div>
              ) : (
                <p className="text-sm text-stone-500">Resource link pending for this lecture.</p>
              )}
            </section>

            {/* Mapped Presentations */}
            <section className="space-y-3">
              <h2 className="font-serif text-xl sm:text-2xl font-medium text-stone-950">
                Relevant Presentation Slides (PPT)
              </h2>
              {pptDecks.length > 0 ? (
                <div className="space-y-2.5">
                  {pptDecks.map((res) => (
                    <ResourceRow key={res.id} resource={res} />
                  ))}
                </div>
              ) : (
                <p className="text-sm text-stone-500">Resource link pending for this lecture.</p>
              )}
            </section>

            {/* Supporting References / Quizzes / Case Studies */}
            {refsAndCases.length > 0 && (
              <section className="space-y-3">
                <h2 className="font-serif text-xl sm:text-2xl font-medium text-stone-950">
                  Supporting References &amp; Practice
                </h2>
                <div className="space-y-2.5">
                  {refsAndCases.map((res) => (
                    <ResourceRow key={res.id} resource={res} compact />
                  ))}
                </div>
              </section>
            )}
          </div>

          {/* Right Column: Personal Study & Revision Notes */}
          <aside className="lg:col-span-5">
            <div className="rounded-xl border border-stone-200 bg-white p-5 sm:p-6 space-y-5 lg:sticky lg:top-24">
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-stone-100">
                <div>
                  <h2 className="font-serif text-xl font-medium text-stone-950">
                    My Revision Notes
                  </h2>
                  <p className="text-xs text-stone-500 mt-0.5 inline-flex items-center gap-1.5">
                    <HardDrive className="w-3.5 h-3.5 text-stone-400" aria-hidden="true" />
                    <span>Saved automatically in this browser</span>
                  </p>
                </div>
                {justSaved && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Saved</span>
                  </span>
                )}
              </div>

              <div className="space-y-4">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-stone-800">What I understood</span>
                  <textarea
                    rows={3}
                    value={notes.understood}
                    onChange={(e) => handleNoteChange('understood', e.target.value)}
                    placeholder="Summarize the key intuition in your own words..."
                    className="w-full rounded-lg border border-stone-200 bg-stone-50/70 p-3 text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:bg-white focus:border-stone-400"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-stone-800">Questions I still have</span>
                  <textarea
                    rows={2}
                    value={notes.questions}
                    onChange={(e) => handleNoteChange('questions', e.target.value)}
                    placeholder="List doubts to ask in class or office hours..."
                    className="w-full rounded-lg border border-stone-200 bg-stone-50/70 p-3 text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:bg-white focus:border-stone-400"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-stone-800">Topics to revise</span>
                  <textarea
                    rows={2}
                    value={notes.toRevise}
                    onChange={(e) => handleNoteChange('toRevise', e.target.value)}
                    placeholder="Concepts or derivations to revisit before FAT / SAT / ESE..."
                    className="w-full rounded-lg border border-stone-200 bg-stone-50/70 p-3 text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:bg-white focus:border-stone-400"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-stone-800">
                    Important examples &amp; formulas
                  </span>
                  <textarea
                    rows={2}
                    value={notes.examples}
                    onChange={(e) => handleNoteChange('examples', e.target.value)}
                    placeholder="Key architectures, equations, or numerical worked examples..."
                    className="w-full rounded-lg border border-stone-200 bg-stone-50/70 p-3 text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:bg-white focus:border-stone-400"
                  />
                </label>
              </div>
            </div>
          </aside>
        </div>

        {/* Bottom Prev / Unit / Dashboard / Next Navigation */}
        <nav
          aria-label="Lecture navigation"
          className="mt-12 pt-6 border-t border-stone-200 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4"
        >
          <div>
            {prevLecture ? (
              <Link
                href={`/academics/courses/generative-ai/lecture/${prevLecture.lectureNumber}`}
                className="inline-flex items-center gap-2 text-sm font-medium text-stone-800 hover:text-stone-950"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  Lecture {prevLecture.lectureNumber}: {prevLecture.topic}
                </span>
              </Link>
            ) : (
              <span className="text-xs font-mono text-stone-400">Start of Lesson Plan</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs font-medium">
            <Link
              href={`/academics/courses/generative-ai/unit/${unit.slug}`}
              className="text-stone-600 hover:text-stone-950"
            >
              Back to Unit {unit.roman}
            </Link>
            <span className="text-stone-300" aria-hidden="true">|</span>
            <Link
              href="/academics/courses/generative-ai"
              className="text-stone-600 hover:text-stone-950"
            >
              Course Dashboard
            </Link>
          </div>

          <div className="sm:text-right">
            {nextLecture ? (
              <Link
                href={`/academics/courses/generative-ai/lecture/${nextLecture.lectureNumber}`}
                className="inline-flex items-center gap-2 text-sm font-medium text-stone-900 hover:text-stone-600"
              >
                <span>
                  Lecture {nextLecture.lectureNumber}: {nextLecture.topic}
                </span>
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </Link>
            ) : (
              <span className="text-xs font-mono text-stone-400">End of Lesson Plan</span>
            )}
          </div>
        </nav>
      </Container>
    </div>
  );
}
