import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  LogOut,
  MailCheck,
} from 'lucide-react';
import { Container } from '../../components/common/Container';
import { Link, useRouter } from '../../router/RouterContext';
import { usePageMetadata } from '../../hooks/usePageMetadata';
import { usePlatformAuth } from '../../context/PlatformAuthContext';
import {
  getSafePlatformAuthErrorMessage,
  PlatformApiError,
  sanitizePlatformReturnPath,
} from '../../services/platformClient';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function PlatformLoginPage() {
  usePageMetadata({
    title: 'Learner Sign In | Paid Services | Hemant Kumar Kushwaha',
    description:
      'Sign in to your independent Paid Services learner account to manage your profile and access programs.',
  });

  const { navigate } = useRouter();
  const {
    authenticated,
    configured,
    initialized,
    loading,
    profile,
    faculty,
    sessionMessage,
    clearSessionMessage,
    login,
    logout,
  } = usePlatformAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [setupPending, setSetupPending] = useState(false);

  const [returnTo] = useState<string>(() => {
    if (typeof window === 'undefined') return '/paid-services/account';
    const params = new URLSearchParams(window.location.search);
    const next = params.get('next');
    return next ? sanitizePlatformReturnPath(next) : '/paid-services/account';
  });

  // Clear password from memory on unmount
  useEffect(() => {
    return () => {
      setPassword('');
    };
  }, []);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);
    setErrorCode(null);
    setSetupPending(false);
    clearSessionMessage();

    const trimmedEmail = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }
    if (password.length < 8 || password.length > 128) {
      setErrorMessage('Password must be between 8 and 128 characters.');
      return;
    }

    setSubmitting(true);
    try {
      await login(trimmedEmail, password);
      setPassword('');
      navigate(returnTo, { replace: true });
    } catch (err) {
      if (err instanceof PlatformApiError && err.code === 'PLATFORM_DB_UNAVAILABLE') {
        setSetupPending(true);
      } else {
        setErrorCode(err instanceof PlatformApiError ? err.code : null);
        setErrorMessage(
          getSafePlatformAuthErrorMessage(
            err,
            'Unable to sign in right now. Please check your details and try again.'
          )
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const displayName = profile?.fullName || faculty?.fullName || 'Learner';
  const isUnverifiedError =
    errorCode === 'EMAIL_NOT_CONFIRMED' || errorCode === 'EMAIL_NOT_VERIFIED';

  return (
    <div className="space-y-10 pb-20">
      <div className="border-b border-stone-200/80 bg-stone-100/40 py-6 sm:py-8">
        <Container size="xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <nav
              aria-label="Breadcrumb"
              className="flex flex-wrap items-center gap-1.5 text-xs text-stone-500"
            >
              <Link href="/" className="hover:text-stone-900 transition-colors py-0.5">
                Home
              </Link>
              <ChevronRight className="w-3.5 h-3.5 text-stone-400 shrink-0" aria-hidden="true" />
              <Link href="/paid-services" className="hover:text-stone-900 transition-colors py-0.5">
                Paid Services
              </Link>
              <ChevronRight className="w-3.5 h-3.5 text-stone-400 shrink-0" aria-hidden="true" />
              <span className="font-medium text-stone-900" aria-current="page">
                Sign In
              </span>
            </nav>

            <Link
              href="/paid-services"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-700 hover:text-stone-950 transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Back to Paid Services</span>
            </Link>
          </div>
        </Container>
      </div>

      <Container size="sm">
        <div className="mx-auto max-w-md space-y-6">
          <header className="space-y-2 text-center">
            <p className="text-xs font-medium uppercase tracking-wider text-stone-500">
              Paid Services Account
            </p>
            <h1 className="font-serif text-3xl sm:text-4xl font-medium tracking-tight text-stone-950">
              Learner Sign In
            </h1>
            <p className="text-sm text-stone-600 leading-relaxed">
              Independent from university LMS student and faculty logins.
            </p>
          </header>

          {(!configured || setupPending) && (
            <section
              role="status"
              aria-live="polite"
              className="rounded-xl border border-stone-200 bg-white p-6 sm:p-8 text-center space-y-3"
            >
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-stone-100 text-stone-700">
                <Clock className="w-5 h-5" aria-hidden="true" />
              </div>
              <h2 className="font-serif text-2xl font-medium text-stone-950">
                Account setup pending
              </h2>
              <p className="text-sm text-stone-600 leading-relaxed">
                Paid Services learner authentication is currently being configured. Please check back soon.
              </p>
              <div className="pt-2">
                <Link
                  href="/paid-services"
                  className="inline-flex items-center justify-center px-5 py-2.5 rounded-lg bg-stone-900 text-stone-50 text-sm font-medium hover:bg-stone-800 transition-colors"
                >
                  Browse Paid Services
                </Link>
              </div>
            </section>
          )}

          {configured && !setupPending && initialized && authenticated && (
            <section className="rounded-xl border border-stone-200 bg-white p-6 sm:p-8 space-y-5 text-center">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-stone-100 text-stone-800">
                <MailCheck className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h2 className="font-serif text-2xl font-medium text-stone-950">
                  Signed in as {displayName}
                </h2>
                <p className="text-sm text-stone-600">
                  {profile?.email || faculty?.email}
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-3 justify-center pt-1">
                <Link
                  href="/paid-services/account"
                  className="inline-flex items-center justify-center px-5 py-2.5 rounded-lg bg-stone-900 text-stone-50 text-sm font-medium hover:bg-stone-800 transition-colors"
                >
                  Manage Account
                </Link>
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-lg border border-stone-300 bg-white text-stone-800 text-sm font-medium hover:bg-stone-50 transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4" aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              </div>
            </section>
          )}

          {configured && !setupPending && (!authenticated || !initialized) && (
            <div className="rounded-xl border border-stone-200/90 bg-white p-6 sm:p-8 space-y-6">
              {sessionMessage && !errorMessage && (
                <div
                  role="status"
                  className="rounded-lg border border-stone-200 bg-stone-50 p-3.5 text-xs text-stone-700 leading-relaxed"
                >
                  {sessionMessage}
                </div>
              )}

              {errorMessage && (
                <div
                  role="alert"
                  className="rounded-lg border border-stone-300 bg-stone-50 p-3.5 text-xs text-stone-800 leading-relaxed space-y-2"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-stone-700 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{errorMessage}</span>
                  </div>
                  {isUnverifiedError && (
                    <p className="pl-6">
                      <Link
                        href={
                          email.trim()
                            ? `/paid-services/verify?email=${encodeURIComponent(email.trim().toLowerCase())}`
                            : '/paid-services/verify'
                        }
                        className="font-medium text-stone-950 underline underline-offset-4 decoration-stone-400 hover:decoration-stone-900"
                      >
                        Verify your email or resend confirmation
                      </Link>
                    </p>
                  )}
                </div>
              )}

              <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="platform-login-email"
                    className="block text-sm font-medium text-stone-800"
                  >
                    Email address
                  </label>
                  <input
                    id="platform-login-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    maxLength={180}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-950 placeholder:text-stone-400 focus:border-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-900"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="platform-login-password"
                    className="block text-sm font-medium text-stone-800"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="platform-login-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      minLength={8}
                      maxLength={128}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 pr-11 text-sm text-stone-950 placeholder:text-stone-400 focus:border-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute inset-y-0 right-0 flex items-center px-3 text-stone-500 hover:text-stone-900 cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting || (!initialized && loading)}
                  className="w-full inline-flex items-center justify-center rounded-lg bg-stone-900 px-5 py-2.5 text-sm font-medium text-stone-50 hover:bg-stone-800 transition-colors cursor-pointer disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-stone-900"
                >
                  {submitting ? 'Signing in…' : 'Sign In'}
                </button>
              </form>

              <div className="pt-4 border-t border-stone-200/80 space-y-2 text-center text-xs text-stone-600">
                <p>
                  New to Paid Services?{' '}
                  <Link
                    href="/paid-services/register"
                    className="font-medium text-stone-950 underline underline-offset-4 decoration-stone-300 hover:decoration-stone-900"
                  >
                    Create a learner account
                  </Link>
                </p>
                <p>
                  Need to confirm your email?{' '}
                  <Link
                    href="/paid-services/verify"
                    className="font-medium text-stone-800 hover:text-stone-950 underline underline-offset-4 decoration-stone-300"
                  >
                    Verify email address
                  </Link>
                </p>
              </div>
            </div>
          )}
        </div>
      </Container>
    </div>
  );
}
