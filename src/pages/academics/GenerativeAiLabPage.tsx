/**
 * Protected Separate Generative AI Laboratory Workspace (CSE407P)
 * Route: /academics/courses/generative-ai-lab
 *
 * Protected behind RequireCourseAuth(CSE407P).
 * Integrates:
 * - IST Calendar unlock state for all 15 planned lab sessions
 * - Separate Lab Practical Assessments (15 sessions) + Optional Lab Capstone Assessment
 * - Account-synced Lab Observations & Viva Revision Notes
 * - Official 12-Week Syllabus, Equipment, Safety Do's/Don'ts, Rubric & Lab CO-PO Matrix
 */

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  Lock,
  Play,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Container } from '../../components/common/Container';
import { AcademicBreadcrumbs } from '../../components/academics/AcademicBreadcrumbs';
import { CourseSwitcherBar } from '../../components/academics/genai/CourseSwitcherBar';
import { StatusBadge, StatusSelector } from '../../components/academics/genai/StatusControl';
import { CoPoMatrixTable } from '../../components/academics/genai/OutcomesAndAssessmentSection';
import { ResourceRow } from '../../components/academics/genai/ResourceRow';
import { RequireCourseAuth } from '../../components/academics/genai/RequireCourseAuth';
import { AssessmentRunner } from '../../components/academics/genai/AssessmentRunner';
import {
  LAB_BEYOND_SYLLABUS,
  LAB_COURSE_METADATA,
  LAB_CO_PO_MATRIX,
  LAB_EQUIPMENT_LIST,
  LAB_RUBRIC_COMPONENTS,
  LAB_SAFETY_DONTS,
  LAB_SAFETY_DOS,
  LAB_SESSIONS,
  LAB_SYLLABUS_WEEKS,
} from '../../data/generativeAiLabData';
import { getResourcesByType } from '../../data/generativeAiResources';
import { useCourseProgress } from '../../hooks/useCourseProgress';
import { useLmsAuth } from '../../context/LmsAuthContext';
import {
  lmsApi,
  type LmsLabSessionCalendarItem,
  type LmsMyAssessmentsDashboard,
} from '../../lib/lmsApi';
import { usePageMetadata } from '../../hooks/usePageMetadata';

type LabTab = 'sessions' | 'syllabus' | 'equipment' | 'rubric' | 'beyond';

