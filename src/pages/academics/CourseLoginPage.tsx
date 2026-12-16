/**
 * Legacy Login Route Compatibility Redirect
 *
 * Route: /academics/courses/login
 *
 * Preserves legacy bookmarks by routing cleanly to either `/faculty/login`
 * (when targeting the faculty management portal) or `/student/login`.
 */

import { useEffect } from 'react';
import { GraduationCap, ShieldCheck } from 'lucide-react';
import { Container } from '../../components/common/Container';
import { Link, useRouter } from '../../router/RouterContext';
import { usePageMetadata } from '../../hooks/usePageMetadata';

function resolveLegacyTarget(): string {
  if (typeof window === 'undefined') return '/student/login';
  const params = new URLSearchParams(window.location.search);
  const raw = (params.get('redirect') || '').trim();
  const isSafeCourseRedirect =
    raw.startsWith('/academics/courses') &&
    !raw.startsWith('//') &&
    !raw.startsWith('/academics/courses/login');

  if (isSafeCourseRedirect && raw.startsWith('/academics/courses/faculty')) {
    return `/faculty/login?redirect=${encodeURIComponent(raw)}`;
  }
  if (isSafeCourseRedirect) {
    return `/student/login?redirect=${encodeURIComponent(raw)}`;
  }
  return '/student/login';
}

export function CourseLoginPage() {
  usePageMetadata({
    title: 'Select Login Portal | Generative AI Learning Hub | Hemant Kumar Kushwaha',
    description:
      'Choose Student Login or Faculty & Administrator Login for CSE407 Generative AI and CSE407P Lab.',
  });

  const { navigate } = useRouter();

  useEffect(() => {
    navigate(resolveLegacyTarget(), { replace: true });
  }, [navigate]);

  return (
    <section className="py-16 sm:py-24">
      <Container size="sm">
        <div className="rounded-xl border border-stone-200 bg-white p-8 text-center space-y-5">
          <h1 className="font-serif text-2xl font-medium text-stone-950">
            Redirecting to Dedicated Login Portal
          </h1>
          <p className="text-sm text-stone-600">
            Student and Faculty portals now have separate sign-in pages. Select your portal below if you are not redirected automatically.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/student/login"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-stone-900 text-white text-sm font-medium hover:bg-stone-800 transition-colors"
            >
              <GraduationCap className="w-4 h-4" aria-hidden="true" />
              <span>Student Login</span>
            </Link>
            <Link
              href="/faculty/login"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-stone-300 bg-stone-50 text-stone-900 text-sm font-medium hover:bg-stone-100 transition-colors"
            >
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>Faculty Login</span>
            </Link>
          </div>
        </div>
      </Container>
    </section>
  );
}
