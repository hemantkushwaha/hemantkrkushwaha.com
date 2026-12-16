/**
 * Route Authentication & Authorization Guards for the Generative AI Learning Hub.
 *
 * - RequireCourseAuth: Waits for initial session verification, blocks unauthenticated visitors,
 *   and redirects via SPA router to `/student/login?redirect=<currentPath>`. Also verifies
 *   active enrollment when `courseCode` is specified.
 * - RequireFacultyAuth: Waits for initial session verification, redirects unauthenticated
 *   visitors to `/faculty/login?redirect=<currentPath>`, and restricts Faculty/Admin management
 *   views strictly to verified active faculty or administrator accounts (zero flash of UI).
 */

import { ReactNode, useEffect } from 'react';
import { Loader2, Lock, ShieldAlert } from 'lucide-react';
import { useLmsAuth } from '../../../context/LmsAuthContext';
import { Link, useRouter } from '../../../router/RouterContext';
import { Container } from '../../common/Container';
import type { CourseCode } from '../../../types/generativeAiCourse';

export function RequireCourseAuth({
  children,
  courseCode,
}: {
  children: ReactNode;
  courseCode?: CourseCode;
}) {
  const { loadingStatus, isAuthenticated, isEnrolledIn, user } = useLmsAuth();
  const { path, navigate } = useRouter();

  useEffect(() => {
    if (!loadingStatus && !isAuthenticated) {
      const target = encodeURIComponent(path || '/academics/courses/generative-ai');
      navigate(`/student/login?redirect=${target}`, { replace: true });
    }
  }, [loadingStatus, isAuthenticated, path, navigate]);

  if (loadingStatus) {
    return (
      <section className="py-16 sm:py-24" aria-busy="true" aria-label="Checking session">
        <Container size="sm">
          <div className="rounded-xl border border-stone-200 bg-white p-8 text-center space-y-3">
            <div className="mx-auto w-11 h-11 rounded-full bg-stone-100 flex items-center justify-center text-stone-700">
              <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
            </div>
            <h1 className="font-serif text-xl font-medium text-stone-950">
              Verifying Student Session
            </h1>
            <p className="text-sm text-stone-600">
              Checking your enrollment and authentication status...
            </p>
          </div>
        </Container>
      </section>
    );
  }

  if (!isAuthenticated || !user) {
    return (
      <section className="py-16 sm:py-24">
        <Container size="sm">
          <div className="rounded-xl border border-stone-200 bg-white p-8 text-center space-y-4">
            <div className="mx-auto w-11 h-11 rounded-full bg-stone-100 flex items-center justify-center text-stone-700">
              <Lock className="w-5 h-5" aria-hidden="true" />
            </div>
            <h1 className="font-serif text-2xl font-medium text-stone-950">
              Student Login Required
            </h1>
            <p className="text-sm text-stone-600 leading-relaxed">
              Redirecting to the Student Login portal for the Generative AI Learning Hub...
            </p>
            <Link
              href={`/student/login?redirect=${encodeURIComponent(path)}`}
              className="inline-flex items-center justify-center px-5 py-2.5 rounded-lg bg-stone-900 text-white text-sm font-medium hover:bg-stone-800 transition-colors"
            >
              Go to Student Login
            </Link>
          </div>
        </Container>
      </section>
    );
  }

  if (courseCode && !isEnrolledIn(courseCode)) {
    return (
      <section className="py-16 sm:py-24">
        <Container size="sm">
          <div className="rounded-xl border border-amber-200 bg-white p-8 text-center space-y-4">
            <div className="mx-auto w-11 h-11 rounded-full bg-amber-50 flex items-center justify-center text-amber-700">
              <ShieldAlert className="w-5 h-5" aria-hidden="true" />
            </div>
            <h1 className="font-serif text-2xl font-medium text-stone-950">
              Course Enrollment Required ({courseCode})
            </h1>
            <p className="text-sm text-stone-600 leading-relaxed">
              Your student account ({user.universityRollNumber ?? user.email}) is not currently enrolled in{' '}
              <strong className="font-medium text-stone-900">{courseCode}</strong>. Please contact course faculty to verify your roster enrollment.
            </p>
            <Link
              href="/academics/courses"
              className="inline-flex items-center justify-center px-5 py-2.5 rounded-lg bg-stone-900 text-white text-sm font-medium hover:bg-stone-800 transition-colors"
            >
              Return to Courses
            </Link>
          </div>
        </Container>
      </section>
    );
  }

  return <>{children}</>;
}

