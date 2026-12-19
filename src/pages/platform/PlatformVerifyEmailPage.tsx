import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Clock,
  Loader2,
  MailCheck,
} from 'lucide-react';
import { Container } from '../../components/common/Container';
import { Link } from '../../router/RouterContext';
import { usePageMetadata } from '../../hooks/usePageMetadata';
import { usePlatformAuth } from '../../context/PlatformAuthContext';
import {
  getSafePlatformAuthErrorMessage,
  PlatformApiError,
  type PlatformVerificationType,
} from '../../services/platformClient';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_PATTERN = /^\d{6,8}$/;
const ALLOWED_TYPES = new Set<PlatformVerificationType>(['signup', 'email', 'magiclink']);

type VerifyViewState =
  | { status: 'idle' }
  | { status: 'verifying' }
  | { status: 'success'; sessionEstablished: boolean }
  | { status: 'expired'; message: string }
  | { status: 'invalid'; message: string }
  | { status: 'setup_pending' };

interface ParsedLinkParams {
  tokenHash: string | null;
  type: PlatformVerificationType | null;
  email: string;
  linkError: 'expired' | 'invalid' | null;
  hadSensitiveParams: boolean;
}

function parseVerificationUrlParams(): ParsedLinkParams {
  if (typeof window === 'undefined') {
    return { tokenHash: null, type: null, email: '', linkError: null, hadSensitiveParams: false };
  }

  const searchParams = new URLSearchParams(window.location.search);
  const hashRaw = window.location.hash.startsWith('#')
    ? window.location.hash.slice(1)
    : window.location.hash;
  const hashParams =
    hashRaw && !hashRaw.startsWith('/') ? new URLSearchParams(hashRaw) : new URLSearchParams();

  const tokenHash =
    searchParams.get('token_hash') ||
    searchParams.get('tokenHash') ||
    hashParams.get('token_hash') ||
    hashParams.get('tokenHash');

  const rawType = (searchParams.get('type') || hashParams.get('type') || '').trim().toLowerCase();
  const type = ALLOWED_TYPES.has(rawType as PlatformVerificationType)
    ? (rawType as PlatformVerificationType)
    : null;

  const email = (searchParams.get('email') || '').trim().toLowerCase();

  const errorCode = (
    searchParams.get('error_code') ||
    hashParams.get('error_code') ||
    ''
  )
    .trim()
    .toLowerCase();
  const errorName = (searchParams.get('error') || hashParams.get('error') || '').trim().toLowerCase();
  const errorDesc = (
    searchParams.get('error_description') ||
    hashParams.get('error_description') ||
    ''
  )
    .trim()
    .toLowerCase();

  let linkError: 'expired' | 'invalid' | null = null;
  if (errorCode || errorName || errorDesc) {
    if (errorCode.includes('expired') || errorDesc.includes('expired')) {
      linkError = 'expired';
    } else {
      linkError = 'invalid';
    }
  }

  const hadSensitiveParams = Boolean(
    tokenHash ||
      searchParams.has('code') ||
      hashParams.has('access_token') ||
      hashParams.has('refresh_token') ||
      errorCode ||
      errorName ||
      errorDesc
  );

  return {
    tokenHash: tokenHash ? tokenHash.trim() : null,
    type,
    email,
    linkError,
    hadSensitiveParams,
  };
}

