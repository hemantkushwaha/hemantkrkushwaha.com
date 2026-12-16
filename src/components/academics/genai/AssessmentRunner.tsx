/**
 * Interactive Protected Assessment Runner (Lecture Tests, Unit Tests, Lab Assessments)
 *
 * Security & Integrity:
 * - Fetches student-safe questions from `/api/lms/tests/:testId` (answer keys NEVER sent to client)
 * - Submits answers to `/api/lms/tests/:testId/submit` for server-side grading
 * - Stores immutable attempt record bound to the signed-in student
 * - Renders feedback & explanations strictly according to faculty resultVisibility settings
 */

import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Lock,
  Send,
  X,
  XCircle,
} from 'lucide-react';
import { useLmsAuth } from '../../../context/LmsAuthContext';
import { lmsApi, LmsApiError, type LmsStudentTestPayload } from '../../../lib/lmsApi';
import type { AssessmentAttemptRecord } from '../../../types/lms';

interface AssessmentRunnerProps {
  testId: string;
  onClose: () => void;
  onSubmitted?: (attempt: AssessmentAttemptRecord) => void;
}

export function AssessmentRunner({ testId, onClose, onSubmitted }: AssessmentRunnerProps) {
  const { token } = useLmsAuth();
  const [test, setTest] = useState<LmsStudentTestPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<AssessmentAttemptRecord | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const submissionKeyRef = useRef<{ signature: string; key: string } | null>(null);

  useEffect(() => {
    let active = true;
    const loadTest = async () => {
      if (!token) {
        setError('Please sign in to take this assessment.');
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const res = await lmsApi.getTest(token, testId);
        if (active) {
          setTest(res.test);
          setSecondsLeft(res.test.settings.durationMinutes * 60);
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof LmsApiError ? err.message : 'Unable to load this assessment right now.'
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    loadTest();
    return () => {
      active = false;
    };
  }, [token, testId]);

  useEffect(() => {
    if (result || secondsLeft === null || secondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev !== null && prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [result, secondsLeft]);

  const handleSubmit = async () => {
    if (!token || !test) return;
    setSubmitting(true);
    setError(null);
    const signature = `${test.id}::${JSON.stringify(Object.entries(answers).sort())}`;
    if (!submissionKeyRef.current || submissionKeyRef.current.signature !== signature) {
      const generatedKey =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `sub-${crypto.randomUUID()}`
          : `sub-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      submissionKeyRef.current = { signature, key: generatedKey };
    }
    const idempotencyKey = submissionKeyRef.current.key;
    try {
      const res = await lmsApi.submitTest(token, test.id, answers, idempotencyKey);
      submissionKeyRef.current = null;
      setResult(res.attempt);
      onSubmitted?.(res.attempt);
    } catch (err) {
      if (err instanceof LmsApiError && err.status >= 400 && err.status < 500) {
        submissionKeyRef.current = null;
      }
      setError(err instanceof LmsApiError ? err.message : 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const answeredCount = Object.keys(answers).length;
  const totalQuestions = test?.questions.length ?? 0;

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={test?.title || 'Course Assessment'}
      className="fixed inset-0 z-50 bg-stone-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
    >
      <div className="w-full max-w-4xl max-h-[92vh] rounded-xl bg-white border border-stone-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Top Bar */}
        <div className="bg-stone-950 text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <ClipboardCheck className="w-5 h-5 text-emerald-400 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2 className="font-serif text-base sm:text-lg font-medium truncate">
                {test?.title || 'Course Assessment'}
              </h2>
              {test && (
                <p className="text-[11px] font-mono text-stone-300 truncate">
                  {test.courseCode} &middot; Max Marks {test.settings.maxMarks} &middot; Pass{' '}
                  {test.settings.passingPercentage}% &middot; Remaining Attempts:{' '}
                  {test.remainingAttempts}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3">
            {test && !result && secondsLeft !== null && (
              <span className="inline-flex items-center gap-1.5 font-mono text-xs bg-stone-800 border border-stone-700 px-2.5 py-1 rounded text-stone-100 tabular-nums">
                <Clock className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                <span>{formatTimer(secondsLeft)}</span>
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close test runner"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-stone-800 hover:bg-stone-700 text-xs font-medium cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
              <span>Close</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-7 space-y-6">
          {loading && (
            <div className="py-16 text-center space-y-3 text-stone-600">
              <Lock className="w-6 h-6 mx-auto animate-pulse text-stone-400" aria-hidden="true" />
              <p className="text-sm">Verifying enrollment, schedule unlock, and faculty publication...</p>
            </div>
          )}

          {!loading && error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-900 flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-semibold">Assessment Unavailable</p>
                <p>{error}</p>
              </div>
            </div>
          )}

          {/* Post-Submission Graded Result */}
          {!loading && result && (
            <div className="space-y-6">
              <div
                className={`rounded-xl border p-6 space-y-3 ${
                  result.passed
                    ? 'border-emerald-200 bg-emerald-50/70'
                    : 'border-amber-200 bg-amber-50/70'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    {result.passed ? (
                      <CheckCircle2 className="w-6 h-6 text-emerald-700" aria-hidden="true" />
                    ) : (
                      <XCircle className="w-6 h-6 text-amber-700" aria-hidden="true" />
                    )}
                    <div>
                      <h3 className="font-serif text-2xl font-medium text-stone-950">
                        {result.passed ? 'Assessment Passed' : 'Revision Recommended'}
                      </h3>
                      <p className="text-xs font-mono text-stone-600">
                        Attempt #{result.attemptNumber} &middot; Recorded permanently on your student profile
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-serif text-3xl font-medium text-stone-950 tabular-nums">
                      {result.score} / {result.maxMarks}
                    </div>
                    <div className="font-mono text-xs font-semibold text-stone-700 tabular-nums">
                      {result.percentage}%
                    </div>
                  </div>
                </div>

                {result.weakTopics.length > 0 && (
                  <div className="pt-2 border-t border-stone-200/70 text-xs text-stone-800">
                    <strong>Areas to Revise:</strong> {result.weakTopics.join(', ')}
                  </div>
                )}
              </div>

              {/* Feedback Breakdown */}
              {result.feedback.length > 0 && (
                <div className="space-y-3">
                  <h4 className="font-serif text-lg font-medium text-stone-950">
                    Question-by-Question Review
                  </h4>
                  {result.feedback.map((fb, idx) => {
                    const q = test?.questions.find((item) => item.id === fb.questionId);
                    return (
                      <div
                        key={fb.questionId}
                        className={`rounded-lg border p-4 space-y-2 ${
                          fb.isCorrect
                            ? 'border-emerald-200/90 bg-white'
                            : 'border-rose-200/90 bg-rose-50/30'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs font-mono">
                          <span className="font-semibold text-stone-900">
                            Question {idx + 1} &middot; {fb.coMapped}
                          </span>
                          <span className={fb.isCorrect ? 'text-emerald-700 font-semibold' : 'text-rose-700 font-semibold'}>
                            {fb.isCorrect ? 'Correct' : 'Incorrect'} ({fb.marksAwarded}/{fb.maxMarks}M)
                          </span>
                        </div>
                        {q && <p className="text-sm font-medium text-stone-950">{q.prompt}</p>}
                        {q && fb.selectedOptionIndex >= 0 && (
                          <p className="text-xs text-stone-700">
                            Your answer: <strong>{q.options[fb.selectedOptionIndex]}</strong>
                          </p>
                        )}
                        {q && fb.correctOptionIndex !== undefined && (
                          <p className="text-xs text-emerald-800">
                            Correct answer: <strong>{q.options[fb.correctOptionIndex]}</strong>
                          </p>
                        )}
                        {fb.explanation && (
                          <p className="text-xs text-stone-600 bg-stone-50 border border-stone-200/80 rounded p-2.5 leading-relaxed">
                            {fb.explanation}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2.5 rounded-lg bg-stone-900 text-white text-sm font-medium hover:bg-stone-800 cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          )}

          {/* Active Question List */}
          {!loading && !result && test && (
            <div className="space-y-6">
              <div className="rounded-lg bg-stone-50 border border-stone-200 p-4 space-y-1.5 text-xs sm:text-sm text-stone-700">
                <p className="font-medium text-stone-950">{test.subtitle}</p>
                <p>{test.instructions}</p>
                <p className="font-mono text-[11px] text-stone-500">
                  Topics covered: {test.topicsCovered.join(' · ')}
                </p>
              </div>

              {test.remainingAttempts <= 0 ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
                  You have used all allowed attempts ({test.settings.maxAttempts}) for this assessment.
                </div>
              ) : (
                <div className="space-y-5">
                  {test.questions.map((q, idx) => (
                    <fieldset
                      key={q.id}
                      className="rounded-xl border border-stone-200 bg-white p-5 space-y-3"
                    >
                      <legend className="sr-only">Question {idx + 1}</legend>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-stone-500">
                        <span className="font-semibold text-stone-900">
                          Question {idx + 1} of {totalQuestions} &middot; {q.coMapped} &middot;{' '}
                          {q.marks} {q.marks === 1 ? 'Mark' : 'Marks'}
                        </span>
                        <span className="text-[11px] px-2 py-0.5 rounded bg-stone-100 border border-stone-200">
                          {q.sourceOrigin === 'official_course_material'
                            ? 'Official Course Material'
                            : q.sourceOrigin === 'faculty_created'
                              ? 'Faculty Created'
                              : 'Faculty-Approved Question'}
                        </span>
                      </div>

                      <p className="text-sm sm:text-base font-medium text-stone-950 leading-relaxed">
                        {q.prompt}
                      </p>

                      <div className="space-y-2 pt-1">
                        {q.options.map((opt, optIdx) => {
                          const selected = answers[q.id] === optIdx;
                          return (
                            <label
                              key={optIdx}
                              className={`flex items-start gap-3 rounded-lg border p-3 text-sm cursor-pointer transition-colors ${
                                selected
                                  ? 'border-stone-900 bg-stone-900/5 text-stone-950'
                                  : 'border-stone-200 bg-white text-stone-800 hover:bg-stone-50'
                              }`}
                            >
                              <input
                                type="radio"
                                name={q.id}
                                value={optIdx}
                                checked={selected}
                                onChange={() =>
                                  setAnswers((prev) => ({
                                    ...prev,
                                    [q.id]: optIdx,
                                  }))
                                }
                                className="mt-1 accent-stone-900"
                              />
                              <span className="leading-snug">{opt}</span>
                            </label>
                          );
                        })}
                      </div>
                    </fieldset>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Bottom Submit Footer */}
        {!loading && !result && test && test.remainingAttempts > 0 && (
          <div className="border-t border-stone-200 bg-stone-50 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <span className="text-xs font-mono text-stone-600 tabular-nums">
              Answered {answeredCount} of {totalQuestions} questions
            </span>
            <button
              type="button"
              disabled={submitting || answeredCount === 0}
              onClick={handleSubmit}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-stone-900 text-white text-xs sm:text-sm font-medium hover:bg-stone-800 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              <span>{submitting ? 'Grading on Server...' : 'Submit Assessment'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
