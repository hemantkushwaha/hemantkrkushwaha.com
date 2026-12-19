import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Clock,
  LogOut,
  User,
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

export function PlatformAccountPage() {
  usePageMetadata({
    title: 'Learner Account | Paid Services | Hemant Kumar Kushwaha',
    description:
      'Manage your independent Paid Services learner profile, country, and preferred currency.',
  });

  const { navigate } = useRouter();
  const {
    initialized,
    loading,
    configured,
    authenticated,
    role,
    profile,
    faculty,
    sessionMessage,
    updateProfile,
    logout,
  } = usePlatformAuth();

  const [fullName, setFullName] = useState('');
  const [countryCode, setCountryCode] = useState('IN');
  const [preferredCurrency, setPreferredCurrency] = useState<PlatformCurrency>('INR');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    if (profile) {
      setFullName(profile.fullName);
      setCountryCode(profile.countryCode);
      setPreferredCurrency(profile.preferredCurrency);
    }
  }, [profile]);

  const isDirty = Boolean(
    profile &&
      (fullName.trim().replace(/\s+/g, ' ') !== profile.fullName ||
        countryCode !== profile.countryCode ||
        preferredCurrency !== profile.preferredCurrency)
  );

  const canEditProfile = Boolean(
    profile && profile.accountStatus === 'active' && profile.emailVerified
  );

  const handleSave = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!profile || !canEditProfile) return;

    setSaveError(null);
    setSaveSuccess(null);

    const normalizedName = fullName.trim().replace(/\s+/g, ' ');
    if (normalizedName.length < 2 || normalizedName.length > 120) {
      setSaveError('Full name must be between 2 and 120 characters.');
      return;
    }

    const patch: {
      fullName?: string;
      countryCode?: string;
      preferredCurrency?: PlatformCurrency;
    } = {};

    if (normalizedName !== profile.fullName) {
      patch.fullName = normalizedName;
    }
    if (countryCode !== profile.countryCode) {
      patch.countryCode = countryCode;
    }
    if (preferredCurrency !== profile.preferredCurrency) {
      patch.preferredCurrency = preferredCurrency;
    }

    if (Object.keys(patch).length === 0) {
      return;
    }

    setSaving(true);
    try {
      const updated = await updateProfile(patch);
      setFullName(updated.fullName);
      setCountryCode(updated.countryCode);
      setPreferredCurrency(updated.preferredCurrency);
      setSaveSuccess('Your profile preferences have been saved.');
    } catch (err) {
      setSaveError(
        getSafePlatformAuthErrorMessage(
          err,
          err instanceof PlatformApiError && err.code === 'LEARNER_PROFILE_REQUIRED'
            ? 'A verified learner profile is required to save changes.'
            : 'Unable to save your profile changes right now. Please try again.'
        )
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await logout();
      navigate('/paid-services/login', { replace: true });
    } finally {
      setSigningOut(false);
    }
  };

  const countryOptions = (() => {
    if (!countryCode || PLATFORM_COUNTRY_OPTIONS.some((c) => c.code === countryCode)) {
      return PLATFORM_COUNTRY_OPTIONS;
    }
    return [
      { code: countryCode, label: countryCode, defaultCurrency: preferredCurrency },
      ...PLATFORM_COUNTRY_OPTIONS,
    ];
  })();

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
                Account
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
        <div className="mx-auto max-w-2xl space-y-8">
          <header className="space-y-2">
            <p className="text-xs font-medium uppercase tracking-wider text-stone-500">
              Paid Services Account
            </p>
            <h1 className="font-serif text-3xl sm:text-4xl font-medium tracking-tight text-stone-950">
              Learner Account
            </h1>
            <p className="text-sm text-stone-600 leading-relaxed">
              Manage your independent Paid Services profile details. Enrollment and checkout history will be added in upcoming phases.
            </p>
          </header>

          {!initialized && loading && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-xl border border-stone-200 bg-white p-8 space-y-4 animate-pulse"
            >
              <div className="h-5 w-1/3 rounded bg-stone-200" />
              <div className="h-10 w-full rounded bg-stone-200/70" />
              <div className="h-10 w-full rounded bg-stone-200/70" />
              <span className="sr-only">Checking account session...</span>
            </div>
          )}

          {initialized && !configured && (
            <section
              role="status"
              className="rounded-xl border border-stone-200 bg-white p-8 text-center space-y-3"
            >
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-stone-100 text-stone-700">
                <Clock className="w-5 h-5" aria-hidden="true" />
              </div>
              <h2 className="font-serif text-2xl font-medium text-stone-950">
                Account setup pending
              </h2>
              <p className="text-sm text-stone-600 leading-relaxed">
                Paid Services learner accounts are currently being configured. Please check back soon.
              </p>
            </section>
          )}

          {initialized && configured && !authenticated && (
            <section className="rounded-xl border border-stone-200 bg-white p-8 text-center space-y-5">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-stone-100 text-stone-700">
                <User className="w-6 h-6" aria-hidden="true" />
              </div>
              <div className="space-y-2">
                <h2 className="font-serif text-2xl font-medium text-stone-950">
                  Sign in required
                </h2>
                <p className="text-sm text-stone-600 leading-relaxed">
                  {sessionMessage ||
                    'Sign in to your Paid Services learner account to view and update your profile.'}
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-3">
                <Link
                  href="/paid-services/login?next=/paid-services/account"
                  className="inline-flex items-center justify-center rounded-lg bg-stone-900 px-5 py-2.5 text-sm font-medium text-stone-50 hover:bg-stone-800 transition-colors"
                >
                  Learner Sign In
                </Link>
                <Link
                  href="/paid-services/register"
                  className="inline-flex items-center justify-center rounded-lg border border-stone-300 bg-white px-5 py-2.5 text-sm font-medium text-stone-800 hover:bg-stone-50 transition-colors"
                >
                  Create Account
                </Link>
              </div>
            </section>
          )}

          {initialized && configured && authenticated && (
            <div className="space-y-6">
              {/* Session Overview */}
              <section className="rounded-xl border border-stone-200/90 bg-white p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <h2 className="font-serif text-2xl font-medium text-stone-950">
                      {profile?.fullName || faculty?.fullName || 'Account'}
                    </h2>
                    <p className="text-sm text-stone-600">
                      {profile?.email || faculty?.email}
                    </p>
                    <p className="text-xs text-stone-500">
                      Role:{' '}
                      <span className="font-medium text-stone-800 capitalize">
                        {role ?? 'learner'}
                      </span>
                      {profile && (
                        <>
                          <span aria-hidden="true"> &middot; </span>
                          <span>
                            {profile.emailVerified ? 'Email verified' : 'Verification pending'}
                          </span>
                          <span aria-hidden="true"> &middot; </span>
                          <span className="capitalize">
                            {profile.accountStatus.replace('_', ' ')}
                          </span>
                        </>
                      )}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    disabled={signingOut}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-medium text-stone-800 hover:bg-stone-50 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{signingOut ? 'Signing out…' : 'Sign Out'}</span>
                  </button>
                </div>
              </section>

              {/* Pending Verification Warning */}
              {profile && (!profile.emailVerified || profile.accountStatus === 'pending_verification') && (
                <section
                  role="status"
                  className="rounded-xl border border-stone-300 bg-stone-50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <p className="text-xs text-stone-700 leading-relaxed">
                    Please verify your email address before updating your learner profile.
                  </p>
                  <Link
                    href={`/paid-services/verify?email=${encodeURIComponent(profile.email)}`}
                    className="text-xs font-medium text-stone-950 underline underline-offset-4 whitespace-nowrap shrink-0"
                  >
                    Verify Email
                  </Link>
                </section>
              )}

              {/* Profile Update Form (strictly supported fields: fullName, countryCode, preferredCurrency) */}
              {profile && canEditProfile ? (
                <section className="rounded-xl border border-stone-200/90 bg-white p-6 sm:p-8 space-y-5">
                  <div className="space-y-1">
                    <h2 className="font-serif text-xl font-medium text-stone-950">
                      Profile Preferences
                    </h2>
                    <p className="text-xs text-stone-600">
                      Update your display name, country, and preferred pricing currency.
                    </p>
                  </div>

                  {saveError && (
                    <div
                      role="alert"
                      className="rounded-lg border border-stone-300 bg-stone-50 p-3 text-xs text-stone-800 flex items-start gap-2"
                    >
                      <AlertCircle className="w-4 h-4 text-stone-700 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{saveError}</span>
                    </div>
                  )}

                  {saveSuccess && (
                    <div
                      role="status"
                      className="rounded-lg border border-stone-200 bg-stone-50 p-3 text-xs text-stone-800 flex items-start gap-2"
                    >
                      <CheckCircle2 className="w-4 h-4 text-stone-800 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{saveSuccess}</span>
                    </div>
                  )}

                  <form onSubmit={(e) => void handleSave(e)} noValidate className="space-y-4">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="platform-account-email"
                        className="block text-sm font-medium text-stone-800"
                      >
                        Email address
                      </label>
                      <input
                        id="platform-account-email"
                        type="email"
                        value={profile.email}
                        disabled
                        readOnly
                        className="w-full rounded-lg border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-sm text-stone-500 cursor-not-allowed"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="platform-account-name"
                        className="block text-sm font-medium text-stone-800"
                      >
                        Full name
                      </label>
                      <input
                        id="platform-account-name"
                        name="fullName"
                        type="text"
                        required
                        minLength={2}
                        maxLength={120}
                        value={fullName}
                        onChange={(e) => {
                          setFullName(e.target.value);
                          setSaveSuccess(null);
                        }}
                        className="w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-950 focus:border-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-900"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="platform-account-country"
                          className="block text-sm font-medium text-stone-800"
                        >
                          Country
                        </label>
                        <select
                          id="platform-account-country"
                          name="countryCode"
                          value={countryCode}
                          onChange={(e) => {
                            setCountryCode(e.target.value);
                            setSaveSuccess(null);
                          }}
                          className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm text-stone-950 focus:border-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-900"
                        >
                          {countryOptions.map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="platform-account-currency"
                          className="block text-sm font-medium text-stone-800"
                        >
                          Preferred currency
                        </label>
                        <select
                          id="platform-account-currency"
                          name="preferredCurrency"
                          value={preferredCurrency}
                          onChange={(e) => {
                            setPreferredCurrency(e.target.value === 'USD' ? 'USD' : 'INR');
                            setSaveSuccess(null);
                          }}
                          className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm text-stone-950 focus:border-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-900"
                        >
                          <option value="INR">INR (Indian Rupee)</option>
                          <option value="USD">USD (US Dollar)</option>
                        </select>
                      </div>
                    </div>

                    <div className="pt-2 flex flex-wrap items-center gap-3">
                      <button
                        type="submit"
                        disabled={saving || !isDirty}
                        className="inline-flex items-center justify-center rounded-lg bg-stone-900 px-5 py-2.5 text-sm font-medium text-stone-50 hover:bg-stone-800 transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-stone-900"
                      >
                        {saving ? 'Saving…' : 'Save Changes'}
                      </button>
                      <Link
                        href="/paid-services/dashboard"
                        className="text-sm font-medium text-stone-800 hover:text-stone-950 transition-colors underline underline-offset-4 decoration-stone-300"
                      >
                        Go to Dashboard
                      </Link>
                      <Link
                        href="/paid-services"
                        className="text-sm font-medium text-stone-600 hover:text-stone-950 transition-colors"
                      >
                        Browse Catalog
                      </Link>
                    </div>
                  </form>
                </section>
              ) : !profile && faculty ? (
                <section className="rounded-xl border border-stone-200 bg-white p-6 text-sm text-stone-600 leading-relaxed">
                  You are signed in with a verified {faculty.role} identity from the academic directory. Learner profile preferences apply only to accounts that have registered a Paid Services learner profile.
                </section>
              ) : null}
            </div>
          )}
        </div>
      </Container>
    </div>
  );
}
