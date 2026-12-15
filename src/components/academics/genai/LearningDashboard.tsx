/**
 * Student-Centric Learning Dashboard for CSE407 (Generative AI — Theory)
 *
 * Implements:
 * - Header: "Your Generative AI Learning Journey"
 * - Subtitle: "Learn lecture by lecture. Track your progress. Revisit concepts. Stay prepared for what's next."
 * - Dynamic stats derived strictly from explicit student actions (never auto-marked by calendar date)
 * - Prominent "What's Next?" (UP NEXT) module
 * - Continue Learning module
 * - Unit-wise Progress overview (5 units)
 * - Separate My Revision List queue (with saved personal revision notes)
 * - Laboratory Progress summary card linking to CSE407P
 */

import { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  FlaskConical,
  HardDrive,
  Presentation,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { Card } from '../../common/Card';
import { Link } from '../../../router/RouterContext';
import { getResourcesForLecture } from '../../../data/generativeAiResources';
import type { LectureStatus } from '../../../types/generativeAiCourse';
import type { computeLabMetrics, computeTheoryMetrics } from '../../../hooks/useCourseProgress';
import { StatusBadge } from './StatusControl';

interface LearningDashboardProps {
  theoryMetrics: ReturnType<typeof computeTheoryMetrics>;
  labMetrics: ReturnType<typeof computeLabMetrics>;
  getLectureStatus: (lectureNumber: number) => LectureStatus;
  onSetLectureStatus: (lectureNumber: number, status: LectureStatus) => void;
  onResetProgress: () => void;
}

export function LearningDashboard({
  theoryMetrics,
  labMetrics,
  getLectureStatus,
  onSetLectureStatus,
  onResetProgress,
}: LearningDashboardProps) {
  const [confirmReset, setConfirmReset] = useState(false);

  const nextResources = theoryMetrics.nextUpLecture
    ? getResourcesForLecture(theoryMetrics.nextUpLecture.lectureNumber)
    : [];
  const nextNote = nextResources.find((r) => r.type === 'lecture_note' && r.url);
  const nextPpt = nextResources.find((r) => r.type === 'ppt' && r.url);

  const continueResources = theoryMetrics.continueLecture
    ? getResourcesForLecture(theoryMetrics.continueLecture.lectureNumber)
    : [];
  const continueNote = continueResources.find((r) => r.type === 'lecture_note' && r.url);
  const continuePpt = continueResources.find((r) => r.type === 'ppt' && r.url);

  const hasAnyProgress =
    theoryMetrics.studiedCount > 0 ||
    theoryMetrics.inProgressCount > 0 ||
    theoryMetrics.needsRevisionCount > 0 ||
    labMetrics.studiedCount > 0 ||
    labMetrics.inProgressCount > 0 ||
    labMetrics.needsRevisionCount > 0;

  return (
    <section aria-labelledby="learning-journey-heading" className="space-y-8">
      {/* Section Header & Storage Transparency */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-stone-200">
        <div className="space-y-1.5 max-w-2xl">
          <h2
            id="learning-journey-heading"
            className="font-serif text-2xl sm:text-3xl font-medium text-stone-950"
          >
            Your Generative AI Learning Journey
          </h2>
          <p className="text-sm sm:text-base text-stone-600">
            Learn lecture by lecture. Track your progress. Revisit concepts. Stay prepared for what&apos;s next.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-xs text-stone-600 bg-stone-100 border border-stone-200 rounded-md px-3 py-1.5">
            <HardDrive className="w-3.5 h-3.5 text-stone-500 shrink-0" aria-hidden="true" />
            <span>Progress saved locally in this browser</span>
          </span>

          {hasAnyProgress && !confirmReset && (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 text-xs text-stone-500 hover:text-stone-900 px-2.5 py-1.5 rounded-md border border-stone-200 bg-white transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset Progress</span>
            </button>
          )}

          {confirmReset && (
            <div className="inline-flex items-center gap-2 text-xs bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1">
              <span className="text-amber-900 font-medium">Clear saved progress?</span>
              <button
                type="button"
                onClick={() => {
                  onResetProgress();
                  setConfirmReset(false);
                }}
                className="font-semibold text-amber-950 underline cursor-pointer"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="text-stone-600 hover:text-stone-900 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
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
          { label: 'Overall Progress', value: `${theoryMetrics.progressPercent}%`, sub: 'Self-tracked' },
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
            {theoryMetrics.studiedCount} of {theoryMetrics.totalLectures} lectures studied ({theoryMetrics.progressPercent}%)
          </span>
        </div>
        <div className="h-2 w-full rounded-full bg-stone-100 overflow-hidden">
          <div
            className="h-full rounded-full bg-stone-900 transition-all duration-300"
            style={{ width: `${theoryMetrics.progressPercent}%` }}
          />
        </div>
        <p className="text-xs text-stone-500">
          Lectures are never marked complete automatically by calendar date. Update your own study status on any lecture card or lecture page.
        </p>
      </div>

      {/* Primary Action Row: What's Next? (UP NEXT) + Continue Learning / Lab Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Prominent UP NEXT Spotlight */}
        <Card className="lg:col-span-7 p-6 sm:p-7 flex flex-col justify-between border-stone-900/20">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-mono font-semibold uppercase tracking-widest text-stone-900">
                What&apos;s Next &middot; Up Next
              </span>
              {theoryMetrics.nextUpLecture && (
                <StatusBadge status={getLectureStatus(theoryMetrics.nextUpLecture.lectureNumber)} />
              )}
            </div>

            {theoryMetrics.nextUpLecture ? (
              <>
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono text-stone-500">
                    <span className="font-semibold text-stone-900">
                      Lecture {String(theoryMetrics.nextUpLecture.lectureNumber).padStart(2, '0')}
                    </span>
                    <span aria-hidden="true">&middot;</span>
                    <span>Unit {theoryMetrics.nextUpLecture.unitRoman}</span>
                    <span aria-hidden="true">&middot;</span>
                    <span>{theoryMetrics.nextUpLecture.coMapped}</span>
                    <span aria-hidden="true">&middot;</span>
                    <span>
                      Bloom&apos;s {theoryMetrics.nextUpLecture.bloomsLevel} ({theoryMetrics.nextUpLecture.bloomsLabel})
                    </span>
                  </div>
                  <h3 className="font-serif text-2xl sm:text-[1.65rem] font-medium text-stone-950 leading-snug">
                    {theoryMetrics.nextUpLecture.topic}
                  </h3>
                  <p className="text-sm text-stone-600 leading-relaxed">
                    {theoryMetrics.nextUpLecture.studyFocus}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-500 pt-1">
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <Calendar className="w-3.5 h-3.5 text-stone-400" aria-hidden="true" />
                    <span>Planned: {theoryMetrics.nextUpLecture.plannedDate}</span>
                  </span>
                  <span>Method: {theoryMetrics.nextUpLecture.teachingMethod}</span>
                </div>
                <p className="text-xs text-stone-500 italic">{theoryMetrics.nextUpReason}</p>
              </>
            ) : (
              <div className="py-4 space-y-2">
                <h3 className="font-serif text-2xl font-medium text-stone-950">
                  All 45 Planned Lectures Studied
                </h3>
                <p className="text-sm text-stone-600">
                  You have completed every lecture in the CSE407 lesson plan. Revisit your revision list, assignments, and exam archives to consolidate before the End-Semester Examination.
                </p>
              </div>
            )}
          </div>

          {theoryMetrics.nextUpLecture && (
            <div className="pt-5 mt-6 border-t border-stone-100 flex flex-wrap items-center gap-2.5">
              <Link
                href={`/academics/courses/generative-ai/lecture/${theoryMetrics.nextUpLecture.lectureNumber}`}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-stone-900 text-white text-xs sm:text-sm font-medium hover:bg-stone-800 transition-colors"
              >
                <span>Open Lecture {theoryMetrics.nextUpLecture.lectureNumber}</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>

              {nextNote?.url && (
                <a
                  href={nextNote.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-stone-300 bg-white text-xs font-medium text-stone-800 hover:bg-stone-50 transition-colors"
                >
                  <FileText className="w-3.5 h-3.5 text-stone-500" aria-hidden="true" />
                  <span>Lecture Notes</span>
                  <ExternalLink className="w-3 h-3 text-stone-400" aria-hidden="true" />
                </a>
              )}

              {nextPpt?.url && (
                <a
                  href={nextPpt.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-stone-300 bg-white text-xs font-medium text-stone-800 hover:bg-stone-50 transition-colors"
                >
                  <Presentation className="w-3.5 h-3.5 text-stone-500" aria-hidden="true" />
                  <span>{nextPpt.shortCode ?? 'Slides'}</span>
                  <ExternalLink className="w-3 h-3 text-stone-400" aria-hidden="true" />
                </a>
              )}
            </div>
          )}
        </Card>

        {/* Right Column: Continue Learning + Lab Progress Card */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          {/* Continue Learning */}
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

                  <div className="flex flex-wrap items-center gap-2 pt-2">
                    <Link
                      href={`/academics/courses/generative-ai/lecture/${theoryMetrics.continueLecture.lectureNumber}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-stone-900 text-white text-xs font-medium hover:bg-stone-800 transition-colors"
                    >
                      <span>Resume Lecture</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </Link>
                    {continueNote?.url && (
                      <a
                        href={continueNote.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 text-xs text-stone-700 hover:bg-stone-100"
                      >
                        <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Notes</span>
                      </a>
                    )}
                    {continuePpt?.url && (
                      <a
                        href={continuePpt.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 text-xs text-stone-700 hover:bg-stone-100"
                      >
                        <Presentation className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>PPT</span>
                      </a>
                    )}
                  </div>
                </>
              ) : (
                <p className="text-sm text-stone-600 leading-relaxed">
                  Open any lecture from the syllabus units below to begin tracking your session, reading mapped notes, and saving revision reminders.
                </p>
              )}
            </div>
          </Card>

          {/* Companion Lab Progress Card (CSE407P) */}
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

              <p className="text-xs text-stone-600 leading-relaxed">
                {labMetrics.nextLab
                  ? `Next Lab Session: Lab ${labMetrics.nextLab.labNumber} (${labMetrics.nextLab.plannedDate}) — ${labMetrics.nextLab.experimentTitle.split(':')[0]}`
                  : 'All 15 planned laboratory sessions completed.'}
              </p>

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
                  {u.needsRevision > 0 ? (
                    <span className="text-amber-700 font-medium">{u.needsRevision} revise</span>
                  ) : (
                    <span className="inline-flex items-center gap-0.5 text-stone-700 group-hover:translate-x-0.5 transition-transform">
                      Open <ArrowRight className="w-3 h-3" aria-hidden="true" />
                    </span>
                  )}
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
              No lectures are currently flagged for revision. Mark any challenging lecture as{' '}
              <strong className="font-medium text-stone-900">Needs Revision</strong> to collect it here without interrupting your forward &ldquo;What&apos;s Next?&rdquo; sequence.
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
                      {record.notes.toRevise && (
                        <p>
                          <span className="font-medium text-stone-800">To revise: </span>
                          {record.notes.toRevise}
                        </p>
                      )}
                      {record.notes.questions && (
                        <p>
                          <span className="font-medium text-stone-800">Questions: </span>
                          {record.notes.questions}
                        </p>
                      )}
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
  );
}
