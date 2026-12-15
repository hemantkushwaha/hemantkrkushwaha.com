/**
 * Interactive Lecture Card for Unit Workspaces & Lecture Plan Browser.
 * Shows lecture metadata, clearly distinguishes Planned vs Actual date,
 * links directly to mapped Notes & PPTs, and provides quick progress toggles.
 */

import { ArrowRight, Calendar, ExternalLink, FileText, Presentation, CheckCircle2, RotateCcw } from 'lucide-react';
import { Link } from '../../../router/RouterContext';
import type { LectureStatus, TheoryLecture } from '../../../types/generativeAiCourse';
import { getResourcesForLecture } from '../../../data/generativeAiResources';
import { StatusBadge } from './StatusControl';

interface LectureRowCardProps {
  lecture: TheoryLecture;
  status: LectureStatus;
  onStatusChange: (status: LectureStatus) => void;
  isNextUp?: boolean;
}

export function LectureRowCard({
  lecture,
  status,
  onStatusChange,
  isNextUp = false,
}: LectureRowCardProps) {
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
    <article
      className={`rounded-xl border bg-white p-4 sm:p-5 transition-colors ${
        isNextUp ? 'border-stone-900 shadow-xs' : 'border-stone-200/90 hover:border-stone-300'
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
            {lecture.isExtraLecture && (
              <>
                <span aria-hidden="true">&middot;</span>
                <span className="text-stone-700 font-medium">Extra Lecture</span>
              </>
            )}
            {isNextUp && (
              <>
                <span aria-hidden="true">&middot;</span>
                <span className="font-semibold text-stone-950 uppercase tracking-wider">Up Next</span>
              </>
            )}
          </div>

          <StatusBadge status={status} />
        </div>

        {/* Lecture Title & Schedule */}
        <div className="space-y-1.5">
          <h3 className="font-serif text-lg sm:text-xl font-medium text-stone-950 leading-snug">
            <Link
              href={`/academics/courses/generative-ai/lecture/${lecture.lectureNumber}`}
              className="hover:text-stone-700 transition-colors"
            >
              {lecture.topic}
            </Link>
          </h3>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-500">
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <Calendar className="w-3.5 h-3.5 text-stone-400" aria-hidden="true" />
              <span>Planned: {lecture.plannedDate}</span>
            </span>
            <span className="text-stone-400">
              Actual: {lecture.actualDate ?? 'Not yet recorded'}
            </span>
            <span>Method: {lecture.teachingMethod}</span>
          </div>
        </div>

        {/* Actions Bar */}
        <div className="pt-3 border-t border-stone-100 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/academics/courses/generative-ai/lecture/${lecture.lectureNumber}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-stone-900 text-white text-xs font-medium hover:bg-stone-800 transition-colors"
            >
              <span>Open Lecture</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>

            {primaryNote?.url && (
              <a
                href={primaryNote.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 text-xs font-medium text-stone-700 hover:bg-stone-100 hover:text-stone-950 transition-colors"
              >
                <FileText className="w-3.5 h-3.5 text-stone-500" aria-hidden="true" />
                <span>Notes</span>
                <ExternalLink className="w-3 h-3 text-stone-400" aria-hidden="true" />
              </a>
            )}

            {primaryPpt?.url && (
              <a
                href={primaryPpt.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 text-xs font-medium text-stone-700 hover:bg-stone-100 hover:text-stone-950 transition-colors"
              >
                <Presentation className="w-3.5 h-3.5 text-stone-500" aria-hidden="true" />
                <span>{primaryPpt.shortCode ?? 'PPT'}</span>
                <ExternalLink className="w-3 h-3 text-stone-400" aria-hidden="true" />
              </a>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={toggleStudied}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs font-medium transition-colors cursor-pointer ${
                status === 'studied'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                  : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{status === 'studied' ? 'Studied' : 'Mark Studied'}</span>
            </button>

            <button
              type="button"
              onClick={toggleRevision}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs font-medium transition-colors cursor-pointer ${
                status === 'needs_revision'
                  ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                  : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{status === 'needs_revision' ? 'In Revision List' : 'Revise'}</span>
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
