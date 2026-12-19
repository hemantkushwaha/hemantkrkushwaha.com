import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import type {
  PlatformCheckoutOrderResult,
  PlatformCurrency,
  PlatformProductDetailDto,
} from '../../types/platform';
import { Link, useRouter } from '../../router/RouterContext';
import { usePlatformAuth } from '../../context/PlatformAuthContext';
import {
  claimFreeProduct,
  createPlatformOrder,
  fetchLearnerEntitlements,
  formatPlatformPrice,
  generatePlatformIdempotencyKey,
  getSafePlatformAuthErrorMessage,
  isPlatformSessionExpiredError,
  isSafeStripeCheckoutUrl,
  isValidRazorpayTestKeyId,
  PlatformApiError,
  type PlatformFreeClaimResponse,
} from '../../services/platformClient';
import {
  launchRazorpayTestCheckout,
  launchStripeTestRedirect,
} from '../../services/platformCheckoutLauncher';

interface ProductCheckoutPanelProps {
  product: PlatformProductDetailDto;
  onEntitlementChanged?: () => void;
}

const INR_MIN_MINOR = 100;
const USD_MIN_MINOR = 50;

export function ProductCheckoutPanel({
  product,
  onEntitlementChanged,
}: ProductCheckoutPanelProps) {
  const { navigate } = useRouter();
  const {
    initialized,
    configured,
    authenticated,
    profile,
    faculty,
    refreshAuth,
  } = usePlatformAuth();

  const availableCurrencies = useMemo<PlatformCurrency[]>(() => {
    if (product.isFree) return [];
    const list: PlatformCurrency[] = [];
    if (product.priceInrMinor >= INR_MIN_MINOR) list.push('INR');
    if (product.priceUsdMinor >= USD_MIN_MINOR) list.push('USD');
    return list;
  }, [product.isFree, product.priceInrMinor, product.priceUsdMinor]);

  const [selectedCurrency, setSelectedCurrency] = useState<PlatformCurrency>(() => {
    if (profile?.preferredCurrency && availableCurrencies.includes(profile.preferredCurrency)) {
      return profile.preferredCurrency;
    }
    return availableCurrencies[0] ?? 'INR';
  });

  useEffect(() => {
    if (availableCurrencies.length === 0) return;
    if (!availableCurrencies.includes(selectedCurrency)) {
      if (profile?.preferredCurrency && availableCurrencies.includes(profile.preferredCurrency)) {
        setSelectedCurrency(profile.preferredCurrency);
      } else {
        setSelectedCurrency(availableCurrencies[0]);
      }
    }
  }, [availableCurrencies, selectedCurrency, profile?.preferredCurrency]);

  const [showOrderSummary, setShowOrderSummary] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [launchingGateway, setLaunchingGateway] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [freeClaimResult, setFreeClaimResult] = useState<PlatformFreeClaimResponse | null>(null);
  const [orderResult, setOrderResult] = useState<PlatformCheckoutOrderResult | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  // Per-attempt idempotency keys held strictly in memory (never localStorage/sessionStorage)
  const freeKeyRef = useRef<string | null>(null);
  const orderKeyRef = useRef<{ currency: PlatformCurrency; key: string } | null>(null);

  const resetAttempt = () => {
    setErrorMessage(null);
    setErrorCode(null);
    setStatusNotice(null);
  };

  const runWithSingleRefresh = async <T,>(fn: () => Promise<T>): Promise<T> => {
    try {
      return await fn();
    } catch (err) {
      if (isPlatformSessionExpiredError(err)) {
        const refreshed = await refreshAuth();
        if (refreshed) {
          return await fn();
        }
      }
      throw err;
    }
  };

  const returnPath = `/paid-services/product/${product.slug}`;
  const loginHref = `/paid-services/login?next=${encodeURIComponent(returnPath)}`;

  const isVerifiedActiveLearner = Boolean(
    authenticated &&
      profile &&
      profile.emailVerified &&
      profile.accountStatus === 'active'
  );

  // Already has active entitlement
  if (product.hasActiveEntitlement && !freeClaimResult) {
    return (
      <div className="space-y-3">
        <div
          role="status"
          className="rounded-lg border border-stone-200 bg-stone-50 p-3.5 text-xs text-stone-800 flex items-start gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-stone-900 shrink-0 mt-0.5" aria-hidden="true" />
          <span>You already have active access to this program.</span>
        </div>
        <Link
          href="/paid-services/dashboard"
          className="w-full inline-flex items-center justify-center rounded-lg bg-stone-900 px-5 py-3 text-sm font-medium text-stone-50 hover:bg-stone-800 transition-colors"
        >
          Open Learner Dashboard
        </Link>
      </div>
    );
  }

  // Successful Free Claim confirmation
  if (freeClaimResult) {
    return (
      <div className="space-y-3">
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border border-stone-200 bg-stone-50 p-4 text-xs text-stone-800 space-y-1.5"
        >
          <div className="flex items-start gap-2 font-medium text-stone-950">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              {freeClaimResult.idempotentReplay
                ? 'You are already enrolled in this program.'
                : 'Enrollment confirmed.'}
            </span>
          </div>
          <p className="pl-6 text-stone-600 leading-relaxed">
            Your free access has been activated and your dashboard entitlements have been refreshed.
          </p>
        </div>
        <Link
          href="/paid-services/dashboard"
          className="w-full inline-flex items-center justify-center rounded-lg bg-stone-900 px-5 py-3 text-sm font-medium text-stone-50 hover:bg-stone-800 transition-colors"
        >
          Open My Learning
        </Link>
        <Link
          href={`/paid-services/orders/${encodeURIComponent(freeClaimResult.orderId)}`}
          className="w-full inline-flex items-center justify-center rounded-lg border border-stone-300 bg-white px-5 py-2.5 text-xs font-medium text-stone-800 hover:bg-stone-50 transition-colors"
        >
          View Enrollment Record
        </Link>
      </div>
    );
  }

  // Unconfigured backend
  if (initialized && !configured) {
    return (
      <div
        role="status"
        className="rounded-lg border border-stone-200 bg-stone-50 p-3.5 text-xs text-stone-700 leading-relaxed"
      >
        Enrollment and checkout are currently unavailable while platform setup is pending.
      </div>
    );
  }

  // Signed-out visitor
  if (initialized && !authenticated) {
    return (
      <div className="space-y-3">
        <Link
          href={loginHref}
          className="w-full inline-flex items-center justify-center rounded-lg bg-stone-900 px-5 py-3 text-sm font-medium text-stone-50 hover:bg-stone-800 transition-colors"
        >
          {product.isFree ? 'Sign in to Get Free Access' : 'Sign in to Continue'}
        </Link>
        <p className="text-xs text-stone-500 text-center">
          {product.isFree ? 'Free enrollment' : 'TEST MODE checkout'} requires a verified learner account.
        </p>
      </div>
    );
  }

  // Authenticated faculty/admin without learner profile
  if (initialized && authenticated && !profile && faculty) {
    return (
      <div
        role="status"
        className="rounded-lg border border-stone-200 bg-stone-50 p-3.5 text-xs text-stone-700 leading-relaxed"
      >
        Signed in as <span className="font-medium text-stone-900">{faculty.role}</span>. Program enrollment and checkout require a Paid Services learner profile.
      </div>
    );
  }

  // Suspended account
  if (profile && profile.accountStatus === 'suspended') {
    return (
      <div
        role="alert"
        className="rounded-lg border border-stone-300 bg-stone-50 p-3.5 text-xs text-stone-800 leading-relaxed"
      >
        Your Paid Services learner account is currently suspended. Enrollment is unavailable.
      </div>
    );
  }

  // Unverified email
  if (profile && (!profile.emailVerified || profile.accountStatus === 'pending_verification')) {
    return (
      <div className="space-y-3">
        <Link
          href={`/paid-services/verify?email=${encodeURIComponent(profile.email)}`}
          className="w-full inline-flex items-center justify-center rounded-lg bg-stone-900 px-5 py-3 text-sm font-medium text-stone-50 hover:bg-stone-800 transition-colors"
        >
          Verify Email to Continue
        </Link>
        <p className="text-xs text-stone-500 text-center">
          Confirm your email address before enrolling in this program.
        </p>
      </div>
    );
  }

  // FREE PRODUCT ENROLLMENT
  if (product.isFree) {
    const handleClaimFree = async () => {
      if (submitting || !isVerifiedActiveLearner) return;
      resetAttempt();
      setSubmitting(true);

      if (!freeKeyRef.current) {
        freeKeyRef.current = generatePlatformIdempotencyKey(`free-${product.id.slice(0, 8)}`);
      }
      const key = freeKeyRef.current;

      try {
        const result = await runWithSingleRefresh(() => claimFreeProduct(product.id, key));
        setFreeClaimResult(result);
        // Refresh learner entitlements & hydrated product detail
        void fetchLearnerEntitlements().catch(() => null);
        onEntitlementChanged?.();
      } catch (err) {
        if (err instanceof PlatformApiError && err.code === 'IDEMPOTENCY_KEY_CONFLICT') {
          freeKeyRef.current = null;
        }
        setErrorCode(err instanceof PlatformApiError ? err.code : null);
        setErrorMessage(
          getSafePlatformAuthErrorMessage(
            err,
            'Unable to complete free enrollment right now. Please try again.'
          )
        );
      } finally {
        setSubmitting(false);
      }
    };

    return (
      <div className="space-y-3">
        <button
          type="button"
          onClick={() => void handleClaimFree()}
          disabled={submitting || !initialized}
          className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-stone-900 px-5 py-3 text-sm font-medium text-stone-50 hover:bg-stone-800 transition-colors cursor-pointer disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-stone-900"
        >
          {submitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
          <span>{submitting ? 'Enrolling…' : 'Get Free Access'}</span>
        </button>

        {errorMessage && (
          <div
            role="alert"
            className="rounded-lg border border-stone-300 bg-stone-50 p-3.5 text-xs text-stone-800 space-y-1.5"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-stone-700" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
            {(errorCode === 'EMAIL_NOT_VERIFIED' || errorCode === 'ACCOUNT_PENDING_VERIFICATION') &&
              profile && (
                <p className="pl-6">
                  <Link
                    href={`/paid-services/verify?email=${encodeURIComponent(profile.email)}`}
                    className="font-medium text-stone-950 underline underline-offset-4"
                  >
                    Verify your email
                  </Link>
                </p>
              )}
          </div>
        )}
      </div>
    );
  }

  // PAID PRODUCT CHECKOUT (TEST MODE ONLY)
  if (availableCurrencies.length === 0) {
    return (
      <div
        role="status"
        className="rounded-lg border border-stone-200 bg-stone-50 p-3.5 text-xs text-stone-700"
      >
        No checkout currency is currently configured for this program.
      </div>
    );
  }

  const activePriceMinor =
    selectedCurrency === 'INR' ? product.priceInrMinor : product.priceUsdMinor;
  const activeGatewayLabel =
    selectedCurrency === 'INR' ? 'Razorpay Test Mode' : 'Stripe Test Mode';

  const handleCurrencyChange = (nextCurrency: PlatformCurrency) => {
    setSelectedCurrency(nextCurrency);
    orderKeyRef.current = null;
    setOrderResult(null);
    resetAttempt();
  };

  const handleCreateOrder = async () => {
    if (submitting || orderResult || !isVerifiedActiveLearner) return;
    resetAttempt();
    setSubmitting(true);

    if (!orderKeyRef.current || orderKeyRef.current.currency !== selectedCurrency) {
      orderKeyRef.current = {
        currency: selectedCurrency,
        key: generatePlatformIdempotencyKey(`ord-${selectedCurrency.toLowerCase()}`),
      };
    }
    const idempotencyKey = orderKeyRef.current.key;

    try {
      const result = await runWithSingleRefresh(() =>
        createPlatformOrder({
          productId: product.id,
          currency: selectedCurrency,
          idempotencyKey,
        })
      );
      setOrderResult(result);
    } catch (err) {
      if (err instanceof PlatformApiError && err.code === 'IDEMPOTENCY_KEY_CONFLICT') {
        orderKeyRef.current = null;
      }
      setErrorCode(err instanceof PlatformApiError ? err.code : null);
      setErrorMessage(
        getSafePlatformAuthErrorMessage(
          err,
          'Unable to create a test order right now. Please try again.'
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleLaunchGateway = async () => {
    if (!orderResult?.checkout || launchingGateway) return;
    resetAttempt();

    const { order, checkout } = orderResult;
    const statusUrl = `/paid-services/orders/${encodeURIComponent(order.id)}`;

    if (checkout.gateway === 'stripe') {
      if (!isSafeStripeCheckoutUrl(checkout.checkoutUrl)) {
        setErrorMessage('The Stripe checkout URL could not be validated. Please check your order status.');
        return;
      }
      setLaunchingGateway(true);
      try {
        launchStripeTestRedirect(checkout.checkoutUrl);
      } catch (err) {
        setLaunchingGateway(false);
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Unable to open Stripe Test Checkout.'
        );
      }
      return;
    }

    // Razorpay Test Mode (INR)
    if (!isValidRazorpayTestKeyId(checkout.keyId)) {
      setErrorMessage('Only Razorpay test keys (rzp_test_*) are allowed in this phase.');
      return;
    }

    setLaunchingGateway(true);
    try {
      await launchRazorpayTestCheckout({
        keyId: checkout.keyId,
        razorpayOrderId: checkout.razorpayOrderId,
        amountMinor: checkout.amountMinor,
        currency: 'INR',
        productTitle: product.title,
        orderNumber: order.orderNumber,
        prefillName: profile?.fullName,
        prefillEmail: profile?.email,
        onPaymentSubmitted: () => {
          // NEVER trust frontend callback as proof of payment; verify via backend order page
          setLaunchingGateway(false);
          navigate(`${statusUrl}?status=submitted`, { replace: true });
        },
        onDismissed: () => {
          setLaunchingGateway(false);
          setStatusNotice(
            'Checkout was closed before completion. Check your order status if you completed payment.'
          );
        },
        onFailed: (safeMsg) => {
          setLaunchingGateway(false);
          setErrorMessage(safeMsg);
        },
      });
    } catch (err) {
      setLaunchingGateway(false);
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Unable to initialize Razorpay Test Checkout right now.'
      );
    }
  };

  return (
    <div className="space-y-4">
      {/* Persistent TEST MODE disclosure */}
      <div className="rounded-lg border border-stone-200 bg-stone-100/70 px-3 py-2 text-[11px] text-stone-700 leading-relaxed">
        <span className="font-semibold text-stone-900">TEST MODE ONLY:</span>{' '}
        No live charges are processed. Access is unlocked only after server webhook verification.
      </div>

      {/* Step 1: Initial CTA */}
      {!showOrderSummary && !orderResult && (
        <button
          type="button"
          onClick={() => {
            resetAttempt();
            setShowOrderSummary(true);
          }}
          disabled={!initialized}
          className="w-full inline-flex items-center justify-center rounded-lg bg-stone-900 px-5 py-3 text-sm font-medium text-stone-50 hover:bg-stone-800 transition-colors cursor-pointer disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-stone-900"
        >
          Continue to Purchase
        </button>
      )}

      {/* Step 2: Currency Selection & Pre-Payment Order Summary */}
      {showOrderSummary && !orderResult && (
        <div className="rounded-lg border border-stone-200 bg-stone-50/70 p-4 space-y-4">
          {availableCurrencies.length > 1 && (
            <fieldset className="space-y-2">
              <legend className="text-xs font-medium text-stone-700">
                Select checkout currency
              </legend>
              <div className="grid grid-cols-2 gap-2">
                {availableCurrencies.map((curr) => {
                  const selected = selectedCurrency === curr;
                  return (
                    <button
                      key={curr}
                      type="button"
                      onClick={() => handleCurrencyChange(curr)}
                      className={`rounded-md border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                        selected
                          ? 'border-stone-900 bg-white text-stone-950'
                          : 'border-stone-200 bg-white/60 text-stone-600 hover:border-stone-400'
                      }`}
                    >
                      {curr === 'INR' ? 'INR · Razorpay' : 'USD · Stripe'}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          )}

          <dl className="divide-y divide-stone-200/80 text-xs">
            <div className="py-2 flex items-center justify-between gap-2">
              <dt className="text-stone-500">Order total</dt>
              <dd className="font-semibold text-stone-950 tabular-nums">
                {formatPlatformPrice(activePriceMinor, selectedCurrency)} {selectedCurrency}
              </dd>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <dt className="text-stone-500">Gateway</dt>
              <dd className="font-medium text-stone-800">{activeGatewayLabel}</dd>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <dt className="text-stone-500">Access</dt>
              <dd className="font-medium text-stone-800 tabular-nums">
                {product.accessDurationDays && product.accessDurationDays > 0
                  ? `${product.accessDurationDays} days`
                  : 'Lifetime'}
              </dd>
            </div>
          </dl>

          <button
            type="button"
            onClick={() => void handleCreateOrder()}
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-stone-900 px-4 py-2.5 text-sm font-medium text-stone-50 hover:bg-stone-800 transition-colors cursor-pointer disabled:opacity-60"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            <span>{submitting ? 'Creating test order…' : 'Create Test Order'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowOrderSummary(false);
              resetAttempt();
            }}
            className="w-full text-xs text-stone-500 hover:text-stone-900 cursor-pointer"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Step 3: Order Created — Execute Gateway Checkout */}
      {orderResult && (
        <div className="rounded-lg border border-stone-300 bg-stone-50 p-4 space-y-4">
          <div className="space-y-1">
            <p className="text-[11px] font-medium uppercase tracking-wider text-stone-500">
              {orderResult.idempotentReplay ? 'Existing Order Found' : 'Test Order Created'}
            </p>
            <p className="font-mono text-xs font-medium text-stone-950">
              {orderResult.order.orderNumber}
            </p>
            <p className="text-xs text-stone-600 tabular-nums">
              {formatPlatformPrice(orderResult.order.totalAmountMinor, orderResult.order.currency)}{' '}
              {orderResult.order.currency} · {activeGatewayLabel}
            </p>
          </div>

          {orderResult.checkout ? (
            <button
              type="button"
              onClick={() => void handleLaunchGateway()}
              disabled={launchingGateway}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-stone-900 px-4 py-2.5 text-sm font-medium text-stone-50 hover:bg-stone-800 transition-colors cursor-pointer disabled:opacity-60"
            >
              {launchingGateway ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : orderResult.checkout.gateway === 'stripe' ? (
                <ExternalLink className="w-4 h-4" aria-hidden="true" />
              ) : (
                <CreditCard className="w-4 h-4" aria-hidden="true" />
              )}
              <span>
                {launchingGateway
                  ? 'Opening checkout…'
                  : orderResult.checkout.gateway === 'razorpay'
                    ? 'Pay with Razorpay (Test Mode)'
                    : 'Continue to Stripe (Test Mode)'}
              </span>
            </button>
          ) : (
            <p className="text-xs text-stone-600 leading-relaxed">
              An order already exists for this attempt. Open the order status page to view its verified server status.
            </p>
          )}

          <div className="flex items-center justify-between gap-2 text-xs pt-1 border-t border-stone-200/80">
            <Link
              href={`/paid-services/orders/${encodeURIComponent(orderResult.order.id)}`}
              className="font-medium text-stone-900 underline underline-offset-4 decoration-stone-400 hover:decoration-stone-900"
            >
              Check Order Status
            </Link>
            <button
              type="button"
              onClick={() => {
                setOrderResult(null);
                orderKeyRef.current = null;
                resetAttempt();
              }}
              className="text-stone-500 hover:text-stone-900 cursor-pointer"
            >
              Start over
            </button>
          </div>
        </div>
      )}

      {statusNotice && (
        <div
          role="status"
          className="rounded-lg border border-stone-200 bg-stone-50 p-3 text-xs text-stone-700 leading-relaxed flex items-start gap-2"
        >
          <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-stone-600" aria-hidden="true" />
          <span>{statusNotice}</span>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="rounded-lg border border-stone-300 bg-stone-50 p-3 text-xs text-stone-800 leading-relaxed space-y-1.5"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-stone-700" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
          {(errorCode === 'EMAIL_NOT_VERIFIED' || errorCode === 'ACCOUNT_PENDING_VERIFICATION') &&
            profile && (
              <p className="pl-6">
                <Link
                  href={`/paid-services/verify?email=${encodeURIComponent(profile.email)}`}
                  className="font-medium text-stone-950 underline underline-offset-4"
                >
                  Verify your email
                </Link>
              </p>
            )}
        </div>
      )}
    </div>
  );
}
