/**
 * Complete Course Resources Hub for CSE407 (Generative AI — Theory)
 * Organizes all authentic PDF resources across clean, focused tabs:
 *  - Lecture Notes (10 verified Google Docs)
 *  - PPTs / Handouts (15 verified Google Slides)
 *  - Reference Material & Textbooks
 *  - Question Bank & Quiz Bank
 *  - Assignments (2 assignments, 6 application-based case study problems)
 *  - Quizzes (2 official Google Sheet links — no fabricated questions)
 *  - Case Studies & Mini Projects
 *  - Previous Year & Sample Question Papers (RVCE full model paper + FAT/SAT template)
 */

import { useState } from 'react';
import {
  AlertCircle,
  BookMarked,
  ClipboardList,
  ExternalLink,
  FileText,
  FolderKanban,
  HelpCircle,
  Presentation,
  ScrollText,
} from 'lucide-react';
import {
  GENERATIVE_AI_RESOURCES,
  getResourcesByType,
} from '../../../data/generativeAiResources';
import {
  PYQ_MODEL_PAPER,
  SAMPLE_QUESTION_PAPER_TEMPLATE,
  SYLLABUS_TEXTBOOKS,
  THEORY_ASSIGNMENTS,
  THEORY_CASE_STUDIES,
  THEORY_MINI_PROJECTS,
  THEORY_QUIZZES,
  THEORY_UNITS,
} from '../../../data/generativeAiTheoryData';
import { ResourceRow } from './ResourceRow';

type ResourceTab =
  | 'notes'
  | 'ppts'
  | 'references'
  | 'banks'
  | 'assignments'
  | 'quizzes'
  | 'projects'
  | 'papers';

const TABS: { id: ResourceTab; label: string; count?: string }[] = [
  { id: 'notes', label: 'Lecture Notes', count: '10' },
  { id: 'ppts', label: 'PPTs / Handouts', count: '15' },
  { id: 'references', label: 'References & Books', count: '12' },
  { id: 'banks', label: 'Question & Quiz Banks', count: '2' },
  { id: 'assignments', label: 'Assignments', count: '2' },
  { id: 'quizzes', label: 'Quizzes', count: '2' },
  { id: 'projects', label: 'Case Studies & Projects', count: '4' },
  { id: 'papers', label: 'Exam & PYQ Papers', count: '2' },
];

