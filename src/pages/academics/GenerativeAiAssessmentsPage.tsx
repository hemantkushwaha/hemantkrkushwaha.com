/**
 * Student Assessment Dashboard ("My Assessments")
 * Route: /academics/courses/generative-ai/assessments
 *
 * Strictly protected behind RequireCourseAuth — displays ONLY the signed-in student's
 * own Lecture Tests (45), Unit-End Tests (5), Learning Performance, Upcoming Assessments,
 * and separate CSE407P Lab Practical Assessments (15 + Capstone).
 */

import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Award,
  BarChart3,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FlaskConical,
  Lock,
  Play,
  RotateCcw,
} from 'lucide-react';
import { Container } from '../../components/common/Container';
import { AcademicBreadcrumbs } from '../../components/academics/AcademicBreadcrumbs';
import { CourseSwitcherBar } from '../../components/academics/genai/CourseSwitcherBar';
import { RequireCourseAuth } from '../../components/academics/genai/RequireCourseAuth';
import { AssessmentRunner } from '../../components/academics/genai/AssessmentRunner';
import { useLmsAuth } from '../../context/LmsAuthContext';
import { lmsApi, type LmsMyAssessmentsDashboard } from '../../lib/lmsApi';
import type { AssessmentAttemptRecord } from '../../types/lms';
import { THEORY_UNITS } from '../../data/generativeAiTheoryData';
import { Link } from '../../router/RouterContext';
import { usePageMetadata } from '../../hooks/usePageMetadata';

type AssessmentTab = 'lecture' | 'unit' | 'performance' | 'upcoming' | 'lab';

