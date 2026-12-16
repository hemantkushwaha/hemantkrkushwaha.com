/**
 * Student-Centric Learning Dashboard for CSE407 (Generative AI — Theory)
 *
 * Upgraded with:
 * - Authenticated account sync indicator (no anonymous browser-only claims)
 * - Official IST Calendar "What's Next?" spotlight (cannot be distorted by student toggles)
 * - Protected View-Only document triggers (NEVER renders raw Google `/edit` links)
 * - Quick link to "My Assessments" dashboard
 */

import { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Eye,
  FileText,
  FlaskConical,
  Lock,
  Presentation,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { Card } from '../../common/Card';
import { Link } from '../../../router/RouterContext';
import { getResourcesForLecture } from '../../../data/generativeAiResources';
import type { LectureStatus } from '../../../types/generativeAiCourse';
import type { LectureCalendarEntry } from '../../../types/lms';
import type { computeLabMetrics, computeTheoryMetrics } from '../../../hooks/useCourseProgress';
import { StatusBadge } from './StatusControl';
import { ProtectedDocumentViewer } from './ProtectedDocumentViewer';

interface LearningDashboardProps {
  theoryMetrics: ReturnType<typeof computeTheoryMetrics>;
  labMetrics: ReturnType<typeof computeLabMetrics>;
  officialWhatsNext?: {
    currentLecture: LectureCalendarEntry | null;
    nextLecture: LectureCalendarEntry | null;
    summaryLabel: string;
  };
  todayIST?: string;
  getLectureStatus: (lectureNumber: number) => LectureStatus;
  onSetLectureStatus: (lectureNumber: number, status: LectureStatus) => void;
}

export function LearningDashboard({
  theoryMetrics,
  labMetrics,
  officialWhatsNext,
  todayIST,
  getLectureStatus,
  onSetLectureStatus,
}: LearningDashboardProps) {
  const [viewerReq, setViewerReq] = useState<{
    resourceId: string;
    lectureNumber: number;
    title: string;
  } | null>(null);

  const spotlightLecture = officialWhatsNext?.currentLecture ?? officialWhatsNext?.nextLecture ?? null;
  const spotlightResources =
    spotlightLecture && spotlightLecture.isUnlocked
      ? getResourcesForLecture(spotlightLecture.lectureNumber)
      : [];
  const nextNote = spotlightResources.find((r) => r.type === 'lecture_note' && r.url);
  const nextPpt = spotlightResources.find((r) => r.type === 'ppt' && r.url);

  return (
    <>
      <section aria-labelledby="learning-journey-heading" className="space-y-8">
        {/* Section Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-stone-200">
          <div className="space-y-1.5 max-w-2xl">
            <h2
              id="learning-journey-heading"
              className="font-serif text-2xl sm:text-3xl font-medium text-stone-950"
            >
              Your Generative AI Learning Journey
            </h2>
            <p className="text-sm sm:text-base text-stone-600">
              Learn lecture by lecture. Track your progress. Complete mandatory assessments. Revisit concepts anytime.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
              <span>Synced to your verified student account</span>
            </span>
            <Link
              href="/academics/courses/generative-ai/assessments"
              className="inline-flex items-center gap-1.5 text-xs font-medium bg-stone-900 text-white rounded-md px-3 py-1.5 hover:bg-stone-800 transition-colors"
            >
              <ClipboardCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>My Assessments</span>
            </Link>
          </div>
        </div>

        {/* 6 Dynamic KPI Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
          {[
            { label: 'Total Planned', value: String(theoryMetrics.totalLectures), sub: 'CSE407 Lectures' },
            { label: 'Studied', value: String(theoryMetrics.studiedCount), sub: 'Marked complete' },
            { label: 'In Progress', value: String(theoryMetrics.inProgressCount), sub: 'Active study' },
            { label: 'Needs Revision', value: String(theoryMetrics.needsRevisionCount), sub: 'In revision queue' },
            { label: 'Remaining', value: String(theoryMetrics.upcomingCount), sub: 'Not yet studied' },
            { label: 'Overall Progress', value: `${theoryMetrics.progressPercent}%`, sub: 'Account synced' },
          ].map((metric) => (
            <div
              key={metric.label}
              className="rounded-xl border border-stone-200/90 bg-white p-4 flex flex-col justify-between gap-1"
            >
              <span className="text-xs font-medium text-stone-500">{metric.label}</span>
              <span className="font-serif text-2xl sm:text-3xl font-medium text-stone-950 tabular-nums">
                {metric.value}
              </span>
              <span className="text-[11px] text-stone-400">{metric.sub}</span>
            </div>
          ))}
        </div>

        {/* Overall Progress Bar */}
        <div className="rounded-xl border border-stone-200/90 bg-white p-5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-stone-900">
              Overall Theory Completion — CSE407 (Academic Year 2026–2027)
            </span>
            <span className="font-mono text-stone-600 tabular-nums">
              {theoryMetrics.studiedCount} of {theoryMetrics.totalLectures} lectures studied (
              {theoryMetrics.progressPercent}%)
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-stone-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-stone-900 transition-all duration-300"
              style={{ width: `${theoryMetrics.progressPercent}%` }}
            />
          </div>
          <p className="text-xs text-stone-500">
            Lectures unlock strictly by the official Asia/Kolkata academic calendar ({todayIST || 'IST'}) and are never auto-marked studied when their date passes.
          </p>
        </div>

        {/* Official IST "What's Next?" + Continue Learning & Lab Card */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Card className="lg:col-span-7 p-6 sm:p-7 flex flex-col justify-between border-stone-900/20">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-mono font-semibold uppercase tracking-widest text-stone-900">
                  Official Schedule &middot; What&apos;s Next (IST)
                </span>
                {spotlightLecture && (
                  <StatusBadge status={getLectureStatus(spotlightLecture.lectureNumber)} />
                )}
              </div>

              {spotlightLecture ? (
                <>
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono text-stone-500">
                      <span className="font-semibold text-stone-900">
                        Lecture {String(spotlightLecture.lectureNumber).padStart(2, '0')}
                      </span>
                      <span aria-hidden="true">&middot;</span>
                      <span>Unit {spotlightLecture.unitRoman}</span>
                      <span aria-hidden="true">&middot;</span>
                      <span>{spotlightLecture.coMapped}</span>
                      <span aria-hidden="true">&middot;</span>
                      <span>Bloom&apos;s {spotlightLecture.bloomsLevel}</span>
                    </div>
                    <h3 className="font-serif text-2xl sm:text-[1.65rem] font-medium text-stone-950 leading-snug">
                      {spotlightLecture.topic}
                    </h3>
                    <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                      {officialWhatsNext?.summaryLabel}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-500 pt-1">
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <Calendar className="w-3.5 h-3.5 text-stone-400" aria-hidden="true" />
                      <span>Planned: {spotlightLecture.plannedDate}</span>
                    </span>
                    <span>
                      Actual: {spotlightLecture.actualDateISO ?? 'Not yet recorded'}
                    </span>
                  </div>
                </>
              ) : (
                <div className="py-4 space-y-2">
                  <h3 className="font-serif text-2xl font-medium text-stone-950">
                    All Planned CSE407 Lectures Reached
                  </h3>
                  <p className="text-sm text-stone-600">
                    All 45 planned lectures are unlocked for revision and assessment completion.
                  </p>
                </div>
              )}
            </div>

            {spotlightLecture && (
              <div className="pt-5 mt-6 border-t border-stone-100 flex flex-wrap items-center gap-2.5">
                {spotlightLecture.isUnlocked ? (
                  <>
                    <Link
                      href={`/academics/courses/generative-ai/lecture/${spotlightLecture.lectureNumber}`}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-stone-900 text-white text-xs sm:text-sm font-medium hover:bg-stone-800 transition-colors"
                    >
                      <span>Open Lecture {spotlightLecture.lectureNumber}</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </Link>

                    {nextNote && (
                      <button
                        type="button"
                        onClick={() =>
                          setViewerReq({
                            resourceId: nextNote.id,
                            lectureNumber: spotlightLecture.lectureNumber,
                            title: nextNote.title,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-stone-300 bg-white text-xs font-medium text-stone-800 hover:bg-stone-50 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5 text-stone-500" aria-hidden="true" />
                        <span>Notes (View-Only)</span>
                        <Eye className="w-3 h-3 text-stone-400" aria-hidden="true" />
                      </button>
                    )}

                    {nextPpt && (
                      <button
                        type="button"
                        onClick={() =>
                          setViewerReq({
                            resourceId: nextPpt.id,
                            lectureNumber: spotlightLecture.lectureNumber,
                            title: nextPpt.title,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-stone-300 bg-white text-xs font-medium text-stone-800 hover:bg-stone-50 cursor-pointer"
                      >
                        <Presentation className="w-3.5 h-3.5 text-stone-500" aria-hidden="true" />
                        <span>{nextPpt.shortCode ?? 'Slides'} (View-Only)</span>
                        <Eye className="w-3 h-3 text-stone-400" aria-hidden="true" />
                      </button>
                    )}
                  </>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs font-mono text-stone-600 bg-stone-100 border border-stone-200 rounded px-3 py-2">
                    <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      Scheduled to unlock on {spotlightLecture.effectiveReleaseDateISO} (Asia/Kolkata)
                    </span>
                  </span>
                )}
              </div>
            )}
          </Card>

          {/* Right Column: Continue Learning + Lab Summary */}
          <div className="lg:col-span-5 flex flex-col gap-5">
            <Card className="p-5 sm:p-6 flex-1 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-mono text-stone-500 uppercase tracking-wider">
                  <Clock className="w-3.5 h-3.5 text-stone-500" aria-hidden="true" />
                  <span>Continue Learning</span>
                </div>

                {theoryMetrics.continueLecture ? (
                  <>
                    <div className="space-y-1">
                      <p className="text-xs font-mono text-stone-500">
                        Last opened &middot; Lecture {theoryMetrics.continueLecture.lectureNumber} (Unit{' '}
                        {theoryMetrics.continueLecture.unitRoman})
                      </p>
                      <h3 className="font-serif text-lg font-medium text-stone-950 leading-snug">
                        {theoryMetrics.continueLecture.topic}
                      </h3>
                    </div>
                    <div className="pt-2">
                      <Link
                        href={`/academics/courses/generative-ai/lecture/${theoryMetrics.continueLecture.lectureNumber}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-stone-900 text-white text-xs font-medium hover:bg-stone-800 transition-colors"
                      >
                        <span>Resume Lecture</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  </>
                ) : (
                  <p className="text-sm text-stone-600 leading-relaxed">
                    Open any unlocked lecture below to study view-only materials, save private revision notes, and complete the lecture test.
                  </p>
                )}
              </div>
            </Card>

            <Card className="p-5 sm:p-6 bg-stone-50/70">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-mono text-stone-600">
                    <FlaskConical className="w-3.5 h-3.5 text-stone-700" aria-hidden="true" />
                    <span className="font-semibold text-stone-900">CSE407P · Generative AI Lab</span>
                  </div>
                  <span className="text-xs font-mono text-stone-600 tabular-nums">
                    {labMetrics.studiedCount}/{labMetrics.totalLabs} ({labMetrics.progressPercent}%)
                  </span>
                </div>

                <div className="h-1.5 w-full rounded-full bg-stone-200/80 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-stone-900 transition-all duration-300"
                    style={{ width: `${labMetrics.progressPercent}%` }}
                  />
                </div>

                <Link
                  href="/academics/courses/generative-ai-lab"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-900 hover:text-stone-600 transition-colors pt-0.5"
                >
                  <span>Open Separate Lab Workspace (CSE407P)</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Link>
              </div>
            </Card>
          </div>
        </div>

        {/* Unit-Wise Progress Overview */}
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h3 className="font-serif text-xl sm:text-2xl font-medium text-stone-950">
              Unit-Wise Learning Progress
            </h3>
            <span className="text-xs font-mono text-stone-500">5 Syllabus Units &middot; 45 Hours</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {theoryMetrics.unitMetrics.map((u) => (
              <Link
                key={u.slug}
                href={`/academics/courses/generative-ai/unit/${u.slug}`}
                className="group rounded-xl border border-stone-200/90 bg-white p-4 hover:border-stone-400 transition-colors flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-mono text-stone-500">
                    <span className="font-semibold text-stone-900">Unit {u.roman}</span>
                    <span className="tabular-nums">{u.percent}%</span>
                  </div>
                  <h4 className="font-serif text-base font-medium text-stone-950 group-hover:text-stone-700 leading-snug">
                    {u.title}
                  </h4>
                </div>

                <div className="space-y-2">
                  <div className="h-1.5 w-full rounded-full bg-stone-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-stone-900 transition-all duration-300"
                      style={{ width: `${u.percent}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-stone-500 tabular-nums">
                    <span>
                      {u.studied}/{u.total} studied
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-stone-700 group-hover:translate-x-0.5 transition-transform">
                      Open <ArrowRight className="w-3 h-3" aria-hidden="true" />
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>

        {/* My Revision List Queue */}
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-amber-700" aria-hidden="true" />
              <h3 className="font-serif text-xl sm:text-2xl font-medium text-stone-950">
                My Revision List
              </h3>
            </div>
            <span className="text-xs font-mono text-stone-500 tabular-nums">
              {theoryMetrics.revisionQueue.length} flagged
            </span>
          </div>

          {theoryMetrics.revisionQueue.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-300 bg-stone-50/70 p-6 text-sm text-stone-600 flex items-center gap-3">
              <BookOpen className="w-4 h-4 text-stone-400 shrink-0" aria-hidden="true" />
              <span>
                No lectures are currently flagged for revision. Mark any unlocked lecture as{' '}
                <strong className="font-medium text-stone-900">Needs Revision</strong> to collect it here.
              </span>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {theoryMetrics.revisionQueue.map(({ lecture, record }) => (
                <div
                  key={lecture.lectureNumber}
                  className="rounded-xl border border-amber-200/90 bg-white p-4 sm:p-5 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs font-mono text-stone-500">
                      <span>
                        Lecture {String(lecture.lectureNumber).padStart(2, '0')} &middot; Unit {lecture.unitRoman}
                      </span>
                      <span className="text-amber-800 font-medium">Needs Revision</span>
                    </div>
                    <h4 className="font-serif text-lg font-medium text-stone-950 leading-snug">
                      <Link
                        href={`/academics/courses/generative-ai/lecture/${lecture.lectureNumber}`}
                        className="hover:text-stone-700"
                      >
                        {lecture.topic}
                      </Link>
                    </h4>
                    {(record.notes.toRevise || record.notes.questions) && (
                      <div className="text-xs text-stone-600 bg-stone-50 border border-stone-200/80 rounded-md p-2.5 space-y-1">
                        {record.notes.toRevise && <p>To revise: {record.notes.toRevise}</p>}
                        {record.notes.questions && <p>Questions: {record.notes.questions}</p>}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-100">
                    <Link
                      href={`/academics/courses/generative-ai/lecture/${lecture.lectureNumber}`}
                      className="inline-flex items-center gap-1 text-xs font-medium text-stone-900 hover:text-stone-600"
                    >
                      <span>Review Lecture</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </Link>
                    <button
                      type="button"
                      onClick={() => onSetLectureStatus(lecture.lectureNumber, 'studied')}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-emerald-200 bg-emerald-50 text-xs font-medium text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Mark Studied</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {viewerReq && (
        <ProtectedDocumentViewer
          resourceId={viewerReq.resourceId}
          lectureNumber={viewerReq.lectureNumber}
          fallbackTitle={viewerReq.title}
          onClose={() => setViewerReq(null)}
        />
      )}
    </>
  );
}