export function RequireFacultyAuth({ children }: { children: ReactNode }) {
  const { loadingStatus, isAuthenticated, isFaculty } = useLmsAuth();
  const { path, navigate } = useRouter();

  useEffect(() => {
    if (!loadingStatus && !isAuthenticated) {
      const target = encodeURIComponent(path || '/academics/courses/faculty');
      navigate(`/faculty/login?redirect=${target}`, { replace: true });
    }
  }, [loadingStatus, isAuthenticated, path, navigate]);

  if (loadingStatus) {
    return (
      <section className="py-16 sm:py-24" aria-busy="true" aria-label="Checking faculty session">
        <Container size="sm">
          <div className="rounded-xl border border-stone-200 bg-white p-8 text-center space-y-3">
            <div className="mx-auto w-11 h-11 rounded-full bg-stone-100 flex items-center justify-center text-stone-700">
              <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
            </div>
            <h1 className="font-serif text-xl font-medium text-stone-950">
              Verifying Faculty Session
            </h1>
            <p className="text-sm text-stone-600">
              Confirming authorized faculty and administrator privileges...
            </p>
          </div>
        </Container>
      </section>
    );
  }

  if (!isAuthenticated) {
    return (
      <section className="py-16 sm:py-24">
        <Container size="sm">
          <div className="rounded-xl border border-stone-200 bg-white p-8 text-center space-y-4">
            <div className="mx-auto w-11 h-11 rounded-full bg-stone-100 flex items-center justify-center text-stone-700">
              <Lock className="w-5 h-5" aria-hidden="true" />
            </div>
            <h1 className="font-serif text-2xl font-medium text-stone-950">
              Faculty &amp; Administrator Login Required
            </h1>
            <p className="text-sm text-stone-600 leading-relaxed">
              Redirecting to the dedicated Faculty &amp; Administrator Login portal...
            </p>
            <Link
              href={`/faculty/login?redirect=${encodeURIComponent(path)}`}
              className="inline-flex items-center justify-center px-5 py-2.5 rounded-lg bg-stone-900 text-white text-sm font-medium hover:bg-stone-800 transition-colors"
            >
              Go to Faculty Login
            </Link>
          </div>
        </Container>
      </section>
    );
  }

  if (!isFaculty) {
    return (
      <section className="py-16 sm:py-24">
        <Container size="sm">
          <div className="rounded-xl border border-rose-200 bg-white p-8 text-center space-y-4">
            <div className="mx-auto w-11 h-11 rounded-full bg-rose-50 flex items-center justify-center text-rose-700">
              <ShieldAlert className="w-5 h-5" aria-hidden="true" />
            </div>
            <h1 className="font-serif text-2xl font-medium text-stone-950">
              Faculty Access Only
            </h1>
            <p className="text-sm text-stone-600 leading-relaxed">
              This portal is restricted to verified course faculty and administrators. Student accounts cannot modify rosters, lecture schedules, view-only resources, or test banks.
            </p>
            <Link
              href="/academics/courses/generative-ai"
              className="inline-flex items-center justify-center px-5 py-2.5 rounded-lg bg-stone-900 text-white text-sm font-medium hover:bg-stone-800 transition-colors"
            >
              Return to Student Hub
            </Link>
          </div>
        </Container>
      </section>
    );
  }

  return <>{children}</>;
}
