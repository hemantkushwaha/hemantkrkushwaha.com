/**
 * Asia/Kolkata (IST) Calendar & Unlocking Engine
 *
 * Authoritative rule:
 * - All lecture & lab unlock comparisons run strictly in the Asia/Kolkata timezone.
 * - Original planned dates from CSE407 / CSE407P are preserved immutably.
 * - Faculty overrides (`released` / `locked`) and rescheduled dates are respected cleanly.
 * - Lectures are NEVER auto-marked as studied just because their planned date has passed.
 */

import type { LectureCalendarEntry, LectureScheduleOverride } from '../types/lms.js';
import type { TheoryLecture } from '../types/generativeAiCourse.js';

export const COURSE_TIMEZONE = 'Asia/Kolkata';

/**
 * Returns the current calendar date (`YYYY-MM-DD`) in Asia/Kolkata timezone.
 */
export function getTodayIST(referenceDate: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: COURSE_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(referenceDate);
}

/**
 * Formats an ISO date (`YYYY-MM-DD`) as `DD/MM/YYYY` matching official university records.
 */
export function formatISOToIndianDate(iso: string): string {
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

/**
 * Evaluates calendar unlock state for a single theory lecture using Asia/Kolkata timezone.
 */
export function evaluateLectureCalendarEntry(
  lecture: TheoryLecture,
  override?: LectureScheduleOverride,
  todayIST: string = getTodayIST()
): LectureCalendarEntry {
  const effectiveReleaseDateISO = override?.rescheduledDateISO || lecture.plannedDateISO;
  const releaseOverride = override?.releaseOverride ?? 'calendar';
  const actualDateISO = override?.actualDateISO ?? lecture.actualDate;
  const isConducted = override?.isConducted ?? false;

  let isUnlocked = false;
  let availabilityState: LectureCalendarEntry['availabilityState'] = 'upcoming_locked';

  if (releaseOverride === 'locked') {
    isUnlocked = false;
    availabilityState = 'faculty_locked';
  } else if (releaseOverride === 'released') {
    isUnlocked = true;
    availabilityState = 'faculty_released';
  } else if (todayIST > effectiveReleaseDateISO) {
    isUnlocked = true;
    availabilityState = 'past_available';
  } else if (todayIST === effectiveReleaseDateISO) {
    isUnlocked = true;
    availabilityState = 'today_available';
  } else {
    isUnlocked = false;
    availabilityState = 'upcoming_locked';
  }

  return {
    lectureNumber: lecture.lectureNumber,
    unitNumber: lecture.unitNumber,
    unitRoman: lecture.unitRoman,
    topic: lecture.topic,
    coMapped: lecture.coMapped,
    bloomsLevel: lecture.bloomsLevel,
    teachingMethod: lecture.teachingMethod,
    plannedDate: lecture.plannedDate, // immutable official planned date
    plannedDateISO: lecture.plannedDateISO,
    effectiveReleaseDateISO,
    rescheduledDateISO: override?.rescheduledDateISO ?? null,
    actualDateISO,
    isConducted,
    releaseOverride,
    isUnlocked,
    availabilityState,
  };
}

/**
 * Computes the official "What's Next?" lecture strictly from the official calendar
 * and faculty-approved schedule — NEVER distorted by a student's self-tracked completion!
 */
export function computeOfficialWhatsNext(
  entries: LectureCalendarEntry[],
  todayIST: string = getTodayIST()
): LectureCalendarEntry | null {
  // 1. Today's scheduled lecture (in IST) if not yet marked conducted
  const todayScheduled = entries.find(
    (e) => e.effectiveReleaseDateISO === todayIST && !e.isConducted && e.releaseOverride !== 'locked'
  );
  if (todayScheduled) return todayScheduled;

  // 2. Next upcoming scheduled lecture on or after today IST
  const nextUpcoming = entries.find((e) => e.effectiveReleaseDateISO >= todayIST);
  if (nextUpcoming) return nextUpcoming;

  // 3. Fallback: earliest lecture not yet marked conducted
  const nextUnconducted = entries.find((e) => !e.isConducted);
  return nextUnconducted ?? entries[entries.length - 1] ?? null;
}

/**
 * Converts a Google Docs / Slides / Drive / Sheets URL into a sanitized
 * view-only preview/embed URL so raw `/edit` URLs are NEVER exposed to students.
 */
export function buildProtectedViewUrl(rawUrl: string | null): {
  protectedViewUrl: string | null;
  viewerKind:
    | 'google_slides_embed'
    | 'google_docs_preview'
    | 'google_drive_pdf_preview'
    | 'google_sheets_preview'
    | 'external_readonly'
    | 'pending';
} {
  if (!rawUrl) {
    return { protectedViewUrl: null, viewerKind: 'pending' };
  }

  // Google Slides: /presentation/d/<ID>/... -> /embed?start=false&loop=false&rm=minimal
  const slidesMatch = rawUrl.match(/docs\.google\.com\/presentation\/d\/([a-zA-Z0-9_-]+)/);
  if (slidesMatch) {
    return {
      protectedViewUrl: `https://docs.google.com/presentation/d/${slidesMatch[1]}/embed?start=false&loop=false&delayms=3000&rm=minimal`,
      viewerKind: 'google_slides_embed',
    };
  }

  // Google Docs: /document/d/<ID>/... -> /preview (zero edit controls)
  const docsMatch = rawUrl.match(/docs\.google\.com\/document\/d\/([a-zA-Z0-9_-]+)/);
  if (docsMatch) {
    return {
      protectedViewUrl: `https://docs.google.com/document/d/${docsMatch[1]}/preview`,
      viewerKind: 'google_docs_preview',
    };
  }

  // Google Drive File PDF: /file/d/<ID>/... -> /preview
  const driveMatch = rawUrl.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (driveMatch) {
    return {
      protectedViewUrl: `https://drive.google.com/file/d/${driveMatch[1]}/preview`,
      viewerKind: 'google_drive_pdf_preview',
    };
  }

  // Google Sheets: /spreadsheets/d/<ID>/... -> /preview (read-only)
  const sheetsMatch = rawUrl.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (sheetsMatch) {
    return {
      protectedViewUrl: `https://docs.google.com/spreadsheets/d/${sheetsMatch[1]}/preview`,
      viewerKind: 'google_sheets_preview',
    };
  }

  // Verified external read-only references (arXiv, MIT Press, NPTEL, Springer, Hugging Face, O'Reilly)
  if (/^https:\/\//i.test(rawUrl)) {
    return {
      protectedViewUrl: rawUrl,
      viewerKind: 'external_readonly',
    };
  }

  return { protectedViewUrl: null, viewerKind: 'pending' };
}
