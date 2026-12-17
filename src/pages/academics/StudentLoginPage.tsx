/**
 * Dedicated Student Login, Roster-Verified Enrollment Activation & Email Verification
 *
 * Route: /student/login
 *
 * Security design:
 * - Separate student-only entry point (zero faculty/admin setup or role-selection controls).
 * - Accepts University Roll Number OR registered email address + password.
 * - Server verifies role = 'student', active account status, email_verified, and enrollment.
 * - Redirects authenticated students to CSE407 Student Dashboard (or safe student target).
 */

import { FormEvent, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Loader2,
  Mail,
  Phone,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { Container } from '../../components/common/Container';
import { AcademicBreadcrumbs } from '../../components/academics/AcademicBreadcrumbs';
import { useLmsAuth } from '../../context/LmsAuthContext';
import { Link, useRouter } from '../../router/RouterContext';
import { usePageMetadata } from '../../hooks/usePageMetadata';
import { LmsApiError } from '../../lib/lmsApi';

type StudentAuthTab = 'signin' | 'register' | 'verify';

function getSafeStudentRedirectTarget(): string {
  if (typeof window === 'undefined') return '/academics/courses/generative-ai';
  const params = new URLSearchParams(window.location.search);
  const raw = (params.get('redirect') || '').trim();
  if (
    raw.startsWith('/academics/courses') &&
    !raw.startsWith('//') &&
    !raw.startsWith('/academics/courses/login') &&
    !raw.startsWith('/academics/courses/faculty')
  ) {
    return raw;
  }
  return '/academics/courses/generative-ai';
}

export function StudentLoginPage() {
  usePageMetadata({
    title: 'Student Login | Generative AI Learning Hub | Hemant Kumar Kushwaha',
    description:
      'Enrolled student sign-in and roster-verified account activation for CSE407 Generative AI (Theory) and CSE407P Generative AI Lab.',
  });

  const {
    loadingStatus,
    authStatus,
    isAuthenticated,
    isFaculty,
    loginStudent,
    registerStudent,
    verifyEmail,
    requestPasswordReset,
  } = useLmsAuth();
  const { navigate } = useRouter();

  const [activeTab, setActiveTab] = useState<StudentAuthTab>('signin');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  // Student Sign In state
  const [identifier, setIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // Forgot Password inline flow
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [resetEmail, setResetEmail] = useState('');

  // Student Registration form state
  const [rollNumber, setRollNumber] = useState('');
  const [fullName, setFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);

  // Email verification state
  const [verifyEmailAddr, setVerifyEmailAddr] = useState('');
  const [verifyCode, setVerifyCode] = useState('');
  const [devCodeHint, setDevCodeHint] = useState<string | null>(null);

  useEffect(() => {
    if (!loadingStatus && isAuthenticated) {
      if (isFaculty) {
        navigate('/academics/courses/faculty', { replace: true });
      } else {
        navigate(getSafeStudentRedirectTarget(), { replace: true });
      }
    }
  }, [loadingStatus, isAuthenticated, isFaculty, navigate]);

  const handleSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setSubmitting(true);
    try {
      await loginStudent(identifier.trim(), loginPassword);
      navigate(getSafeStudentRedirectTarget(), { replace: true });
    } catch (err) {
      const msg =
        err instanceof LmsApiError && typeof err.message === 'string' && err.message !== '[object Object]'
          ? err.message
          : 'Unable to sign in. Please verify your roll number or email and password.';
      setError(msg);
      if (msg.toLowerCase().includes('verify your email') && identifier.includes('@')) {
        setVerifyEmailAddr(identifier.trim());
      }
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
      const message = await requestPasswordReset(resetEmail.trim(), 'student');
      setInfoMessage(message);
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

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setDevCodeHint(null);

    if (regPassword !== regConfirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await registerStudent({
        universityRollNumber: rollNumber.trim(),
        fullName: fullName.trim(),
        email: regEmail.trim(),
        mobileNumber: mobileNumber.trim(),
        password: regPassword,
      });
      setVerifyEmailAddr(regEmail.trim());
      setInfoMessage(res.message);
      if (res.previewVerificationCode) {
        setDevCodeHint(res.previewVerificationCode);
      }
      setActiveTab('verify');
    } catch (err) {
      setError(
        err instanceof LmsApiError
          ? err.message
          : 'Registration failed. Ensure your University Roll Number and Name match the faculty-approved class roster.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyEmail = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setSubmitting(true);
    try {
      await verifyEmail(verifyEmailAddr.trim(), verifyCode.trim());
      navigate(getSafeStudentRedirectTarget(), { replace: true });
    } catch (err) {
      setError(err instanceof LmsApiError ? err.message : 'Email verification failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const breadcrumbs = [
    { label: 'Academics', href: '/academics' },
    { label: 'Courses & Subjects', href: '/academics/courses' },
    { label: 'Student Login', href: '/student/login', isCurrent: true },
  ];

  if (loadingStatus) {
    return (
      <section className="py-20" aria-busy="true" aria-label="Loading student login">
        <Container size="sm">
          <div className="rounded-xl border border-stone-200 bg-white p-8 text-center space-y-3">
            <Loader2 className="w-6 h-6 animate-spin mx-auto text-stone-700" aria-hidden="true" />
            <p className="text-sm text-stone-600">Checking your student session...</p>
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
              <GraduationCap className="w-3.5 h-3.5 text-stone-700" aria-hidden="true" />
              <span>Enrolled Student Portal &middot; CSE407 &amp; CSE407P</span>
            </div>
            <h1 className="font-serif text-3xl sm:text-4xl font-medium tracking-tight text-stone-950">
              Student Login
            </h1>
            <p className="text-sm sm:text-base text-stone-600 leading-relaxed">
              Sign in with your University Roll Number or registered email address to access scheduled lectures, view-only course materials, personal revision notes, and assessments.
            </p>
          </div>
        </Container>
      </header>

      <Container size="xl">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Student Auth Form Card */}
          <div className="lg:col-span-7 rounded-xl border border-stone-200 bg-white p-6 sm:p-8 space-y-6 shadow-2xs">
            <div
              role="tablist"
              aria-label="Student authentication options"
              className="flex flex-wrap gap-1.5 border-b border-stone-200 pb-4"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'signin'}
                onClick={() => {
                  setActiveTab('signin');
                  setShowForgotPassword(false);
                  setError(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                  activeTab === 'signin'
                    ? 'bg-stone-900 text-white'
                    : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Student Sign In</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'register'}
                onClick={() => {
                  setActiveTab('register');
                  setShowForgotPassword(false);
                  setError(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                  activeTab === 'register'
                    ? 'bg-stone-900 text-white'
                    : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Enrollment Activation</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'verify'}
                onClick={() => {
                  setActiveTab('verify');
                  setShowForgotPassword(false);
                  setError(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                  activeTab === 'verify'
                    ? 'bg-stone-900 text-white'
                    : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                }`}
              >
                <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Verify Email</span>
              </button>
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
                    Supabase is connected, but the LMS SQL migrations have not been executed yet. Student activation and sign-in will activate immediately once the instructor runs the LMS schema migrations.
                  </p>
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 p-3.5 text-xs sm:text-sm text-rose-900 flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            {infoMessage && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-xs sm:text-sm text-emerald-900 flex items-start gap-2.5">
                <CheckCircle2
                  className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <p>{infoMessage}</p>
                  {devCodeHint && (
                    <p className="font-mono text-xs bg-white border border-emerald-200 rounded px-2.5 py-1 inline-block">
                      Local preview verification code: <strong>{devCodeHint}</strong>
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* TAB 1: STUDENT SIGN IN / FORGOT PASSWORD */}
            {activeTab === 'signin' && !showForgotPassword && (
              <form onSubmit={handleSignIn} className="space-y-4">
                <div className="space-y-1">
                  <h2 className="font-serif text-xl font-medium text-stone-950">
                    Sign In with Roll Number or Email
                  </h2>
                  <p className="text-xs text-stone-500">
                    Enter your registered University Roll Number (e.g. 23DS001) or student email address along with your password.
                  </p>
                </div>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-stone-800">
                    University Roll Number or Email
                  </span>
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="23DS001 or student@university.edu"
                    className="w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:outline-none focus:border-stone-900"
                  />
                </label>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="student-password" className="text-xs font-medium text-stone-800">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setShowForgotPassword(true);
                        setError(null);
                        setInfoMessage(null);
                        if (identifier.includes('@')) {
                          setResetEmail(identifier.trim());
                        }
                      }}
                      className="text-xs font-medium text-stone-600 hover:text-stone-950 underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      id="student-password"
                      type={showLoginPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full rounded-lg border border-stone-300 bg-white pl-3.5 pr-11 py-2.5 text-sm text-stone-900 focus:outline-none focus:border-stone-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPassword((prev) => !prev)}
                      aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                      className="absolute inset-y-0 right-0 px-3 flex items-center text-stone-500 hover:text-stone-900 cursor-pointer"
                    >
                      {showLoginPassword ? (
                        <EyeOff className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-stone-900 text-white text-sm font-medium hover:bg-stone-800 disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    <GraduationCap className="w-4 h-4" aria-hidden="true" />
                    <span>{submitting ? 'Signing In...' : 'Sign In as Student'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('register');
                      setError(null);
                    }}
                    className="text-xs font-medium text-stone-700 hover:text-stone-950 underline cursor-pointer"
                  >
                    First time here? Activate enrolled student account
                  </button>
                </div>
              </form>
            )}

            {activeTab === 'signin' && showForgotPassword && (
              <form onSubmit={handleForgotPassword} className="space-y-4">
                <div className="space-y-1">
                  <h2 className="font-serif text-xl font-medium text-stone-950">
                    Reset Student Password
                  </h2>
                  <p className="text-xs text-stone-500">
                    Enter your registered student email address to receive a password reset link.
                  </p>
                </div>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-stone-800">Registered Email Address</span>
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    placeholder="student@university.edu"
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
                    Back to Student Sign In
                  </button>
                </div>
              </form>
            )}

            {/* TAB 2: ROSTER-VERIFIED STUDENT REGISTRATION */}
            {activeTab === 'register' && (
              <form onSubmit={handleRegister} className="space-y-4">
                <div className="space-y-1">
                  <h2 className="font-serif text-xl font-medium text-stone-950">
                    Activate Enrolled Student Account
                  </h2>
                  <p className="text-xs text-stone-600 leading-relaxed">
                    Open self-registration is disabled. Your University Roll Number and Full Name are verified against the faculty-approved CSE407 / CSE407P student roster before your account is created.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-stone-800">
                      University Roll Number <span className="text-rose-600">*</span>
                    </span>
                    <input
                      type="text"
                      required
                      value={rollNumber}
                      onChange={(e) => setRollNumber(e.target.value)}
                      placeholder="e.g. 23DS001"
                      className="w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm font-mono text-stone-900 focus:outline-none focus:border-stone-900"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-stone-800">
                      Full Name (as on Roster) <span className="text-rose-600">*</span>
                    </span>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Your full official name"
                      className="w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:outline-none focus:border-stone-900"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-stone-800">
                      Email Address <span className="text-rose-600">*</span>
                    </span>
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="you@university.edu"
                      className="w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:outline-none focus:border-stone-900"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-stone-800">
                      Mobile Number <span className="text-rose-600">*</span>
                    </span>
                    <input
                      type="tel"
                      required
                      value={mobileNumber}
                      onChange={(e) => setMobileNumber(e.target.value)}
                      placeholder="+91 98XXXXXXXX"
                      className="w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:outline-none focus:border-stone-900"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="student-reg-password" className="text-xs font-medium text-stone-800">
                      Create Password (min. 8 characters) <span className="text-rose-600">*</span>
                    </label>
                    <div className="relative">
                      <input
                        id="student-reg-password"
                        type={showRegPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="At least 8 characters"
                        className="w-full rounded-lg border border-stone-300 bg-white pl-3.5 pr-11 py-2.5 text-sm text-stone-900 focus:outline-none focus:border-stone-900"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPassword((prev) => !prev)}
                        aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                        className="absolute inset-y-0 right-0 px-3 flex items-center text-stone-500 hover:text-stone-900 cursor-pointer"
                      >
                        {showRegPassword ? (
                          <EyeOff className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Eye className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-stone-800">
                      Confirm Password <span className="text-rose-600">*</span>
                    </span>
                    <input
                      type={showRegPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={regConfirmPassword}
                      onChange={(e) => setRegConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:outline-none focus:border-stone-900"
                    />
                  </label>
                </div>

                <div className="rounded-lg bg-stone-50 border border-stone-200 p-3 text-xs text-stone-600 flex items-start gap-2">
                  <Phone className="w-4 h-4 text-stone-500 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Email verification is required to activate access. Mobile number is recorded on your student profile; SMS OTP verification will automatically activate once an institutional SMS gateway is configured.
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-stone-900 text-white text-sm font-medium hover:bg-stone-800 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" aria-hidden="true" />
                  <span>{submitting ? 'Verifying Roster...' : 'Verify Roster & Register'}</span>
                </button>
              </form>
            )}

            {/* TAB 3: EMAIL VERIFICATION */}
            {activeTab === 'verify' && (
              <form onSubmit={handleVerifyEmail} className="space-y-4">
                <div className="space-y-1">
                  <h2 className="font-serif text-xl font-medium text-stone-950">
                    Verify Your Email Address
                  </h2>
                  <p className="text-xs text-stone-600">
                    Enter the 6-digit verification code sent for your registered student email address to activate course access.
                  </p>
                </div>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-stone-800">Registered Email Address</span>
                  <input
                    type="email"
                    required
                    value={verifyEmailAddr}
                    onChange={(e) => setVerifyEmailAddr(e.target.value)}
                    placeholder="you@university.edu"
                    className="w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:outline-none focus:border-stone-900"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-stone-800">6-Digit Verification Code</span>
                  <input
                    type="text"
                    required
                    inputMode="numeric"
                    value={verifyCode}
                    onChange={(e) => setVerifyCode(e.target.value)}
                    placeholder="6-digit code"
                    className="w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm font-mono tracking-widest text-stone-900 focus:outline-none focus:border-stone-900"
                  />
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-stone-900 text-white text-sm font-medium hover:bg-stone-800 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>{submitting ? 'Verifying...' : 'Verify & Open Courses'}</span>
                </button>
              </form>
            )}

            <div className="pt-4 border-t border-stone-100 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500">
              <span>Course faculty or administrator?</span>
              <Link
                href="/faculty/login"
                className="font-medium text-stone-800 hover:text-stone-950 underline"
              >
                Go to Faculty &amp; Administrator Login &rarr;
              </Link>
            </div>
          </div>

          {/* Right Column: Student Privacy & Academic Integrity Notice */}
          <aside className="lg:col-span-5 space-y-5">
            <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-6 space-y-4">
              <div className="flex items-center gap-2 text-stone-950">
                <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0" aria-hidden="true" />
                <h2 className="font-serif text-xl font-medium">Student Privacy &amp; Data Protection</h2>
              </div>

              <div className="space-y-3 text-xs sm:text-sm text-stone-700 leading-relaxed">
                <div>
                  <h3 className="font-medium text-stone-950">1. Data Collected</h3>
                  <p>
                    Your University Roll Number, Full Name, Email Address, Mobile Number, course enrollment, lecture study progress, private revision notes, and assessment submissions.
                  </p>
                </div>

                <div>
                  <h3 className="font-medium text-stone-950">2. Purpose of Storage</h3>
                  <p>
                    Used exclusively to verify class enrollment against the faculty roster, track your personal revision and test scores, and display a personal view-only watermark on protected study material.
                  </p>
                </div>

                <div>
                  <h3 className="font-medium text-stone-950">3. Strict Access Isolation</h3>
                  <p>
                    Only you can view your personal profile, revision notes, and test results. Course faculty can review enrollment and academic assessment records. Other students and public visitors never have access to your data.
                  </p>
                </div>

                <div>
                  <h3 className="font-medium text-stone-950">4. Calendar &amp; View-Only Policy</h3>
                  <p>
                    Lecture materials unlock according to the official Indian Standard Time (Asia/Kolkata) schedule and open inside a view-only viewer without owner edit links.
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
