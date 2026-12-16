/**
 * Interactive Lecture Card for Unit Workspaces & Lecture Plan Browser.
 * Respects IST Calendar unlock state, distinguishes immutable Planned Date vs Actual Date,
 * opens Notes & PPTs strictly inside ProtectedDocumentViewer (zero raw `/edit` URLs),
 * and syncs explicit student progress toggles to the authenticated account.
 */

import { useState } from 'react';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Eye,
  FileText,
  Lock,
  Presentation,
  RotateCcw,
} from 'lucide-react';
import { Link } from '../../../router/RouterContext';
import type { LectureStatus, TheoryLecture } from '../../../types/generativeAiCourse';
import type { LectureCalendarEntry } from '../../../types/lms';
import { getResourcesForLecture } from '../../../data/generativeAiResources';
import { StatusBadge } from './StatusControl';
import { ProtectedDocumentViewer } from './ProtectedDocumentViewer';

interface LectureRowCardProps {
  lecture: TheoryLecture;
  calendarEntry?: LectureCalendarEntry;
  status: LectureStatus;
  onStatusChange: (status: LectureStatus) => void;
  isNextUp?: boolean;
}

export function LectureRowCard({
  lecture,
  calendarEntry,
  status,
  onStatusChange,
  isNextUp = false,
}: LectureRowCardProps) {
  const [viewerResourceId, setViewerResourceId] = useState<string | null>(null);
  const [viewerTitle, setViewerTitle] = useState<string>('');

  const isUnlocked = calendarEntry ? calendarEntry.isUnlocked : false;
  const resources = getResourcesForLecture(lecture.lectureNumber);
  const primaryNote = resources.find((r) => r.type === 'lecture_note' && r.url);
  const primaryPpt = resources.find((r) => r.type === 'ppt' && r.url);

  const toggleStudied = () => {
    onStatusChange(status === 'studied' ? 'not_started' : 'studied');
  };

  const toggleRevision = () => {
    onStatusChange(status === 'needs_revision' ? 'in_progress' : 'needs_revision');
  };

  return (
    <>
      <article
        className={`rounded-xl border bg-white p-4 sm:p-5 transition-colors ${
          !isUnlocked
            ? 'border-stone-200 bg-stone-50/60 opacity-90'
            : isNextUp
              ? 'border-stone-900 shadow-xs'
              : 'border-stone-200/90 hover:border-stone-300'
        }`}
      >
        <div className="flex flex-col gap-3.5">
          {/* Top Metadata Line */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono text-stone-500">
              <span className="font-semibold text-stone-950 tabular-nums">
                Lecture {String(lecture.lectureNumber).padStart(2, '0')}
              </span>
              <span aria-hidden="true">&middot;</span>
              <span>Unit {lecture.unitRoman}</span>
              <span aria-hidden="true">&middot;</span>
              <span>{lecture.coMapped}</span>
              <span aria-hidden="true">&middot;</span>
              <span>
                Bloom&apos;s {lecture.bloomsLevel} ({lecture.bloomsLabel})
              </span>
              {!isUnlocked && (
                <>
                  <span aria-hidden="true">&middot;</span>
                  <span className="inline-flex items-center gap-1 text-amber-800 font-semibold">
                    <Lock className="w-3 h-3" aria-hidden="true" />
                    Upcoming · Locked
                  </span>
                </>
              )}
              {isUnlocked && isNextUp && (
                <>
                  <span aria-hidden="true">&middot;</span>
                  <span className="font-semibold text-stone-950 uppercase tracking-wider">
                    Official Up Next
                  </span>
                </>
              )}
            </div>

            <StatusBadge status={status} />
          </div>

          {/* Lecture Title & Schedule */}
          <div className="space-y-1.5">
            <h3 className="font-serif text-lg sm:text-xl font-medium text-stone-950 leading-snug">
              {isUnlocked ? (
                <Link
                  href={`/academics/courses/generative-ai/lecture/${lecture.lectureNumber}`}
                  className="hover:text-stone-700 transition-colors"
                >
                  {lecture.topic}
                </Link>
              ) : (
                <span>{lecture.topic}</span>
              )}
            </h3>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-500">
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <Calendar className="w-3.5 h-3.5 text-stone-400" aria-hidden="true" />
                <span>Planned: {lecture.plannedDate}</span>
              </span>
              <span className="text-stone-500">
                Actual: {calendarEntry?.actualDateISO ?? 'Not yet recorded'}
              </span>
              <span>Method: {lecture.teachingMethod}</span>
            </div>
          </div>

          {/* Actions Bar */}
          <div className="pt-3 border-t border-stone-100 flex flex-wrap items-center justify-between gap-2.5">
            {isUnlocked ? (
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/academics/courses/generative-ai/lecture/${lecture.lectureNumber}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-stone-900 text-white text-xs font-medium hover:bg-stone-800 transition-colors"
                >
                  <span>Open Lecture</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Link>

                {primaryNote && (
                  <button
                    type="button"
                    onClick={() => {
                      setViewerResourceId(primaryNote.id);
                      setViewerTitle(primaryNote.title);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 text-xs font-medium text-stone-700 hover:bg-stone-100 hover:text-stone-950 transition-colors cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5 text-stone-500" aria-hidden="true" />
                    <span>Notes</span>
                    <Eye className="w-3 h-3 text-stone-400" aria-hidden="true" />
                  </button>
                )}

                {primaryPpt && (
                  <button
                    type="button"
                    onClick={() => {
                      setViewerResourceId(primaryPpt.id);
                      setViewerTitle(primaryPpt.title);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 text-xs font-medium text-stone-700 hover:bg-stone-100 hover:text-stone-950 transition-colors cursor-pointer"
                  >
                    <Presentation className="w-3.5 h-3.5 text-stone-500" aria-hidden="true" />
                    <span>{primaryPpt.shortCode ?? 'PPT'}</span>
                    <Eye className="w-3 h-3 text-stone-400" aria-hidden="true" />
                  </button>
                )}
              </div>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs text-stone-500">
                <Lock className="w-3.5 h-3.5 text-stone-400" aria-hidden="true" />
                <span>
                  Unlocks on {calendarEntry?.effectiveReleaseDateISO ?? lecture.plannedDate} (IST)
                </span>
              </span>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={!isUnlocked}
                onClick={toggleStudied}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs font-medium transition-colors disabled:opacity-45 ${
                  status === 'studied'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100 cursor-pointer'
                    : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50 cursor-pointer'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{status === 'studied' ? 'Studied' : 'Mark Studied'}</span>
              </button>

              <button
                type="button"
                disabled={!isUnlocked}
                onClick={toggleRevision}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs font-medium transition-colors disabled:opacity-45 ${
                  status === 'needs_revision'
                    ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100 cursor-pointer'
                    : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50 cursor-pointer'
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{status === 'needs_revision' ? 'In Revision List' : 'Revise'}</span>
              </button>
            </div>
          </div>
        </div>
      </article>

      {viewerResourceId && (
        <ProtectedDocumentViewer
          resourceId={viewerResourceId}
          lectureNumber={lecture.lectureNumber}
          fallbackTitle={viewerTitle}
          onClose={() => setViewerResourceId(null)}
        />
      )}
    </>
  );
}
