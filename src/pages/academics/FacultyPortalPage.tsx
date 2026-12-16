/**
 * Faculty / Admin Course Management Portal
 * Route: /academics/courses/faculty
 *
 * Strictly protected behind RequireFacultyAuth (and backend requireFaculty 403).
 * Capabilities:
 * 1. Approved Student Roster (individual add + CSV bulk import + remove) & Registered Students (Activate/Deactivate)
 * 2. Official IST Schedule Controls (record Actual Date preserving immutable Planned Date,
 *    mark Conducted, Reschedule, Manual Release / Temporary Lock, Post Announcements)
 * 3. View-Only Resource Governance (Publish/Unpublish, Verification Status, Supabase Storage Path)
 * 4. Assessment & Question Review / Approval / Publishing (45 Lecture Tests + 5 Unit Tests + 15 Lab + Capstone)
 * 5. Student Assessment Performance Review
 */

import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Bell,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  Lock,
  Plus,
  Save,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { Container } from '../../components/common/Container';
import { AcademicBreadcrumbs } from '../../components/academics/AcademicBreadcrumbs';
import { CourseSwitcherBar } from '../../components/academics/genai/CourseSwitcherBar';
import { RequireFacultyAuth } from '../../components/academics/genai/RequireCourseAuth';
import { useLmsAuth } from '../../context/LmsAuthContext';
import { lmsApi, LmsApiError, type LmsLabSessionCalendarItem } from '../../lib/lmsApi';
import type {
  ApprovedRosterEntry,
  AssessmentAttemptRecord,
  AssessmentDefinition,
  LectureCalendarEntry,
  LmsUserProfile,
  ProtectedResourceMapping,
  ReleaseOverride,
} from '../../types/lms';
import type { CourseCode } from '../../types/generativeAiCourse';
import { usePageMetadata } from '../../hooks/usePageMetadata';

type FacultyTab = 'roster' | 'schedule' | 'resources' | 'tests' | 'performance';

