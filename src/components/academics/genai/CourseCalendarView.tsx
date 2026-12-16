/**
 * Calendar-Based Lecture Schedule & IST Unlock Timeline (CSE407)
 *
 * Timezone: Asia/Kolkata (IST)
 * - Displays all 45 planned lectures with immutable Planned Date + optional Actual/Rescheduled Date
 * - Clearly distinguishes Past Available, Today (IST), Upcoming (Locked), Faculty Released, Faculty Locked
 * - Shows Faculty Announcements and Official IST "What's Next?"
 * - Never auto-marks lectures as Studied just because their date has passed.
 */

import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Calendar as CalendarIcon,
  CheckCircle2,
  Clock,
  Lock,
  Unlock,
} from 'lucide-react';
import type { FacultyAnnouncement, LectureCalendarEntry } from '../../../types/lms';
import type { LectureStatus } from '../../../types/generativeAiCourse';
import { Link } from '../../../router/RouterContext';
import { StatusBadge } from './StatusControl';

interface CourseCalendarViewProps {
  todayIST: string;
  lectures: LectureCalendarEntry[];
  whatsNext: {
    currentLecture: LectureCalendarEntry | null;
    nextLecture: LectureCalendarEntry | null;
    summaryLabel: string;
  };
  announcements: FacultyAnnouncement[];
  getLectureStatus: (lectureNumber: number) => LectureStatus;
}

type CalendarFilter = 'all' | 'available' | 'today' | 'locked' | 'studied' | 'revision';

function AvailabilityTag({ entry }: { entry: LectureCalendarEntry }) {
  if (entry.availabilityState === 'today_available') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px] font-mono font-medium">
        <Clock className="w-3 h-3" aria-hidden="true" />
        Today (IST)
      </span>
    );
  }
  if (entry.availabilityState === 'past_available') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-stone-100 border border-stone-200 text-stone-800 text-[11px] font-mono">
        <Unlock className="w-3 h-3 text-stone-600" aria-hidden="true" />
        Available
      </span>
    );
  }
  if (entry.availabilityState === 'faculty_released') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-900 text-[11px] font-mono">
        <Unlock className="w-3 h-3" aria-hidden="true" />
        Faculty Released
      </span>
    );
  }
  if (entry.availabilityState === 'faculty_locked') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-mono">
        <Lock className="w-3 h-3" aria-hidden="true" />
        Temporarily Locked
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-stone-100 border border-stone-200 text-stone-500 text-[11px] font-mono">
      <Lock className="w-3 h-3" aria-hidden="true" />
      Upcoming · Locked
    </span>
  );
}

