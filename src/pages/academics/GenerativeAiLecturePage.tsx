/**
 * Protected Dedicated Lecture Detail Page for CSE407 (Generative AI — Theory)
 * Route: /academics/courses/generative-ai/lecture/:lectureNumber (1..45)
 *
 * Protected behind RequireCourseAuth(CSE407) + backend IST calendar unlock enforcement:
 * - Before scheduled IST date → Locked Upcoming view (blocks notes, PPT, and lecture test)
 * - On/After scheduled IST date → Unlocked view:
 *     * Separate Lecture Materials OR explicit "No separate material has been uploaded for this lecture yet."
 *     * Clearly labeled Unit Resources opening strictly in ProtectedDocumentViewer
 *     * Mandatory Lecture Test card launching AssessmentRunner
 *     * Private Revision Notes synced to the signed-in student account
 */

import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  ClipboardCheck,
  Eye,
  FileText,
  Layers,
  Lock,
  Play,
  Presentation,
  ShieldCheck,
} from 'lucide-react';
import { Container } from '../../components/common/Container';
import { AcademicBreadcrumbs } from '../../components/academics/AcademicBreadcrumbs';
import { CourseSwitcherBar } from '../../components/academics/genai/CourseSwitcherBar';
import { StatusSelector } from '../../components/academics/genai/StatusControl';
import { RequireCourseAuth } from '../../components/academics/genai/RequireCourseAuth';
import { ProtectedDocumentViewer } from '../../components/academics/genai/ProtectedDocumentViewer';
import { AssessmentRunner } from '../../components/academics/genai/AssessmentRunner';
import {
  getTheoryLectureByNumber,
  getTheoryUnitByNumber,
  THEORY_LECTURES,
} from '../../data/generativeAiTheoryData';
import { useCourseProgress } from '../../hooks/useCourseProgress';
import { useLmsAuth } from '../../context/LmsAuthContext';
import { lmsApi, type LmsLectureProtectedPayload } from '../../lib/lmsApi';
import type { ProtectedResourceMapping } from '../../types/lms';
import { Link } from '../../router/RouterContext';
import { usePageMetadata } from '../../hooks/usePageMetadata';

function ProtectedResourceItemCard({
  item,
  onOpen,
}: {
  item: ProtectedResourceMapping;
  onOpen: (item: ProtectedResourceMapping) => void;
}) {
  return (
    <div className="rounded-lg border border-stone-200/90 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-start gap-3 min-w-0">
        <div className="p-2 rounded-md bg-stone-100 shrink-0 mt-0.5">
          {item.resourceType === 'ppt' ? (
            <Presentation className="w-4 h-4 text-stone-600" aria-hidden="true" />
          ) : (
            <FileText className="w-4 h-4 text-stone-600" aria-hidden="true" />
          )}
        </div>
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono text-stone-500">
            <span className="px-1.5 py-0.5 rounded bg-stone-100 border border-stone-200 text-stone-800 font-semibold">
              {item.resourceScope === 'unit'
                ? 'Unit Resource'
                : item.resourceScope === 'lecture'
                  ? 'Lecture Resource'
                  : 'Course Resource'}
            </span>
            {item.shortCode && <span>{item.shortCode}</span>}
            <span>&middot;</span>
            <span>{item.formatLabel}</span>
            {item.pagesOrSlides && <span>&middot; {item.pagesOrSlides}</span>}
          </div>
          <h3 className="font-medium text-sm sm:text-[15px] text-stone-950 leading-snug">
            {item.resourceTitle}
          </h3>
        </div>
      </div>

      <button
        type="button"
        onClick={() => onOpen(item)}
        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-stone-300 bg-stone-50 text-xs font-medium text-stone-900 hover:bg-stone-900 hover:text-white hover:border-stone-900 transition-colors shrink-0 cursor-pointer"
      >
        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Open View-Only</span>
      </button>
    </div>
  );
}

