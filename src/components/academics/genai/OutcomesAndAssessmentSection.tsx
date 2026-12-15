/**
 * Course Outcomes, CO-PO/PSO Mapping Matrix, Expandable PO/PSO Definitions,
 * Assessment Plan, and Innovative Teaching Practices.
 *
 * Reusable across CSE407 (Theory) and CSE407P (Lab) with strictly separate matrices.
 */

import { useState } from 'react';
import { ChevronDown, ChevronUp, Info } from 'lucide-react';
import type {
  CoPoMappingRow,
  CourseOutcome,
  InnovativePractice,
  TheoryAssessmentItem,
} from '../../../types/generativeAiCourse';
import { PROGRAM_OUTCOMES_AND_PSOS } from '../../../data/generativeAiTheoryData';

const MATRIX_COLUMNS: (keyof Omit<CoPoMappingRow, 'co'>)[] = [
  'PO1', 'PO2', 'PO3', 'PO4', 'PO5', 'PO6', 'PO7', 'PO8', 'PO9', 'PO10', 'PO11', 'PO12',
  'PSO1', 'PSO2', 'PSO3',
];

interface CoPoMatrixTableProps {
  title: string;
  subtitle: string;
  rows: CoPoMappingRow[];
}

export function CoPoMatrixTable({ title, subtitle, rows }: CoPoMatrixTableProps) {
  const [showDefinitions, setShowDefinitions] = useState(false);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1">
          <h3 className="font-serif text-xl sm:text-2xl font-medium text-stone-950">{title}</h3>
          <p className="text-xs sm:text-sm text-stone-600">{subtitle}</p>
        </div>
        <span className="text-xs font-mono text-stone-500">
          3 = High &middot; 2 = Medium &middot; 1 = Low &middot; &ndash; = Not Mapped
        </span>
      </div>

      <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
        <table className="w-full text-xs text-left border-collapse">
          <thead>
            <tr className="bg-stone-50 border-b border-stone-200 text-stone-600 font-mono">
              <th className="py-2.5 px-3 font-semibold text-stone-900 sticky left-0 bg-stone-50">
                CO
              </th>
              {MATRIX_COLUMNS.map((col) => (
                <th key={col} className="py-2.5 px-2 text-center font-medium">
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100 font-mono tabular-nums">
            {rows.map((row) => (
              <tr key={row.co} className="hover:bg-stone-50/70">
                <td className="py-2.5 px-3 font-semibold text-stone-950 sticky left-0 bg-white">
                  {row.co}
                </td>
                {MATRIX_COLUMNS.map((col) => {
                  const val = row[col];
                  return (
                    <td
                      key={col}
                      className={`py-2.5 px-2 text-center ${
                        val === 3
                          ? 'font-semibold text-stone-950 bg-stone-100/70'
                          : val === 2
                          ? 'text-stone-800'
                          : val === 1
                          ? 'text-stone-600'
                          : 'text-stone-300'
                      }`}
                    >
                      {val ?? '–'}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Expandable PO & PSO Definitions */}
      <div className="rounded-xl border border-stone-200 bg-white overflow-hidden">
        <button
          type="button"
          onClick={() => setShowDefinitions((v) => !v)}
          aria-expanded={showDefinitions}
          className="w-full px-4 py-3 flex items-center justify-between text-xs sm:text-sm font-medium text-stone-900 hover:bg-stone-50 transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <Info className="w-4 h-4 text-stone-500" aria-hidden="true" />
            <span>Expand PO1–PO12 &amp; PSO1–PSO3 Definitions</span>
          </span>
          {showDefinitions ? (
            <ChevronUp className="w-4 h-4 text-stone-500" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4 text-stone-500" aria-hidden="true" />
          )}
        </button>

        {showDefinitions && (
          <div className="px-4 pb-4 pt-2 border-t border-stone-100 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {PROGRAM_OUTCOMES_AND_PSOS.map((item) => (
              <div key={item.code} className="rounded-lg bg-stone-50 p-3 space-y-1">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-mono font-semibold text-stone-950">{item.code}</span>
                  <span className="font-medium text-stone-800">{item.title}</span>
                </div>
                <p className="text-xs text-stone-600 leading-relaxed">{item.description}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

interface TheoryAcademicReferenceProps {
  objectives: string[];
  outcomes: CourseOutcome[];
  coPoMatrix: CoPoMappingRow[];
  assessmentPlan: TheoryAssessmentItem[];
  innovativePractices: InnovativePractice[];
}

export function TheoryAcademicReferenceSection({
  objectives,
  outcomes,
  coPoMatrix,
  assessmentPlan,
  innovativePractices,
}: TheoryAcademicReferenceProps) {
  return (
    <section
      id="outcomes-assessment"
      aria-labelledby="outcomes-assessment-heading"
      className="space-y-10"
    >
      <div className="space-y-1.5 pb-4 border-b border-stone-200">
        <h2
          id="outcomes-assessment-heading"
          className="font-serif text-2xl sm:text-3xl font-medium text-stone-950"
        >
          Course Outcomes, CO–PO Mapping &amp; Assessment Plan
        </h2>
        <p className="text-sm text-stone-600 max-w-3xl">
          Official academic governance details for CSE407 Generative AI (Theory), kept strictly separate from CSE407P Laboratory rubrics and mappings.
        </p>
      </div>

      {/* Objectives & Course Outcomes */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-stone-200 bg-white p-5 sm:p-6 space-y-3">
          <h3 className="font-serif text-xl font-medium text-stone-950">Course Objectives</h3>
          <ol className="space-y-2.5 text-sm text-stone-700 list-decimal pl-5 leading-relaxed">
            {objectives.map((obj, idx) => (
              <li key={idx}>{obj}</li>
            ))}
          </ol>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white p-5 sm:p-6 space-y-3">
          <h3 className="font-serif text-xl font-medium text-stone-950">
            Course Outcomes (CO1–CO5)
          </h3>
          <dl className="space-y-2.5">
            {outcomes.map((co) => (
              <div
                key={co.code}
                className="flex items-start gap-3 text-sm pb-2.5 border-b border-stone-100 last:border-b-0 last:pb-0"
              >
                <dt className="font-mono text-xs font-semibold text-stone-950 bg-stone-100 border border-stone-200 rounded px-2 py-0.5 shrink-0 mt-0.5">
                  {co.code}
                </dt>
                <dd className="text-stone-700 leading-relaxed">{co.statement}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      {/* Official Assessment Plan (Section 8) */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h3 className="font-serif text-xl sm:text-2xl font-medium text-stone-950">
              Official Assessment Plan (CSE407)
            </h3>
            <p className="text-xs sm:text-sm text-stone-600 mt-0.5">
              Internal Assessment: 50% (FAT, SAT, 2 Assignments, 2 Quizzes) &middot; End-Semester Examination: 50%
            </p>
          </div>
          <span className="font-mono text-xs text-stone-500">Total Weightage: 100%</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {assessmentPlan.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-stone-200 bg-white p-4 flex flex-col justify-between gap-2.5"
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs text-stone-500">{item.coMapped}</span>
                  <span className="font-mono text-sm font-semibold text-stone-950 tabular-nums">
                    {item.weightagePercent}%
                  </span>
                </div>
                <h4 className="font-serif text-base font-medium text-stone-950 leading-snug">
                  {item.name}
                </h4>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-stone-100">
                <p className="font-mono text-xs text-stone-600 tabular-nums">
                  Schedule: {item.scheduledDate}
                </p>
                {item.sourceNote && (
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200/80 rounded px-2 py-1">
                    {item.sourceNote}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Theory CO-PO Matrix */}
      <CoPoMatrixTable
        title="Theory CO–PO & PSO Mapping Matrix (CSE407)"
        subtitle="Official articulation matrix from CSE407 Section 6 (distinct from CSE407P Lab)."
        rows={coPoMatrix}
      />

      {/* Innovative Teaching Practices */}
      <div className="space-y-4">
        <h3 className="font-serif text-xl sm:text-2xl font-medium text-stone-950">
          Pedagogy &amp; Innovative Teaching Practices
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {innovativePractices.map((p) => (
            <div key={p.practice} className="rounded-xl border border-stone-200 bg-white p-4 sm:p-5 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-serif text-lg font-medium text-stone-950">{p.practice}</h4>
                <span className="text-xs font-mono text-stone-500">{p.unitAndTopic}</span>
              </div>
              <p className="text-sm text-stone-600 leading-relaxed">{p.description}</p>
              <p className="text-xs text-stone-500 pt-1">
                <strong className="font-medium text-stone-800">Expected Impact:</strong> {p.outcomeImpact}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
