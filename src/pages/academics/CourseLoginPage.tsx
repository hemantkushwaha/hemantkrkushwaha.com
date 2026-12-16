/**
 * Secure Student & Faculty Login, Roster-Verified Registration, Email Verification,
 * First-Run Faculty Setup, and Student Privacy Notice.
 *
 * Route: /academics/courses/login
 */

import { FormEvent, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { Container } from '../../components/common/Container';
import { AcademicBreadcrumbs } from '../../components/academics/AcademicBreadcrumbs';
import { useLmsAuth } from '../../context/LmsAuthContext';
import { useRouter } from '../../router/RouterContext';
import { usePageMetadata } from '../../hooks/usePageMetadata';
import { LmsApiError } from '../../lib/lmsApi';

type AuthTab = 'signin' | 'register' | 'verify' | 'faculty_setup';

function getSafeRedirectTarget(): string {
  if (typeof window === 'undefined') return '/academics/courses/generative-ai';
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('redirect') || '';
  // Allow only internal relative paths starting with /academics/courses
  if (raw.startsWith('/academics/courses') && !raw.startsWith('/academics/courses/login')) {
    return raw;
  }
  return '/academics/courses/generative-ai';
}

export function CourseLoginPage() {
  usePageMetadata({
    title: 'Student & Faculty Sign In | Generative AI Learning Hub | Hemant Kumar Kushwaha',
    description:
      'Authenticated student and faculty access for CSE407 Generative AI (Theory) and CSE407P Generative AI Lab.',
  });

  const {
    isAuthenticated,
    isFaculty,
    authStatus,
    loadingStatus,
    login,
    registerStudent,
    verifyEmail,
    claimFaculty,
  } = useLmsAuth();
  const { navigate } = useRouter();

  const [activeTab, setActiveTab] = useState<AuthTab>('signin');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  // Sign In form state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Student Registration form state (all 4 mandatory profile fields + password)
  const [rollNumber, setRollNumber] = useState('');
  const [fullName, setFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');

  // Email verification state
  const [verifyEmailAddr, setVerifyEmailAddr] = useState('');
  const [verifyCode, setVerifyCode] = useState('');
  const [devCodeHint, setDevCodeHint] = useState<string | null>(null);

  // First-run Faculty Admin claim state
  const [facName, setFacName] = useState('Mr. Hemant Kr. Kushwaha');
  const [facEmail, setFacEmail] = useState('');
  const [facMobile, setFacMobile] = useState('');
  const [facPassword, setFacPassword] = useState('');

  useEffect(() => {
    if (isAuthenticated) {
      const target = getSafeRedirectTarget();
      navigate(isFaculty && target === '/academics/courses/generative-ai' ? '/academics/courses/generative-ai' : target, {
        replace: true,
      });
    }
  }, [isAuthenticated, isFaculty, navigate]);

  const handleSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setSubmitting(true);
    try {
      await login(loginEmail.trim(), loginPassword);
      navigate(getSafeRedirectTarget(), { replace: true });
    } catch (err) {
      const msg = err instanceof LmsApiError ? err.message : 'Unable to sign in. Please verify your email and password.';
      setError(msg);
      if (msg.toLowerCase().includes('verify your email')) {
        setVerifyEmailAddr(loginEmail.trim());
      }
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
      navigate(getSafeRedirectTarget(), { replace: true });
    } catch (err) {
      setError(err instanceof LmsApiError ? err.message : 'Email verification failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFacultyClaim = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setSubmitting(true);
    try {
      await claimFaculty({
        fullName: facName.trim(),
        email: facEmail.trim(),
        mobileNumber: facMobile.trim(),
        password: facPassword,
      });
      navigate('/academics/courses/faculty', { replace: true });
    } catch (err) {
      setError(err instanceof LmsApiError ? err.message : 'Faculty initialization failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const breadcrumbs = [
    { label: 'Academics', href: '/academics' },
    { label: 'Courses & Subjects', href: '/academics/courses' },
    { label: 'Course Portal Sign In', href: '/academics/courses/login', isCurrent: true },
  ];

  return (
    <div className="space-y-10 pb-20">
      <header className="border-b border-stone-200/80 bg-stone-100/40 py-10 sm:py-12">
        <Container size="xl">
          <div className="space-y-4 max-w-3xl">
            <AcademicBreadcrumbs items={breadcrumbs} />
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-stone-600 uppercase tracking-wider">
              <Lock className="w-3.5 h-3.5 text-stone-700" aria-hidden="true" />
              <span>Protected Academic Access &middot; CSE407 &amp; CSE407P</span>
            </div>
            <h1 className="font-serif text-3xl sm:text-4xl font-medium tracking-tight text-stone-950">
              Generative AI Learning Hub — Sign In
            </h1>
            <p className="text-sm sm:text-base text-stone-600 leading-relaxed">
              Course notes, view-only slide decks, scheduled lectures, lab practicals, and mandatory assessments are restricted to enrolled students verified against the official class roster and course faculty.
            </p>
          </div>
        </Container>
      </header>

      <Container size="xl">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Auth Form Card */}
          <div className="lg:col-span-7 rounded-xl border border-stone-200 bg-white p-6 sm:p-8 space-y-6 shadow-2xs">
            {/* Mode Tabs */}
            <div
              role="tablist"
              aria-label="Authentication options"
              className="flex flex-wrap gap-1.5 border-b border-stone-200 pb-4"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'signin'}
                onClick={() => {
                  setActiveTab('signin');
                  setError(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                  activeTab === 'signin'
                    ? 'bg-stone-900 text-white'
                    : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sign In</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'register'}
                onClick={() => {
                  setActiveTab('register');
                  setError(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                  activeTab === 'register'
                    ? 'bg-stone-900 text-white'
                    : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Student Enrollment Activation</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'verify'}
                onClick={() => {
                  setActiveTab('verify');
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

              {!loadingStatus && authStatus?.facultySetupRequired && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'faculty_setup'}
                  onClick={() => {
                    setActiveTab('faculty_setup');
                    setError(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                    activeTab === 'faculty_setup'
                      ? 'bg-amber-900 text-white'
                      : 'bg-amber-50 text-amber-900 border border-amber-200 hover:bg-amber-100'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Faculty Initial Setup</span>
                </button>
              )}
            </div>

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
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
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

            {/* TAB 1: SIGN IN */}
            {activeTab === 'signin' && (
              <form onSubmit={handleSignIn} className="space-y-4">
                <div className="space-y-1">
                  <h2 className="font-serif text-xl font-medium text-stone-950">
                    Sign In with Verified Email &amp; Password
                  </h2>
                  <p className="text-xs text-stone-500">
                    Students and course faculty sign in using their registered email address and password. Roll numbers alone cannot grant access.
                  </p>
                </div>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-stone-800">Email Address</span>
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="student@university.edu"
                    className="w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:outline-none focus:border-stone-900"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-stone-800">Password</span>
                  <input
                    type="password"
                    required
                    autoComplete="current-password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:outline-none focus:border-stone-900"
                  />
                </label>

                <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-stone-900 text-white text-sm font-medium hover:bg-stone-800 disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    <Lock className="w-4 h-4" aria-hidden="true" />
                    <span>{submitting ? 'Signing In...' : 'Sign In to Learning Hub'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('register')}
                    className="text-xs font-medium text-stone-700 hover:text-stone-950 underline cursor-pointer"
                  >
                    First time here? Activate enrolled student account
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
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-stone-800">
                      Create Password (min. 8 characters) <span className="text-rose-600">*</span>
                    </span>
                    <input
                      type="password"
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="At least 8 characters"
                      className="w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:outline-none focus:border-stone-900"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-stone-800">
                      Confirm Password <span className="text-rose-600">*</span>
                    </span>
                    <input
                      type="password"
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

            {/* TAB 4: ONE-TIME FIRST-RUN FACULTY CLAIM */}
            {activeTab === 'faculty_setup' && authStatus?.facultySetupRequired && (
              <form onSubmit={handleFacultyClaim} className="space-y-4">
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950 space-y-1">
                  <p className="font-semibold">One-Time Faculty Administrator Initialization</p>
                  <p>
                    No faculty administrator password is configured yet in the server environment. Complete this form once to claim the Faculty/Admin account for CSE407 &amp; CSE407P. Once created, this setup tab closes permanently.
                  </p>
                </div>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-stone-800">Faculty Full Name</span>
                  <input
                    type="text"
                    required
                    value={facName}
                    onChange={(e) => setFacName(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900"
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-stone-800">Faculty Email</span>
                    <input
                      type="email"
                      required
                      value={facEmail}
                      onChange={(e) => setFacEmail(e.target.value)}
                      placeholder="faculty@hemantkrkushwaha.com"
                      className="w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-stone-800">Mobile Number</span>
                    <input
                      type="tel"
                      required
                      value={facMobile}
                      onChange={(e) => setFacMobile(e.target.value)}
                      placeholder="+91 98XXXXXXXX"
                      className="w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900"
                    />
                  </label>
                </div>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-stone-800">
                    Faculty Admin Password (min. 10 characters)
                  </span>
                  <input
                    type="password"
                    required
                    minLength={10}
                    value={facPassword}
                    onChange={(e) => setFacPassword(e.target.value)}
                    placeholder="Use a strong faculty password"
                    className="w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900"
                  />
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-stone-900 text-white text-sm font-medium hover:bg-stone-800 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <UserCheck className="w-4 h-4" aria-hidden="true" />
                  <span>{submitting ? 'Creating Faculty Account...' : 'Initialize Faculty Account'}</span>
                </button>
              </form>
            )}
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
