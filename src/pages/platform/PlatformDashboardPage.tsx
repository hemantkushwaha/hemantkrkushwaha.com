import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  BookOpen,
  ChevronRight,
  Clock,
  ExternalLink,
  FileText,
  Receipt,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  PlatformCertificateDto,
  PlatformEntitlementDto,
  PlatformOrderDto,
  PlatformProductDetailDto,
  PlatformResourceAccessDto,
} from '../../types/platform';
import { Container } from '../../components/common/Container';
import { PlatformAuthBar } from '../../components/platform/PlatformAuthBar';
import { usePlatformAuth } from '../../context/PlatformAuthContext';
import { Link, useRouter } from '../../router/RouterContext';
import { usePageMetadata } from '../../hooks/usePageMetadata';
import {
  fetchLearnerCertificates,
  fetchLearnerEntitlements,
  fetchLearnerOrderById,
  fetchLearnerOrders,
  fetchProductDetailBySlug,
  fetchPublishedProducts,
  fetchResourceAccess,
  formatPlatformDate,
  formatPlatformPrice,
  getCertificateVerifyApiUrl,
  getEffectiveEntitlementStatus,
  getEntitlementStatusLabel,
  getOrderStatusLabel,
  getProductTypeLabel,
  getResourceTypeLabel,
  getSafePlatformAuthErrorMessage,
  isPlatformDbUnavailableError,
  isPlatformSessionExpiredError,
  isSafeSignedAccessUrl,
  PlatformApiError,
} from '../../services/platformClient';

type DashboardTab = 'overview' | 'learning' | 'orders' | 'certificates';

type SectionState<T> =
  | { status: 'idle' | 'loading' }
  | { status: 'ready'; data: T }
  | { status: 'setup_pending'; message: string }
  | { status: 'error'; code?: string; message: string };

interface ProductResourcesState {
  status: 'loading' | 'ready' | 'error';
  detail?: PlatformProductDetailDto;
  message?: string;
}

interface ResourceAccessState {
  status: 'loading' | 'ready' | 'error';
  access?: PlatformResourceAccessDto;
  fetchedAtMs?: number;
  message?: string;
}

interface OrderDetailPanelState {
  orderId: string;
  status: 'loading' | 'ready' | 'error';
  order?: PlatformOrderDto;
  message?: string;
}

const DASHBOARD_TABS: ReadonlyArray<{ id: DashboardTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'learning', label: 'My Learning' },
  { id: 'orders', label: 'My Orders' },
  { id: 'certificates', label: 'My Certificates' },
];

function getGatewayLabel(gateway: PlatformOrderDto['gateway']): string {
  switch (gateway) {
    case 'free':
      return 'Free enrollment';
    case 'razorpay':
      return 'Razorpay (test)';
    case 'stripe':
      return 'Stripe (test)';
    default:
      return gateway;
  }
}