function GenerativeAiLectureContent({ lectureNumber }: { lectureNumber: number }) {
  const { token } = useLmsAuth();
  const lecture = getTheoryLectureByNumber(lectureNumber) ?? THEORY_LECTURES[0];
  const unit = getTheoryUnitByNumber(lecture.unitNumber)!;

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

  const [serverPayload, setServerPayload] = useState<LmsLectureProtectedPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewerResource, setViewerResource] = useState<ProtectedResourceMapping | null>(null);
  const [testOpen, setTestOpen] = useState(false);

  useEffect(() => {
    let active = true;
    if (!token) return;
    setLoading(true);
    lmsApi
      .getLectureProtected(token, lecture.lectureNumber)
      .then((res) => {
        if (active) {
          setServerPayload(res);
          if (!res.locked) {
            markLectureOpened(lecture.lectureNumber);
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, lecture.lectureNumber, markLectureOpened]);

  const handleNoteChange = (field: keyof typeof notes, value: string) => {
    setLectureNotes(lecture.lectureNumber, { [field]: value });
    setJustSaved(true);
    window.setTimeout(() => setJustSaved(false), 1200);
  };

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

  const isLocked = serverPayload?.locked ?? true;

  return (
    <div className="space-y-10 pb-20">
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
                    Actual Date: {serverPayload?.calendar.actualDateISO ?? 'Not yet recorded'}
                  </span>
                  <span>Method: {lecture.teachingMethod}</span>
                </div>
              </div>

              <CourseSwitcherBar active="theory" />
            </div>

            {!loading && !isLocked && (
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
            )}
          </div>
        </Container>
      </header>

      <Container size="xl">
        {loading ? (
          <div className="rounded-xl border border-stone-200 bg-white p-10 text-center text-sm text-stone-500">
            Verifying IST calendar unlock status and lecture resources...
          </div>
        ) : isLocked ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-8 sm:p-10 text-center space-y-4 max-w-2xl mx-auto">
            <div className="mx-auto w-12 h-12 rounded-full bg-white border border-amber-200 flex items-center justify-center text-amber-800">
              <Lock className="w-6 h-6" aria-hidden="true" />
            </div>
            <h2 className="font-serif text-2xl font-medium text-stone-950">
              Lecture {lecture.lectureNumber} is Currently Locked
            </h2>
            <p className="text-sm text-stone-700 leading-relaxed">
              {serverPayload?.lockedMessage ||
                `This lecture is scheduled for ${lecture.plannedDate} (Asia/Kolkata). Study notes, view-only slides, and the lecture assessment remain locked until the official release date or manual faculty release.`}
            </p>
            <div className="pt-2">
              <Link
                href="/academics/courses/generative-ai"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-stone-900 text-white text-xs sm:text-sm font-medium hover:bg-stone-800"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>Return to Course Calendar</span>
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* Main Left Column */}
            <div className="lg:col-span-7 space-y-8">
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

              {/* Strict Lecture-Specific Materials */}
              <section className="space-y-3">
                <h2 className="font-serif text-xl sm:text-2xl font-medium text-stone-950">
                  Dedicated Material for Lecture {lecture.lectureNumber}
                </h2>
                {serverPayload && serverPayload.separateLectureResources.length > 0 ? (
                  <div className="space-y-2.5">
                    {serverPayload.separateLectureResources.map((item) => (
                      <ProtectedResourceItemCard
                        key={item.resourceId}
                        item={item}
                        onOpen={(r) => setViewerResource(r)}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="rounded-lg border border-dashed border-stone-300 bg-stone-50 p-4 text-sm text-stone-600">
                    {serverPayload?.emptySeparateMessage ||
                      'No separate material has been uploaded for this lecture yet.'}
                  </div>
                )}
              </section>

              {/* Clearly Labeled Unit Resources Covering This Lecture */}
              {serverPayload && serverPayload.unitResources.length > 0 && (
                <section className="space-y-3">
                  <div className="space-y-1">
                    <h2 className="font-serif text-xl sm:text-2xl font-medium text-stone-950">
                      Mapped Unit {unit.roman} Resources (View-Only)
                    </h2>
                    <p className="text-xs text-stone-500">
                      These multi-lecture documents and presentations cover this lecture&apos;s topic range and are labeled transparently as Unit Resources.
                    </p>
                  </div>
                  <div className="space-y-2.5">
                    {serverPayload.unitResources.map((item) => (
                      <ProtectedResourceItemCard
                        key={item.resourceId}
                        item={item}
                        onOpen={(r) => setViewerResource(r)}
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* Mandatory Lecture Assessment Card */}
              {serverPayload?.lectureTestSummary && (
                <section className="rounded-xl border border-stone-900/20 bg-stone-50/80 p-5 sm:p-6 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-mono font-semibold text-stone-900 uppercase tracking-wider">
                      <ClipboardCheck className="w-4 h-4" aria-hidden="true" />
                      <span>Mandatory Lecture {lecture.lectureNumber} Assessment</span>
                    </div>
                    <span className="font-mono text-xs text-stone-600">
                      {serverPayload.lectureTestSummary.questionCount} Qs &middot;{' '}
                      {serverPayload.lectureTestSummary.maxMarks} Marks &middot;{' '}
                      {serverPayload.lectureTestSummary.durationMinutes} min
                    </span>
                  </div>

                  <h3 className="font-serif text-xl font-medium text-stone-950">
                    {serverPayload.lectureTestSummary.title}
                  </h3>

                  {serverPayload.lectureTestSummary.isPublished &&
                  serverPayload.lectureTestSummary.approvalStatus === 'faculty_approved' ? (
                    <button
                      type="button"
                      onClick={() => setTestOpen(true)}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-stone-900 text-white text-xs sm:text-sm font-medium hover:bg-stone-800 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Take Lecture {lecture.lectureNumber} Test</span>
                    </button>
                  ) : (
                    <div className="inline-flex items-center gap-2 text-xs font-mono text-amber-900 bg-amber-50 border border-amber-200 rounded px-3 py-2">
                      <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Draft test prepared — awaiting faculty approval before student release.</span>
                    </div>
                  )}
                </section>
              )}
            </div>

            {/* Right Column: Private Account-Synced Revision Notes */}
            <aside className="lg:col-span-5">
              <div className="rounded-xl border border-stone-200 bg-white p-5 sm:p-6 space-y-5 lg:sticky lg:top-24">
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-stone-100">
                  <div>
                    <h2 className="font-serif text-xl font-medium text-stone-950">
                      My Private Revision Notes
                    </h2>
                    <p className="text-xs text-emerald-800 mt-0.5 inline-flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                      <span>Private &amp; synced to your student account</span>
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
                      className="w-full rounded-lg border border-stone-200 bg-stone-50/70 p-3 text-sm text-stone-900 focus:outline-none focus:bg-white focus:border-stone-400"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-stone-800">Questions I still have</span>
                    <textarea
                      rows={2}
                      value={notes.questions}
                      onChange={(e) => handleNoteChange('questions', e.target.value)}
                      placeholder="List doubts to ask in class or office hours..."
                      className="w-full rounded-lg border border-stone-200 bg-stone-50/70 p-3 text-sm text-stone-900 focus:outline-none focus:bg-white focus:border-stone-400"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-stone-800">Topics to revise</span>
                    <textarea
                      rows={2}
                      value={notes.toRevise}
                      onChange={(e) => handleNoteChange('toRevise', e.target.value)}
                      placeholder="Concepts or derivations to revisit before FAT / SAT / ESE..."
                      className="w-full rounded-lg border border-stone-200 bg-stone-50/70 p-3 text-sm text-stone-900 focus:outline-none focus:bg-white focus:border-stone-400"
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
                      placeholder="Key architectures, equations, or worked examples..."
                      className="w-full rounded-lg border border-stone-200 bg-stone-50/70 p-3 text-sm text-stone-900 focus:outline-none focus:bg-white focus:border-stone-400"
                    />
                  </label>
                </div>
              </div>
            </aside>
          </div>
        )}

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

      {viewerResource && (
        <ProtectedDocumentViewer
          resourceId={viewerResource.resourceId}
          lectureNumber={lecture.lectureNumber}
          fallbackTitle={viewerResource.resourceTitle}
          onClose={() => setViewerResource(null)}
        />
      )}

      {testOpen && serverPayload?.lectureTestSummary && (
        <AssessmentRunner
          testId={serverPayload.lectureTestSummary.id}
          onClose={() => setTestOpen(false)}
        />
      )}
    </div>
  );
}

export function GenerativeAiLecturePage({ lectureNumber }: { lectureNumber: number }) {
  const lecture = getTheoryLectureByNumber(lectureNumber) ?? THEORY_LECTURES[0];
  usePageMetadata({
    title: `Lecture ${lecture.lectureNumber}: ${lecture.topic} | CSE407 | Hemant Kumar Kushwaha`,
    description: `Protected CSE407 Generative AI Lecture ${lecture.lectureNumber} workspace with view-only notes, slides, and mandatory lecture assessment.`,
  });

  return (
    <RequireCourseAuth courseCode="CSE407">
      <GenerativeAiLectureContent lectureNumber={lectureNumber} />
    </RequireCourseAuth>
  );
}
