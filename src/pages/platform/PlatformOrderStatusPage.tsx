import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Clock,
  Loader2,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import type { PlatformEntitlementDto, PlatformOrderDto } from '../../types/platform';
import { Container } from '../../components/common/Container';
import { PlatformAuthBar } from '../../components/platform/PlatformAuthBar';
import { usePlatformAuth } from '../../context/PlatformAuthContext';
import { Link, useRouter } from '../../router/RouterContext';
import { usePageMetadata } from '../../hooks/usePageMetadata';
import {
  fetchLearnerEntitlements,
  fetchLearnerOrderById,
  formatPlatformDate,
  formatPlatformPrice,
  getEffectiveEntitlementStatus,
  getOrderStatusLabel,
  getSafePlatformAuthErrorMessage,
  isPlatformDbUnavailableError,
  isPlatformSessionExpiredError,
  PlatformApiError,
} from '../../services/platformClient';

interface PlatformOrderStatusPageProps {
  orderId: string;
}

type OrderViewState =
  | { status: 'loading' }
  | { status: 'ready'; order: PlatformOrderDto }
  | { status: 'setup_pending'; message: string }
  | { status: 'not_found'; message: string }
  | { status: 'forbidden'; message: string }
  | { status: 'error'; message: string };

const MAX_AUTO_POLLS = 6;
const AUTO_POLL_INTERVAL_MS = 4000;

