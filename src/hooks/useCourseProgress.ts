/**
 * Student Learning Progress Persistence & Derivation Engine
 *
 * Persistence Strategy:
 * Because the current platform has no student authentication system, progress
 * is persisted reliably in browser localStorage (`hkk_genai_progress_v1`)
 * and clearly labeled to students as saved on this device/browser.
 *
 * The data structures (`StudentCourseProgressState`, `LectureProgressRecord`,
 * `LabProgressRecord`) are intentionally designed to map cleanly onto an
 * authenticated Supabase table if student login is added in a future phase.
 *
 * Strict Academic Rule:
 * NEVER auto-mark lectures or lab sessions as completed just because their
 * planned date has passed. Only explicit student actions update progress.
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import type {
  LabProgressRecord,
  LecturePersonalNotes,
  LectureProgressRecord,
  LectureStatus,
  StudentCourseProgressState,
  TheoryLecture,
} from '../types/generativeAiCourse';
import { THEORY_LECTURES, THEORY_UNITS } from '../data/generativeAiTheoryData';
import { LAB_SESSIONS } from '../data/generativeAiLabData';
import { useLmsAuth } from '../context/LmsAuthContext';
import { lmsApi } from '../lib/lmsApi';
import type { StudentProgressSyncPayload } from '../types/lms';

export const PROGRESS_STORAGE_KEY = 'hkk_genai_progress_v1';

export const EMPTY_LECTURE_NOTES: LecturePersonalNotes = {
  understood: '',
  questions: '',
  toRevise: '',
  examples: '',
};

export function createInitialProgressState(): StudentCourseProgressState {
  return {
    schemaVersion: 1,
    storageMode: 'browser_local_storage',
    lastOpenedLecture: null,
    lastOpenedLab: null,
    theoryLectures: {},
    labSessions: {},
    updatedAt: new Date().toISOString(),
  };
}

export function loadProgressFromStorage(): StudentCourseProgressState {
  if (typeof window === 'undefined') {
    return createInitialProgressState();
  }
  try {
    const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return createInitialProgressState();
    const parsed = JSON.parse(raw) as Partial<StudentCourseProgressState>;
    if (!parsed || typeof parsed !== 'object') {
      return createInitialProgressState();
    }
    return {
      schemaVersion: 1,
      storageMode: 'browser_local_storage',
      lastOpenedLecture: typeof parsed.lastOpenedLecture === 'number' ? parsed.lastOpenedLecture : null,
      lastOpenedLab: typeof parsed.lastOpenedLab === 'number' ? parsed.lastOpenedLab : null,
      theoryLectures: parsed.theoryLectures && typeof parsed.theoryLectures === 'object' ? parsed.theoryLectures : {},
      labSessions: parsed.labSessions && typeof parsed.labSessions === 'object' ? parsed.labSessions : {},
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return createInitialProgressState();
  }
}

export function saveProgressToStorage(state: StudentCourseProgressState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota errors in restricted iframe/private browsing contexts
  }
}

/**
 * Pure helper: derive theory metrics & "What's Next?" deterministically
 * from the official 45-lecture lesson plan and explicit student progress.
 *
 * Lectures marked `needs_revision` are kept in the Revision Queue and do NOT
 * overwrite forward progression in `nextUpLecture`.
 */
