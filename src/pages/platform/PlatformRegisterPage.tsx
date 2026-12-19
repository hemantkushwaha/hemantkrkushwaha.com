import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  MailCheck,
} from 'lucide-react';
import type { PlatformCurrency } from '../../types/platform';
import { Container } from '../../components/common/Container';
import { Link, useRouter } from '../../router/RouterContext';
import { usePageMetadata } from '../../hooks/usePageMetadata';
import { usePlatformAuth } from '../../context/PlatformAuthContext';
import {
  getSafePlatformAuthErrorMessage,
  PLATFORM_COUNTRY_OPTIONS,
  PlatformApiError,
} from '../../services/platformClient';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function PlatformRegisterPage() {
  usePageMetadata({
    title: 'Create Learner Account | Paid Services | Hemant Kumar Kushwaha',
    description:
      'Register an independent learner account for Paid Services programs, assessments, and certifications.',
  });

  const { navigate } = useRouter();
  const { configured, register, resendConfirmation } = usePlatformAuth();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [countryCode, setCountryCode] = useState('IN');
  const [preferredCurrency, setPreferredCurrency] = useState<PlatformCurrency>('INR');
  const [currencyTouched, setCurrencyTouched] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [setupPending, setSetupPending] = useState(false);
  const [registeredEmail, setRegisteredEmail] = useState<string | null>(null);
  const [registeredMessage, setRegisteredMessage] = useState<string | null>(null);

  const [resending, setResending] = useState(false);
  const [resendNotice, setResendNotice] = useState<string | null>(null);

  // Clear password values from memory when leaving page
  useEffect(() => {
    return () => {
      setPassword('');
      setConfirmPassword('');
    };
  }, []);

  const handleCountryChange = (nextCode: string) => {
    setCountryCode(nextCode);
    if (!currencyTouched) {
      const match = PLATFORM_COUNTRY_OPTIONS.find((c) => c.code === nextCode);
      setPreferredCurrency(match?.defaultCurrency ?? (nextCode === 'IN' ? 'INR' : 'USD'));
    }
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);
    setErrorCode(null);
    setSetupPending(false);

    const normalizedName = fullName.trim().replace(/\s+/g, ' ');
    const normalizedEmail = email.trim().toLowerCase();

    if (normalizedName.length < 2 || normalizedName.length > 120) {
      setErrorMessage('Full name must be between 2 and 120 characters.');
      return;
    }
    if (!EMAIL_PATTERN.test(normalizedEmail) || normalizedEmail.length > 180) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }
    if (password.length < 8 || password.length > 128) {
      setErrorMessage('Password must be between 8 and 128 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMessage('Password and confirmation do not match.');
      return;
    }

    setSubmitting(true);
    try {
      // Do NOT send confirmPassword to the backend; enforce confirmation client-side only
      const res = await register({
        fullName: normalizedName,
        email: normalizedEmail,
        password,
        countryCode,
        preferredCurrency,
      });

      setPassword('');
      setConfirmPassword('');

      if (!res.requiresEmailVerification) {
        navigate('/paid-services/account', { replace: true });
        return;
      }

      setRegisteredEmail(normalizedEmail);
      setRegisteredMessage(
        'Your account has been created. Please check your inbox for a confirmation link or verification code to activate your account.'
      );
    } catch (err) {
      if (err instanceof PlatformApiError && err.code === 'PLATFORM_DB_UNAVAILABLE') {
        setSetupPending(true);
      } else {
        setErrorCode(err instanceof PlatformApiError ? err.code : null);
        setErrorMessage(
          getSafePlatformAuthErrorMessage(
            err,
            'Unable to create your account right now. Please try again.'
          )
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (!registeredEmail) return;
    setResending(true);
    setResendNotice(null);
    try {
      await resendConfirmation(registeredEmail);
      setResendNotice(
        'If an unconfirmed account exists for this email, a new confirmation message has been sent.'
      );
    } catch (err) {
      setResendNotice(
        getSafePlatformAuthErrorMessage(
          err,
          'Unable to resend the confirmation email right now.'
        )
      );
    } finally {
      setResending(false);
    }
  };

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
                Create Account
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
              Create Learner Account
            </h1>
            <p className="text-sm text-stone-600 leading-relaxed">
              Separate from university coursework accounts. Email verification is required before signing in.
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
                Paid Services registration is currently being configured. Please check back soon.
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

          {configured && !setupPending && registeredEmail && (
            <section
              role="status"
              aria-live="polite"
              className="rounded-xl border border-stone-200 bg-white p-6 sm:p-8 space-y-5 text-center"
            >
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-stone-100 text-stone-800">
                <MailCheck className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="space-y-2">
                <h2 className="font-serif text-2xl font-medium text-stone-950">
                  Verify your email
                </h2>
                <p className="text-sm text-stone-600 leading-relaxed">
                  {registeredMessage}
                </p>
                <p className="text-xs font-medium text-stone-800 break-all">
                  {registeredEmail}
                </p>
              </div>

              {resendNotice && (
                <p className="rounded-lg border border-stone-200 bg-stone-50 p-3 text-xs text-stone-700 leading-relaxed">
                  {resendNotice}
                </p>
              )}

              <div className="flex flex-col gap-2.5 pt-1">
                <Link
                  href={`/paid-services/verify?email=${encodeURIComponent(registeredEmail)}`}
                  className="w-full inline-flex items-center justify-center rounded-lg bg-stone-900 px-5 py-2.5 text-sm font-medium text-stone-50 hover:bg-stone-800 transition-colors"
                >
                  Enter Verification Code
                </Link>
                <button
                  type="button"
                  onClick={() => void handleResend()}
                  disabled={resending}
                  className="w-full inline-flex items-center justify-center rounded-lg border border-stone-300 bg-white px-5 py-2.5 text-sm font-medium text-stone-800 hover:bg-stone-50 transition-colors cursor-pointer disabled:opacity-60"
                >
                  {resending ? 'Sending…' : 'Resend Confirmation Email'}
                </button>
                <Link
                  href="/paid-services/login"
                  className="text-xs font-medium text-stone-600 hover:text-stone-950 pt-1"
                >
                  Return to Sign In
                </Link>
              </div>
            </section>
          )}

          {configured && !setupPending && !registeredEmail && (
            <div className="rounded-xl border border-stone-200/90 bg-white p-6 sm:p-8 space-y-6">
              {errorMessage && (
                <div
                  role="alert"
                  className="rounded-lg border border-stone-300 bg-stone-50 p-3.5 text-xs text-stone-800 leading-relaxed space-y-2"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-stone-700 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{errorMessage}</span>
                  </div>
                  {errorCode === 'EMAIL_ALREADY_REGISTERED' && (
                    <p className="pl-6 flex flex-wrap gap-3">
                      <Link
                        href="/paid-services/login"
                        className="font-medium text-stone-950 underline underline-offset-4 decoration-stone-400"
                      >
                        Sign in
                      </Link>
                      <Link
                        href={
                          email.trim()
                            ? `/paid-services/verify?email=${encodeURIComponent(email.trim().toLowerCase())}`
                            : '/paid-services/verify'
                        }
                        className="font-medium text-stone-950 underline underline-offset-4 decoration-stone-400"
                      >
                        Verify email
                      </Link>
                    </p>
                  )}
                </div>
              )}

              <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="platform-register-name"
                    className="block text-sm font-medium text-stone-800"
                  >
                    Full name
                  </label>
                  <input
                    id="platform-register-name"
                    name="fullName"
                    type="text"
                    autoComplete="name"
                    required
                    minLength={2}
                    maxLength={120}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Your full name"
                    className="w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-950 placeholder:text-stone-400 focus:border-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-900"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="platform-register-email"
                    className="block text-sm font-medium text-stone-800"
                  >
                    Email address
                  </label>
                  <input
                    id="platform-register-email"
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

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="platform-register-country"
                      className="block text-sm font-medium text-stone-800"
                    >
                      Country
                    </label>
                    <select
                      id="platform-register-country"
                      name="countryCode"
                      value={countryCode}
                      onChange={(e) => handleCountryChange(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm text-stone-950 focus:border-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-900"
                    >
                      {PLATFORM_COUNTRY_OPTIONS.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="platform-register-currency"
                      className="block text-sm font-medium text-stone-800"
                    >
                      Preferred currency
                    </label>
                    <select
                      id="platform-register-currency"
                      name="preferredCurrency"
                      value={preferredCurrency}
                      onChange={(e) => {
                        setCurrencyTouched(true);
                        setPreferredCurrency(e.target.value === 'USD' ? 'USD' : 'INR');
                      }}
                      className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm text-stone-950 focus:border-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-900"
                    >
                      <option value="INR">INR (Indian Rupee)</option>
                      <option value="USD">USD (US Dollar)</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="platform-register-password"
                    className="block text-sm font-medium text-stone-800"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="platform-register-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      minLength={8}
                      maxLength={128}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 8 characters"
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

                <div className="space-y-1.5">
                  <label
                    htmlFor="platform-register-confirm"
                    className="block text-sm font-medium text-stone-800"
                  >
                    Confirm password
                  </label>
                  <input
                    id="platform-register-confirm"
                    name="confirmPassword"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    maxLength={128}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    className="w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-950 placeholder:text-stone-400 focus:border-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-900"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center rounded-lg bg-stone-900 px-5 py-2.5 text-sm font-medium text-stone-50 hover:bg-stone-800 transition-colors cursor-pointer disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-stone-900"
                >
                  {submitting ? 'Creating account…' : 'Create Account'}
                </button>
              </form>

              <p className="pt-4 border-t border-stone-200/80 text-center text-xs text-stone-600">
                Already have a Paid Services account?{' '}
                <Link
                  href="/paid-services/login"
                  className="font-medium text-stone-950 underline underline-offset-4 decoration-stone-300 hover:decoration-stone-900"
                >
                  Sign in
                </Link>
              </p>
            </div>
          )}
        </div>
      </Container>
    </div>
  );
}
