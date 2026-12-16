/**
 * Separate Course Cards for:
 *   Card A — Generative AI — Theory (CSE407, Credits 3-0-0-3, Section A)
 *   Card B — Generative AI Lab (CSE407P, Credits 0-0-2-1, Section A1)
 *
 * Strictly preserves separate course metadata, credits, and learning routes.
 */

import { ArrowRight, BookOpen, FlaskConical } from 'lucide-react';
import { Card } from '../../common/Card';
import { Link } from '../../../router/RouterContext';
import { THEORY_COURSE_METADATA } from '../../../data/generativeAiTheoryData';
import { LAB_COURSE_METADATA } from '../../../data/generativeAiLabData';
import type { CourseMetadata } from '../../../types/generativeAiCourse';

interface CourseOverviewCardsProps {
  theoryStudiedCount: number;
  theoryTotalCount: number;
  theoryPercent: number;
  labStudiedCount: number;
  labTotalCount: number;
  labPercent: number;
}

function MetadataRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5 border-b border-stone-100 last:border-b-0 text-xs">
      <dt className="text-stone-500">{label}</dt>
      <dd className="font-medium text-stone-900 text-right tabular-nums">{value}</dd>
    </div>
  );
}

function SingleCourseCard({
  meta,
  studiedCount,
  totalCount,
  percent,
  unitSummary,
  ctaLabel,
  icon,
}: {
  meta: CourseMetadata;
  studiedCount: number;
  totalCount: number;
  percent: number;
  unitSummary: string;
  ctaLabel: string;
  icon: 'theory' | 'lab';
}) {
  const isTheory = icon === 'theory';

  return (
    <article
      id={`course-card-${meta.courseCode.toLowerCase()}`}
      className="h-full flex flex-col"
    >
      <Card className="h-full flex flex-col justify-between p-6 sm:p-7 hover:border-stone-400 transition-colors">
        <div className="space-y-5">
          {/* Course Header */}
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-mono text-stone-500">
                <span className="font-semibold text-stone-900">{meta.courseCode}</span>
                <span aria-hidden="true">&middot;</span>
                <span>{meta.courseType}</span>
                <span aria-hidden="true">&middot;</span>
                <span>Credits {meta.credits}</span>
              </div>
              <h3 className="font-serif text-2xl sm:text-[1.65rem] font-medium text-stone-950 leading-snug">
                <Link href={meta.route} className="hover:text-stone-700 transition-colors">
                  {isTheory ? 'Generative AI — Theory' : 'Generative AI Lab'}
                </Link>
              </h3>
              <p className="text-sm text-stone-600 leading-relaxed">{unitSummary}</p>
            </div>
            <div className="p-2.5 rounded-lg bg-stone-100 text-stone-700 shrink-0">
              {isTheory ? (
                <BookOpen className="w-5 h-5 text-stone-700" aria-hidden="true" />
              ) : (
                <FlaskConical className="w-5 h-5 text-stone-700" aria-hidden="true" />
              )}
            </div>
          </div>

          {/* Authoritative Metadata Grid */}
          <dl className="rounded-lg bg-stone-50/80 border border-stone-200/70 px-4 py-2.5">
            <MetadataRow label="Course Code" value={meta.courseCode} />
            <MetadataRow label="Credits (L-T-P-C)" value={meta.credits} />
            <MetadataRow label="Course Type" value={meta.courseType} />
            <MetadataRow label="Semester & Section" value={`Semester ${meta.semester} · Section ${meta.section}`} />
            <MetadataRow label="Program" value={meta.program} />
            <MetadataRow label="Academic Year" value={meta.academicYear} />
            <MetadataRow label="Faculty" value={`${meta.facultyName} (${meta.facultyDesignation})`} />
          </dl>

          {/* Personal Progress Bar */}
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-stone-600 font-medium">Your Progress (Account Synced)</span>
              <span className="font-mono text-stone-900 tabular-nums">
                {studiedCount}/{totalCount} {isTheory ? 'lectures' : 'sessions'} ({percent}%)
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-stone-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-stone-900 transition-all duration-300"
                style={{ width: `${percent}%` }}
              />
            </div>
          </div>
        </div>

        {/* Footer CTA */}
        <div className="pt-5 mt-6 border-t border-stone-100 flex items-center justify-between gap-4">
          <span className="font-mono text-[11px] text-stone-400 truncate">{meta.route}</span>
          <Link
            href={meta.route}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-stone-900 text-white text-xs sm:text-sm font-medium hover:bg-stone-800 transition-colors shrink-0"
          >
            <span>{ctaLabel}</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>
      </Card>
    </article>
  );
}

export function CourseOverviewCards({
  theoryStudiedCount,
  theoryTotalCount,
  theoryPercent,
  labStudiedCount,
  labTotalCount,
  labPercent,
}: CourseOverviewCardsProps) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <SingleCourseCard
        meta={THEORY_COURSE_METADATA}
        studiedCount={theoryStudiedCount}
        totalCount={theoryTotalCount}
        percent={theoryPercent}
        unitSummary="5 structured syllabus units · 45 planned lectures · 10 lecture note docs · 15 slide decks · assignments, quizzes & exam archives."
        ctaLabel="Open Theory Hub"
        icon="theory"
      />
      <SingleCourseCard
        meta={LAB_COURSE_METADATA}
        studiedCount={labStudiedCount}
        totalCount={labTotalCount}
        percent={labPercent}
        unitSummary="12-week practical curriculum · 15 planned lab sessions · equipment & safety guide · lab CO–PO matrix · 5 beyond-syllabus experiments."
        ctaLabel="Open Lab Space"
        icon="lab"
      />
    </div>
  );
}