function FacultyPortalContent() {
  const { token } = useLmsAuth();
  const [activeTab, setActiveTab] = useState<FacultyTab>('roster');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Roster & Students
  const [roster, setRoster] = useState<ApprovedRosterEntry[]>([]);
  const [students, setStudents] = useState<LmsUserProfile[]>([]);
  const [newRoll, setNewRoll] = useState('');
  const [newName, setNewName] = useState('');
  const [newCourse, setNewCourse] = useState<CourseCode>('CSE407');
  const [newSection, setNewSection] = useState('A');
  const [newEmail, setNewEmail] = useState('');
  const [csvText, setCsvText] = useState('');

  // Schedule & Announcements
  const [theoryLectures, setTheoryLectures] = useState<LectureCalendarEntry[]>([]);
  const [labSessions, setLabSessions] = useState<LmsLabSessionCalendarItem[]>([]);
  const [scheduleCourse, setScheduleCourse] = useState<CourseCode>('CSE407');
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');

  // Resources
  const [resources, setResources] = useState<
    (ProtectedResourceMapping & { storageObjectPath?: string })[]
  >([]);

  // Tests
  const [tests, setTests] = useState<AssessmentDefinition[]>([]);
  const [testKindFilter, setTestKindFilter] = useState<'lecture' | 'unit' | 'lab'>('lecture');
  const [editingTestId, setEditingTestId] = useState<string | null>(null);

  // Performance
  const [attempts, setAttempts] = useState<AssessmentAttemptRecord[]>([]);

  const flashNotice = (msg: string) => {
    setError(null);
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 4000);
  };

  const loadAll = useCallback(async () => {
    if (!token) return;
    try {
      const [rRes, sRes, calRes, labCalRes, resRes, testRes, perfRes] = await Promise.all([
        lmsApi.facultyListRoster(token),
        lmsApi.facultyListStudents(token),
        lmsApi.getTheoryCalendar(token),
        lmsApi.getLabCalendar(token),
        lmsApi.facultyListResources(token),
        lmsApi.facultyListTests(token),
        lmsApi.facultyGetPerformance(token),
      ]);
      setRoster(rRes.roster);
      setStudents(sRes.students);
      setTheoryLectures(calRes.lectures);
      setLabSessions(labCalRes.sessions);
      setResources(resRes.resources);
      setTests(testRes.tests);
      setAttempts(perfRes.attempts);
    } catch (err) {
      setError(err instanceof LmsApiError ? err.message : 'Unable to load faculty data.');
    }
  }, [token]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleAddRoster = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    try {
      await lmsApi.facultyAddRoster(token, {
        universityRollNumber: newRoll.trim(),
        fullName: newName.trim(),
        courseCode: newCourse,
        section: newSection.trim(),
        expectedEmail: newEmail.trim() || undefined,
      });
      setNewRoll('');
      setNewName('');
      setNewEmail('');
      await loadAll();
      flashNotice('Student added to approved enrollment roster.');
    } catch (err) {
      setError(err instanceof LmsApiError ? err.message : 'Failed to add roster student.');
    }
  };

  const handleCsvImport = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || !csvText.trim()) return;
    try {
      const res = await lmsApi.facultyImportRosterCsv(token, csvText);
      setCsvText('');
      await loadAll();
      flashNotice(`Imported ${res.importedCount} roster entries (${res.errors.length} skipped).`);
    } catch (err) {
      setError(err instanceof LmsApiError ? err.message : 'CSV import failed.');
    }
  };

  const handleRemoveRoster = async (rosterId: string) => {
    if (!token) return;
    await lmsApi.facultyRemoveRoster(token, rosterId);
    await loadAll();
  };

  const handleToggleStudentStatus = async (student: LmsUserProfile) => {
    if (!token) return;
    const nextStatus = student.accountStatus === 'active' ? 'inactive' : 'active';
    await lmsApi.facultySetStudentStatus(token, student.accountId, nextStatus);
    await loadAll();
    flashNotice(`Updated ${student.fullName} to ${nextStatus}.`);
  };

  const handleUpdateSchedule = async (
    courseCode: CourseCode,
    lectureNumber: number,
    patch: {
      actualDateISO?: string | null;
      rescheduledDateISO?: string | null;
      isConducted?: boolean;
      releaseOverride?: ReleaseOverride;
    }
  ) => {
    if (!token) return;
    try {
      await lmsApi.facultyUpdateSchedule(token, courseCode, lectureNumber, patch);
      await loadAll();
      flashNotice(`Updated schedule for ${courseCode} #${lectureNumber}. Planned date preserved.`);
    } catch (err) {
      setError(err instanceof LmsApiError ? err.message : 'Schedule update failed.');
    }
  };

  const handlePostAnnouncement = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    try {
      await lmsApi.facultyPostAnnouncement(token, {
        courseCode: scheduleCourse,
        title: annTitle.trim(),
        body: annBody.trim(),
      });
      setAnnTitle('');
      setAnnBody('');
      flashNotice(`Announcement published for ${scheduleCourse}.`);
    } catch (err) {
      setError(err instanceof LmsApiError ? err.message : 'Announcement failed.');
    }
  };

  const handleUpdateResource = async (
    resourceId: string,
    patch: {
      isPublished?: boolean;
      verificationStatus?: ProtectedResourceMapping['verificationStatus'];
      storageObjectPath?: string;
    }
  ) => {
    if (!token) return;
    await lmsApi.facultyUpdateResource(token, resourceId, patch);
    await loadAll();
    flashNotice('Resource view-only governance updated.');
  };

  const handleApproveTest = async (test: AssessmentDefinition, publish: boolean) => {
    if (!token) return;
    await lmsApi.facultyUpdateTest(token, test.id, {
      approvalStatus: 'faculty_approved',
      isPublished: publish,
    });
    await loadAll();
    flashNotice(`${test.title} ${publish ? 'approved and published' : 'saved as approved draft'}.`);
  };

  const handleBatchApprove = async (kind: 'lecture' | 'unit' | 'lab', publish: boolean) => {
    if (!token) return;
    const res = await lmsApi.facultyApproveBatch(token, { kind, publish });
    await loadAll();
    flashNotice(`Updated ${res.updatedCount} ${kind} assessments.`);
  };

  const editingTest = tests.find((t) => t.id === editingTestId) ?? null;

  const breadcrumbs = [
    { label: 'Academics', href: '/academics' },
    { label: 'Courses & Subjects', href: '/academics/courses' },
    { label: 'Faculty Control Portal', href: '/academics/courses/faculty', isCurrent: true },
  ];

  return (
    <div className="space-y-10 pb-20">
      <header className="border-b border-stone-200/80 bg-stone-100/40 py-10 sm:py-12">
        <Container size="xl">
          <div className="space-y-5">
            <AcademicBreadcrumbs items={breadcrumbs} />
            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
              <div className="space-y-2 max-w-3xl">
                <span className="text-xs font-mono font-semibold uppercase tracking-wider text-stone-600">
                  Faculty / Administrator Governance &middot; CSE407 &amp; CSE407P
                </span>
                <h1 className="font-serif text-3xl sm:text-4xl font-medium tracking-tight text-stone-950">
                  Course Management &amp; Assessment Portal
                </h1>
                <p className="text-sm sm:text-base text-stone-600 leading-relaxed">
                  Manage the approved student enrollment roster, control IST calendar unlocking without altering planned dates, enforce view-only material governance, and review/approve draft tests before publishing.
                </p>
              </div>
              <CourseSwitcherBar active="faculty" />
            </div>
          </div>
        </Container>
      </header>

      <Container size="xl">
        <div className="space-y-6">
          {notice && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-xs sm:text-sm text-emerald-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
              <span>{notice}</span>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3.5 text-xs sm:text-sm text-rose-900 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {/* Faculty Tabs */}
          <div
            role="tablist"
            aria-label="Faculty management tabs"
            className="flex flex-wrap gap-1.5 border-b border-stone-200 pb-3"
          >
            {(
              [
                ['roster', `Roster & Students (${roster.length})`, Users],
                ['schedule', 'Schedule & IST Unlocking', Calendar],
                ['resources', `View-Only Resources (${resources.length})`, FileCheck2],
                ['tests', `Tests & Approval (${tests.length})`, ClipboardCheck],
                ['performance', `Performance (${attempts.length})`, BarChart3],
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

          {/* TAB 1: ROSTER & STUDENT ACCOUNTS */}
          {activeTab === 'roster' && (
            <div className="space-y-8">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Add Single Roster Entry */}
                <form
                  onSubmit={handleAddRoster}
                  className="rounded-xl border border-stone-200 bg-white p-5 sm:p-6 space-y-4"
                >
                  <h2 className="font-serif text-xl font-medium text-stone-950 flex items-center gap-2">
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    <span>Add Approved Student to Roster</span>
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      value={newRoll}
                      onChange={(e) => setNewRoll(e.target.value)}
                      placeholder="University Roll Number *"
                      className="rounded-lg border border-stone-300 px-3 py-2 text-sm font-mono"
                    />
                    <input
                      type="text"
                      required
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="Full Name *"
                      className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                    <select
                      value={newCourse}
                      onChange={(e) => setNewCourse(e.target.value as CourseCode)}
                      className="rounded-lg border border-stone-300 px-3 py-2 text-sm bg-white"
                    >
                      <option value="CSE407">CSE407 (Theory)</option>
                      <option value="CSE407P">CSE407P (Lab)</option>
                    </select>
                    <input
                      type="text"
                      required
                      value={newSection}
                      onChange={(e) => setNewSection(e.target.value)}
                      placeholder="Section (e.g. A or A1)"
                      className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <input
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="Expected institutional email (optional)"
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-stone-900 text-white text-xs font-medium hover:bg-stone-800 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Add to Roster</span>
                  </button>
                </form>

                {/* CSV Bulk Roster Import */}
                <form
                  onSubmit={handleCsvImport}
                  className="rounded-xl border border-stone-200 bg-white p-5 sm:p-6 space-y-4"
                >
                  <h2 className="font-serif text-xl font-medium text-stone-950 flex items-center gap-2">
                    <Upload className="w-4 h-4" aria-hidden="true" />
                    <span>Import Student Roster (CSV)</span>
                  </h2>
                  <p className="text-xs text-stone-600">
                    Format per line: <code className="font-mono bg-stone-100 px-1 rounded">roll_number,full_name,course_code,section,expected_email</code>
                  </p>
                  <textarea
                    rows={5}
                    value={csvText}
                    onChange={(e) => setCsvText(e.target.value)}
                    placeholder={'23DS001,Aarav Sharma,CSE407,A,aarav@university.edu\n23DS001,Aarav Sharma,CSE407P,A1,aarav@university.edu'}
                    className="w-full rounded-lg border border-stone-300 p-3 text-xs font-mono"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-stone-900 text-white text-xs font-medium hover:bg-stone-800 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Import CSV Rows</span>
                  </button>
                </form>
              </div>

              {/* Approved Roster Table */}
              <div className="space-y-3">
                <h3 className="font-serif text-xl font-medium text-stone-950">
                  Approved Enrollment Roster ({roster.length})
                </h3>
                <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
                  <table className="w-full text-left border-collapse text-xs sm:text-sm">
                    <thead>
                      <tr className="bg-stone-50 border-b border-stone-200 font-mono text-[11px] uppercase text-stone-600">
                        <th className="py-3 px-4">Roll No.</th>
                        <th className="py-3 px-4">Full Name</th>
                        <th className="py-3 px-4">Course &amp; Section</th>
                        <th className="py-3 px-4">Expected Email</th>
                        <th className="py-3 px-4 text-right">Remove</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {roster.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-6 text-center text-stone-500">
                            No students in the approved roster yet. Add students individually or paste CSV above.
                          </td>
                        </tr>
                      ) : (
                        roster.map((entry) => (
                          <tr key={entry.id}>
                            <td className="py-2.5 px-4 font-mono font-semibold text-stone-900">
                              {entry.universityRollNumber}
                            </td>
                            <td className="py-2.5 px-4 text-stone-900">{entry.fullName}</td>
                            <td className="py-2.5 px-4 font-mono text-xs text-stone-700">
                              {entry.courseCode} · Sec {entry.section}
                            </td>
                            <td className="py-2.5 px-4 text-xs text-stone-500">
                              {entry.expectedEmail || 'Any verified email'}
                            </td>
                            <td className="py-2.5 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => handleRemoveRoster(entry.id)}
                                aria-label={`Remove ${entry.universityRollNumber}`}
                                className="p-1.5 text-stone-500 hover:text-rose-700 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" aria-hidden="true" />
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Registered Student Accounts */}
              <div className="space-y-3">
                <h3 className="font-serif text-xl font-medium text-stone-950">
                  Registered Student Accounts ({students.length})
                </h3>
                <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
                  <table className="w-full text-left border-collapse text-xs sm:text-sm">
                    <thead>
                      <tr className="bg-stone-50 border-b border-stone-200 font-mono text-[11px] uppercase text-stone-600">
                        <th className="py-3 px-4">Roll No.</th>
                        <th className="py-3 px-4">Student</th>
                        <th className="py-3 px-4">Contact</th>
                        <th className="py-3 px-4">Enrollments</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Control</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {students.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-6 text-center text-stone-500">
                            No students have activated accounts yet.
                          </td>
                        </tr>
                      ) : (
                        students.map((st) => (
                          <tr key={st.accountId}>
                            <td className="py-3 px-4 font-mono font-semibold text-stone-900">
                              {st.universityRollNumber}
                            </td>
                            <td className="py-3 px-4">
                              <div className="font-medium text-stone-900">{st.fullName}</div>
                              <div className="text-[11px] font-mono text-stone-500">
                                {st.emailVerified ? 'Email Verified' : 'Pending Email'}
                              </div>
                            </td>
                            <td className="py-3 px-4 text-xs text-stone-600">
                              <div>{st.email}</div>
                              <div>{st.mobileNumber}</div>
                            </td>
                            <td className="py-3 px-4 font-mono text-xs text-stone-700">
                              {st.enrollments.map((e) => `${e.courseCode}(${e.section})`).join(', ')}
                            </td>
                            <td className="py-3 px-4 font-mono text-xs">
                              <span
                                className={
                                  st.accountStatus === 'active'
                                    ? 'text-emerald-800 font-semibold'
                                    : 'text-rose-700 font-semibold'
                                }
                              >
                                {st.accountStatus}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => handleToggleStudentStatus(st)}
                                className="px-3 py-1.5 rounded border border-stone-300 text-xs font-medium hover:bg-stone-100 cursor-pointer"
                              >
                                {st.accountStatus === 'active' ? 'Deactivate' : 'Activate'}
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: SCHEDULE & IST UNLOCK CONTROLS */}
          {activeTab === 'schedule' && (
            <div className="space-y-6">
              {/* Post Faculty Announcement */}
              <form
                onSubmit={handlePostAnnouncement}
                className="rounded-xl border border-stone-200 bg-white p-5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-serif text-lg font-medium text-stone-950 flex items-center gap-2">
                    <Bell className="w-4 h-4 text-amber-700" aria-hidden="true" />
                    <span>Post Schedule Update / Faculty Announcement</span>
                  </h2>
                  <div className="flex gap-1.5">
                    {(['CSE407', 'CSE407P'] as CourseCode[]).map((code) => (
                      <button
                        key={code}
                        type="button"
                        onClick={() => setScheduleCourse(code)}
                        className={`px-3 py-1 rounded text-xs font-mono cursor-pointer ${
                          scheduleCourse === code
                            ? 'bg-stone-900 text-white'
                            : 'bg-stone-100 text-stone-700'
                        }`}
                      >
                        {code}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <input
                    type="text"
                    required
                    value={annTitle}
                    onChange={(e) => setAnnTitle(e.target.value)}
                    placeholder="Announcement title"
                    className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    required
                    value={annBody}
                    onChange={(e) => setAnnBody(e.target.value)}
                    placeholder="Details (e.g., Lecture 5 moved to room 204 or released early)"
                    className="md:col-span-2 rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-md bg-stone-900 text-white text-xs font-medium hover:bg-stone-800 cursor-pointer"
                >
                  Publish Announcement to {scheduleCourse}
                </button>
              </form>

              {/* Schedule Control Table */}
              <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-stone-50 border-b border-stone-200 font-mono text-[11px] uppercase text-stone-600">
                      <th className="py-3 px-3">#</th>
                      <th className="py-3 px-3">Topic</th>
                      <th className="py-3 px-3">Planned (Immutable)</th>
                      <th className="py-3 px-3">Actual Date</th>
                      <th className="py-3 px-3">Conducted</th>
                      <th className="py-3 px-3">Release Control</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {(scheduleCourse === 'CSE407'
                      ? theoryLectures.map((l) => ({
                          num: l.lectureNumber,
                          title: l.topic,
                          planned: l.plannedDate,
                          actualDateISO: l.actualDateISO,
                          isConducted: l.isConducted,
                          releaseOverride: l.releaseOverride,
                        }))
                      : labSessions.map((s) => ({
                          num: s.labNumber,
                          title: s.experimentTitle,
                          planned: s.plannedDate,
                          actualDateISO: s.actualDateISO,
                          isConducted: s.isConducted,
                          releaseOverride: s.releaseOverride,
                        }))
                    ).map((row) => (
                      <tr key={row.num} className="hover:bg-stone-50/70">
                        <td className="py-2.5 px-3 font-mono font-semibold text-stone-900">
                          {row.num}
                        </td>
                        <td className="py-2.5 px-3 min-w-[200px] text-stone-900">{row.title}</td>
                        <td className="py-2.5 px-3 font-mono text-stone-600 whitespace-nowrap">
                          {row.planned}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <input
                            type="date"
                            value={row.actualDateISO || ''}
                            onChange={(e) =>
                              handleUpdateSchedule(scheduleCourse, row.num, {
                                actualDateISO: e.target.value || null,
                                isConducted: Boolean(e.target.value),
                              })
                            }
                            className="rounded border border-stone-300 px-2 py-1 text-xs font-mono"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            type="checkbox"
                            checked={row.isConducted}
                            onChange={(e) =>
                              handleUpdateSchedule(scheduleCourse, row.num, {
                                isConducted: e.target.checked,
                              })
                            }
                            aria-label={`Mark ${row.num} conducted`}
                          />
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <select
                            value={row.releaseOverride}
                            onChange={(e) =>
                              handleUpdateSchedule(scheduleCourse, row.num, {
                                releaseOverride: e.target.value as ReleaseOverride,
                              })
                            }
                            className="rounded border border-stone-300 px-2 py-1 text-xs bg-white"
                          >
                            <option value="calendar">Follow IST Calendar</option>
                            <option value="released">Release Manually Now</option>
                            <option value="locked">Lock Temporarily</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: VIEW-ONLY RESOURCE GOVERNANCE */}
          {activeTab === 'resources' && (
            <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-stone-50 border-b border-stone-200 font-mono text-[11px] uppercase text-stone-600">
                    <th className="py-3 px-4">Resource</th>
                    <th className="py-3 px-4">Scope &amp; Lectures</th>
                    <th className="py-3 px-4">Viewer Mode</th>
                    <th className="py-3 px-4">Published</th>
                    <th className="py-3 px-4">Verification</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {resources.map((r) => (
                    <tr key={r.resourceId}>
                      <td className="py-3 px-4 min-w-[220px]">
                        <div className="font-medium text-stone-950">{r.resourceTitle}</div>
                        <div className="font-mono text-[11px] text-stone-500">
                          {r.courseCode} · {r.resourceType}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-stone-600">
                        <span className="uppercase">{r.resourceScope}</span> (L
                        {r.lectureNumbers.slice(0, 3).join(',')}
                        {r.lectureNumbers.length > 3 ? '…' : ''})
                      </td>
                      <td className="py-3 px-4 font-mono text-stone-700">{r.viewerKind}</td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateResource(r.resourceId, { isPublished: !r.isPublished })
                          }
                          className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
                            r.isPublished
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : 'bg-stone-100 text-stone-600 border border-stone-200'
                          }`}
                        >
                          {r.isPublished ? 'Published' : 'Hidden'}
                        </button>
                      </td>
                      <td className="py-3 px-4">
                        <select
                          value={r.verificationStatus}
                          onChange={(e) =>
                            handleUpdateResource(r.resourceId, {
                              verificationStatus: e.target
                                .value as ProtectedResourceMapping['verificationStatus'],
                            })
                          }
                          className="rounded border border-stone-300 px-2 py-1 text-xs bg-white"
                        >
                          <option value="verified_view_only">Verified View-Only</option>
                          <option value="pending_permission_fix">Pending Permission Fix</option>
                          <option value="pending_url">Pending URL</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* TAB 4: TESTS & QUESTION APPROVAL */}
          {activeTab === 'tests' && (
            <div className="space-y-5">
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950">
                <div>
                  <strong>Academic Governance:</strong> All generated lecture, unit, and lab assessments start as{' '}
                  <code>Pending Faculty Approval</code> and remain hidden from students until reviewed and published by faculty.
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleBatchApprove(testKindFilter, true)}
                    className="px-3 py-1.5 rounded bg-stone-900 text-white text-xs font-medium hover:bg-stone-800 cursor-pointer"
                  >
                    Approve &amp; Publish All {testKindFilter.toUpperCase()} Tests
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(['lecture', 'unit', 'lab'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      setTestKindFilter(k);
                      setEditingTestId(null);
                    }}
                    className={`px-3.5 py-1.5 rounded-md text-xs font-medium capitalize cursor-pointer ${
                      testKindFilter === k
                        ? 'bg-stone-900 text-white'
                        : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                    }`}
                  >
                    {k} Tests ({tests.filter((t) => t.kind === k).length})
                  </button>
                ))}
              </div>

              {editingTest ? (
                <div className="rounded-xl border border-stone-200 bg-white p-5 sm:p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-3">
                    <div>
                      <span className="font-mono text-xs text-stone-500">
                        {editingTest.id} &middot; {editingTest.approvalStatus}
                      </span>
                      <h3 className="font-serif text-xl font-medium text-stone-950">
                        {editingTest.title}
                      </h3>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleApproveTest(editingTest, true)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-emerald-800 text-white text-xs font-medium hover:bg-emerald-900 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Approve &amp; Publish</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingTestId(null)}
                        className="px-3 py-2 rounded bg-stone-100 text-xs font-medium text-stone-800 cursor-pointer"
                      >
                        Back to List
                      </button>
                    </div>
                  </div>

                  {/* Questions Editor */}
                  <div className="space-y-4">
                    {editingTest.questions.map((q, idx) => (
                      <div key={q.id} className="rounded-lg border border-stone-200 p-4 space-y-2.5 text-xs">
                        <div className="flex items-center justify-between font-mono text-stone-500">
                          <span>
                            Q{idx + 1} · {q.coMapped} · {q.marks}M · Source: {q.sourceOrigin}
                          </span>
                          <span>Correct Option: #{q.correctOptionIndex + 1}</span>
                        </div>
                        <p className="text-sm font-medium text-stone-950">{q.prompt}</p>
                        <ol className="list-decimal pl-5 space-y-1 text-stone-700">
                          {q.options.map((opt, oi) => (
                            <li
                              key={oi}
                              className={oi === q.correctOptionIndex ? 'font-semibold text-emerald-800' : ''}
                            >
                              {opt}
                            </li>
                          ))}
                        </ol>
                        <p className="text-stone-600 bg-stone-50 rounded p-2">
                          <strong>Explanation:</strong> {q.explanation}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-stone-50 border-b border-stone-200 font-mono text-[11px] uppercase text-stone-600">
                        <th className="py-3 px-4">Assessment</th>
                        <th className="py-3 px-4">Questions</th>
                        <th className="py-3 px-4">Approval Status</th>
                        <th className="py-3 px-4">Published</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {tests
                        .filter((t) => t.kind === testKindFilter)
                        .map((t) => (
                          <tr key={t.id}>
                            <td className="py-3 px-4 min-w-[220px]">
                              <div className="font-medium text-stone-950">{t.title}</div>
                              <div className="font-mono text-[11px] text-stone-500">
                                {t.id} &middot; {t.settings.maxMarks}M &middot; {t.settings.durationMinutes} min
                              </div>
                            </td>
                            <td className="py-3 px-4 font-mono">{t.questions.length} Qs</td>
                            <td className="py-3 px-4 font-mono">
                              {t.approvalStatus === 'faculty_approved' ? (
                                <span className="text-emerald-800 font-semibold">Faculty Approved</span>
                              ) : (
                                <span className="text-amber-800">Pending Approval</span>
                              )}
                            </td>
                            <td className="py-3 px-4 font-mono">
                              {t.isPublished ? (
                                <span className="text-emerald-800 font-semibold">Live</span>
                              ) : (
                                <span className="text-stone-500 inline-flex items-center gap-1">
                                  <Lock className="w-3 h-3" aria-hidden="true" /> Draft
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                              <button
                                type="button"
                                onClick={() => setEditingTestId(t.id)}
                                className="px-2.5 py-1 rounded border border-stone-300 text-stone-800 hover:bg-stone-50 cursor-pointer"
                              >
                                Inspect Questions
                              </button>
                              <button
                                type="button"
                                onClick={() => handleApproveTest(t, !t.isPublished)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-stone-900 text-white hover:bg-stone-800 cursor-pointer"
                              >
                                <Save className="w-3 h-3" aria-hidden="true" />
                                <span>{t.isPublished ? 'Unpublish' : 'Approve & Publish'}</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 5: STUDENT PERFORMANCE OVERVIEW */}
          {activeTab === 'performance' && (
            <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="bg-stone-50 border-b border-stone-200 font-mono text-[11px] uppercase text-stone-600">
                    <th className="py-3 px-4">Roll No.</th>
                    <th className="py-3 px-4">Student</th>
                    <th className="py-3 px-4">Assessment</th>
                    <th className="py-3 px-4">Score</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Submitted</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {attempts.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-stone-500">
                        No student assessment submissions recorded yet.
                      </td>
                    </tr>
                  ) : (
                    attempts.map((a) => (
                      <tr key={a.id}>
                        <td className="py-3 px-4 font-mono font-semibold text-stone-900">
                          {a.studentRollNumber || '—'}
                        </td>
                        <td className="py-3 px-4 text-stone-900">{a.studentName || 'Student'}</td>
                        <td className="py-3 px-4">{a.testTitle}</td>
                        <td className="py-3 px-4 font-mono tabular-nums">
                          {a.score}/{a.maxMarks} ({a.percentage}%)
                        </td>
                        <td className="py-3 px-4 font-mono text-xs">
                          <span className={a.passed ? 'text-emerald-800 font-semibold' : 'text-amber-800'}>
                            {a.passed ? 'Passed' : 'Needs Revision'}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-stone-500">
                          {a.submittedAt.slice(0, 16).replace('T', ' ')}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Container>
    </div>
  );
}

export function FacultyPortalPage() {
  usePageMetadata({
    title: 'Faculty Control Portal | CSE407 & CSE407P | Hemant Kumar Kushwaha',
    description:
      'Faculty management portal for student roster enrollment, IST lecture unlocking, view-only resources, and assessment approval.',
  });

  return (
    <RequireFacultyAuth>
      <FacultyPortalContent />
    </RequireFacultyAuth>
  );
}
