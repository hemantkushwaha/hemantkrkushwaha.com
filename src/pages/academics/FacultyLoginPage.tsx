/**
 * Dedicated Faculty & Administrator Login Portal
 *
 * Route: /faculty/login
 *
 * Security design:
 * - Completely separate authentication entry point for course faculty and administrators.
 * - ZERO public faculty registration, ZERO self-signup, ZERO role selection controls,
 *   and ZERO hardcoded credentials.
 * - Server verifies student_profiles role IN ('faculty', 'admin'), account_status = 'active',
 *   and email_verified = true before issuing an authenticated session.
 */

import { FormEvent, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogOut,
  Mail,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { Container } from '../../components/common/Container';
import { AcademicBreadcrumbs } from '../../components/academics/AcademicBreadcrumbs';
import { useLmsAuth } from '../../context/LmsAuthContext';
import { Link, useRouter } from '../../router/RouterContext';
import { usePageMetadata } from '../../hooks/usePageMetadata';
import { LmsApiError } from '../../lib/lmsApi';

function getSafeFacultyRedirectTarget(): string {
  if (typeof window === 'undefined') return '/academics/courses/faculty';
  const params = new URLSearchParams(window.location.search);
  const raw = (params.get('redirect') || '').trim();
  if (
    raw.startsWith('/academics/courses') &&
    !raw.startsWith('//') &&
    !raw.startsWith('/academics/courses/login')
  ) {
    return raw;
  }
  return '/academics/courses/faculty';
}

export function FacultyLoginPage() {
  usePageMetadata({
    title: 'Faculty & Administrator Login | Generative AI Learning Hub | Hemant Kumar Kushwaha',
    description:
      'Restricted faculty and administrator portal sign-in for CSE407 Generative AI (Theory) and CSE407P Generative AI Lab.',
  });

  const {
    loadingStatus,
    authStatus,
    isAuthenticated,
    isFaculty,
    user,
    loginFaculty,
    requestPasswordReset,
    logout,
  } = useLmsAuth();
  const { navigate } = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [resetEmail, setResetEmail] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!loadingStatus && isAuthenticated && isFaculty) {
      navigate(getSafeFacultyRedirectTarget(), { replace: true });
    }
  }, [loadingStatus, isAuthenticated, isFaculty, navigate]);

  const handleFacultySignIn = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setSubmitting(true);
    try {
      await loginFaculty(email.trim(), password);
      navigate(getSafeFacultyRedirectTarget(), { replace: true });
    } catch (err) {
      const msg =
        err instanceof LmsApiError && typeof err.message === 'string' && err.message !== '[object Object]'
          ? err.message
          : 'Unable to sign in. Please verify your institutional email and password.';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setSubmitting(true);
    try {
      const msg = await requestPasswordReset(resetEmail.trim(), 'faculty');
      setInfoMessage(msg);
      setShowForgotPassword(false);
    } catch (err) {
      setError(
        err instanceof LmsApiError
          ? err.message
          : 'Unable to send password reset instructions right now.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSwitchToFaculty = async () => {
    await logout();
  };

  const breadcrumbs = [
    { label: 'Academics', href: '/academics' },
    { label: 'Courses & Subjects', href: '/academics/courses' },
    { label: 'Faculty Login', href: '/faculty/login', isCurrent: true },
  ];

  if (loadingStatus) {
    return (
      <section className="py-20" aria-busy="true" aria-label="Loading faculty login">
        <Container size="sm">
          <div className="rounded-xl border border-stone-200 bg-white p-8 text-center space-y-3">
            <Loader2 className="w-6 h-6 animate-spin mx-auto text-stone-700" aria-hidden="true" />
            <p className="text-sm text-stone-600">Checking faculty authorization state...</p>
          </div>
        </Container>
      </section>
    );
  }

  return (
    <div className="space-y-10 pb-20">
      <header className="border-b border-stone-200/80 bg-stone-100/40 py-10 sm:py-12">
        <Container size="xl">
          <div className="space-y-4 max-w-3xl">
            <AcademicBreadcrumbs items={breadcrumbs} />
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-stone-600 uppercase tracking-wider">
              <ShieldCheck className="w-3.5 h-3.5 text-stone-800" aria-hidden="true" />
              <span>Restricted Administration Access &middot; CSE407 &amp; CSE407P</span>
            </div>
            <h1 className="font-serif text-3xl sm:text-4xl font-medium tracking-tight text-stone-950">
              Faculty &amp; Administrator Login
            </h1>
            <p className="text-sm sm:text-base text-stone-600 leading-relaxed">
              Sign in with authorized institutional credentials to manage student rosters, IST lecture schedules, view-only course materials, and approved assessments.
            </p>
          </div>
        </Container>
      </header>

      <Container size="xl">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Faculty Login Form or Student-Session Guard Notice */}
          <div className="lg:col-span-7 rounded-xl border border-stone-200 bg-white p-6 sm:p-8 space-y-6 shadow-2xs">
            {isAuthenticated && user && !isFaculty ? (
              <div className="space-y-5">
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 flex items-start gap-3">
                  <ShieldAlert
                    className="w-5 h-5 text-amber-800 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="space-y-1 text-xs sm:text-sm text-amber-950">
                    <p className="font-semibold">Currently Signed In as Student</p>
                    <p>
                      You are signed in as <strong>{user.fullName}</strong> (
                      {user.universityRollNumber ?? user.email}). Student accounts cannot access the Faculty &amp; Administrator portal.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Link
                    href="/academics/courses/generative-ai"
                    className="inline-flex items-center justify-center px-5 py-2.5 rounded-lg bg-stone-900 text-white text-sm font-medium hover:bg-stone-800 transition-colors"
                  >
                    Return to Student Hub
                  </Link>
                  <button
                    type="button"
                    onClick={handleSwitchToFaculty}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-stone-300 bg-white text-stone-800 text-sm font-medium hover:bg-stone-100 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" aria-hidden="true" />
                    <span>Sign Out &amp; Switch Account</span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="rounded-lg border border-stone-200 bg-stone-50 p-3.5 text-xs text-stone-700 flex items-start gap-2.5">
                  <Lock className="w-4 h-4 text-stone-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Authorized course faculty and administrators only. Public account registration is disabled on this portal.
                  </span>
                </div>

                {authStatus?.migrationsRequired && (
                  <div
                    role="status"
                    className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs sm:text-sm text-amber-950 flex items-start gap-2.5"
                  >
                    <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="space-y-1">
                      <p className="font-semibold">LMS Database Tables Not Created Yet</p>
                      <p>
                        Supabase is connected, but the LMS SQL migrations have not been executed on your Supabase database yet. Once the approved LMS migrations are applied, signing in with your configured faculty credentials will initialize your profile and open the portal.
                      </p>
                    </div>
                  </div>
                )}

                {error && (
                  <div
                    role="alert"
                    className="rounded-lg border border-rose-200 bg-rose-50 p-3.5 text-xs sm:text-sm text-rose-900 flex items-start gap-2.5"
                  >
                    <AlertCircle
                      className="w-4 h-4 text-rose-600 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>{error}</span>
                  </div>
                )}

                {infoMessage && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-xs sm:text-sm text-emerald-900 flex items-start gap-2.5">
                    <CheckCircle2
                      className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>{infoMessage}</span>
                  </div>
                )}

                {!showForgotPassword ? (
                  <form onSubmit={handleFacultySignIn} className="space-y-4">
                    <div className="space-y-1">
                      <h2 className="font-serif text-xl font-medium text-stone-950">
                        Institutional Credentials
                      </h2>
                      <p className="text-xs text-stone-500">
                        Enter your verified institutional email address and faculty password.
                      </p>
                    </div>

                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-stone-800">
                        Institutional Email Address
                      </span>
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="faculty@institution.edu"
                        className="w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:outline-none focus:border-stone-900"
                      />
                    </label>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label htmlFor="faculty-password" className="text-xs font-medium text-stone-800">
                          Password
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setShowForgotPassword(true);
                            setError(null);
                            setInfoMessage(null);
                            if (email.includes('@')) {
                              setResetEmail(email.trim());
                            }
                          }}
                          className="text-xs font-medium text-stone-600 hover:text-stone-950 underline cursor-pointer"
                        >
                          Forgot password?
                        </button>
                      </div>
                      <div className="relative">
                        <input
                          id="faculty-password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          autoComplete="current-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Enter faculty password"
                          className="w-full rounded-lg border border-stone-300 bg-white pl-3.5 pr-11 py-2.5 text-sm text-stone-900 focus:outline-none focus:border-stone-900"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute inset-y-0 right-0 px-3 flex items-center text-stone-500 hover:text-stone-900 cursor-pointer"
                        >
                          {showPassword ? (
                            <EyeOff className="w-4 h-4" aria-hidden="true" />
                          ) : (
                            <Eye className="w-4 h-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="pt-2">
                      <button
                        type="submit"
                        disabled={submitting}
                        className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-stone-900 text-white text-sm font-medium hover:bg-stone-800 disabled:opacity-60 transition-colors cursor-pointer"
                      >
                        <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                        <span>
                          {submitting ? 'Verifying Faculty Credentials...' : 'Sign In to Faculty Portal'}
                        </span>
                      </button>
                    </div>
                  </form>
                ) : (
                  <form onSubmit={handleForgotPassword} className="space-y-4">
                    <div className="space-y-1">
                      <h2 className="font-serif text-xl font-medium text-stone-950">
                        Reset Faculty Password
                      </h2>
                      <p className="text-xs text-stone-500">
                        Enter your institutional email address to receive password reset instructions.
                      </p>
                    </div>

                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-stone-800">
                        Institutional Email Address
                      </span>
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={resetEmail}
                        onChange={(e) => setResetEmail(e.target.value)}
                        placeholder="faculty@institution.edu"
                        className="w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:outline-none focus:border-stone-900"
                      />
                    </label>

                    <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="submit"
                        disabled={submitting}
                        className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-stone-900 text-white text-sm font-medium hover:bg-stone-800 disabled:opacity-60 transition-colors cursor-pointer"
                      >
                        <Mail className="w-4 h-4" aria-hidden="true" />
                        <span>{submitting ? 'Sending...' : 'Send Reset Link'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setShowForgotPassword(false);
                          setError(null);
                        }}
                        className="text-xs font-medium text-stone-700 hover:text-stone-950 underline cursor-pointer"
                      >
                        Back to Faculty Sign In
                      </button>
                    </div>
                  </form>
                )}

                <div className="pt-4 border-t border-stone-100 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500">
                  <span>Are you an enrolled student?</span>
                  <Link
                    href="/student/login"
                    className="font-medium text-stone-800 hover:text-stone-950 underline"
                  >
                    Go to Student Login &rarr;
                  </Link>
                </div>
              </>
            )}
          </div>

          {/* Right Column: Governance & Role Verification Notice */}
          <aside className="lg:col-span-5 space-y-5">
            <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-6 space-y-4">
              <div className="flex items-center gap-2 text-stone-950">
                <ShieldCheck className="w-5 h-5 text-stone-800 shrink-0" aria-hidden="true" />
                <h2 className="font-serif text-xl font-medium">
                  Faculty Governance &amp; Security Policy
                </h2>
              </div>

              <div className="space-y-3 text-xs sm:text-sm text-stone-700 leading-relaxed">
                <div>
                  <h3 className="font-medium text-stone-950">1. Server-Verified Role Access</h3>
                  <p>
                    Every sign-in is verified against Supabase Auth and PostgreSQL profile records requiring active status, verified email, and faculty or administrator privileges.
                  </p>
                </div>

                <div>
                  <h3 className="font-medium text-stone-950">2. Administrative Capabilities</h3>
                  <p>
                    Includes approved student roster management, Asia/Kolkata (IST) schedule delivery controls, view-only storage mappings, and assessment publication approval.
                  </p>
                </div>

                <div>
                  <h3 className="font-medium text-stone-950">3. No Public Provisioning</h3>
                  <p>
                    Faculty and administrator accounts cannot be self-registered online and are strictly provisioned by institutional configuration.
                  </p>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </Container>
    </div>
  );
}
