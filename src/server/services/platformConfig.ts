/**
 * Central configuration and strict TEST-MODE guards for the Global Paid Learning Platform.
 *
 * SECURITY INVARIANTS:
 * - Phase 1 enforces PLATFORM_PAYMENT_MODE === 'test' strictly.
 * - Any live gateway credential prefix (rzp_live_, sk_live_, pk_live_) is rejected fail-closed.
 * - Only INR (Razorpay test, min 100 paise) and USD (Stripe test, min 50 cents) are accepted.
 * - No secret value is ever logged or returned in error messages.
 */

import type {
  PlatformCurrency,
  PlatformPaidGateway,
  PlatformSupportedCurrencyConfig,
} from '../../types/platform.js';

export const PLATFORM_MAX_WEBHOOK_BYTES = 1024 * 1024; // 1 MB hard cap
export const PLATFORM_SIGNED_URL_TTL_SECONDS = 120; // 2 minutes max
export const PLATFORM_STORAGE_PREFIX = 'paid-platform/';
export const PLATFORM_STRIPE_TIMESTAMP_TOLERANCE_SECONDS = 300; // 5 minutes

export const PLATFORM_SESSION_COOKIE = 'platform_session';
export const PLATFORM_REFRESH_COOKIE = 'platform_refresh';
export const PLATFORM_COOKIE_PATH = '/api/platform';

export const SUPPORTED_CURRENCY_CONFIG: Readonly<
  Record<PlatformCurrency, PlatformSupportedCurrencyConfig>
> = Object.freeze({
  INR: Object.freeze({
    currency: 'INR',
    exponent: 2,
    minAmountMinor: 100, // ₹1.00
    gateway: 'razorpay',
  }),
  USD: Object.freeze({
    currency: 'USD',
    exponent: 2,
    minAmountMinor: 50, // $0.50
    gateway: 'stripe',
  }),
});

export function isSupportedCurrency(value: unknown): value is PlatformCurrency {
  return typeof value === 'string' && (value.toUpperCase() === 'INR' || value.toUpperCase() === 'USD');
}

export function normalizeSupportedCurrency(value: unknown): PlatformCurrency | null {
  if (typeof value !== 'string') return null;
  const upper = value.trim().toUpperCase();
  if (upper === 'INR' || upper === 'USD') return upper;
  return null;
}

export function getCurrencyConfig(currency: PlatformCurrency): PlatformSupportedCurrencyConfig {
  return SUPPORTED_CURRENCY_CONFIG[currency];
}

export function getGatewayForCurrency(currency: PlatformCurrency): PlatformPaidGateway {
  return SUPPORTED_CURRENCY_CONFIG[currency].gateway;
}

export class PlatformConfigError extends Error {
  public readonly code: string;
  public readonly status: number;

  constructor(code: string, message: string, status = 503) {
    super(message);
    this.name = 'PlatformConfigError';
    this.code = code;
    this.status = status;
  }
}

export function assertTestPaymentMode(): 'test' {
  const rawMode = (process.env.PLATFORM_PAYMENT_MODE || 'test').trim().toLowerCase();
  if (rawMode !== 'test') {
    throw new PlatformConfigError(
      'LIVE_MODE_DISABLED',
      'Phase 1 strictly allows PLATFORM_PAYMENT_MODE="test" only.',
      403
    );
  }
  return 'test';
}

function assertNoLiveKeyPrefix(varName: string, value: string, forbiddenPrefixes: string[]): void {
  const lower = value.toLowerCase();
  for (const prefix of forbiddenPrefixes) {
    if (lower.startsWith(prefix)) {
      throw new PlatformConfigError(
        'LIVE_CREDENTIAL_REJECTED',
        `${varName} uses a live credential prefix, which is strictly forbidden in Phase 1 test mode.`,
        403
      );
    }
  }
}

export interface RazorpayTestConfig {
  environment: 'test';
  keyId: string;
  keySecret: string;
}