export function CourseResourcesHub() {
  const [activeTab, setActiveTab] = useState<ResourceTab>('notes');

  const lectureNotes = getResourcesByType('lecture_note');
  const ppts = getResourcesByType('ppt');
  const referenceMaterials = getResourcesByType('reference_material');
  const externalRefs = getResourcesByType('external_reference');
  const banks = GENERATIVE_AI_RESOURCES.filter(
    (r) => r.type === 'question_bank' || r.type === 'quiz_bank'
  );

  return (
    <section id="course-resources" aria-labelledby="resources-hub-heading" className="space-y-6">
      <div className="space-y-1.5 pb-4 border-b border-stone-200">
        <h2
          id="resources-hub-heading"
          className="font-serif text-2xl sm:text-3xl font-medium text-stone-950"
        >
          Course Resources Hub
        </h2>
        <p className="text-sm text-stone-600 max-w-3xl">
          Every link below was verified directly from the official CSE407 course file. Where an external document URL is not embedded in the source file, it is transparently marked as pending.
        </p>
      </div>

      {/* Horizontal Tab Selector */}
      <div
        role="tablist"
        aria-label="Course resource categories"
        className="flex flex-wrap gap-1.5 border-b border-stone-200 pb-3"
      >
        {TABS.map((tab) => {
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

      {/* TAB 1: LECTURE NOTES */}
      {activeTab === 'notes' && (
        <div className="space-y-6">
          <div className="flex items-center gap-2 text-xs text-stone-500">
            <FileText className="w-4 h-4 text-stone-500" aria-hidden="true" />
            <span>10 typed lecture note documents (2 per syllabus unit), hosted on Google Docs.</span>
          </div>
          {THEORY_UNITS.map((unit) => {
            const unitNotes = lectureNotes.filter((n) => n.unit === unit.unitNumber);
            return (
              <div key={unit.slug} className="space-y-2.5">
                <h3 className="font-serif text-lg font-medium text-stone-950">
                  Unit {unit.roman} — {unit.title}
                </h3>
                <div className="space-y-2.5">
                  {unitNotes.map((note) => (
                    <ResourceRow key={note.id} resource={note} />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 2: PPTS / HANDOUTS */}
      {activeTab === 'ppts' && (
        <div className="space-y-6">
          <div className="flex items-center gap-2 text-xs text-stone-500">
            <Presentation className="w-4 h-4 text-stone-500" aria-hidden="true" />
            <span>15 presentation decks (3 per unit, 29 slides each), hosted on Google Slides.</span>
          </div>
          {THEORY_UNITS.map((unit) => {
            const unitPpts = ppts.filter((p) => p.unit === unit.unitNumber);
            return (
              <div key={unit.slug} className="space-y-2.5">
                <h3 className="font-serif text-lg font-medium text-stone-950">
                  Unit {unit.roman} — {unit.title}
                </h3>
                <div className="space-y-2.5">
                  {unitPpts.map((ppt) => (
                    <ResourceRow key={ppt.id} resource={ppt} />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 3: REFERENCES & TEXTBOOKS */}
      {activeTab === 'references' && (
        <div className="space-y-8">
          <div className="space-y-3">
            <h3 className="font-serif text-lg font-medium text-stone-950 flex items-center gap-2">
              <BookMarked className="w-4 h-4 text-stone-600" aria-hidden="true" />
              <span>Course File Reference Material &amp; E-Resources (Section 13)</span>
            </h3>
            <div className="space-y-2.5">
              {referenceMaterials.map((item) => (
                <ResourceRow key={item.id} resource={item} />
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="font-serif text-lg font-medium text-stone-950">
              Verified Online Textbooks, NPTEL &amp; Course References (Section 33)
            </h3>
            <div className="space-y-2.5">
              {externalRefs.map((item) => (
                <ResourceRow key={item.id} resource={item} />
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="font-serif text-lg font-medium text-stone-950">
              Prescribed Syllabus Textbooks &amp; Reference Books (Section 6)
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {SYLLABUS_TEXTBOOKS.map((book) => (
                <div
                  key={book.id}
                  className="rounded-lg border border-stone-200 bg-white p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1">
                    <span className="font-mono text-[11px] text-stone-500">{book.type}</span>
                    <h4 className="font-serif text-base font-medium text-stone-950 leading-snug">
                      {book.title}
                    </h4>
                    <p className="text-xs text-stone-600">{book.authors}</p>
                    <p className="text-xs text-stone-500">{book.publisherAndYear}</p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-stone-500 pt-2 border-t border-stone-100">
                    <AlertCircle className="w-3.5 h-3.5 text-stone-400" aria-hidden="true" />
                    <span>Print citation (no PDF link embedded)</span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: QUESTION BANK & QUIZ BANK */}
      {activeTab === 'banks' && (
        <div className="space-y-5">
          <div className="rounded-lg bg-stone-50 border border-stone-200 p-4 text-xs sm:text-sm text-stone-700 space-y-1">
            <p className="font-medium text-stone-950">Academic Coverage Requirements</p>
            <p>
              <strong>Question Bank (Section 14):</strong> Minimum 90 questions per unit across all 5 units (Foundations of AI &amp; ANNs, Advanced Architectures, Data Preprocessing, GANs, Generative AI Applications).
            </p>
            <p>
              <strong>Quiz Bank (Section 15):</strong> Minimum 50 MCQs per unit across all 5 units.
            </p>
          </div>
          <div className="space-y-3">
            {banks.map((bank) => (
              <ResourceRow key={bank.id} resource={bank} />
            ))}
          </div>
        </div>
      )}

      {/* TAB 5: ASSIGNMENTS */}
      {activeTab === 'assignments' && (
        <div className="space-y-6">
          {[1, 2].map((num) => {
            const problems = THEORY_ASSIGNMENTS.filter((a) => a.assignmentNumber === num);
            const due = problems[0]?.submissionDate ?? '';
            return (
              <div
                key={num}
                className="rounded-xl border border-stone-200 bg-white p-5 sm:p-6 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-stone-100">
                  <div className="flex items-center gap-2">
                    <ClipboardList className="w-4 h-4 text-stone-600" aria-hidden="true" />
                    <h3 className="font-serif text-xl font-medium text-stone-950">
                      Assignment {num} — Application &amp; Case-Study Problems
                    </h3>
                  </div>
                  <span className="font-mono text-xs text-stone-600 tabular-nums">
                    Submission Due: {due} &middot; Weightage 5%
                  </span>
                </div>

                <div className="space-y-4">
                  {problems.map((p, idx) => (
                    <div
                      key={p.id}
                      className="rounded-lg bg-stone-50/80 border border-stone-200/70 p-4 space-y-2"
                    >
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono text-stone-500">
                        <span className="font-semibold text-stone-900">Problem {idx + 1}</span>
                        <span aria-hidden="true">&middot;</span>
                        <span>Unit {p.unitRoman}</span>
                        <span aria-hidden="true">&middot;</span>
                        <span>{p.coMapped}</span>
                        <span aria-hidden="true">&middot;</span>
                        <span>Bloom&apos;s Level {p.bloomsLevel}</span>
                      </div>
                      <p className="text-sm text-stone-800 leading-relaxed">{p.problemStatement}</p>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 6: QUIZZES */}
      {activeTab === 'quizzes' && (
        <div className="space-y-4">
          <div className="rounded-lg bg-stone-50 border border-stone-200 p-4 text-xs sm:text-sm text-stone-700">
            Official quizzes are linked directly to the faculty Google Sheets specified in Section 17 of the CSE407 course file. Unverified or fabricated quiz questions are intentionally excluded.
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {THEORY_QUIZZES.map((quiz) => (
              <div
                key={quiz.id}
                className="rounded-xl border border-stone-200 bg-white p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-mono text-stone-500">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-stone-900">
                      <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      Quiz {quiz.quizNumber}
                    </span>
                    <span className="tabular-nums">Scheduled: {quiz.scheduledDate}</span>
                  </div>
                  <h3 className="font-serif text-lg font-medium text-stone-950">{quiz.title}</h3>
                  <p className="text-xs text-stone-600">
                    CO Mapped: <strong className="font-medium text-stone-900">{quiz.coMapped}</strong> &middot; Weightage: 5%
                  </p>
                  {quiz.sourceNote && (
                    <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200/80 rounded px-2.5 py-1.5">
                      {quiz.sourceNote}
                    </p>
                  )}
                </div>

                <div>
                  {quiz.url ? (
                    <a
                      href={quiz.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-stone-900 text-white text-xs font-medium hover:bg-stone-800 transition-colors"
                    >
                      <span>Open Official Quiz Sheet</span>
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  ) : (
                    <span className="text-xs text-stone-500">Resource link pending</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 7: CASE STUDIES & MINI PROJECTS */}
      {activeTab === 'projects' && (
        <div className="space-y-8">
          <div className="space-y-3">
            <h3 className="font-serif text-xl font-medium text-stone-950 flex items-center gap-2">
              <FolderKanban className="w-4 h-4 text-stone-600" aria-hidden="true" />
              <span>Case Studies (Section 19)</span>
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {THEORY_CASE_STUDIES.map((cs) => (
                <div
                  key={cs.id}
                  className="rounded-xl border border-stone-200 bg-white p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-xs font-mono text-stone-500">
                      <span className="font-semibold text-stone-900">{cs.unitLabel}</span>
                      <span aria-hidden="true">&middot;</span>
                      <span>{cs.coMapped}</span>
                    </div>
                    <h4 className="font-serif text-lg font-medium text-stone-950">{cs.title}</h4>
                    <p className="text-sm text-stone-600 leading-relaxed">{cs.learningObjective}</p>
                    <p className="text-xs text-stone-700 pt-1">
                      <span className="font-medium text-stone-900">Tools &amp; Stack:</span> {cs.toolsAndStack}
                    </p>
                  </div>
                  <div className="pt-3 border-t border-stone-100 flex items-center gap-1.5 text-xs text-stone-500">
                    <AlertCircle className="w-3.5 h-3.5 text-stone-400" aria-hidden="true" />
                    <span>External case study document: Resource link pending</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="font-serif text-xl font-medium text-stone-950">
              Mini Projects &amp; Evaluation Rubric (Section 20)
            </h3>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {THEORY_MINI_PROJECTS.map((mp) => (
                <div
                  key={mp.id}
                  className="rounded-xl border border-stone-200 bg-white p-5 sm:p-6 space-y-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-x-2.5 text-xs font-mono text-stone-500">
                      <span className="font-semibold text-stone-900">{mp.coMapped}</span>
                      <span aria-hidden="true">&middot;</span>
                      <span>Team: {mp.teamSize}</span>
                      <span aria-hidden="true">&middot;</span>
                      <span>Duration: {mp.duration}</span>
                    </div>
                    <h4 className="font-serif text-xl font-medium text-stone-950">{mp.title}</h4>
                    <p className="text-sm text-stone-600 leading-relaxed">{mp.objective}</p>
                  </div>

                  <div className="rounded-lg bg-stone-50 border border-stone-200/80 p-3.5 space-y-2">
                    <p className="text-xs font-mono uppercase tracking-wider text-stone-500">
                      Evaluation Breakdown
                    </p>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                      {mp.evaluationCriteria.map((ec) => (
                        <div key={ec.criterion} className="flex items-center justify-between gap-2">
                          <span className="text-stone-700">{ec.criterion}</span>
                          <span className="font-mono font-medium text-stone-950 tabular-nums">
                            {ec.weight}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 8: EXAM & PYQ PAPERS */}
      {activeTab === 'papers' && (
        <div className="space-y-8">
          {/* Sample Question Paper Template */}
          <div className="rounded-xl border border-stone-200 bg-white p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-stone-100">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-mono text-stone-500">
                  <ScrollText className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Section 18 · Sample Question Paper Structure</span>
                </div>
                <h3 className="font-serif text-xl font-medium text-stone-950">
                  {SAMPLE_QUESTION_PAPER_TEMPLATE.examTitle}
                </h3>
                <p className="text-xs text-stone-600">{SAMPLE_QUESTION_PAPER_TEMPLATE.institution}</p>
              </div>
              <div className="text-xs font-mono text-stone-700 bg-stone-100 border border-stone-200 rounded-md px-3 py-1.5 tabular-nums">
                Time: {SAMPLE_QUESTION_PAPER_TEMPLATE.timeAllowed} &middot; Max Marks:{' '}
                {SAMPLE_QUESTION_PAPER_TEMPLATE.maxMarks}
              </div>
            </div>

            <div className="rounded-md bg-amber-50 border border-amber-200/90 p-3 text-xs text-amber-900">
              <strong>Faculty Verification Note:</strong> {SAMPLE_QUESTION_PAPER_TEMPLATE.codeDiscrepancyNote}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {SAMPLE_QUESTION_PAPER_TEMPLATE.sections.map((sec) => (
                <div
                  key={sec.name}
                  className="rounded-lg bg-stone-50 border border-stone-200/80 p-4 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="font-semibold text-stone-950">{sec.name}</span>
                    <span className="text-stone-700 tabular-nums">{sec.distribution}</span>
                  </div>
                  <p className="text-xs text-stone-600 leading-relaxed">{sec.rule}</p>
                </div>
              ))}
            </div>
          </div>

          {/* RVCE Model PYQ Paper (Complete Verbatim Archive from Section 24) */}
          <div className="rounded-xl border border-stone-200 bg-white p-5 sm:p-6 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-stone-200">
              <div className="space-y-1">
                <span className="text-xs font-mono text-stone-500">
                  Section 24 · Benchmark Previous Year / Model Question Paper
                </span>
                <h3 className="font-serif text-xl sm:text-2xl font-medium text-stone-950">
                  {PYQ_MODEL_PAPER.title}
                </h3>
                <p className="text-xs sm:text-sm text-stone-600">
                  {PYQ_MODEL_PAPER.institution} &middot; {PYQ_MODEL_PAPER.scheme}
                </p>
              </div>
              <div className="text-xs font-mono text-stone-800 bg-stone-100 border border-stone-200 rounded-md px-3 py-1.5 tabular-nums">
                Time: {PYQ_MODEL_PAPER.timeAllowed} &middot; Max Marks: {PYQ_MODEL_PAPER.maxMarks}
              </div>
            </div>

            <ul className="list-disc pl-5 text-xs sm:text-sm text-stone-600 space-y-1">
              {PYQ_MODEL_PAPER.instructions.map((ins, i) => (
                <li key={i}>{ins}</li>
              ))}
            </ul>

            {/* Part A */}
            <div className="space-y-3">
              <h4 className="font-serif text-lg font-medium text-stone-950">
                Part A — Short Answer Questions (10 × 2 = 20 Marks)
              </h4>
              <div className="divide-y divide-stone-100 border border-stone-200 rounded-lg overflow-hidden">
                {PYQ_MODEL_PAPER.partA.map((q) => (
                  <div
                    key={q.code}
                    className="p-3.5 bg-white flex items-start justify-between gap-4 text-sm"
                  >
                    <div className="flex items-start gap-3">
                      <span className="font-mono text-xs font-semibold text-stone-500 pt-0.5 tabular-nums shrink-0">
                        {q.code}
                      </span>
                      <p className="text-stone-800 leading-relaxed">{q.text}</p>
                    </div>
                    <span className="font-mono text-xs text-stone-500 shrink-0 tabular-nums">
                      [{q.marks}M]
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Part B */}
            <div className="space-y-4">
              <h4 className="font-serif text-lg font-medium text-stone-950">
                Part B — Long Answer Questions (5 × 16 = 80 Marks)
              </h4>
              <div className="space-y-4">
                {PYQ_MODEL_PAPER.partB.map((group) => (
                  <div
                    key={group.unitLabel}
                    className="rounded-lg border border-stone-200 bg-stone-50/60 p-4 space-y-3"
                  >
                    <h5 className="text-xs font-mono font-semibold uppercase tracking-wider text-stone-800">
                      {group.unitLabel}
                    </h5>
                    <div className="space-y-3">
                      {group.questions.map((q) => (
                        <div key={q.questionNumber} className="space-y-2">
                          {q.orGroup && (
                            <div className="text-center text-[11px] font-mono font-semibold text-stone-500 uppercase tracking-widest">
                              — OR —
                            </div>
                          )}
                          <div className="rounded-md bg-white border border-stone-200/80 p-3.5 space-y-2">
                            {q.parts.map((part) => (
                              <div
                                key={`${q.questionNumber}-${part.label}`}
                                className="flex items-start justify-between gap-3 text-sm"
                              >
                                <div className="flex items-start gap-2.5">
                                  <span className="font-mono text-xs font-semibold text-stone-700 pt-0.5 shrink-0">
                                    Q{q.questionNumber}.{part.label}
                                  </span>
                                  <p className="text-stone-800 leading-relaxed">{part.text}</p>
                                </div>
                                <span className="font-mono text-xs text-stone-500 shrink-0 tabular-nums">
                                  [{part.marks}M]
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