export function PlatformOrderStatusPage({ orderId }: PlatformOrderStatusPageProps) {
  usePageMetadata({
    title: 'Order Status | Paid Services | Hemant Kumar Kushwaha',
    description:
      'View verified server-side payment status and access confirmation for your Paid Services order.',
  });

  const { navigate } = useRouter();
  const {
    initialized,
    loading: authLoading,
    configured,
    authenticated,
    refreshAuth,
  } = usePlatformAuth();

  // Query param is strictly a UX hint (e.g. showing "awaiting verification" after redirect),
  // NEVER proof of payment.
  const [returnHint] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const raw = new URLSearchParams(window.location.search).get('status');
    return raw ? raw.trim().toLowerCase() : null;
  });

  const [state, setState] = useState<OrderViewState>({ status: 'loading' });
  const [checking, setChecking] = useState(false);
  const [entitlement, setEntitlement] = useState<PlatformEntitlementDto | null>(null);
  const [entitlementRefreshed, setEntitlementRefreshed] = useState(false);
  const [autoPollCount, setAutoPollCount] = useState(0);

  const redirectedRef = useRef(false);
  const entitlementsLoadedForOrderRef = useRef<string | null>(null);

  const redirectToLogin = useCallback(() => {
    if (redirectedRef.current) return;
    redirectedRef.current = true;
    const target = `/paid-services/orders/${encodeURIComponent(orderId)}`;
    navigate(`/paid-services/login?next=${encodeURIComponent(target)}`, { replace: true });
  }, [navigate, orderId]);

  useEffect(() => {
    if (initialized && configured && !authenticated) {
      redirectToLogin();
    }
  }, [initialized, configured, authenticated, redirectToLogin]);

  const loadOrder = useCallback(
    async (opts?: { isBackgroundPoll?: boolean; signal?: AbortSignal }) => {
      if (!opts?.isBackgroundPoll) {
        setChecking(true);
      }
      try {
        let order: PlatformOrderDto;
        try {
          order = await fetchLearnerOrderById(orderId, opts?.signal);
        } catch (err) {
          if (isPlatformSessionExpiredError(err)) {
            const refreshed = await refreshAuth();
            if (refreshed) {
              order = await fetchLearnerOrderById(orderId, opts?.signal);
            } else {
              redirectToLogin();
              return;
            }
          } else {
            throw err;
          }
        }
        setState({ status: 'ready', order });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (isPlatformDbUnavailableError(err)) {
          setState({
            status: 'setup_pending',
            message:
              'The Paid Services backend is currently being configured. Order verification will resume once setup is complete.',
          });
          return;
        }
        if (err instanceof PlatformApiError && err.status === 404) {
          setState({
            status: 'not_found',
            message: 'This order could not be found.',
          });
          return;
        }
        if (err instanceof PlatformApiError && err.status === 403) {
          setState({
            status: 'forbidden',
            message: getSafePlatformAuthErrorMessage(
              err,
              'You do not have permission to view this order.'
            ),
          });
          return;
        }
        setState({
          status: 'error',
          message: getSafePlatformAuthErrorMessage(
            err,
            'Unable to check this order status right now. Please try again.'
          ),
        });
      } finally {
        if (!opts?.isBackgroundPoll) {
          setChecking(false);
        }
      }
    },
    [orderId, refreshAuth, redirectToLogin]
  );

  useEffect(() => {
    if (!initialized || !configured || !authenticated) return;
    const controller = new AbortController();
    void loadOrder({ signal: controller.signal });
    return () => controller.abort();
  }, [initialized, configured, authenticated, loadOrder]);

  // Refresh dashboard entitlements strictly AFTER server confirms settlement ('paid')
  useEffect(() => {
    if (state.status !== 'ready') return;
    const { order } = state;
    if (order.status !== 'paid') return;
    if (entitlementsLoadedForOrderRef.current === order.id) return;
    entitlementsLoadedForOrderRef.current = order.id;

    let cancelled = false;
    void fetchLearnerEntitlements()
      .then((list) => {
        if (cancelled) return;
        const match = list.find((e) => e.productId === order.productId) ?? null;
        setEntitlement(match);
        setEntitlementRefreshed(true);
      })
      .catch(() => {
        if (!cancelled) {
          setEntitlementRefreshed(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [state]);

  // Bounded polling when gateway returned success/submitted but webhook settlement is still pending
  useEffect(() => {
    if (state.status !== 'ready') return;
    if (state.order.status !== 'pending') return;
    if (returnHint !== 'success' && returnHint !== 'submitted') return;
    if (autoPollCount >= MAX_AUTO_POLLS) return;

    const timer = window.setTimeout(() => {
      setAutoPollCount((c) => c + 1);
      void loadOrder({ isBackgroundPoll: true });
    }, AUTO_POLL_INTERVAL_MS);

    return () => window.clearTimeout(timer);
  }, [state, returnHint, autoPollCount, loadOrder]);

  const gatewayLabel = (gateway: PlatformOrderDto['gateway']) => {
    if (gateway === 'free') return 'Free enrollment';
    if (gateway === 'razorpay') return 'Razorpay (Test Mode)';
    if (gateway === 'stripe') return 'Stripe (Test Mode)';
    return gateway;
  };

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
                  Order Status
                </span>
              </nav>

              <Link
                href="/paid-services/dashboard"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-700 hover:text-stone-950 transition-colors whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Go to Dashboard</span>
              </Link>
            </div>
          </Container>
        </div>
      </div>

      <Container size="sm">
        <div className="mx-auto max-w-2xl space-y-6">
          <p className="rounded-lg border border-stone-200 bg-stone-100/70 px-4 py-2.5 text-xs text-stone-700">
            <span className="font-semibold text-stone-900">TEST MODE:</span>{' '}
            Order status and access are confirmed exclusively by verified server-side payment records—never by browser redirect parameters.
          </p>

          {(!initialized || authLoading || (configured && authenticated && state.status === 'loading')) && (
            <section
              role="status"
              aria-live="polite"
              className="rounded-xl border border-stone-200 bg-white p-10 text-center space-y-4"
            >
              <Loader2 className="w-6 h-6 animate-spin text-stone-700 mx-auto" aria-hidden="true" />
              <h1 className="font-serif text-2xl font-medium text-stone-950">
                Checking order status&hellip;
              </h1>
              <p className="text-sm text-stone-600">
                Verifying your latest order record with the server.
              </p>
            </section>
          )}

          {initialized && !configured && (
            <section role="status" className="rounded-xl border border-stone-200 bg-white p-8 text-center space-y-3">
              <Clock className="w-6 h-6 text-stone-700 mx-auto" aria-hidden="true" />
              <h1 className="font-serif text-2xl font-medium text-stone-950">
                Service setup pending
              </h1>
              <p className="text-sm text-stone-600">
                Paid Services is currently being configured. Please check back soon.
              </p>
            </section>
          )}

          {state.status === 'setup_pending' && (
            <section role="status" className="rounded-xl border border-stone-200 bg-white p-8 text-center space-y-3">
              <Clock className="w-6 h-6 text-stone-700 mx-auto" aria-hidden="true" />
              <h1 className="font-serif text-2xl font-medium text-stone-950">
                Setup pending
              </h1>
              <p className="text-sm text-stone-600">{state.message}</p>
            </section>
          )}

          {(state.status === 'not_found' || state.status === 'forbidden' || state.status === 'error') && (
            <section
              role="alert"
              className="rounded-xl border border-stone-300 bg-white p-8 text-center space-y-4"
            >
              <AlertCircle className="w-6 h-6 text-stone-800 mx-auto" aria-hidden="true" />
              <h1 className="font-serif text-2xl font-medium text-stone-950">
                {state.status === 'not_found'
                  ? 'Order not found'
                  : state.status === 'forbidden'
                    ? 'Access denied'
                    : 'Unable to load order'}
              </h1>
              <p className="text-sm text-stone-600">{state.message}</p>
              <div className="pt-2 flex flex-wrap justify-center gap-3">
                {state.status === 'error' && (
                  <button
                    type="button"
                    onClick={() => void loadOrder()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-5 py-2.5 text-sm font-medium text-stone-50 hover:bg-stone-800 cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" aria-hidden="true" />
                    <span>Try Again</span>
                  </button>
                )}
                <Link
                  href="/paid-services/dashboard"
                  className="inline-flex items-center justify-center rounded-lg border border-stone-300 bg-white px-5 py-2.5 text-sm font-medium text-stone-800 hover:bg-stone-50"
                >
                  Open Dashboard
                </Link>
              </div>
            </section>
          )}

          {initialized && configured && authenticated && state.status === 'ready' && (() => {
            const { order } = state;
            const isPaid = order.status === 'paid';
            const isPending = order.status === 'pending';
            const isFailed = order.status === 'failed';
            const isCancelled = order.status === 'cancelled';
            const isRefunded = order.status === 'refunded' || order.status === 'partially_refunded';
            const entitlementActive =
              entitlement && getEffectiveEntitlementStatus(entitlement) === 'active';

            return (
              <div className="space-y-6">
                <section
                  role="status"
                  aria-live="polite"
                  className="rounded-xl border border-stone-200/90 bg-white p-6 sm:p-8 space-y-5"
                >
                  <div className="flex items-start gap-3">
                    {isPaid ? (
                      <CheckCircle2 className="w-6 h-6 text-stone-900 shrink-0 mt-0.5" aria-hidden="true" />
                    ) : isFailed || isCancelled ? (
                      <XCircle className="w-6 h-6 text-stone-700 shrink-0 mt-0.5" aria-hidden="true" />
                    ) : (
                      <Clock className="w-6 h-6 text-stone-700 shrink-0 mt-0.5" aria-hidden="true" />
                    )}

                    <div className="space-y-1.5">
                      <h1 className="font-serif text-2xl sm:text-3xl font-medium text-stone-950">
                        {isPaid
                          ? 'Payment confirmed'
                          : isPending
                            ? returnHint === 'cancelled'
                              ? 'Checkout closed — awaiting status'
                              : 'Awaiting payment confirmation'
                            : isFailed
                              ? 'Payment failed'
                              : isCancelled
                                ? 'Order cancelled'
                                : getOrderStatusLabel(order.status)}
                      </h1>
                      <p className="text-sm text-stone-600 leading-relaxed">
                        {isPaid
                          ? order.gateway === 'free'
                            ? 'Your free enrollment is confirmed and verified on the server.'
                            : 'Your test-mode payment has been verified by the server webhook settlement flow.'
                          : isPending
                            ? returnHint === 'cancelled'
                              ? 'You returned from checkout before payment completion. The backend still shows this order as pending.'
                              : 'Your order is currently pending verification. Access is granted only after the payment gateway webhook confirms settlement.'
                            : isFailed
                              ? 'The backend recorded this payment attempt as failed. No access has been granted.'
                              : isCancelled
                                ? 'This order has been cancelled. No access has been granted.'
                                : isRefunded
                                  ? 'This order reflects a refund update verified by the server.'
                                  : `Current verified status: ${getOrderStatusLabel(order.status)}.`}
                      </p>
                      {isPaid && entitlementRefreshed && entitlementActive && (
                        <p className="text-xs font-medium text-stone-800 pt-1">
                          Learning access is active
                          {entitlement.expiresAt
                            ? ` until ${formatPlatformDate(entitlement.expiresAt)}.`
                            : ' (lifetime access).'}
                        </p>
                      )}
                      {isPending && (returnHint === 'success' || returnHint === 'submitted') && autoPollCount < MAX_AUTO_POLLS && (
                        <p className="text-xs text-stone-500 flex items-center gap-1.5 pt-1">
                          <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                          <span>Automatically rechecking server status&hellip;</span>
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Verified Server Order Summary */}
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3 pt-5 border-t border-stone-200/80 text-sm">
                    <div>
                      <dt className="text-xs text-stone-500">Order Reference</dt>
                      <dd className="font-mono text-xs sm:text-sm font-medium text-stone-950">
                        {order.orderNumber}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-stone-500">Verified Status</dt>
                      <dd className="font-medium text-stone-950">
                        {getOrderStatusLabel(order.status)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-stone-500">Program</dt>
                      <dd className="font-medium text-stone-950">
                        {order.productTitleSnapshot}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-stone-500">Amount</dt>
                      <dd className="font-medium text-stone-950 tabular-nums">
                        {order.gateway === 'free'
                          ? 'Free'
                          : `${formatPlatformPrice(order.totalAmountMinor, order.currency)} ${order.currency}`}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-stone-500">Payment Method</dt>
                      <dd className="text-stone-800">{gatewayLabel(order.gateway)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-stone-500">Order Date</dt>
                      <dd className="text-stone-800 tabular-nums">
                        {formatPlatformDate(order.createdAt)}
                      </dd>
                    </div>
                    {order.paidAt && (
                      <div>
                        <dt className="text-xs text-stone-500">Paid Date</dt>
                        <dd className="text-stone-800 tabular-nums">
                          {formatPlatformDate(order.paidAt)}
                        </dd>
                      </div>
                    )}
                    {order.refundedAmountMinor > 0 && (
                      <div>
                        <dt className="text-xs text-stone-500">Refunded Amount</dt>
                        <dd className="text-stone-800 tabular-nums">
                          {formatPlatformPrice(order.refundedAmountMinor, order.currency)}{' '}
                          {order.currency}
                        </dd>
                      </div>
                    )}
                    {order.refundReason && (
                      <div className="sm:col-span-2">
                        <dt className="text-xs text-stone-500">Refund Note</dt>
                        <dd className="text-stone-700">{order.refundReason}</dd>
                      </div>
                    )}
                  </dl>

                  {order.requiresFacultyReview && (
                    <div className="rounded-lg border border-stone-200 bg-stone-50 p-3.5 text-xs text-stone-700">
                      This order has been flagged for administrator review.
                    </div>
                  )}

                  <div className="pt-2 flex flex-wrap gap-3">
                    {isPending && (
                      <button
                        type="button"
                        onClick={() => void loadOrder()}
                        disabled={checking}
                        className="inline-flex items-center gap-2 rounded-lg bg-stone-900 px-5 py-2.5 text-sm font-medium text-stone-50 hover:bg-stone-800 transition-colors cursor-pointer disabled:opacity-60"
                      >
                        <RefreshCw className="w-4 h-4" aria-hidden="true" />
                        <span>{checking ? 'Checking…' : 'Check Status'}</span>
                      </button>
                    )}

                    <Link
                      href="/paid-services/dashboard"
                      className={`inline-flex items-center justify-center rounded-lg px-5 py-2.5 text-sm font-medium transition-colors ${
                        isPaid
                          ? 'bg-stone-900 text-stone-50 hover:bg-stone-800'
                          : 'border border-stone-300 bg-white text-stone-800 hover:bg-stone-50'
                      }`}
                    >
                      {isPaid ? 'Open My Learning' : 'Go to Dashboard'}
                    </Link>

                    <Link
                      href="/paid-services"
                      className="inline-flex items-center justify-center rounded-lg border border-stone-300 bg-white px-5 py-2.5 text-sm font-medium text-stone-800 hover:bg-stone-50 transition-colors"
                    >
                      Browse Catalog
                    </Link>
                  </div>
                </section>
              </div>
            );
          })()}
        </div>
      </Container>
    </div>
  );
}