export function PlatformVerifyEmailPage() {
  usePageMetadata({
    title: 'Verify Email | Paid Services | Hemant Kumar Kushwaha',
    description:
      'Confirm your email address using the verification link or code sent to your inbox.',
  });

  const { configured, verifyEmail, resendConfirmation } = usePlatformAuth();

  const [view, setView] = useState<VerifyViewState>({ status: 'idle' });
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submittingCode, setSubmittingCode] = useState(false);

  const [resendEmail, setResendEmail] = useState('');
  const [resending, setResending] = useState(false);
  const [resendResult, setResendResult] = useState<{ kind: 'success' | 'error'; message: string } | null>(
    null
  );

  const autoAttemptedRef = useRef(false);

  useEffect(() => {
    if (autoAttemptedRef.current) return;
    autoAttemptedRef.current = true;

    const parsed = parseVerificationUrlParams();
    if (parsed.email) {
      setEmail(parsed.email);
      setResendEmail(parsed.email);
    }

    // Scrub tokens/errors from browser address bar immediately after reading into memory
    if (parsed.hadSensitiveParams && typeof window !== 'undefined') {
      const cleanUrl = parsed.email
        ? `${window.location.pathname}?email=${encodeURIComponent(parsed.email)}`
        : window.location.pathname;
      window.history.replaceState({}, '', cleanUrl);
    }

    if (parsed.linkError === 'expired') {
      setView({
        status: 'expired',
        message:
          'This verification link has expired. Enter your email below to receive a new confirmation message.',
      });
      return;
    }

    if (parsed.linkError === 'invalid') {
      setView({
        status: 'invalid',
        message:
          'This verification link is invalid or has already been used. You can enter a verification code or request a new confirmation email below.',
      });
      return;
    }

    if (parsed.tokenHash) {
      setView({ status: 'verifying' });
      void verifyEmail({
        tokenHash: parsed.tokenHash,
        type: parsed.type ?? 'email',
      })
        .then((res) => {
          setView({
            status: 'success',
            sessionEstablished: Boolean(res.sessionEstablished),
          });
        })
        .catch((err: unknown) => {
          if (err instanceof PlatformApiError && err.code === 'PLATFORM_DB_UNAVAILABLE') {
            setView({ status: 'setup_pending' });
            return;
          }
          const lowerMsg = err instanceof Error ? err.message.toLowerCase() : '';
          if (lowerMsg.includes('expired') && !lowerMsg.includes('invalid or')) {
            setView({
              status: 'expired',
              message:
                'This verification link has expired. Request a new confirmation email below.',
            });
          } else {
            setView({
              status: 'invalid',
              message: getSafePlatformAuthErrorMessage(
                err,
                'This verification link is invalid or has expired. Request a new confirmation email below.'
              ),
            });
          }
        });
    }
  }, [verifyEmail]);

  const handleCodeSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);

    const normalizedEmail = email.trim().toLowerCase();
    const normalizedCode = code.trim();

    if (!EMAIL_PATTERN.test(normalizedEmail)) {
      setFormError('Please enter a valid email address.');
      return;
    }
    if (!OTP_PATTERN.test(normalizedCode)) {
      setFormError('Enter the 6-to-8 digit verification code sent to your email.');
      return;
    }

    setSubmittingCode(true);
    try {
      const res = await verifyEmail({
        email: normalizedEmail,
        code: normalizedCode,
        type: 'signup',
      });
      setCode('');
      setView({
        status: 'success',
        sessionEstablished: Boolean(res.sessionEstablished),
      });
    } catch (err) {
      if (err instanceof PlatformApiError && err.code === 'PLATFORM_DB_UNAVAILABLE') {
        setView({ status: 'setup_pending' });
        return;
      }
      setResendEmail(normalizedEmail);
      setFormError(
        getSafePlatformAuthErrorMessage(
          err,
          'This verification code is invalid or has expired. Request a new confirmation email below.'
        )
      );
    } finally {
      setSubmittingCode(false);
    }
  };

  const handleResendSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setResendResult(null);

    const targetEmail = (resendEmail || email).trim().toLowerCase();
    if (!EMAIL_PATTERN.test(targetEmail)) {
      setResendResult({
        kind: 'error',
        message: 'Please enter a valid email address to resend confirmation.',
      });
      return;
    }

    setResending(true);
    try {
      await resendConfirmation(targetEmail);
      setResendEmail(targetEmail);
      setResendResult({
        kind: 'success',
        message:
          'If an unconfirmed account exists for this email, a new confirmation message has been sent.',
      });
    } catch (err) {
      if (err instanceof PlatformApiError && err.code === 'PLATFORM_DB_UNAVAILABLE') {
        setView({ status: 'setup_pending' });
        return;
      }
      setResendResult({
        kind: 'error',
        message: getSafePlatformAuthErrorMessage(
          err,
          'Unable to resend the confirmation email right now. Please try again.'
        ),
      });
    } finally {
      setResending(false);
    }
  };

  const showSetupPending = !configured || view.status === 'setup_pending';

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
                Verify Email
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
              Verify Your Email
            </h1>
            <p className="text-sm text-stone-600 leading-relaxed">
              Confirm your email address using the link or 6-to-8 digit code sent after registration.
            </p>
          </header>

          {showSetupPending && (
            <section
              role="status"
              aria-live="polite"
              className="rounded-xl border border-stone-200 bg-white p-6 sm:p-8 text-center space-y-3"
            >
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-stone-100 text-stone-700">
                <Clock className="w-5 h-5" aria-hidden="true" />
              </div>
              <h2 className="font-serif text-2xl font-medium text-stone-950">
                Verification setup pending
              </h2>
              <p className="text-sm text-stone-600 leading-relaxed">
                Paid Services email verification is currently being configured. Please check back soon.
              </p>
            </section>
          )}

          {!showSetupPending && view.status === 'verifying' && (
            <section
              role="status"
              aria-live="polite"
              className="rounded-xl border border-stone-200 bg-white p-8 text-center space-y-4"
            >
              <Loader2 className="w-6 h-6 animate-spin text-stone-700 mx-auto" aria-hidden="true" />
              <h2 className="font-serif text-2xl font-medium text-stone-950">
                Verifying your email&hellip;
              </h2>
              <p className="text-sm text-stone-600">
                Please wait while we confirm your verification link.
              </p>
            </section>
          )}

          {!showSetupPending && view.status === 'success' && (
            <section
              role="status"
              aria-live="polite"
              className="rounded-xl border border-stone-200 bg-white p-6 sm:p-8 text-center space-y-5"
            >
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-stone-100 text-stone-900">
                <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
              </div>
              <div className="space-y-2">
                <h2 className="font-serif text-2xl font-medium text-stone-950">
                  Email verified
                </h2>
                <p className="text-sm text-stone-600 leading-relaxed">
                  {view.sessionEstablished
                    ? 'Your email address is confirmed and you are now signed in.'
                    : 'Your email address is confirmed. You can now sign in to your learner account.'}
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-3 justify-center pt-1">
                <Link
                  href={view.sessionEstablished ? '/paid-services/account' : '/paid-services/login'}
                  className="inline-flex items-center justify-center rounded-lg bg-stone-900 px-5 py-2.5 text-sm font-medium text-stone-50 hover:bg-stone-800 transition-colors"
                >
                  {view.sessionEstablished ? 'Go to Account' : 'Sign In'}
                </Link>
                <Link
                  href="/paid-services"
                  className="inline-flex items-center justify-center rounded-lg border border-stone-300 bg-white px-5 py-2.5 text-sm font-medium text-stone-800 hover:bg-stone-50 transition-colors"
                >
                  Browse Catalog
                </Link>
              </div>
            </section>
          )}

          {!showSetupPending &&
            view.status !== 'verifying' &&
            view.status !== 'success' && (
              <div className="space-y-6">
                {(view.status === 'expired' || view.status === 'invalid') && (
                  <section
                    role="alert"
                    className="rounded-xl border border-stone-300 bg-white p-5 space-y-2"
                  >
                    <div className="flex items-start gap-2.5">
                      {view.status === 'expired' ? (
                        <Clock className="w-4 h-4 text-stone-700 shrink-0 mt-0.5" aria-hidden="true" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-stone-700 shrink-0 mt-0.5" aria-hidden="true" />
                      )}
                      <div className="space-y-1">
                        <h2 className="text-sm font-medium text-stone-950">
                          {view.status === 'expired'
                            ? 'Verification link expired'
                            : 'Verification link could not be confirmed'}
                        </h2>
                        <p className="text-xs text-stone-600 leading-relaxed">{view.message}</p>
                      </div>
                    </div>
                  </section>
                )}

                {/* Enter 6-to-8 digit code */}
                <section className="rounded-xl border border-stone-200/90 bg-white p-6 sm:p-8 space-y-5">
                  <div className="space-y-1">
                    <h2 className="font-serif text-xl font-medium text-stone-950">
                      Verify with code
                    </h2>
                    <p className="text-xs text-stone-600 leading-relaxed">
                      Enter the email address you registered with and the numeric code from your confirmation email.
                    </p>
                  </div>

                  {formError && (
                    <div
                      role="alert"
                      className="rounded-lg border border-stone-300 bg-stone-50 p-3 text-xs text-stone-800 flex items-start gap-2"
                    >
                      <AlertCircle className="w-4 h-4 text-stone-700 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{formError}</span>
                    </div>
                  )}

                  <form onSubmit={(e) => void handleCodeSubmit(e)} noValidate className="space-y-4">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="platform-verify-email"
                        className="block text-sm font-medium text-stone-800"
                      >
                        Email address
                      </label>
                      <input
                        id="platform-verify-email"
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
                        htmlFor="platform-verify-code"
                        className="block text-sm font-medium text-stone-800"
                      >
                        Verification code
                      </label>
                      <input
                        id="platform-verify-code"
                        name="code"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        required
                        maxLength={8}
                        value={code}
                        onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 8))}
                        placeholder="6 to 8 digits"
                        className="w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm tracking-widest tabular-nums text-stone-950 placeholder:text-stone-400 placeholder:tracking-normal focus:border-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-900"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={submittingCode}
                      className="w-full inline-flex items-center justify-center rounded-lg bg-stone-900 px-5 py-2.5 text-sm font-medium text-stone-50 hover:bg-stone-800 transition-colors cursor-pointer disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-stone-900"
                    >
                      {submittingCode ? 'Verifying…' : 'Verify Email'}
                    </button>
                  </form>
                </section>

                {/* Resend Confirmation Email */}
                <section className="rounded-xl border border-stone-200/90 bg-white p-6 space-y-4">
                  <div className="flex items-start gap-2.5">
                    <MailCheck className="w-4 h-4 text-stone-600 shrink-0 mt-1" aria-hidden="true" />
                    <div className="space-y-0.5">
                      <h2 className="text-sm font-medium text-stone-950">
                        Need a new confirmation email?
                      </h2>
                      <p className="text-xs text-stone-600">
                        Request a fresh link or code if your previous email expired or did not arrive.
                      </p>
                    </div>
                  </div>

                  {resendResult && (
                    <div
                      role={resendResult.kind === 'error' ? 'alert' : 'status'}
                      className="rounded-lg border border-stone-200 bg-stone-50 p-3 text-xs text-stone-700 leading-relaxed"
                    >
                      {resendResult.message}
                    </div>
                  )}

                  <form
                    onSubmit={(e) => void handleResendSubmit(e)}
                    noValidate
                    className="flex flex-col sm:flex-row gap-2.5"
                  >
                    <label htmlFor="platform-resend-email" className="sr-only">
                      Email address for confirmation resend
                    </label>
                    <input
                      id="platform-resend-email"
                      type="email"
                      autoComplete="email"
                      required
                      maxLength={180}
                      value={resendEmail}
                      onChange={(e) => setResendEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="flex-1 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm text-stone-950 placeholder:text-stone-400 focus:border-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-900"
                    />
                    <button
                      type="submit"
                      disabled={resending}
                      className="inline-flex items-center justify-center rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-800 hover:bg-stone-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                    >
                      {resending ? 'Sending…' : 'Resend'}
                    </button>
                  </form>
                </section>

                <p className="text-center text-xs text-stone-600">
                  Already verified?{' '}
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