export function computeTheoryMetrics(state: StudentCourseProgressState) {
  const totalLectures = THEORY_LECTURES.length; // 45
  let studiedCount = 0;
  let inProgressCount = 0;
  let needsRevisionCount = 0;
  let notStartedCount = 0;

  const revisionQueue: { lecture: TheoryLecture; record: LectureProgressRecord }[] = [];

  for (const lecture of THEORY_LECTURES) {
    const rec = state.theoryLectures[lecture.lectureNumber];
    const status: LectureStatus = rec?.status ?? 'not_started';
    if (status === 'studied') studiedCount++;
    else if (status === 'in_progress') inProgressCount++;
    else if (status === 'needs_revision') {
      needsRevisionCount++;
      revisionQueue.push({ lecture, record: rec });
    } else {
      notStartedCount++;
    }
  }

  const upcomingCount = totalLectures - studiedCount;
  const progressPercent = totalLectures > 0 ? Math.round((studiedCount / totalLectures) * 100) : 0;

  // Unit-wise metrics
  const unitMetrics = THEORY_UNITS.map((unit) => {
    const unitLectures = THEORY_LECTURES.filter((l) => l.unitNumber === unit.unitNumber);
    const total = unitLectures.length;
    const studied = unitLectures.filter(
      (l) => state.theoryLectures[l.lectureNumber]?.status === 'studied'
    ).length;
    const inProgress = unitLectures.filter(
      (l) => state.theoryLectures[l.lectureNumber]?.status === 'in_progress'
    ).length;
    const needsRevision = unitLectures.filter(
      (l) => state.theoryLectures[l.lectureNumber]?.status === 'needs_revision'
    ).length;
    return {
      unitNumber: unit.unitNumber,
      roman: unit.roman,
      slug: unit.slug,
      title: unit.title,
      total,
      studied,
      inProgress,
      needsRevision,
      percent: total > 0 ? Math.round((studied / total) * 100) : 0,
    };
  });

  // Determine "What's Next?" (UP NEXT)
  // Priority 1: First lecture currently `in_progress` (if student started it)
  // Priority 2: First lecture still `not_started` in official lesson plan sequence
  // Priority 3: If all 45 are studied/revision, null (course complete!)
  const firstInProgress = THEORY_LECTURES.find(
    (l) => state.theoryLectures[l.lectureNumber]?.status === 'in_progress'
  );
  const firstNotStarted = THEORY_LECTURES.find(
    (l) => (state.theoryLectures[l.lectureNumber]?.status ?? 'not_started') === 'not_started'
  );

  // If student has studied lectures 1..k, the next sequential unstudied lecture
  // takes precedence over revision items (revision items stay in Revision Queue).
  let nextUpLecture: TheoryLecture | null = null;
  let nextUpReason = '';

  if (firstInProgress) {
    nextUpLecture = firstInProgress;
    nextUpReason = 'Currently in progress — finish this lecture next.';
  } else if (firstNotStarted) {
    nextUpLecture = firstNotStarted;
    nextUpReason =
      studiedCount === 0
        ? 'Start your Generative AI journey from Lecture 1 of the official lesson plan.'
        : `Next unstudied lecture in the official CSE407 sequence after ${studiedCount} completed.`;
  }

  const continueLecture: TheoryLecture | null =
    state.lastOpenedLecture !== null
      ? THEORY_LECTURES.find((l) => l.lectureNumber === state.lastOpenedLecture) ?? null
      : null;

  return {
    totalLectures,
    studiedCount,
    inProgressCount,
    needsRevisionCount,
    notStartedCount,
    upcomingCount,
    progressPercent,
    unitMetrics,
    revisionQueue,
    nextUpLecture,
    nextUpReason,
    continueLecture,
  };
}

export function computeLabMetrics(state: StudentCourseProgressState) {
  const totalLabs = LAB_SESSIONS.length; // 15
  let studiedCount = 0;
  let inProgressCount = 0;
  let needsRevisionCount = 0;

  for (const lab of LAB_SESSIONS) {
    const status: LectureStatus = state.labSessions[lab.labNumber]?.status ?? 'not_started';
    if (status === 'studied') studiedCount++;
    else if (status === 'in_progress') inProgressCount++;
    else if (status === 'needs_revision') needsRevisionCount++;
  }

  const remainingCount = totalLabs - studiedCount;
  const progressPercent = totalLabs > 0 ? Math.round((studiedCount / totalLabs) * 100) : 0;

  const nextLab =
    LAB_SESSIONS.find((l) => state.labSessions[l.labNumber]?.status === 'in_progress') ??
    LAB_SESSIONS.find((l) => (state.labSessions[l.labNumber]?.status ?? 'not_started') === 'not_started') ??
    null;

  return {
    totalLabs,
    studiedCount,
    inProgressCount,
    needsRevisionCount,
    remainingCount,
    progressPercent,
    nextLab,
  };
}

