/**
 * Browser-safe TEST-MODE payment checkout launchers for Paid Services (Phase 2E).
 *
 * SECURITY INVARIANTS:
 * - Strictly enforces Razorpay test key prefix (`rzp_test_`) and Stripe HTTPS domain allowlist.
 * - Never embeds or requests gateway secret keys.
 * - Frontend completion callbacks NEVER act as proof of payment; callers must fetch
 *   the verified server-side order status via GET /api/platform/orders/:orderId.
 * - Loads Razorpay Checkout script dynamically only on explicit learner action.
 */

import {
  isSafeStripeCheckoutUrl,
  isValidRazorpayTestKeyId,
} from './platformClient';

const RAZORPAY_CHECKOUT_SCRIPT_URL = 'https://checkout.razorpay.com/v1/checkout.js';

interface RazorpayFailureEvent {
  error?: {
    code?: string;
    description?: string;
    reason?: string;
  };
}

interface RazorpayInstance {
  open: () => void;
  on: (event: 'payment.failed', handler: (response: RazorpayFailureEvent) => void) => void;
}

interface RazorpayConstructor {
  new (options: Record<string, unknown>): RazorpayInstance;
}

declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
  }
}

let razorpayScriptPromise: Promise<void> | null = null;

function loadRazorpayCheckoutScript(): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Razorpay Checkout is only available in the browser.'));
  }
  if (window.Razorpay) {
    return Promise.resolve();
  }
  if (razorpayScriptPromise) {
    return razorpayScriptPromise;
  }

  razorpayScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${RAZORPAY_CHECKOUT_SCRIPT_URL}"]`
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          razorpayScriptPromise = null;
          reject(new Error('Unable to load Razorpay Test Checkout script.'));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = RAZORPAY_CHECKOUT_SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      razorpayScriptPromise = null;
      reject(new Error('Unable to load Razorpay Test Checkout script.'));
    };
    document.head.appendChild(script);
  });

  return razorpayScriptPromise;
}

export interface LaunchRazorpayTestOptions {
  keyId: string;
  razorpayOrderId: string;
  amountMinor: number;
  currency: 'INR';
  productTitle: string;
  orderNumber: string;
  prefillName?: string;
  prefillEmail?: string;
  onPaymentSubmitted: () => void;
  onDismissed: () => void;
  onFailed: (safeMessage: string) => void;
}

export async function launchRazorpayTestCheckout(
  options: LaunchRazorpayTestOptions
): Promise<void> {
  if (options.currency !== 'INR') {
    throw new Error('Razorpay Test Checkout supports INR orders only.');
  }
  if (!isValidRazorpayTestKeyId(options.keyId)) {
    throw new Error('Invalid payment gateway key: only Razorpay test keys (rzp_test_*) are permitted.');
  }

  await loadRazorpayCheckoutScript();
  const RazorpayCtor = window.Razorpay;
  if (!RazorpayCtor) {
    throw new Error('Razorpay Test Checkout failed to initialize.');
  }

  let settled = false;
  const rzp = new RazorpayCtor({
    key: options.keyId,
    amount: options.amountMinor,
    currency: 'INR',
    name: 'Paid Services (Test Mode)',
    description: `${options.productTitle.slice(0, 120)} · ${options.orderNumber}`,
    order_id: options.razorpayOrderId,
    prefill: {
      ...(options.prefillName ? { name: options.prefillName } : {}),
      ...(options.prefillEmail ? { email: options.prefillEmail } : {}),
    },
    notes: {
      order_number: options.orderNumber,
      mode: 'test',
    },
    theme: {
      color: '#1c1917',
    },
    handler: () => {
      // NEVER treat this callback as proof of payment.
      // Caller navigates to order status page to verify backend webhook settlement.
      settled = true;
      options.onPaymentSubmitted();
    },
    modal: {
      ondismiss: () => {
        if (!settled) {
          options.onDismissed();
        }
      },
    },
  });

  rzp.on('payment.failed', (event) => {
    settled = true;
    const desc =
      typeof event?.error?.description === 'string' && event.error.description.trim()
        ? event.error.description.trim().slice(0, 200)
        : 'Test payment was not completed. Please check your order status or try again.';
    options.onFailed(desc);
  });

  rzp.open();
}

export function launchStripeTestRedirect(checkoutUrl: string): void {
  if (!isSafeStripeCheckoutUrl(checkoutUrl)) {
    throw new Error('Invalid Stripe checkout URL rejected for safety.');
  }
  window.location.assign(checkoutUrl);
}