export function PlatformDashboardPage() {
  usePageMetadata({
    title: 'Learner Dashboard | Paid Services | Hemant Kumar Kushwaha',
    description:
      'View your enrolled Paid Services programs, learning resources, orders, and issued certificates.',
  });

  const { navigate } = useRouter();
  const {
    initialized,
    loading: authLoading,
    configured,
    authenticated,
    role,
    profile,
    faculty,
    refreshAuth,
  } = usePlatformAuth();

  const [activeTab, setActiveTab] = useState<DashboardTab>('overview');
  const [catalogCountState, setCatalogCountState] = useState<SectionState<number>>({ status: 'idle' });
  const [entitlementsState, setEntitlementsState] = useState<SectionState<PlatformEntitlementDto[]>>({
    status: 'idle',
  });
  const [ordersState, setOrdersState] = useState<SectionState<PlatformOrderDto[]>>({
    status: 'idle',
  });
  const [certificatesState, setCertificatesState] = useState<SectionState<PlatformCertificateDto[]>>({
    status: 'idle',
  });

  const [productDetailsByEntId, setProductDetailsByEntId] = useState<
    Record<string, ProductResourcesState>
  >({});
  const [resourceAccessById, setResourceAccessById] = useState<Record<string, ResourceAccessState>>(
    {}
  );
  const [orderDetail, setOrderDetail] = useState<OrderDetailPanelState | null>(null);

  const redirectedRef = useRef(false);
  const hasLoadedDashboardRef = useRef(false);

  const redirectToLogin = useCallback(() => {
    if (redirectedRef.current) return;
    redirectedRef.current = true;
    navigate('/paid-services/login?next=%2Fpaid-services%2Fdashboard', { replace: true });
  }, [navigate]);

  // Redirect unauthenticated users once auth initialization finishes
  useEffect(() => {
    if (initialized && configured && !authenticated) {
      redirectToLogin();
    }
  }, [initialized, configured, authenticated, redirectToLogin]);

  const isVerifiedActiveLearner = Boolean(
    authenticated &&
      profile &&
      profile.emailVerified &&
      profile.accountStatus === 'active'
  );

  const runWithSingleRefresh = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T> => {
      try {
        return await fn();
      } catch (err) {
        if (isPlatformSessionExpiredError(err)) {
          const refreshed = await refreshAuth();
          if (refreshed) {
            return await fn();
          }
          redirectToLogin();
        }
        throw err;
      }
    },
    [refreshAuth, redirectToLogin]
  );

  const mapSectionError = <T,>(err: unknown, fallback: string): SectionState<T> => {
    if (isPlatformDbUnavailableError(err)) {
      return {
        status: 'setup_pending',
        message:
          'The Paid Services backend is currently being configured. Please check back soon.',
      };
    }
    return {
      status: 'error',
      code: err instanceof PlatformApiError ? err.code : undefined,
      message: getSafePlatformAuthErrorMessage(err, fallback),
    };
  };

  const loadCatalogCount = useCallback(async (signal?: AbortSignal) => {
    setCatalogCountState({ status: 'loading' });
    try {
      const res = await fetchPublishedProducts({ signal });
      setCatalogCountState({ status: 'ready', data: res.products.length });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setCatalogCountState(
        mapSectionError(err, 'Unable to load catalog count right now.')
      );
    }
  }, []);

  const loadEntitlements = useCallback(
    async (signal?: AbortSignal) => {
      setEntitlementsState({ status: 'loading' });
      try {
        const items = await runWithSingleRefresh(() => fetchLearnerEntitlements(signal));
        setEntitlementsState({ status: 'ready', data: items });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setEntitlementsState(
          mapSectionError(err, 'Unable to load your learning access right now.')
        );
      }
    },
    [runWithSingleRefresh]
  );

  const loadOrders = useCallback(
    async (signal?: AbortSignal) => {
      setOrdersState({ status: 'loading' });
      try {
        const items = await runWithSingleRefresh(() => fetchLearnerOrders(signal));
        setOrdersState({ status: 'ready', data: items });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setOrdersState(
          mapSectionError(err, 'Unable to load your orders right now.')
        );
      }
    },
    [runWithSingleRefresh]
  );

  const loadCertificates = useCallback(
    async (signal?: AbortSignal) => {
      setCertificatesState({ status: 'loading' });
      try {
        const items = await runWithSingleRefresh(() => fetchLearnerCertificates(signal));
        setCertificatesState({ status: 'ready', data: items });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setCertificatesState(
          mapSectionError(err, 'Unable to load your certificates right now.')
        );
      }
    },
    [runWithSingleRefresh]
  );

  useEffect(() => {
    if (!initialized || !configured || !isVerifiedActiveLearner) return;
    if (hasLoadedDashboardRef.current) return;
    hasLoadedDashboardRef.current = true;

    const controller = new AbortController();
    void loadCatalogCount(controller.signal);
    void loadEntitlements(controller.signal);
    void loadOrders(controller.signal);
    void loadCertificates(controller.signal);

    return () => {
      controller.abort();
    };
  }, [
    initialized,
    configured,
    isVerifiedActiveLearner,
    loadCatalogCount,
    loadEntitlements,
    loadOrders,
    loadCertificates,
  ]);

  const handleLoadProductResources = async (entitlement: PlatformEntitlementDto) => {
    const slug = entitlement.product?.slug;
    if (!slug) {
      setProductDetailsByEntId((prev) => ({
        ...prev,
        [entitlement.id]: {
          status: 'error',
          message: 'Program details are unavailable for this enrollment.',
        },
      }));
      return;
    }

    setProductDetailsByEntId((prev) => ({
      ...prev,
      [entitlement.id]: { status: 'loading' },
    }));

    try {
      const detail = await runWithSingleRefresh(() => fetchProductDetailBySlug(slug));
      setProductDetailsByEntId((prev) => ({
        ...prev,
        [entitlement.id]: { status: 'ready', detail },
      }));
    } catch (err) {
      setProductDetailsByEntId((prev) => ({
        ...prev,
        [entitlement.id]: {
          status: 'error',
          message: getSafePlatformAuthErrorMessage(
            err,
            'Unable to load program resources right now.'
          ),
        },
      }));
    }
  };

  const handleRequestResourceAccess = async (resourceId: string) => {
    setResourceAccessById((prev) => ({
      ...prev,
      [resourceId]: { status: 'loading' },
    }));

    try {
      const access = await runWithSingleRefresh(() => fetchResourceAccess(resourceId));
      setResourceAccessById((prev) => ({
        ...prev,
        [resourceId]: {
          status: 'ready',
          access,
          fetchedAtMs: Date.now(),
        },
      }));
    } catch (err) {
      let message = getSafePlatformAuthErrorMessage(
        err,
        'Unable to generate a temporary link for this resource right now.'
      );
      if (err instanceof PlatformApiError) {
        if (err.code === 'FORBIDDEN_NO_ENTITLEMENT') {
          message = 'Active enrollment is required to open this resource.';
        } else if (err.code === 'RESOURCE_NOT_FOUND') {
          message = 'This resource is no longer available.';
        }
      }
      setResourceAccessById((prev) => ({
        ...prev,
        [resourceId]: { status: 'error', message },
      }));
    }
  };

  const handleViewOrderDetails = async (orderId: string) => {
    setOrderDetail({ orderId, status: 'loading' });
    try {
      const order = await runWithSingleRefresh(() => fetchLearnerOrderById(orderId));
      setOrderDetail({ orderId, status: 'ready', order });
    } catch (err) {
      setOrderDetail({
        orderId,
        status: 'error',
        message: getSafePlatformAuthErrorMessage(
          err,
          'Unable to load order details right now.'
        ),
      });
    }
  };

  const activeEntitlementsCount = useMemo(() => {
    if (entitlementsState.status !== 'ready') return null;
    return entitlementsState.data.filter(
      (ent) => getEffectiveEntitlementStatus(ent) === 'active'
    ).length;
  }, [entitlementsState]);

  const validCertificatesCount = useMemo(() => {
    if (certificatesState.status !== 'ready') return null;
    return certificatesState.data.filter((c) => c.status === 'valid').length;
  }, [certificatesState]);

  const displayName = profile?.fullName || faculty?.fullName || 'Learner';
  const accountStatusLabel = profile
    ? profile.accountStatus === 'active'
      ? 'Active'
      : profile.accountStatus === 'suspended'
        ? 'Suspended'
        : 'Pending verification'
    : role
      ? `Verified ${role}`
      : 'Signed in';

  const renderSectionError = (
    title: string,
    state: { status: 'setup_pending' | 'error'; message: string },
    onRetry: () => void
  ) => (
    <section
      role={state.status === 'error' ? 'alert' : 'status'}
      className="rounded-xl border border-stone-200 bg-white p-8 text-center space-y-3"
    >
      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-stone-100 text-stone-700">
        {state.status === 'setup_pending' ? (
          <Clock className="w-5 h-5" aria-hidden="true" />
        ) : (
          <AlertCircle className="w-5 h-5" aria-hidden="true" />
        )}
      </div>
      <h2 className="font-serif text-xl font-medium text-stone-950">
        {state.status === 'setup_pending' ? 'Setup pending' : title}
      </h2>
      <p className="text-sm text-stone-600 max-w-md mx-auto leading-relaxed">{state.message}</p>
      <div className="pt-1">
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-medium text-stone-800 hover:bg-stone-50 transition-colors cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Retry</span>
        </button>
      </div>
    </section>
  );

  const renderSkeletonList = (rows = 3) => (
    <div role="status" aria-live="polite" className="space-y-4 animate-pulse">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="rounded-xl border border-stone-200 bg-white p-6 space-y-3">
          <div className="h-5 w-1/3 rounded bg-stone-200" />
          <div className="h-4 w-2/3 rounded bg-stone-200/70" />
          <div className="h-3 w-1/4 rounded bg-stone-200/60" />
        </div>
      ))}
      <span className="sr-only">Loading dashboard data...</span>
    </div>
  );

  return (
    <div className="space-y-10 pb-20">
      <div>
        <PlatformAuthBar />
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
                <Link
                  href="/paid-services"
                  className="hover:text-stone-900 transition-colors py-0.5"
                >
                  Paid Services
                </Link>
                <ChevronRight className="w-3.5 h-3.5 text-stone-400 shrink-0" aria-hidden="true" />
                <span className="font-medium text-stone-900" aria-current="page">
                  Dashboard
                </span>
              </nav>

              <Link
                href="/paid-services"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-700 hover:text-stone-950 transition-colors whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Browse Catalog</span>
              </Link>
            </div>
          </Container>
        </div>
      </div>

      <Container size="xl">
        {/* Loading Auth Session */}
        {(!initialized || authLoading) && (
          <div className="space-y-6">
            <div className="space-y-2 animate-pulse">
              <div className="h-4 w-32 rounded bg-stone-200/80" />
              <div className="h-9 w-64 rounded bg-stone-200" />
            </div>
            {renderSkeletonList(3)}
          </div>
        )}

        {/* Service Unconfigured */}
        {initialized && !authLoading && !configured && (
          <section
            role="status"
            className="rounded-xl border border-stone-200 bg-white p-8 sm:p-12 text-center max-w-2xl mx-auto space-y-4"
          >
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-stone-100 text-stone-700">
              <Clock className="w-6 h-6" aria-hidden="true" />
            </div>
            <h1 className="font-serif text-2xl sm:text-3xl font-medium text-stone-950">
              Dashboard setup pending
            </h1>
            <p className="text-sm text-stone-600 leading-relaxed">
              The Paid Services backend is currently being configured. Your learner dashboard will be available once setup is complete.
            </p>
            <div className="pt-2">
              <Link
                href="/paid-services"
                className="inline-flex items-center justify-center rounded-lg bg-stone-900 px-5 py-2.5 text-sm font-medium text-stone-50 hover:bg-stone-800 transition-colors"
              >
                Return to Paid Services
              </Link>
            </div>
          </section>
        )}

        {/* Signed-out Redirect Fallback */}
        {initialized && !authLoading && configured && !authenticated && (
          <section className="rounded-xl border border-stone-200 bg-white p-8 text-center max-w-lg mx-auto space-y-4">
            <h1 className="font-serif text-2xl font-medium text-stone-950">
              Sign in required
            </h1>
            <p className="text-sm text-stone-600">
              Redirecting you to the Paid Services learner sign-in page&hellip;
            </p>
            <Link
              href="/paid-services/login?next=%2Fpaid-services%2Fdashboard"
              className="inline-flex items-center justify-center rounded-lg bg-stone-900 px-5 py-2.5 text-sm font-medium text-stone-50 hover:bg-stone-800 transition-colors"
            >
              Go to Sign In
            </Link>
          </section>
        )}

        {/* Faculty/Admin without Learner Profile (does not interfere with faculty/admin auth) */}
        {initialized && !authLoading && configured && authenticated && !profile && faculty && (
          <section className="rounded-xl border border-stone-200 bg-white p-8 sm:p-10 max-w-2xl mx-auto space-y-4">
            <h1 className="font-serif text-2xl sm:text-3xl font-medium text-stone-950">
              Learner Dashboard
            </h1>
            <p className="text-sm text-stone-600 leading-relaxed">
              You are signed in as <span className="font-medium text-stone-900">{faculty.fullName}</span> ({faculty.role}). The learner dashboard tracks enrollments, orders, and certificates for accounts with a registered Paid Services learner profile.
            </p>
            <p className="text-xs text-stone-500">
              Your academic faculty/admin session remains intact.
            </p>
            <div className="pt-2 flex flex-wrap gap-3">
              <Link
                href="/paid-services"
                className="inline-flex items-center justify-center rounded-lg bg-stone-900 px-5 py-2.5 text-sm font-medium text-stone-50 hover:bg-stone-800 transition-colors"
              >
                Browse Catalog
              </Link>
              <Link
                href="/paid-services/account"
                className="inline-flex items-center justify-center rounded-lg border border-stone-300 bg-white px-5 py-2.5 text-sm font-medium text-stone-800 hover:bg-stone-50 transition-colors"
              >
                View Account
              </Link>
            </div>
          </section>
        )}

        {/* Unverified Learner */}
        {initialized &&
          !authLoading &&
          configured &&
          authenticated &&
          profile &&
          (!profile.emailVerified || profile.accountStatus === 'pending_verification') && (
            <section
              role="status"
              className="rounded-xl border border-stone-300 bg-white p-8 sm:p-10 max-w-2xl mx-auto space-y-4 text-center"
            >
              <h1 className="font-serif text-2xl sm:text-3xl font-medium text-stone-950">
                Verify your email to access your dashboard
              </h1>
              <p className="text-sm text-stone-600 leading-relaxed">
                Please confirm your email address ({profile.email}) before viewing your learning access, orders, and certificates.
              </p>
              <div className="pt-2">
                <Link
                  href={`/paid-services/verify?email=${encodeURIComponent(profile.email)}`}
                  className="inline-flex items-center justify-center rounded-lg bg-stone-900 px-5 py-2.5 text-sm font-medium text-stone-50 hover:bg-stone-800 transition-colors"
                >
                  Verify Email Address
                </Link>
              </div>
            </section>
          )}

        {/* Suspended Learner */}
        {initialized &&
          !authLoading &&
          configured &&
          authenticated &&
          profile &&
          profile.accountStatus === 'suspended' && (
            <section
              role="alert"
              className="rounded-xl border border-stone-300 bg-white p-8 sm:p-10 max-w-2xl mx-auto space-y-4 text-center"
            >
              <h1 className="font-serif text-2xl sm:text-3xl font-medium text-stone-950">
                Account suspended
              </h1>
              <p className="text-sm text-stone-600 leading-relaxed">
                Your Paid Services learner account is currently suspended. Please contact support for assistance.
              </p>
              <div className="pt-2">
                <Link
                  href="/paid-services"
                  className="inline-flex items-center justify-center rounded-lg border border-stone-300 bg-white px-5 py-2.5 text-sm font-medium text-stone-800 hover:bg-stone-50 transition-colors"
                >
                  Return to Paid Services
                </Link>
              </div>
            </section>
          )}

        {/* Main Authenticated Verified Learner Dashboard */}
        {initialized && !authLoading && configured && isVerifiedActiveLearner && profile && (
          <div className="space-y-8">
            {/* Header */}
            <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-stone-200">
              <div className="space-y-1.5">
                <p className="text-xs font-medium uppercase tracking-wider text-stone-500">
                  Paid Services Learner Dashboard
                </p>
                <h1 className="font-serif text-3xl sm:text-4xl font-medium tracking-tight text-stone-950">
                  Welcome, {displayName}
                </h1>
                <p className="text-xs text-stone-600">
                  {profile.email} <span aria-hidden="true">&middot;</span>{' '}
                  <span className="font-medium text-stone-800">{accountStatusLabel}</span>
                  <span aria-hidden="true"> &middot; </span>
                  <span>Email verified</span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs">
                <Link
                  href="/paid-services/account"
                  className="inline-flex items-center justify-center rounded-lg border border-stone-300 bg-white px-4 py-2 font-medium text-stone-800 hover:bg-stone-50 transition-colors"
                >
                  Profile Preferences
                </Link>
              </div>
            </header>

            {/* Section Navigation Tabs */}
            <div
              role="tablist"
              aria-label="Dashboard sections"
              className="flex flex-wrap items-center gap-1 p-1 bg-stone-100 rounded-lg w-fit"
            >
              {DASHBOARD_TABS.map((tab) => {
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    id={`dashboard-tab-${tab.id}`}
                    aria-selected={selected}
                    aria-controls={`dashboard-panel-${tab.id}`}
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-stone-900 ${
                      selected
                        ? 'bg-white text-stone-950 shadow-xs'
                        : 'text-stone-600 hover:text-stone-950'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* OVERVIEW TAB */}
            {activeTab === 'overview' && (
              <div
                id="dashboard-panel-overview"
                role="tabpanel"
                aria-labelledby="dashboard-tab-overview"
                className="space-y-8"
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                  <div className="rounded-xl border border-stone-200/90 bg-white p-6 space-y-2">
                    <p className="text-xs font-medium text-stone-500">Available learning programs</p>
                    <p className="font-serif text-3xl sm:text-4xl font-medium text-stone-950 tabular-nums">
                      {catalogCountState.status === 'ready'
                        ? catalogCountState.data
                        : catalogCountState.status === 'loading' || catalogCountState.status === 'idle'
                          ? '—'
                          : 'N/A'}
                    </p>
                    <Link
                      href="/paid-services"
                      className="inline-block text-xs font-medium text-stone-700 hover:text-stone-950 underline underline-offset-4 decoration-stone-300"
                    >
                      Browse catalog
                    </Link>
                  </div>

                  <div className="rounded-xl border border-stone-200/90 bg-white p-6 space-y-2">
                    <p className="text-xs font-medium text-stone-500">Active entitlements</p>
                    <p className="font-serif text-3xl sm:text-4xl font-medium text-stone-950 tabular-nums">
                      {activeEntitlementsCount !== null
                        ? activeEntitlementsCount
                        : entitlementsState.status === 'loading' || entitlementsState.status === 'idle'
                          ? '—'
                          : 'N/A'}
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveTab('learning')}
                      className="text-xs font-medium text-stone-700 hover:text-stone-950 underline underline-offset-4 decoration-stone-300 cursor-pointer"
                    >
                      Open My Learning
                    </button>
                  </div>

                  <div className="rounded-xl border border-stone-200/90 bg-white p-6 space-y-2">
                    <p className="text-xs font-medium text-stone-500">Completed programs</p>
                    <p className="font-serif text-3xl sm:text-4xl font-medium text-stone-950 tabular-nums">
                      {validCertificatesCount !== null
                        ? validCertificatesCount
                        : certificatesState.status === 'loading' || certificatesState.status === 'idle'
                          ? '—'
                          : 'N/A'}
                    </p>
                    <p className="text-xs text-stone-500">
                      Based on valid issued certificates
                    </p>
                  </div>
                </div>

                {/* Quick Summary Blocks */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <section className="rounded-xl border border-stone-200/90 bg-white p-6 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-serif text-xl font-medium text-stone-950">
                        Account Snapshot
                      </h2>
                      <Link
                        href="/paid-services/account"
                        className="text-xs font-medium text-stone-700 hover:text-stone-950 underline underline-offset-4 decoration-stone-300"
                      >
                        Edit preferences
                      </Link>
                    </div>
                    <dl className="divide-y divide-stone-200/80 text-sm">
                      <div className="py-2.5 flex items-center justify-between gap-4">
                        <dt className="text-stone-500">Name</dt>
                        <dd className="font-medium text-stone-900 text-right">{profile.fullName}</dd>
                      </div>
                      <div className="py-2.5 flex items-center justify-between gap-4">
                        <dt className="text-stone-500">Account status</dt>
                        <dd className="font-medium text-stone-900 text-right">{accountStatusLabel}</dd>
                      </div>
                      <div className="py-2.5 flex items-center justify-between gap-4">
                        <dt className="text-stone-500">Country</dt>
                        <dd className="font-medium text-stone-900 text-right">{profile.countryCode}</dd>
                      </div>
                      <div className="py-2.5 flex items-center justify-between gap-4">
                        <dt className="text-stone-500">Preferred currency</dt>
                        <dd className="font-medium text-stone-900 text-right">
                          {profile.preferredCurrency}
                        </dd>
                      </div>
                    </dl>
                  </section>

                  <section className="rounded-xl border border-stone-200/90 bg-white p-6 space-y-4">
                    <h2 className="font-serif text-xl font-medium text-stone-950">
                      Recent Activity Summary
                    </h2>
                    <dl className="divide-y divide-stone-200/80 text-sm">
                      <div className="py-2.5 flex items-center justify-between gap-4">
                        <dt className="text-stone-500">Total orders</dt>
                        <dd className="font-medium text-stone-900 tabular-nums">
                          {ordersState.status === 'ready' ? ordersState.data.length : '—'}
                        </dd>
                      </div>
                      <div className="py-2.5 flex items-center justify-between gap-4">
                        <dt className="text-stone-500">All entitlements</dt>
                        <dd className="font-medium text-stone-900 tabular-nums">
                          {entitlementsState.status === 'ready' ? entitlementsState.data.length : '—'}
                        </dd>
                      </div>
                      <div className="py-2.5 flex items-center justify-between gap-4">
                        <dt className="text-stone-500">Issued certificates</dt>
                        <dd className="font-medium text-stone-900 tabular-nums">
                          {certificatesState.status === 'ready' ? certificatesState.data.length : '—'}
                        </dd>
                      </div>
                    </dl>
                    <div className="flex flex-wrap gap-4 pt-1 text-xs">
                      <button
                        type="button"
                        onClick={() => setActiveTab('orders')}
                        className="font-medium text-stone-800 hover:text-stone-950 underline underline-offset-4 decoration-stone-300 cursor-pointer"
                      >
                        View order history
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('certificates')}
                        className="font-medium text-stone-800 hover:text-stone-950 underline underline-offset-4 decoration-stone-300 cursor-pointer"
                      >
                        View certificates
                      </button>
                    </div>
                  </section>
                </div>
              </div>
            )}

            {/* MY LEARNING TAB */}
            {activeTab === 'learning' && (
              <div
                id="dashboard-panel-learning"
                role="tabpanel"
                aria-labelledby="dashboard-tab-learning"
                className="space-y-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-serif text-2xl font-medium text-stone-950">My Learning</h2>
                    <p className="text-sm text-stone-600">
                      Programs where you have enrolled access, along with temporary view-only resource links.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadEntitlements()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-800 hover:bg-stone-50 transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Refresh</span>
                  </button>
                </div>

                {(entitlementsState.status === 'idle' || entitlementsState.status === 'loading') &&
                  renderSkeletonList(3)}

                {(entitlementsState.status === 'setup_pending' ||
                  entitlementsState.status === 'error') &&
                  renderSectionError(
                    'Unable to load learning access',
                    entitlementsState,
                    () => void loadEntitlements()
                  )}

                {entitlementsState.status === 'ready' && entitlementsState.data.length === 0 && (
                  <section className="rounded-xl border border-stone-200 bg-white p-8 sm:p-12 text-center space-y-4">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-stone-100 text-stone-600">
                      <BookOpen className="w-6 h-6" aria-hidden="true" />
                    </div>
                    <h3 className="font-serif text-2xl font-medium text-stone-950">
                      No learning access yet
                    </h3>
                    <p className="text-sm text-stone-600 max-w-md mx-auto leading-relaxed">
                      Once you enroll in a free or paid program, your learning access and materials will appear here.
                    </p>
                    <Link
                      href="/paid-services"
                      className="inline-flex items-center justify-center rounded-lg bg-stone-900 px-5 py-2.5 text-sm font-medium text-stone-50 hover:bg-stone-800 transition-colors"
                    >
                      Explore Paid Services
                    </Link>
                  </section>
                )}

                {entitlementsState.status === 'ready' && entitlementsState.data.length > 0 && (
                  <ul className="space-y-5">
                    {entitlementsState.data.map((ent) => {
                      const effectiveStatus = getEffectiveEntitlementStatus(ent);
                      const isActive = effectiveStatus === 'active';
                      const productState = productDetailsByEntId[ent.id];
                      const title = ent.product?.title || 'Enrolled Program';
                      const categoryLabel = ent.product
                        ? getProductTypeLabel(ent.product.productType)
                        : 'Program';

                      return (
                        <li
                          key={ent.id}
                          className="rounded-xl border border-stone-200/90 bg-white p-6 space-y-5"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                            <div className="space-y-1.5">
                              <p className="text-xs text-stone-500">
                                <span className="font-medium text-stone-800">{categoryLabel}</span>
                                <span aria-hidden="true"> &middot; </span>
                                <span
                                  className={
                                    isActive ? 'font-medium text-stone-900' : 'text-stone-600'
                                  }
                                >
                                  {getEntitlementStatusLabel(effectiveStatus)}
                                </span>
                                {ent.product?.grantsCertificate && (
                                  <>
                                    <span aria-hidden="true"> &middot; </span>
                                    <span>Certificate eligible</span>
                                  </>
                                )}
                              </p>
                              <h3 className="font-serif text-xl sm:text-2xl font-medium text-stone-950">
                                {title}
                              </h3>
                              <p className="text-xs text-stone-500 tabular-nums">
                                Granted {formatPlatformDate(ent.grantedAt)}
                                <span aria-hidden="true"> &middot; </span>
                                {ent.expiresAt
                                  ? `Access until ${formatPlatformDate(ent.expiresAt)}`
                                  : 'Lifetime access'}
                                {ent.renewalCount > 0
                                  ? ` · Renewed ${ent.renewalCount} ${ent.renewalCount === 1 ? 'time' : 'times'}`
                                  : ''}
                              </p>
                              {ent.revokeReason && effectiveStatus === 'revoked' && (
                                <p className="text-xs text-stone-600 pt-1">
                                  Note: {ent.revokeReason}
                                </p>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                              {ent.product?.slug && (
                                <button
                                  type="button"
                                  onClick={() => void handleLoadProductResources(ent)}
                                  disabled={productState?.status === 'loading'}
                                  className="inline-flex items-center justify-center rounded-lg bg-stone-900 px-4 py-2 text-xs font-medium text-stone-50 hover:bg-stone-800 transition-colors cursor-pointer disabled:opacity-60"
                                >
                                  {productState?.status === 'loading'
                                    ? 'Loading…'
                                    : productState?.status === 'ready'
                                      ? 'Refresh Materials'
                                      : 'View Materials'}
                                </button>
                              )}
                              {ent.product?.slug && (
                                <Link
                                  href={`/paid-services/product/${encodeURIComponent(ent.product.slug)}`}
                                  className="inline-flex items-center justify-center rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-medium text-stone-800 hover:bg-stone-50 transition-colors"
                                >
                                  Program Details
                                </Link>
                              )}
                            </div>
                          </div>

                          {/* Loaded Resources & Assessments for this Entitlement */}
                          {productState?.status === 'error' && (
                            <div
                              role="alert"
                              className="rounded-lg border border-stone-300 bg-stone-50 p-3.5 text-xs text-stone-700"
                            >
                              {productState.message}
                            </div>
                          )}

                          {productState?.status === 'ready' && productState.detail && (
                            <div className="border-t border-stone-200/80 pt-5 space-y-5">
                              {/* Resources */}
                              <div className="space-y-3">
                                <h4 className="text-xs font-medium uppercase tracking-wider text-stone-500">
                                  Learning Resources
                                </h4>
                                {productState.detail.resources.length === 0 ? (
                                  <p className="text-sm text-stone-500">
                                    No published resources are currently listed for this program.
                                  </p>
                                ) : (
                                  <ul className="divide-y divide-stone-200/70 border-t border-b border-stone-200/70">
                                    {productState.detail.resources.map((res) => {
                                      const accessState = resourceAccessById[res.id];
                                      const safeUrl =
                                        accessState?.status === 'ready' &&
                                        accessState.access &&
                                        isSafeSignedAccessUrl(accessState.access.signedUrl)
                                          ? accessState.access.signedUrl
                                          : null;

                                      return (
                                        <li
                                          key={res.id}
                                          className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                                        >
                                          <div className="flex items-start gap-2.5">
                                            <FileText
                                              className="w-4 h-4 text-stone-500 shrink-0 mt-0.5"
                                              aria-hidden="true"
                                            />
                                            <div className="space-y-0.5">
                                              <p className="text-sm font-medium text-stone-950">
                                                {res.title}
                                              </p>
                                              <p className="text-xs text-stone-500">
                                                {getResourceTypeLabel(res.resourceType)}
                                                {res.isPreview ? ' · Preview' : ' · Enrolled material'}
                                              </p>
                                              {accessState?.status === 'error' && (
                                                <p role="alert" className="text-xs text-stone-700 pt-1">
                                                  {accessState.message}
                                                </p>
                                              )}
                                              {safeUrl && accessState?.access && (
                                                <p className="text-xs text-stone-500 pt-1 tabular-nums">
                                                  Temporary view-only link generated (expires in{' '}
                                                  {Math.max(
                                                    1,
                                                    Math.round(
                                                      accessState.access.expiresInSeconds / 60
                                                    )
                                                  )}{' '}
                                                  min).
                                                </p>
                                              )}
                                            </div>
                                          </div>

                                          <div className="flex items-center gap-2 shrink-0 pl-6 sm:pl-0">
                                            {safeUrl ? (
                                              <>
                                                <a
                                                  href={safeUrl}
                                                  target="_blank"
                                                  rel="noopener noreferrer"
                                                  className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-3.5 py-2 text-xs font-medium text-stone-50 hover:bg-stone-800 transition-colors"
                                                >
                                                  <span>Open Resource</span>
                                                  <ExternalLink
                                                    className="w-3 h-3"
                                                    aria-hidden="true"
                                                  />
                                                </a>
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    void handleRequestResourceAccess(res.id)
                                                  }
                                                  className="rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
                                                >
                                                  Refresh
                                                </button>
                                              </>
                                            ) : (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  void handleRequestResourceAccess(res.id)
                                                }
                                                disabled={
                                                  accessState?.status === 'loading' ||
                                                  (!isActive && !res.isPreview)
                                                }
                                                className="inline-flex items-center justify-center rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-800 hover:bg-stone-50 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                                              >
                                                {accessState?.status === 'loading'
                                                  ? 'Preparing…'
                                                  : !isActive && !res.isPreview
                                                    ? 'Access inactive'
                                                    : 'Get Access Link'}
                                              </button>
                                            )}
                                          </div>
                                        </li>
                                      );
                                    })}
                                  </ul>
                                )}
                              </div>

                              {/* Future Assessments Metadata (no unimplemented routes) */}
                              {productState.detail.assessments.length > 0 && (
                                <div className="space-y-2.5">
                                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                                    <h4 className="text-xs font-medium uppercase tracking-wider text-stone-500">
                                      Assessments
                                    </h4>
                                    <span className="text-xs text-stone-500">
                                      Interactive assessment runner coming in a future phase
                                    </span>
                                  </div>
                                  <ul className="divide-y divide-stone-200/70 border-t border-b border-stone-200/70">
                                    {productState.detail.assessments.map((asmt) => (
                                      <li key={asmt.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                        <div>
                                          <p className="text-sm font-medium text-stone-950">
                                            {asmt.title}
                                          </p>
                                          <p className="text-xs text-stone-500 tabular-nums">
                                            {asmt.durationMinutes} min · Passing {asmt.passingPercentage}% · Max {asmt.maxAttempts}{' '}
                                            {asmt.maxAttempts === 1 ? 'attempt' : 'attempts'}
                                            {asmt.isCertificationExam ? ' · Certification exam' : ''}
                                          </p>
                                        </div>
                                        <span className="text-xs text-stone-500 shrink-0">
                                          Not yet available online
                                        </span>
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}

            {/* MY ORDERS TAB */}
            {activeTab === 'orders' && (
              <div
                id="dashboard-panel-orders"
                role="tabpanel"
                aria-labelledby="dashboard-tab-orders"
                className="space-y-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-serif text-2xl font-medium text-stone-950">My Orders</h2>
                    <p className="text-sm text-stone-600">
                      History of your free enrollments and test-mode purchase orders.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadOrders()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-800 hover:bg-stone-50 transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Refresh</span>
                  </button>
                </div>

                {(ordersState.status === 'idle' || ordersState.status === 'loading') &&
                  renderSkeletonList(3)}

                {(ordersState.status === 'setup_pending' || ordersState.status === 'error') &&
                  renderSectionError('Unable to load orders', ordersState, () => void loadOrders())}

                {ordersState.status === 'ready' && ordersState.data.length === 0 && (
                  <section className="rounded-xl border border-stone-200 bg-white p-8 sm:p-12 text-center space-y-4">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-stone-100 text-stone-600">
                      <Receipt className="w-6 h-6" aria-hidden="true" />
                    </div>
                    <h3 className="font-serif text-2xl font-medium text-stone-950">
                      No orders yet
                    </h3>
                    <p className="text-sm text-stone-600 max-w-md mx-auto leading-relaxed">
                      You have not placed any orders or claimed any programs yet.
                    </p>
                    <Link
                      href="/paid-services"
                      className="inline-flex items-center justify-center rounded-lg bg-stone-900 px-5 py-2.5 text-sm font-medium text-stone-50 hover:bg-stone-800 transition-colors"
                    >
                      Browse Programs
                    </Link>
                  </section>
                )}

                {ordersState.status === 'ready' && ordersState.data.length > 0 && (
                  <div className="space-y-6">
                    <div className="overflow-x-auto rounded-xl border border-stone-200/90 bg-white">
                      <table className="w-full text-left text-sm">
                        <thead className="border-b border-stone-200 bg-stone-50/70 text-xs text-stone-500">
                          <tr>
                            <th className="px-5 py-3.5 font-medium">Reference</th>
                            <th className="px-5 py-3.5 font-medium">Program</th>
                            <th className="px-5 py-3.5 font-medium">Amount</th>
                            <th className="px-5 py-3.5 font-medium">Status</th>
                            <th className="px-5 py-3.5 font-medium">Date</th>
                            <th className="px-5 py-3.5 font-medium text-right">Details</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-200/80">
                          {ordersState.data.map((order) => (
                            <tr key={order.id} className="hover:bg-stone-50/60 transition-colors">
                              <td className="px-5 py-4 font-mono text-xs text-stone-800 whitespace-nowrap">
                                {order.orderNumber}
                              </td>
                              <td className="px-5 py-4 font-medium text-stone-950">
                                {order.productTitleSnapshot}
                              </td>
                              <td className="px-5 py-4 text-stone-800 tabular-nums whitespace-nowrap">
                                {order.gateway === 'free'
                                  ? 'Free'
                                  : `${formatPlatformPrice(order.totalAmountMinor, order.currency)} ${order.currency}`}
                              </td>
                              <td className="px-5 py-4 text-stone-700 whitespace-nowrap">
                                {getOrderStatusLabel(order.status)}
                              </td>
                              <td className="px-5 py-4 text-stone-600 tabular-nums whitespace-nowrap">
                                {formatPlatformDate(order.createdAt)}
                              </td>
                              <td className="px-5 py-4 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => void handleViewOrderDetails(order.id)}
                                  className="text-xs font-medium text-stone-900 underline underline-offset-4 decoration-stone-300 hover:decoration-stone-900 cursor-pointer"
                                >
                                  View Details
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Individual Order Detail Drawer (loaded from GET /api/platform/orders/:orderId) */}
                    {orderDetail && (
                      <section
                        aria-label="Selected order details"
                        className="rounded-xl border border-stone-300 bg-white p-6 space-y-4"
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div className="space-y-0.5">
                            <p className="text-xs font-medium uppercase tracking-wider text-stone-500">
                              Order Details
                            </p>
                            <h3 className="font-serif text-xl font-medium text-stone-950">
                              {orderDetail.order?.orderNumber || 'Loading order…'}
                            </h3>
                          </div>
                          <button
                            type="button"
                            onClick={() => setOrderDetail(null)}
                            aria-label="Close order details"
                            className="p-1.5 rounded-md text-stone-500 hover:text-stone-950 hover:bg-stone-100 cursor-pointer"
                          >
                            <X className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>

                        {orderDetail.status === 'loading' && (
                          <p className="text-sm text-stone-500">Loading order details&hellip;</p>
                        )}

                        {orderDetail.status === 'error' && (
                          <p role="alert" className="text-sm text-stone-700">
                            {orderDetail.message}
                          </p>
                        )}

                        {orderDetail.status === 'ready' && orderDetail.order && (
                          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3 pt-2 border-t border-stone-200/80 text-sm">
                            <div>
                              <dt className="text-xs text-stone-500">Program</dt>
                              <dd className="font-medium text-stone-950">
                                {orderDetail.order.productTitleSnapshot}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-xs text-stone-500">Status</dt>
                              <dd className="font-medium text-stone-950">
                                {getOrderStatusLabel(orderDetail.order.status)}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-xs text-stone-500">Method &amp; Mode</dt>
                              <dd className="text-stone-800">
                                {getGatewayLabel(orderDetail.order.gateway)}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-xs text-stone-500">Total Amount</dt>
                              <dd className="font-medium text-stone-950 tabular-nums">
                                {orderDetail.order.gateway === 'free'
                                  ? 'Free'
                                  : `${formatPlatformPrice(orderDetail.order.totalAmountMinor, orderDetail.order.currency)} ${orderDetail.order.currency}`}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-xs text-stone-500">Access Duration</dt>
                              <dd className="text-stone-800 tabular-nums">
                                {orderDetail.order.accessDurationDaysSnapshot
                                  ? `${orderDetail.order.accessDurationDaysSnapshot} days`
                                  : 'Lifetime access'}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-xs text-stone-500">Order Date</dt>
                              <dd className="text-stone-800 tabular-nums">
                                {formatPlatformDate(orderDetail.order.createdAt)}
                              </dd>
                            </div>
                            {orderDetail.order.paidAt && (
                              <div>
                                <dt className="text-xs text-stone-500">Paid Date</dt>
                                <dd className="text-stone-800 tabular-nums">
                                  {formatPlatformDate(orderDetail.order.paidAt)}
                                </dd>
                              </div>
                            )}
                            {orderDetail.order.refundedAmountMinor > 0 && (
                              <div>
                                <dt className="text-xs text-stone-500">Refunded Amount</dt>
                                <dd className="text-stone-800 tabular-nums">
                                  {formatPlatformPrice(
                                    orderDetail.order.refundedAmountMinor,
                                    orderDetail.order.currency
                                  )}{' '}
                                  {orderDetail.order.currency}
                                </dd>
                              </div>
                            )}
                            {orderDetail.order.refundReason && (
                              <div className="sm:col-span-2">
                                <dt className="text-xs text-stone-500">Refund Note</dt>
                                <dd className="text-stone-700">{orderDetail.order.refundReason}</dd>
                              </div>
                            )}
                            {orderDetail.order.requiresFacultyReview && (
                              <div className="sm:col-span-2 rounded-lg border border-stone-200 bg-stone-50 p-3 text-xs text-stone-700">
                                This order has been flagged for manual review by an administrator.
                              </div>
                            )}
                            <div className="sm:col-span-2 pt-2">
                              <Link
                                href={`/paid-services/orders/${encodeURIComponent(orderDetail.order.id)}`}
                                className="inline-flex items-center text-xs font-medium text-stone-900 underline underline-offset-4 decoration-stone-300 hover:decoration-stone-900"
                              >
                                Open full order status page
                              </Link>
                            </div>
                          </dl>
                        )}
                      </section>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* MY CERTIFICATES TAB */}
            {activeTab === 'certificates' && (
              <div
                id="dashboard-panel-certificates"
                role="tabpanel"
                aria-labelledby="dashboard-tab-certificates"
                className="space-y-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-serif text-2xl font-medium text-stone-950">
                      My Certificates
                    </h2>
                    <p className="text-sm text-stone-600">
                      Issued certificates and public non-PII verification links.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadCertificates()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-800 hover:bg-stone-50 transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Refresh</span>
                  </button>
                </div>

                {(certificatesState.status === 'idle' || certificatesState.status === 'loading') &&
                  renderSkeletonList(2)}

                {(certificatesState.status === 'setup_pending' ||
                  certificatesState.status === 'error') &&
                  renderSectionError(
                    'Unable to load certificates',
                    certificatesState,
                    () => void loadCertificates()
                  )}

                {certificatesState.status === 'ready' && certificatesState.data.length === 0 && (
                  <section className="rounded-xl border border-stone-200 bg-white p-8 sm:p-12 text-center space-y-4">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-stone-100 text-stone-600">
                      <Award className="w-6 h-6" aria-hidden="true" />
                    </div>
                    <h3 className="font-serif text-2xl font-medium text-stone-950">
                      No certificates issued yet
                    </h3>
                    <p className="text-sm text-stone-600 max-w-md mx-auto leading-relaxed">
                      Certificates appear here once you complete a certification-eligible program and meet its passing requirement.
                    </p>
                    <Link
                      href="/paid-services"
                      className="inline-flex items-center justify-center rounded-lg bg-stone-900 px-5 py-2.5 text-sm font-medium text-stone-50 hover:bg-stone-800 transition-colors"
                    >
                      Explore Programs
                    </Link>
                  </section>
                )}

                {certificatesState.status === 'ready' && certificatesState.data.length > 0 && (
                  <ul className="space-y-4">
                    {certificatesState.data.map((cert) => (
                      <li
                        key={cert.id}
                        className="rounded-xl border border-stone-200/90 bg-white p-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                      >
                        <div className="space-y-1.5">
                          <p className="text-xs text-stone-500">
                            <span className="font-medium text-stone-900 capitalize">
                              {cert.status}
                            </span>
                            <span aria-hidden="true"> &middot; </span>
                            <span className="tabular-nums">Score {cert.scorePercentage}%</span>
                            <span aria-hidden="true"> &middot; </span>
                            <span className="tabular-nums">
                              Issued {formatPlatformDate(cert.issuedAt)}
                            </span>
                          </p>
                          <h3 className="font-serif text-xl font-medium text-stone-950">
                            {cert.productTitleSnapshot}
                          </h3>
                          <p className="text-sm text-stone-600">
                            Awarded to {cert.learnerNameSnapshot}
                          </p>
                          <p className="text-xs text-stone-500">
                            Verification code:{' '}
                            <span className="font-mono font-medium text-stone-800">
                              {cert.certificateCode}
                            </span>
                          </p>
                          {cert.status === 'revoked' && cert.revokeReason && (
                            <p className="text-xs text-stone-600 pt-1">
                              Revocation note: {cert.revokeReason}
                            </p>
                          )}
                        </div>

                        <div className="shrink-0">
                          <a
                            href={getCertificateVerifyApiUrl(cert.certificateCode)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-medium text-stone-800 hover:bg-stone-50 transition-colors"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Public Verification Record</span>
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </a>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}
      </Container>
    </div>
  );
}