export function getRazorpayTestConfig(): RazorpayTestConfig {
  assertTestPaymentMode();
  const keyId = (process.env.PLATFORM_RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.PLATFORM_RAZORPAY_KEY_SECRET || '').trim();

  if (!keyId || !keySecret) {
    throw new PlatformConfigError(
      'RAZORPAY_NOT_CONFIGURED',
      'Razorpay test credentials are not configured on the server.',
      503
    );
  }
  assertNoLiveKeyPrefix('PLATFORM_RAZORPAY_KEY_ID', keyId, ['rzp_live_']);
  if (!keyId.startsWith('rzp_test_')) {
    throw new PlatformConfigError(
      'INVALID_RAZORPAY_TEST_KEY',
      'PLATFORM_RAZORPAY_KEY_ID must use the rzp_test_ prefix in Phase 1.',
      403
    );
  }

  return { environment: 'test', keyId, keySecret };
}

export function getRazorpayWebhookSecret(): string {
  assertTestPaymentMode();
  const secret = (process.env.PLATFORM_RAZORPAY_WEBHOOK_SECRET || '').trim();
  if (!secret) {
    throw new PlatformConfigError(
      'RAZORPAY_WEBHOOK_NOT_CONFIGURED',
      'Razorpay webhook secret is not configured on the server.',
      503
    );
  }
  return secret;
}

export interface StripeTestConfig {
  environment: 'test';
  secretKey: string;
}

export function getStripeTestConfig(): StripeTestConfig {
  assertTestPaymentMode();
  const secretKey = (process.env.PLATFORM_STRIPE_SECRET_KEY || '').trim();

  if (!secretKey) {
    throw new PlatformConfigError(
      'STRIPE_NOT_CONFIGURED',
      'Stripe test credentials are not configured on the server.',
      503
    );
  }
  assertNoLiveKeyPrefix('PLATFORM_STRIPE_SECRET_KEY', secretKey, ['sk_live_', 'pk_live_', 'rk_live_']);
  if (!secretKey.startsWith('sk_test_')) {
    throw new PlatformConfigError(
      'INVALID_STRIPE_TEST_KEY',
      'PLATFORM_STRIPE_SECRET_KEY must use the sk_test_ prefix in Phase 1.',
      403
    );
  }

  return { environment: 'test', secretKey };
}

export function getStripeWebhookSecret(): string {
  assertTestPaymentMode();
  const secret = (process.env.PLATFORM_STRIPE_WEBHOOK_SECRET || '').trim();
  if (!secret) {
    throw new PlatformConfigError(
      'STRIPE_WEBHOOK_NOT_CONFIGURED',
      'Stripe webhook secret is not configured on the server.',
      503
    );
  }
  return secret;
}

export function getPlatformPublicBaseUrl(): string {
  const configured = (process.env.PLATFORM_PUBLIC_BASE_URL || process.env.VITE_SITE_URL || '').trim();
  if (!configured) {
    return 'https://www.hemantkrkushwaha.com';
  }
  try {
    const parsed = new URL(configured);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return 'https://www.hemantkrkushwaha.com';
    }
    return parsed.origin;
  } catch {
    return 'https://www.hemantkrkushwaha.com';
  }
}

export function getAllowedOrigins(): Set<string> {
  const origins = new Set<string>([
    'https://www.hemantkrkushwaha.com',
    'https://hemantkrkushwaha.com',
  ]);
  const publicBase = getPlatformPublicBaseUrl();
  origins.add(publicBase);

  const viteUrl = (process.env.VITE_SITE_URL || '').trim();
  if (viteUrl) {
    try {
      origins.add(new URL(viteUrl).origin);
    } catch {
      // Ignore malformed env value
    }
  }

  if (process.env.VERCEL_URL) {
    origins.add(`https://${process.env.VERCEL_URL.trim()}`);
  }

  if (process.env.NODE_ENV !== 'production' && process.env.VERCEL !== '1') {
    origins.add('http://localhost:3000');
    origins.add('http://127.0.0.1:3000');
  }

  return origins;
}

export function getPlatformStorageBucket(): string {
  return (process.env.SUPABASE_COURSE_MATERIALS_BUCKET || process.env.SUPABASE_STORAGE_BUCKET || 'content-files').trim();
}
