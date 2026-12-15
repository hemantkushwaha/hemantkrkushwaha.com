/**
 * Dual-coded status indicator & selector for CSE407 lectures and CSE407P lab sessions.
 * Uses explicit icons + text labels (never color alone).
 */

import { CheckCircle2, Circle, Clock, RotateCcw } from 'lucide-react';
import type { LectureStatus } from '../../../types/generativeAiCourse';

export const LECTURE_STATUS_META: Record<
  LectureStatus,
  {
    label: string;
    shortLabel: string;
    textClass: string;
    bgClass: string;
    borderClass: string;
  }
> = {
  not_started: {
    label: 'Not Started',
    shortLabel: 'Not Started',
    textClass: 'text-stone-600',
    bgClass: 'bg-stone-100/80',
    borderClass: 'border-stone-200',
  },
  in_progress: {
    label: 'In Progress',
    shortLabel: 'In Progress',
    textClass: 'text-sky-800',
    bgClass: 'bg-sky-50',
    borderClass: 'border-sky-200',
  },
  studied: {
    label: 'Studied',
    shortLabel: 'Studied',
    textClass: 'text-emerald-800',
    bgClass: 'bg-emerald-50',
    borderClass: 'border-emerald-200',
  },
  needs_revision: {
    label: 'Needs Revision',
    shortLabel: 'Revision',
    textClass: 'text-amber-800',
    bgClass: 'bg-amber-50',
    borderClass: 'border-amber-200',
  },
};

export function StatusIcon({
  status,
  className = 'w-3.5 h-3.5',
}: {
  status: LectureStatus;
  className?: string;
}) {
  if (status === 'studied') return <CheckCircle2 className={className} aria-hidden="true" />;
  if (status === 'in_progress') return <Clock className={className} aria-hidden="true" />;
  if (status === 'needs_revision') return <RotateCcw className={className} aria-hidden="true" />;
  return <Circle className={className} aria-hidden="true" />;
}

export function StatusBadge({ status }: { status: LectureStatus }) {
  const meta = LECTURE_STATUS_META[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-medium border whitespace-nowrap ${meta.bgClass} ${meta.textClass} ${meta.borderClass}`}
    >
      <StatusIcon status={status} className="w-3.5 h-3.5 shrink-0" />
      <span>{meta.label}</span>
    </span>
  );
}

interface StatusSelectorProps {
  status: LectureStatus;
  onChange: (next: LectureStatus) => void;
  compact?: boolean;
}

const ORDERED_STATUSES: LectureStatus[] = [
  'not_started',
  'in_progress',
  'studied',
  'needs_revision',
];

export function StatusSelector({ status, onChange, compact = false }: StatusSelectorProps) {
  return (
    <div
      role="group"
      aria-label="Study status"
      className="inline-flex flex-wrap items-center gap-1.5"
    >
      {ORDERED_STATUSES.map((opt) => {
        const meta = LECTURE_STATUS_META[opt];
        const active = status === opt;
        return (
          <button
            key={opt}
            type="button"
            onClick={() => onChange(opt)}
            aria-pressed={active}
            className={`inline-flex items-center gap-1.5 rounded-md border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap focus:outline-none focus:ring-2 focus:ring-stone-400 ${
              compact ? 'px-2.5 py-1' : 'px-3 py-1.5'
            } ${
              active
                ? `${meta.bgClass} ${meta.textClass} ${meta.borderClass}`
                : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-50 hover:text-stone-900'
            }`}
          >
            <StatusIcon status={opt} className="w-3.5 h-3.5 shrink-0" />
            <span>{compact ? meta.shortLabel : meta.label}</span>
          </button>
        );
      })}
    </div>
  );
}