function GenerativeAiLabContent() {
  const { token } = useLmsAuth();
  const { labMetrics, getLabRecord, setLabStatus, setLabNotes } = useCourseProgress();
  const [activeTab, setActiveTab] = useState<LabTab>('sessions');
  const [expandedLab, setExpandedLab] = useState<number | null>(1);

  const [labCalendar, setLabCalendar] = useState<Map<number, LmsLabSessionCalendarItem>>(new Map());
  const [labAssessments, setLabAssessments] = useState<LmsMyAssessmentsDashboard['labAssessments']>(
    []
  );
  const [activeTestId, setActiveTestId] = useState<string | null>(null);

  const labResources = getResourcesByType('lab_manual');

  const loadLabState = () => {
    if (!token) return;
    Promise.all([lmsApi.getLabCalendar(token), lmsApi.getMyAssessments(token)])
      .then(([calRes, assessRes]) => {
        const m = new Map<number, LmsLabSessionCalendarItem>();
        for (const s of calRes.sessions) m.set(s.labNumber, s);
        setLabCalendar(m);
        setLabAssessments(assessRes.labAssessments);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadLabState();
  }, [token]);

  const capstoneAssessment = labAssessments.find((a) => a.testId === 'cse407p-capstone') ?? null;

  const breadcrumbs = [
    { label: 'Academics', href: '/academics' },
    { label: 'Courses & Subjects', href: '/academics/courses' },
    {
      label: 'Generative AI Lab (CSE407P)',
      href: '/academics/courses/generative-ai-lab',
      isCurrent: true,
    },
  ];

  const tabs: { id: LabTab; label: string; count?: string }[] = [
    { id: 'sessions', label: '15 Lab Sessions', count: '15' },
    { id: 'syllabus', label: '12-Week Syllabus', count: '12' },
    { id: 'equipment', label: 'Equipment & Safety', count: '10' },
    { id: 'rubric', label: 'CO–PO & Rubric' },
    { id: 'beyond', label: 'Beyond Syllabus', count: '5' },
  ];

  return (
    <div className="space-y-12 pb-20">
      <header className="border-b border-stone-200/80 bg-stone-100/40 py-10 sm:py-12">
        <Container size="xl">
          <div className="space-y-5">
            <AcademicBreadcrumbs items={breadcrumbs} />

            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
              <div className="space-y-3 max-w-3xl">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono text-stone-600">
                  <span className="font-semibold text-stone-950">{LAB_COURSE_METADATA.courseCode}</span>
                  <span aria-hidden="true">&middot;</span>
                  <span>{LAB_COURSE_METADATA.courseType}</span>
                  <span aria-hidden="true">&middot;</span>
                  <span>Credits {LAB_COURSE_METADATA.credits}</span>
                  <span aria-hidden="true">&middot;</span>
                  <span>
                    Semester {LAB_COURSE_METADATA.semester} (Section {LAB_COURSE_METADATA.section})
                  </span>
                  <span aria-hidden="true">&middot;</span>
                  <span>{LAB_COURSE_METADATA.academicYear}</span>
                </div>

                <h1 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-medium tracking-tight text-stone-950">
                  Generative AI Laboratory
                </h1>

                <p className="text-sm sm:text-base text-stone-600 leading-relaxed">
                  {LAB_COURSE_METADATA.program} &middot; {LAB_COURSE_METADATA.facultyName} (
                  {LAB_COURSE_METADATA.facultyDesignation}) &middot; Hands-on practical workspace and practical assessments kept separate from CSE407 Theory.
                </p>
              </div>

              <CourseSwitcherBar active="lab" />
            </div>
          </div>
        </Container>
      </header>

      <Container size="xl">
        <div className="space-y-10">
          {/* Student Lab Progress + Optional Capstone Card */}
          <section className="rounded-xl border border-stone-200 bg-white p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-serif text-xl sm:text-2xl font-medium text-stone-950">
                  Your Laboratory Progress (CSE407P)
                </h2>
                <p className="text-xs sm:text-sm text-stone-600 mt-0.5">
                  Track each practical experiment, record private observations, and complete session practical evaluations.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-1.5 self-start sm:self-auto">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                <span>Synced to your verified student account</span>
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: 'Planned Sessions', value: String(labMetrics.totalLabs) },
                { label: 'Completed', value: String(labMetrics.studiedCount) },
                {
                  label: 'In Progress / Revise',
                  value: String(labMetrics.inProgressCount + labMetrics.needsRevisionCount),
                },
                { label: 'Lab Progress', value: `${labMetrics.progressPercent}%` },
              ].map((stat) => (
                <div key={stat.label} className="rounded-lg bg-stone-50 border border-stone-200/70 p-3.5">
                  <span className="text-xs text-stone-500 block">{stat.label}</span>
                  <span className="font-serif text-2xl font-medium text-stone-950 tabular-nums">
                    {stat.value}
                  </span>
                </div>
              ))}
            </div>

            <div className="h-2 w-full rounded-full bg-stone-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-stone-900 transition-all duration-300"
                style={{ width: `${labMetrics.progressPercent}%` }}
              />
            </div>

            {/* Optional Lab Capstone Evaluation Bar */}
            {capstoneAssessment && (
              <div className="rounded-lg bg-stone-50 border border-stone-200 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5 text-xs font-mono font-semibold text-stone-900">
                    <Award className="w-4 h-4 text-stone-700" aria-hidden="true" />
                    <span>{capstoneAssessment.title}</span>
                  </div>
                  <p className="text-xs text-stone-600">
                    Optional practical capstone evaluation covering end-to-end model building, evaluation, and responsible deployment.
                  </p>
                </div>
                {capstoneAssessment.status === 'available' ||
                capstoneAssessment.status === 'completed' ? (
                  <button
                    type="button"
                    onClick={() => setActiveTestId(capstoneAssessment.testId)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-stone-900 text-white text-xs font-medium hover:bg-stone-800 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {capstoneAssessment.status === 'completed'
                        ? `Retake (${capstoneAssessment.bestPercentage}%)`
                        : 'Start Lab Capstone'}
                    </span>
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-mono text-stone-500">
                    <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Pending Faculty Approval</span>
                  </span>
                )}
              </div>
            )}
          </section>

          {/* Workspace Tabs */}
          <div
            role="tablist"
            aria-label="Generative AI Lab sections"
            className="flex flex-wrap gap-1.5 border-b border-stone-200 pb-3"
          >
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-stone-900 text-white'
                      : 'bg-stone-100/80 text-stone-700 hover:bg-stone-200/80 hover:text-stone-950'
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.count && (
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        active ? 'text-stone-300' : 'text-stone-500'
                      }`}
                    >
                      ({tab.count})
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* TAB 1: ALL 15 PLANNED LAB SESSIONS */}
          {activeTab === 'sessions' && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-serif text-2xl font-medium text-stone-950">
                  Planned Laboratory Sessions (15 Sessions)
                </h2>
                <span className="text-xs font-mono text-stone-500">
                  Asia/Kolkata IST Calendar &middot; Separate Lab Assessments
                </span>
              </div>

              <div className="space-y-3">
                {LAB_SESSIONS.map((session) => {
                  const rec = getLabRecord(session.labNumber);
                  const cal = labCalendar.get(session.labNumber);
                  const isUnlocked = cal ? cal.isUnlocked : false;
                  const labAssess = labAssessments.find((a) => a.labNumber === session.labNumber);
                  const isOpen = expandedLab === session.labNumber;

                  return (
                    <article
                      key={session.labNumber}
                      className={`rounded-xl border bg-white overflow-hidden ${
                        isUnlocked ? 'border-stone-200' : 'border-stone-200 bg-stone-50/60 opacity-90'
                      }`}
                    >
                      <div className="p-4 sm:p-5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono text-stone-500">
                            <span className="font-semibold text-stone-950 tabular-nums">
                              Lab {String(session.labNumber).padStart(2, '0')}
                            </span>
                            <span aria-hidden="true">&middot;</span>
                            <span>Week {session.relatedWeek}</span>
                            <span aria-hidden="true">&middot;</span>
                            <span>Unit {session.unitLabel}</span>
                            <span aria-hidden="true">&middot;</span>
                            <span>{session.coMapped}</span>
                            {!isUnlocked && (
                              <>
                                <span aria-hidden="true">&middot;</span>
                                <span className="inline-flex items-center gap-1 text-amber-800 font-semibold">
                                  <Lock className="w-3 h-3" aria-hidden="true" />
                                  Upcoming · Locked
                                </span>
                              </>
                            )}
                          </div>
                          <StatusBadge status={rec.status} />
                        </div>

                        <h3 className="font-serif text-lg sm:text-xl font-medium text-stone-950 leading-snug">
                          {session.experimentTitle}
                        </h3>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-500">
                          <span className="inline-flex items-center gap-1.5 tabular-nums">
                            <Calendar className="w-3.5 h-3.5 text-stone-400" aria-hidden="true" />
                            <span>Planned: {session.plannedDate}</span>
                          </span>
                          <span className="text-stone-500">
                            Actual: {cal?.actualDateISO ?? 'Not yet recorded'}
                          </span>
                          <span>Tools: {session.toolsSuggested.join(', ')}</span>
                        </div>

                        <div className="pt-3 border-t border-stone-100 flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-2">
                            {isUnlocked ? (
                              <StatusSelector
                                compact
                                status={rec.status}
                                onChange={(next) => setLabStatus(session.labNumber, next)}
                              />
                            ) : (
                              <span className="text-xs font-mono text-stone-500">
                                Unlocks on {cal?.effectiveReleaseDateISO ?? session.plannedDate} (IST)
                              </span>
                            )}

                            {labAssess &&
                            (labAssess.status === 'available' || labAssess.status === 'completed') ? (
                              <button
                                type="button"
                                onClick={() => setActiveTestId(labAssess.testId)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-stone-900 text-white text-xs font-medium hover:bg-stone-800 cursor-pointer"
                              >
                                <Play className="w-3 h-3" aria-hidden="true" />
                                <span>
                                  {labAssess.status === 'completed'
                                    ? `Lab Check (${labAssess.bestPercentage}%)`
                                    : 'Practical Check'}
                                </span>
                              </button>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] font-mono text-stone-500 px-2 py-1 rounded bg-stone-100">
                                <Lock className="w-3 h-3" aria-hidden="true" />
                                <span>
                                  {labAssess?.status === 'awaiting_faculty_approval'
                                    ? 'Assessment Pending Approval'
                                    : 'Assessment Locked'}
                                </span>
                              </span>
                            )}
                          </div>

                          {isUnlocked && (
                            <button
                              type="button"
                              onClick={() => setExpandedLab(isOpen ? null : session.labNumber)}
                              aria-expanded={isOpen}
                              className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-800 hover:text-stone-950 cursor-pointer"
                            >
                              <span>
                                {isOpen ? 'Hide Observations & Notes' : 'Observations & Notes'}
                              </span>
                              {isOpen ? (
                                <ChevronUp className="w-4 h-4" aria-hidden="true" />
                              ) : (
                                <ChevronDown className="w-4 h-4" aria-hidden="true" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>

                      {isUnlocked && isOpen && (
                        <div className="bg-stone-50/70 border-t border-stone-200/80 p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
                          <label className="block space-y-1.5">
                            <span className="text-xs font-medium text-stone-800">
                              Lab Observations &amp; Outputs
                            </span>
                            <textarea
                              rows={3}
                              value={rec.observations}
                              onChange={(e) =>
                                setLabNotes(session.labNumber, { observations: e.target.value })
                              }
                              placeholder="Record hyperparameters, loss curves, generated outputs, or setup notes..."
                              className="w-full rounded-lg border border-stone-200 bg-white p-2.5 text-sm text-stone-900 focus:outline-none focus:border-stone-400"
                            />
                          </label>
                          <label className="block space-y-1.5">
                            <span className="text-xs font-medium text-stone-800">
                              Viva &amp; Revision Reminders
                            </span>
                            <textarea
                              rows={3}
                              value={rec.revisionNotes}
                              onChange={(e) =>
                                setLabNotes(session.labNumber, { revisionNotes: e.target.value })
                              }
                              placeholder="Questions to review before lab viva or practical exam..."
                              className="w-full rounded-lg border border-stone-200 bg-white p-2.5 text-sm text-stone-900 focus:outline-none focus:border-stone-400"
                            />
                          </label>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {/* TAB 2: 12-WEEK PRACTICAL SYLLABUS */}
          {activeTab === 'syllabus' && (
            <section className="space-y-4">
              <h2 className="font-serif text-2xl font-medium text-stone-950">
                Official 12-Week Practical Syllabus (CSE407P)
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {LAB_SYLLABUS_WEEKS.map((w) => (
                  <div
                    key={w.weekNumber}
                    className="rounded-xl border border-stone-200 bg-white p-5 space-y-3"
                  >
                    <div className="flex items-center justify-between text-xs font-mono text-stone-500">
                      <span className="font-semibold text-stone-950">Week {w.weekNumber}</span>
                      <span>
                        Lab{w.relatedLabNumbers.length > 1 ? 's' : ''}{' '}
                        {w.relatedLabNumbers.join(', ')}
                      </span>
                    </div>
                    <h3 className="font-serif text-lg font-medium text-stone-950">{w.title}</h3>
                    <ul className="list-disc pl-5 text-sm text-stone-700 space-y-1">
                      {w.topics.map((t, i) => (
                        <li key={i}>{t}</li>
                      ))}
                    </ul>
                    <div className="pt-2 border-t border-stone-100 text-xs text-stone-800">
                      <span className="font-semibold text-stone-950">Hands-On Lab Task: </span>
                      {w.labTask}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* TAB 3: EQUIPMENT, SOFTWARE & SAFETY */}
          {activeTab === 'equipment' && (
            <div className="space-y-10">
              <section className="space-y-3">
                <h2 className="font-serif text-2xl font-medium text-stone-950">
                  Lab Manuals &amp; Starter Notebooks
                </h2>
                {labResources.map((r) => (
                  <ResourceRow key={r.id} resource={r} scopeBadge="Course Resource" />
                ))}
              </section>

              <section className="space-y-4">
                <h2 className="font-serif text-2xl font-medium text-stone-950 flex items-center gap-2">
                  <Cpu className="w-5 h-5 text-stone-600" aria-hidden="true" />
                  <span>Equipment &amp; Software Requirements (Section 09)</span>
                </h2>
                <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
                  <table className="w-full text-sm text-left border-collapse">
                    <thead>
                      <tr className="bg-stone-50 border-b border-stone-200 text-xs font-mono text-stone-600">
                        <th className="py-3 px-4">#</th>
                        <th className="py-3 px-4">Equipment / Software</th>
                        <th className="py-3 px-4">Specification / Version</th>
                        <th className="py-3 px-4">Quantity</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {LAB_EQUIPMENT_LIST.map((item) => (
                        <tr key={item.srNo} className="hover:bg-stone-50/70">
                          <td className="py-3 px-4 font-mono text-xs text-stone-500 tabular-nums">
                            {item.srNo}
                          </td>
                          <td className="py-3 px-4 font-medium text-stone-950">{item.name}</td>
                          <td className="py-3 px-4 text-stone-700">{item.specification}</td>
                          <td className="py-3 px-4 font-mono text-xs text-stone-600">
                            {item.quantity}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="space-y-4">
                <h2 className="font-serif text-2xl font-medium text-stone-950">
                  General Laboratory Safety Instructions (Section 10)
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="rounded-xl border border-emerald-200/90 bg-white p-5 sm:p-6 space-y-3">
                    <h3 className="font-serif text-xl font-medium text-emerald-950 flex items-center gap-2">
                      <ShieldCheck className="w-5 h-5 text-emerald-700" aria-hidden="true" />
                      <span>Do&apos;s (What You Should Do)</span>
                    </h3>
                    <ul className="space-y-2.5 text-sm text-stone-700">
                      {LAB_SAFETY_DOS.map((item) => (
                        <li key={item.title} className="flex items-start gap-2.5">
                          <CheckCircle2
                            className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                          <span>
                            <strong className="font-medium text-stone-950">{item.title}:</strong>{' '}
                            {item.detail}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="rounded-xl border border-amber-200/90 bg-white p-5 sm:p-6 space-y-3">
                    <h3 className="font-serif text-xl font-medium text-amber-950 flex items-center gap-2">
                      <ShieldAlert className="w-5 h-5 text-amber-700" aria-hidden="true" />
                      <span>Don&apos;ts (What You Should Not Do)</span>
                    </h3>
                    <ul className="space-y-2.5 text-sm text-stone-700">
                      {LAB_SAFETY_DONTS.map((item) => (
                        <li key={item.title} className="flex items-start gap-2.5">
                          <AlertTriangle
                            className="w-4 h-4 text-amber-600 shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                          <span>
                            <strong className="font-medium text-stone-950">{item.title}:</strong>{' '}
                            {item.detail}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* TAB 4: SEPARATE LAB CO-PO MATRIX & ASSESSMENT RUBRIC */}
          {activeTab === 'rubric' && (
            <div className="space-y-10">
              <section className="space-y-4">
                <h2 className="font-serif text-2xl font-medium text-stone-950">
                  Laboratory Assessment Scheme &amp; Rubric (CSE407P)
                </h2>

                <div className="rounded-xl border border-amber-300/90 bg-amber-50/80 p-4 sm:p-5 flex items-start gap-3">
                  <AlertTriangle
                    className="w-5 h-5 text-amber-700 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="space-y-1 text-xs sm:text-sm text-amber-950">
                    <p className="font-semibold">
                      Faculty Verification Flagged (Source Document Inconsistency)
                    </p>
                    <p className="leading-relaxed">
                      1. Section 6 Syllabus (p. 9) lists Mode of Evaluation as{' '}
                      <strong>&ldquo;Laboratory 100%&rdquo;</strong>, whereas Section 12 Rubric (p. 14) specifies{' '}
                      <strong>60% Internal / 40% External</strong>.
                    </p>
                    <p className="leading-relaxed">
                      2. Section 12 Rubric text retains legacy wording referencing{' '}
                      <strong>&ldquo;Tableau practicals&rdquo;</strong> and{' '}
                      <strong>&ldquo;dashboard development&rdquo;</strong>. The official wording is preserved below until updated by faculty.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {LAB_RUBRIC_COMPONENTS.map((item) => (
                    <div
                      key={item.component}
                      className="rounded-xl border border-stone-200 bg-white p-5 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-serif text-lg font-medium text-stone-950">
                            {item.component}
                          </h3>
                          <span className="font-mono text-sm font-semibold text-stone-950 tabular-nums">
                            {item.weightage}
                          </span>
                        </div>
                        <p className="text-sm text-stone-600 leading-relaxed">{item.description}</p>
                      </div>
                      {item.needsFacultyVerification && (
                        <span className="text-[11px] font-mono text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1">
                          Pending faculty wording alignment
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </section>

              <section className="space-y-3">
                <div className="rounded-lg bg-stone-50 border border-stone-200 p-3.5 text-xs text-stone-600">
                  <strong>Note on Lab Course Outcomes:</strong> The CSE407P Lab Course File publishes the CO1–CO5 articulation matrix below (p. 9) without separate written CO statement descriptions. Formal lab CO text is pending faculty addition.
                </div>
                <CoPoMatrixTable
                  title="Laboratory CO–PO & PSO Mapping Matrix (CSE407P)"
                  subtitle="Official articulation matrix from CSE407P Section 6 (p. 9) — strictly separate from CSE407 Theory."
                  rows={LAB_CO_PO_MATRIX}
                />
              </section>
            </div>
          )}

          {/* TAB 5: BEYOND-SYLLABUS / INNOVATIVE EXPERIMENTS */}
          {activeTab === 'beyond' && (
            <section className="space-y-4">
              <div className="space-y-1">
                <h2 className="font-serif text-2xl font-medium text-stone-950 flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-stone-600" aria-hidden="true" />
                  <span>Beyond-Syllabus / Innovative Experiments (Section 17)</span>
                </h2>
                <p className="text-sm text-stone-600">
                  Five enrichment experiments designed for advanced learners and capstone exploration beyond the 12-week prescribed syllabus.
                </p>
              </div>

              <div className="space-y-3">
                {LAB_BEYOND_SYLLABUS.map((exp) => (
                  <div
                    key={exp.srNo}
                    className="rounded-xl border border-stone-200 bg-white p-5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-stone-500">
                      <span className="font-semibold text-stone-950">
                        Experiment {String(exp.srNo).padStart(2, '0')}
                      </span>
                      <span>COs Addressed: {exp.coAddressed}</span>
                    </div>
                    <h3 className="font-serif text-lg sm:text-xl font-medium text-stone-950 leading-snug">
                      {exp.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-stone-600">
                      <strong className="font-medium text-stone-800">Skills Addressed:</strong>{' '}
                      {exp.skillsAddressed}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </Container>

      {activeTestId && (
        <AssessmentRunner
          testId={activeTestId}
          onClose={() => setActiveTestId(null)}
          onSubmitted={() => loadLabState()}
        />
      )}
    </div>
  );
}

export function GenerativeAiLabPage() {
  usePageMetadata({
    title: 'CSE407P Generative AI Lab | Academics | Hemant Kumar Kushwaha',
    description:
      'Protected laboratory workspace for CSE407P Generative AI Lab — 15 IST-scheduled sessions, practical assessments, equipment, safety guide, and lab CO-PO matrix.',
  });

  return (
    <RequireCourseAuth courseCode="CSE407P">
      <GenerativeAiLabContent />
    </RequireCourseAuth>
  );
}