function fromServerPayload(payload: StudentProgressSyncPayload): StudentCourseProgressState {
  const theoryLectures: StudentCourseProgressState['theoryLectures'] = {};
  const allLecNums = new Set<number>([
    ...Object.keys(payload.lectureStatuses || {}).map(Number),
    ...Object.keys(payload.lectureNotes || {}).map(Number),
  ]);
  for (const num of allLecNums) {
    const note = payload.lectureNotes?.[num];
    theoryLectures[num] = {
      lectureNumber: num,
      status: payload.lectureStatuses?.[num] ?? 'not_started',
      notes: {
        understood: note?.understood ?? '',
        questions: note?.questions ?? '',
        toRevise: note?.toRevise ?? '',
        examples: note?.examples ?? '',
      },
      updatedAt: note?.updatedAt ?? new Date().toISOString(),
    };
  }

  const labSessions: StudentCourseProgressState['labSessions'] = {};
  const allLabNums = new Set<number>([
    ...Object.keys(payload.labStatuses || {}).map(Number),
    ...Object.keys(payload.labNotes || {}).map(Number),
  ]);
  for (const num of allLabNums) {
    const note = payload.labNotes?.[num];
    labSessions[num] = {
      labNumber: num,
      status: payload.labStatuses?.[num] ?? 'not_started',
      observations: note?.observations ?? '',
      revisionNotes: note?.revisionNotes ?? '',
      updatedAt: note?.updatedAt ?? new Date().toISOString(),
    };
  }

  return {
    schemaVersion: 1,
    storageMode: 'browser_local_storage',
    lastOpenedLecture: payload.lastOpenedLecture,
    lastOpenedLab: payload.lastOpenedLab,
    theoryLectures,
    labSessions,
    updatedAt: new Date().toISOString(),
  };
}