export function CourseCalendarView({
  todayIST,
  lectures,
  whatsNext,
  announcements,
  getLectureStatus,
}: CourseCalendarViewProps) {
  const [filter, setFilter] = useState<CalendarFilter>('all');

  const counts = useMemo(() => {
    let available = 0;
    let today = 0;
    let locked = 0;
    let studied = 0;
    let revision = 0;
    for (const l of lectures) {
      if (l.isUnlocked) available++;
      else locked++;
      if (l.availabilityState === 'today_available') today++;
      const st = getLectureStatus(l.lectureNumber);
      if (st === 'studied') studied++;
      if (st === 'needs_revision') revision++;
    }
    return { available, today, locked, studied, revision };
  }, [lectures, getLectureStatus]);

  const filtered = useMemo(() => {
    return lectures.filter((l) => {
      const st = getLectureStatus(l.lectureNumber);
      if (filter === 'available') return l.isUnlocked;
      if (filter === 'today') return l.availabilityState === 'today_available';
      if (filter === 'locked') return !l.isUnlocked;
      if (filter === 'studied') return st === 'studied';
      if (filter === 'revision') return st === 'needs_revision';
      return true;
    });
  }, [lectures, filter, getLectureStatus]);

  return (
    <section id="course-calendar" aria-labelledby="calendar-heading" className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-stone-200">
        <div className="space-y-1">
          <h2 id="calendar-heading" className="font-serif text-2xl sm:text-3xl font-medium text-stone-950">
            Official Academic Calendar &amp; Unlock Schedule
          </h2>
          <p className="text-sm text-stone-600">
            Lecture materials and tests unlock automatically on their scheduled date in Indian Standard Time (Asia/Kolkata). Past lectures remain open for revision without being auto-marked studied.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 font-mono text-xs bg-stone-100 border border-stone-200 rounded-md px-3 py-1.5 text-stone-800 shrink-0 tabular-nums">
          <CalendarIcon className="w-3.5 h-3.5 text-stone-600" aria-hidden="true" />
          <span>IST Date: {todayIST}</span>
        </span>
      </div>

      {/* Faculty Announcements (if any) */}
      {announcements.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 sm:p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-mono font-semibold uppercase tracking-wider text-amber-950">
            <Bell className="w-4 h-4 text-amber-700" aria-hidden="true" />
            <span>Faculty Announcements</span>
          </div>
          <div className="space-y-2">
            {announcements.slice(0, 3).map((a) => (
              <div key={a.id} className="rounded-lg bg-white border border-amber-200/80 p-3 text-xs sm:text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-stone-950">{a.title}</span>
                  <span className="font-mono text-[11px] text-stone-500">
                    {a.createdByName} &middot; {a.createdAt.slice(0, 10)}
                  </span>
                </div>
                <p className="text-stone-700 mt-1 leading-relaxed">{a.body}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Official IST Schedule Summary Card */}
      <div className="rounded-xl border border-stone-200 bg-stone-50/80 p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-stone-600">
            Official Calendar Status (Asia/Kolkata)
          </span>
          <p className="text-sm sm:text-base font-medium text-stone-950">{whatsNext.summaryLabel}</p>
          {whatsNext.nextLecture && (
            <p className="text-xs text-stone-600">
              Next Scheduled: Lecture {whatsNext.nextLecture.lectureNumber} — {whatsNext.nextLecture.topic} (Planned{' '}
              {whatsNext.nextLecture.plannedDate})
            </p>
          )}
        </div>
        {whatsNext.currentLecture && whatsNext.currentLecture.isUnlocked && (
          <Link
            href={`/academics/courses/generative-ai/lecture/${whatsNext.currentLecture.lectureNumber}`}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-stone-900 text-white text-xs font-medium hover:bg-stone-800 shrink-0 self-start md:self-center"
          >
            <span>Open Current Lecture ({whatsNext.currentLecture.lectureNumber})</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        )}
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            ['all', `All Lectures (${lectures.length})`],
            ['available', `Unlocked (${counts.available})`],
            ['today', `Today IST (${counts.today})`],
            ['locked', `Upcoming / Locked (${counts.locked})`],
            ['studied', `Studied (${counts.studied})`],
            ['revision', `Needs Revision (${counts.revision})`],
          ] as [CalendarFilter, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              filter === key
                ? 'bg-stone-900 text-white'
                : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Responsive Calendar Table */}
      <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
        <table className="w-full text-left border-collapse text-xs sm:text-sm">
          <thead>
            <tr className="bg-stone-50 border-b border-stone-200 font-mono text-[11px] uppercase tracking-wider text-stone-600">
              <th className="py-3 px-4">Lec #</th>
              <th className="py-3 px-4">Planned Date</th>
              <th className="py-3 px-4">Actual / Status</th>
              <th className="py-3 px-4">Unit &amp; Topic</th>
              <th className="py-3 px-4">Access</th>
              <th className="py-3 px-4">My Study</th>
              <th className="py-3 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-stone-500">
                  No lectures match the selected calendar filter.
                </td>
              </tr>
            ) : (
              filtered.map((entry) => {
                const st = getLectureStatus(entry.lectureNumber);
                return (
                  <tr
                    key={entry.lectureNumber}
                    className={entry.isUnlocked ? 'hover:bg-stone-50/70' : 'bg-stone-50/40 text-stone-500'}
                  >
                    <td className="py-3 px-4 font-mono font-semibold text-stone-900 tabular-nums whitespace-nowrap">
                      L{String(entry.lectureNumber).padStart(2, '0')}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums whitespace-nowrap">
                      <div>{entry.plannedDate}</div>
                      {entry.rescheduledDateISO && (
                        <div className="text-[11px] text-amber-800">
                          Rescheduled: {entry.rescheduledDateISO}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      {entry.actualDateISO ? (
                        <span className="inline-flex items-center gap-1 text-emerald-800 font-mono">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          {entry.actualDateISO}
                        </span>
                      ) : entry.isConducted ? (
                        <span className="text-emerald-800">Conducted</span>
                      ) : (
                        <span className="text-stone-400">Not recorded</span>
                      )}
                    </td>
                    <td className="py-3 px-4 min-w-[220px]">
                      <div className="font-mono text-[11px] text-stone-500">
                        Unit {entry.unitRoman} &middot; {entry.coMapped}
                      </div>
                      <div className="font-medium text-stone-900 leading-snug">{entry.topic}</div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <AvailabilityTag entry={entry} />
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusBadge status={st} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {entry.isUnlocked ? (
                        <Link
                          href={`/academics/courses/generative-ai/lecture/${entry.lectureNumber}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-stone-900 text-white text-xs font-medium hover:bg-stone-800"
                        >
                          <span>Open</span>
                          <ArrowRight className="w-3 h-3" aria-hidden="true" />
                        </Link>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-mono text-stone-400">
                          <Lock className="w-3 h-3" aria-hidden="true" />
                          <span>Locked</span>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