function MyAssessmentsContent() {
  const { token, user } = useLmsAuth();
  const [data, setData] = useState<LmsMyAssessmentsDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<AssessmentTab>('lecture');
  const [unitFilter, setUnitFilter] = useState<number | 'all'>('all');
  const [activeTestId, setActiveTestId] = useState<string | null>(null);
  const [selectedAttempt, setSelectedAttempt] = useState<AssessmentAttemptRecord | null>(null);

  const loadDashboard = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await lmsApi.getMyAssessments(token);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load your assessments.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const inspectAttempt = async (attemptId: string) => {
    if (!token) return;
    try {
      const res = await lmsApi.getAttemptById(token, attemptId);
      setSelectedAttempt(res.attempt);
    } catch {
      // Ignore transient error
    }
  };

  const breadcrumbs = [
    { label: 'Academics', href: '/academics' },
    { label: 'Courses & Subjects', href: '/academics/courses' },
    { label: 'Generative AI (CSE407)', href: '/academics/courses/generative-ai' },
    {
      label: 'My Assessments',
      href: '/academics/courses/generative-ai/assessments',
      isCurrent: true,
    },
  ];

  const completedLectureTests =
    data?.lectureTests.filter((t) => t.status === 'completed').length ?? 0;
  const completedUnitTests = data?.unitTests.filter((t) => t.status === 'completed').length ?? 0;

  return (
    <div className="space-y-10 pb-20">
      <header className="border-b border-stone-200/80 bg-stone-100/40 py-10 sm:py-12">
        <Container size="xl">
          <div className="space-y-5">
            <AcademicBreadcrumbs items={breadcrumbs} />
            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
              <div className="space-y-2.5 max-w-3xl">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono text-stone-600">
                  <span className="font-semibold text-stone-950">My Assessments</span>
                  <span aria-hidden="true">&middot;</span>
                  <span>{user?.fullName}</span>
                  {user?.universityRollNumber && (
                    <>
                      <span aria-hidden="true">&middot;</span>
                      <span>Roll {user.universityRollNumber}</span>
                    </>
                  )}
                  <span aria-hidden="true">&middot;</span>
                  <span>Private Student Record</span>
                </div>
                <h1 className="font-serif text-3xl sm:text-4xl font-medium tracking-tight text-stone-950">
                  My Assessments &amp; Learning Performance
                </h1>
                <p className="text-sm sm:text-base text-stone-600 leading-relaxed">
                  Complete mandatory lecture tests, unlock unit-end evaluations across Units I–V, review your server-graded performance, and access separate CSE407P lab practical assessments.
                </p>
              </div>

              <CourseSwitcherBar active="assessments" />
            </div>
          </div>
        </Container>
      </header>

      <Container size="xl">
        {loading && (
          <div className="rounded-xl border border-stone-200 bg-white p-10 text-center text-sm text-stone-500">
            Loading your personal assessment dashboard...
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-900 flex items-center gap-2.5">
            <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {!loading && data && (
          <div className="space-y-8">
            {/* KPI Summary Row */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
              {[
                {
                  label: 'Lecture Tests Completed',
                  value: `${completedLectureTests}/45`,
                  sub: 'CSE407 Theory',
                },
                {
                  label: 'Unit Tests Completed',
                  value: `${completedUnitTests}/5`,
                  sub: 'Units I–V',
                },
                {
                  label: 'Total Attempts',
                  value: String(data.performance.totalAttempts),
                  sub: 'Graded submissions',
                },
                {
                  label: 'Average Score',
                  value:
                    data.performance.averagePercentage !== null
                      ? `${data.performance.averagePercentage}%`
                      : '—',
                  sub: `${data.performance.passedTestsCount} passed`,
                },
                {
                  label: 'IST Schedule Date',
                  value: data.todayIST,
                  sub: 'Asia/Kolkata',
                },
              ].map((kpi) => (
                <div
                  key={kpi.label}
                  className="rounded-xl border border-stone-200 bg-white p-4 space-y-1"
                >
                  <span className="text-xs text-stone-500 block">{kpi.label}</span>
                  <span className="font-serif text-xl sm:text-2xl font-medium text-stone-950 tabular-nums block">
                    {kpi.value}
                  </span>
                  <span className="text-[11px] text-stone-400">{kpi.sub}</span>
                </div>
              ))}
            </div>

            {/* Section Tabs */}
            <div
              role="tablist"
              aria-label="Assessment sections"
              className="flex flex-wrap gap-1.5 border-b border-stone-200 pb-3"
            >
              {(
                [
                  ['lecture', 'Lecture Tests (45)', BookOpen],
                  ['unit', 'Unit-End Tests (5)', Award],
                  ['performance', 'Learning Performance', BarChart3],
                  ['upcoming', 'Upcoming Assessments', Calendar],
                  ['lab', 'CSE407P Lab Assessments', FlaskConical],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === id}
                  onClick={() => setActiveTab(id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                    activeTab === id
                      ? 'bg-stone-900 text-white'
                      : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            {/* SECTION A: LECTURE TESTS (45) */}
            {activeTab === 'lecture' && (
              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setUnitFilter('all')}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                        unitFilter === 'all'
                          ? 'bg-stone-900 text-white'
                          : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                      }`}
                    >
                      All Units (45)
                    </button>
                    {THEORY_UNITS.map((u) => (
                      <button
                        key={u.unitNumber}
                        type="button"
                        onClick={() => setUnitFilter(u.unitNumber)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                          unitFilter === u.unitNumber
                            ? 'bg-stone-900 text-white'
                            : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                        }`}
                      >
                        Unit {u.roman}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
                  <table className="w-full text-left border-collapse text-xs sm:text-sm">
                    <thead>
                      <tr className="bg-stone-50 border-b border-stone-200 font-mono text-[11px] uppercase text-stone-600">
                        <th className="py-3 px-4">Lecture</th>
                        <th className="py-3 px-4">Date</th>
                        <th className="py-3 px-4">Test Title</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4">Best Score</th>
                        <th className="py-3 px-4 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {data.lectureTests
                        .filter((t) => unitFilter === 'all' || t.unitNumber === unitFilter)
                        .map((t) => (
                          <tr key={t.testId} className="hover:bg-stone-50/70">
                            <td className="py-3 px-4 font-mono font-semibold text-stone-900 whitespace-nowrap">
                              L{String(t.lectureNumber).padStart(2, '0')} · U{t.unitNumber}
                            </td>
                            <td className="py-3 px-4 font-mono text-xs text-stone-600 whitespace-nowrap tabular-nums">
                              {t.plannedDate}
                            </td>
                            <td className="py-3 px-4 min-w-[220px] font-medium text-stone-900">
                              {t.title}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              {t.status === 'completed' && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-mono">
                                  <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                                  Completed
                                </span>
                              )}
                              {t.status === 'available' && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-900 text-[11px] font-mono">
                                  <ClipboardCheck className="w-3 h-3" aria-hidden="true" />
                                  Available
                                </span>
                              )}
                              {t.status === 'awaiting_faculty_approval' && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-mono">
                                  <Clock className="w-3 h-3" aria-hidden="true" />
                                  Pending Faculty Approval
                                </span>
                              )}
                              {t.status === 'locked_upcoming' && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-stone-100 border border-stone-200 text-stone-500 text-[11px] font-mono">
                                  <Lock className="w-3 h-3" aria-hidden="true" />
                                  Locked (Upcoming)
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 font-mono text-xs tabular-nums whitespace-nowrap">
                              {t.bestPercentage !== null ? (
                                <span className={t.passed ? 'text-emerald-800 font-semibold' : 'text-amber-800'}>
                                  {t.bestPercentage}% ({t.attemptsCount}x)
                                </span>
                              ) : (
                                <span className="text-stone-400">—</span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                              {(t.status === 'available' || t.status === 'completed') && (
                                <button
                                  type="button"
                                  onClick={() => setActiveTestId(t.testId)}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-stone-900 text-white text-xs font-medium hover:bg-stone-800 cursor-pointer"
                                >
                                  <Play className="w-3 h-3" aria-hidden="true" />
                                  <span>{t.status === 'completed' ? 'Retake' : 'Take Test'}</span>
                                </button>
                              )}
                              {t.latestAttemptId && (
                                <button
                                  type="button"
                                  onClick={() => inspectAttempt(t.latestAttemptId!)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-stone-300 bg-white text-stone-800 text-xs hover:bg-stone-50 cursor-pointer"
                                >
                                  Result
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* SECTION B: UNIT-END TESTS (UNITS I–V) */}
            {activeTab === 'unit' && (
              <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {data.unitTests.map((u) => (
                  <div
                    key={u.testId}
                    className="rounded-xl border border-stone-200 bg-white p-5 sm:p-6 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs font-mono text-stone-500">
                        <span className="font-semibold text-stone-950">Unit {u.unitNumber} End Test</span>
                        <span>Max Marks: {u.maxMarks}</span>
                      </div>
                      <h3 className="font-serif text-xl font-medium text-stone-950">{u.title}</h3>
                      {u.unlockReason && (
                        <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded p-2.5">
                          {u.unlockReason}
                        </p>
                      )}
                      {u.bestPercentage !== null && (
                        <p className="text-xs font-mono text-emerald-800">
                          Best Score: <strong>{u.bestPercentage}%</strong> ({u.attemptsCount} attempt
                          {u.attemptsCount === 1 ? '' : 's'})
                        </p>
                      )}
                    </div>

                    <div className="pt-3 border-t border-stone-100 flex flex-wrap items-center justify-between gap-2">
                      {u.status === 'available' || u.status === 'completed' ? (
                        <button
                          type="button"
                          onClick={() => setActiveTestId(u.testId)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-stone-900 text-white text-xs font-medium hover:bg-stone-800 cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{u.status === 'completed' ? 'Retake Unit Test' : 'Start Unit Test'}</span>
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-mono text-stone-500">
                          <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            {u.status === 'awaiting_faculty_approval'
                              ? 'Awaiting Faculty Approval'
                              : 'Locked Until Prerequisites Met'}
                          </span>
                        </span>
                      )}

                      {u.latestAttemptId && (
                        <button
                          type="button"
                          onClick={() => inspectAttempt(u.latestAttemptId!)}
                          className="text-xs font-medium text-stone-800 underline cursor-pointer"
                        >
                          View Last Result
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </section>
            )}

            {/* SECTION C: LEARNING PERFORMANCE */}
            {activeTab === 'performance' && (
              <section className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
                  {data.performance.unitWisePerformance.map((up) => (
                    <div
                      key={up.unitNumber}
                      className="rounded-xl border border-stone-200 bg-white p-4 space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs font-mono text-stone-500">
                        <span className="font-semibold text-stone-900">Unit {up.unitNumber}</span>
                        <span>
                          {up.completedLectureTests}/{up.totalLectureTests}
                        </span>
                      </div>
                      <div className="font-serif text-2xl font-medium text-stone-950 tabular-nums">
                        {up.averagePercentage !== null ? `${up.averagePercentage}%` : '—'}
                      </div>
                      <div className="text-[11px] text-stone-500">
                        Unit Test:{' '}
                        {up.unitTestBestPercentage !== null ? `${up.unitTestBestPercentage}%` : 'Not attempted'}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="rounded-xl border border-stone-200 bg-white p-5 space-y-3">
                    <h3 className="font-serif text-lg font-medium text-stone-950 flex items-center gap-2">
                      <RotateCcw className="w-4 h-4 text-amber-700" aria-hidden="true" />
                      <span>Weak Areas Identified from Missed Questions</span>
                    </h3>
                    {data.performance.weakAreas.length === 0 ? (
                      <p className="text-sm text-stone-600">
                        No weak areas flagged yet. Complete published lecture or unit tests to see topic-level diagnostics here.
                      </p>
                    ) : (
                      <ul className="space-y-1.5 text-sm text-stone-800 list-disc pl-5">
                        {data.performance.weakAreas.map((area) => (
                          <li key={area}>{area}</li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="rounded-xl border border-stone-200 bg-white p-5 space-y-3">
                    <h3 className="font-serif text-lg font-medium text-stone-950">
                      Recent Graded Attempts (Immutable History)
                    </h3>
                    {data.attempts.length === 0 ? (
                      <p className="text-sm text-stone-600">
                        You have not submitted any graded tests yet.
                      </p>
                    ) : (
                      <div className="divide-y divide-stone-100">
                        {data.attempts.slice(0, 8).map((att) => (
                          <div
                            key={att.id}
                            className="py-2.5 flex items-center justify-between gap-3 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-medium text-stone-950 truncate">{att.testTitle}</p>
                              <p className="font-mono text-stone-500">
                                Attempt #{att.attemptNumber} &middot; {att.submittedAt.slice(0, 10)}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span
                                className={`font-mono font-semibold ${
                                  att.passed ? 'text-emerald-800' : 'text-amber-800'
                                }`}
                              >
                                {att.score}/{att.maxMarks} ({att.percentage}%)
                              </span>
                              <button
                                type="button"
                                onClick={() => setSelectedAttempt(att)}
                                className="underline text-stone-700 hover:text-stone-950 cursor-pointer"
                              >
                                Details
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </section>
            )}

            {/* SECTION D: UPCOMING ASSESSMENTS */}
            {activeTab === 'upcoming' && (
              <section className="space-y-4">
                <p className="text-sm text-stone-600">
                  Upcoming scheduled lecture assessments based on the official CSE407 Asia/Kolkata calendar.
                </p>
                {data.upcomingAssessments.length === 0 ? (
                  <div className="rounded-xl border border-stone-200 bg-white p-6 text-sm text-stone-600">
                    All planned CSE407 lecture dates have been reached on the IST calendar.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {data.upcomingAssessments.map((item) => (
                      <div
                        key={item.testId}
                        className="rounded-xl border border-stone-200 bg-white p-4 flex items-center justify-between gap-4"
                      >
                        <div className="space-y-1">
                          <span className="font-mono text-[11px] uppercase text-stone-500">
                            {item.kind} assessment
                          </span>
                          <h3 className="font-medium text-stone-950 text-sm">{item.title}</h3>
                        </div>
                        <span className="font-mono text-xs bg-stone-100 border border-stone-200 rounded px-2.5 py-1 text-stone-800 shrink-0 tabular-nums">
                          {item.scheduledDate}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* SECTION E: SEPARATE CSE407P LAB ASSESSMENTS */}
            {activeTab === 'lab' && (
              <section className="space-y-4">
                <div className="rounded-lg bg-stone-50 border border-stone-200 p-4 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-stone-700">
                  <span>
                    <strong>CSE407P Generative AI Laboratory Assessments</strong> are tracked separately from CSE407 Theory and cover all 15 practical experiments plus the optional Lab Capstone.
                  </span>
                  <Link
                    href="/academics/courses/generative-ai-lab"
                    className="font-medium text-stone-900 underline shrink-0"
                  >
                    Open Lab Workspace
                  </Link>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {data.labAssessments.map((lab) => (
                    <div
                      key={lab.testId}
                      className="rounded-xl border border-stone-200 bg-white p-5 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs font-mono text-stone-500">
                          <span className="font-semibold text-stone-900">
                            {lab.labNumber ? `CSE407P · Lab ${lab.labNumber}` : 'CSE407P · Lab Capstone'}
                          </span>
                          <span>Max Marks: {lab.maxMarks}</span>
                        </div>
                        <h3 className="font-serif text-lg font-medium text-stone-950">{lab.title}</h3>
                        {lab.bestPercentage !== null && (
                          <p className="text-xs font-mono text-emerald-800">
                            Best Score: <strong>{lab.bestPercentage}%</strong>
                          </p>
                        )}
                      </div>

                      <div className="pt-3 border-t border-stone-100 flex items-center justify-between gap-2">
                        {lab.status === 'available' || lab.status === 'completed' ? (
                          <button
                            type="button"
                            onClick={() => setActiveTestId(lab.testId)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-stone-900 text-white text-xs font-medium hover:bg-stone-800 cursor-pointer"
                          >
                            <Play className="w-3 h-3" aria-hidden="true" />
                            <span>{lab.status === 'completed' ? 'Retake' : 'Start Practical Test'}</span>
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-mono text-stone-500">
                            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>
                              {lab.status === 'awaiting_faculty_approval'
                                ? 'Pending Faculty Approval'
                                : 'Locked (Upcoming Session)'}
                            </span>
                          </span>
                        )}

                        {lab.latestAttemptId && (
                          <button
                            type="button"
                            onClick={() => inspectAttempt(lab.latestAttemptId!)}
                            className="text-xs underline text-stone-700 cursor-pointer"
                          >
                            View Result
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </Container>

      {/* Active Assessment Runner Modal */}
      {activeTestId && (
        <AssessmentRunner
          testId={activeTestId}
          onClose={() => setActiveTestId(null)}
          onSubmitted={() => {
            loadDashboard();
          }}
        />
      )}

      {/* Attempt Detail Modal */}
      {selectedAttempt && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Attempt Result Details"
          className="fixed inset-0 z-50 bg-stone-950/75 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-2xl max-h-[85vh] rounded-xl bg-white border border-stone-200 shadow-xl overflow-y-auto p-6 space-y-4">
            <div className="flex items-start justify-between gap-4 border-b border-stone-100 pb-3">
              <div>
                <h3 className="font-serif text-xl font-medium text-stone-950">
                  {selectedAttempt.testTitle}
                </h3>
                <p className="text-xs font-mono text-stone-500">
                  Attempt #{selectedAttempt.attemptNumber} &middot; Score {selectedAttempt.score}/
                  {selectedAttempt.maxMarks} ({selectedAttempt.percentage}%)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAttempt(null)}
                className="px-3 py-1 rounded bg-stone-100 text-xs font-medium text-stone-800 hover:bg-stone-200 cursor-pointer"
              >
                Close
              </button>
            </div>
            {selectedAttempt.feedback.length === 0 ? (
              <p className="text-sm text-stone-600">
                Detailed question explanations are hidden by faculty policy for this test.
              </p>
            ) : (
              <div className="space-y-3">
                {selectedAttempt.feedback.map((fb, idx) => (
                  <div
                    key={fb.questionId}
                    className="rounded-lg border border-stone-200 p-3.5 text-xs space-y-1"
                  >
                    <div className="flex justify-between font-mono">
                      <span className="font-semibold text-stone-900">
                        Q{idx + 1} ({fb.coMapped})
                      </span>
                      <span className={fb.isCorrect ? 'text-emerald-700' : 'text-rose-700'}>
                        {fb.isCorrect ? 'Correct' : 'Incorrect'} ({fb.marksAwarded}/{fb.maxMarks}M)
                      </span>
                    </div>
                    {fb.explanation && <p className="text-stone-600">{fb.explanation}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function GenerativeAiAssessmentsPage() {
  usePageMetadata({
    title: 'My Assessments | CSE407 Generative AI | Hemant Kumar Kushwaha',
    description:
      'Personal lecture tests, unit-end assessments, learning performance analytics, and CSE407P lab practical evaluations.',
  });

  return (
    <RequireCourseAuth>
      <MyAssessmentsContent />
    </RequireCourseAuth>
  );
}