export function useCourseProgress() {
  const { token, user } = useLmsAuth();
  const [state, setState] = useState<StudentCourseProgressState>(() => createInitialProgressState());
  const [syncing, setSyncing] = useState(false);

  // Load authenticated student's private progress & revision notes from server
  useEffect(() => {
    let active = true;
    if (!token || !user) {
      setState(createInitialProgressState());
      return;
    }
    setSyncing(true);
    lmsApi
      .getProgress(token)
      .then((res) => {
        if (active) {
          setState(fromServerPayload(res.progress));
        }
      })
      .catch(() => {
        // Keep clean initial state on transient error
      })
      .finally(() => {
        if (active) setSyncing(false);
      });
    return () => {
      active = false;
    };
  }, [token, user?.accountId]);

  const getLectureStatus = useCallback(
    (lectureNumber: number): LectureStatus => {
      return state.theoryLectures[lectureNumber]?.status ?? 'not_started';
    },
    [state.theoryLectures]
  );

  const getLectureNotes = useCallback(
    (lectureNumber: number): LecturePersonalNotes => {
      return state.theoryLectures[lectureNumber]?.notes ?? EMPTY_LECTURE_NOTES;
    },
    [state.theoryLectures]
  );

  const setLectureStatus = useCallback(
    (lectureNumber: number, status: LectureStatus) => {
      const now = new Date().toISOString();
      setState((prev) => {
        const existing = prev.theoryLectures[lectureNumber];
        return {
          ...prev,
          lastOpenedLecture: lectureNumber,
          updatedAt: now,
          theoryLectures: {
            ...prev.theoryLectures,
            [lectureNumber]: {
              lectureNumber,
              status,
              notes: existing?.notes ?? { ...EMPTY_LECTURE_NOTES },
              updatedAt: now,
            },
          },
        };
      });
      if (token) {
        lmsApi.updateLectureProgress(token, lectureNumber, { status, markOpened: true }).catch(() => {});
      }
    },
    [token]
  );

  const setLectureNotes = useCallback(
    (lectureNumber: number, notesPatch: Partial<LecturePersonalNotes>) => {
      const now = new Date().toISOString();
      setState((prev) => {
        const existing = prev.theoryLectures[lectureNumber];
        return {
          ...prev,
          lastOpenedLecture: lectureNumber,
          updatedAt: now,
          theoryLectures: {
            ...prev.theoryLectures,
            [lectureNumber]: {
              lectureNumber,
              status: existing?.status ?? 'in_progress',
              notes: {
                ...(existing?.notes ?? EMPTY_LECTURE_NOTES),
                ...notesPatch,
              },
              updatedAt: now,
            },
          },
        };
      });
      if (token) {
        lmsApi.updateLectureProgress(token, lectureNumber, { notes: notesPatch, markOpened: true }).catch(() => {});
      }
    },
    [token]
  );

  const markLectureOpened = useCallback(
    (lectureNumber: number) => {
      setState((prev) => {
        if (prev.lastOpenedLecture === lectureNumber) return prev;
        return {
          ...prev,
          lastOpenedLecture: lectureNumber,
          updatedAt: new Date().toISOString(),
        };
      });
      if (token) {
        lmsApi.updateLectureProgress(token, lectureNumber, { markOpened: true }).catch(() => {});
      }
    },
    [token]
  );

  const getLabRecord = useCallback(
    (labNumber: number): LabProgressRecord => {
      return (
        state.labSessions[labNumber] ?? {
          labNumber,
          status: 'not_started',
          observations: '',
          revisionNotes: '',
          updatedAt: '',
        }
      );
    },
    [state.labSessions]
  );

  const setLabStatus = useCallback(
    (labNumber: number, status: LectureStatus) => {
      const now = new Date().toISOString();
      setState((prev) => {
        const existing = prev.labSessions[labNumber];
        return {
          ...prev,
          lastOpenedLab: labNumber,
          updatedAt: now,
          labSessions: {
            ...prev.labSessions,
            [labNumber]: {
              labNumber,
              status,
              observations: existing?.observations ?? '',
              revisionNotes: existing?.revisionNotes ?? '',
              updatedAt: now,
            },
          },
        };
      });
      if (token) {
        lmsApi.updateLabProgress(token, labNumber, { status }).catch(() => {});
      }
    },
    [token]
  );

  const setLabNotes = useCallback(
    (labNumber: number, patch: { observations?: string; revisionNotes?: string }) => {
      const now = new Date().toISOString();
      setState((prev) => {
        const existing = prev.labSessions[labNumber];
        return {
          ...prev,
          lastOpenedLab: labNumber,
          updatedAt: now,
          labSessions: {
            ...prev.labSessions,
            [labNumber]: {
              labNumber,
              status: existing?.status ?? 'in_progress',
              observations: patch.observations ?? existing?.observations ?? '',
              revisionNotes: patch.revisionNotes ?? existing?.revisionNotes ?? '',
              updatedAt: now,
            },
          },
        };
      });
      if (token) {
        lmsApi.updateLabProgress(token, labNumber, patch).catch(() => {});
      }
    },
    [token]
  );

  const resetProgress = useCallback(() => {
    const fresh = createInitialProgressState();
    setState(fresh);
  }, []);

  const theoryMetrics = useMemo(() => computeTheoryMetrics(state), [state]);
  const labMetrics = useMemo(() => computeLabMetrics(state), [state]);

  return {
    state,
    syncing,
    theoryMetrics,
    labMetrics,
    getLectureStatus,
    getLectureNotes,
    setLectureStatus,
    setLectureNotes,
    markLectureOpened,
    getLabRecord,
    setLabStatus,
    setLabNotes,
    resetProgress,
  };
}
