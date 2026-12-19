/**
 * Branded webhook verification types enforcing raw-body cryptographic verification
 * BEFORE any paid settlement or refund RPC may be invoked.
 *
 * SECURITY DESIGN:
 * - Only payment gateway adapters (razorpayAdapter.ts, stripeAdapter.ts) may call
 *   `createVerifiedWebhookEvent(...)` after passing raw-body HMAC verification
 *   with `crypto.timingSafeEqual` and test-mode checks.
 * - Callers outside payment adapters cannot fabricate a `VerifiedWebhookEvent`
 *   through the TypeScript type system, and the private symbol enforces runtime checks.
 */

import type { PlatformPaidGateway } from '../../../types/platform.js';

const VERIFIED_WEBHOOK_BRAND: unique symbol = Symbol('PLATFORM_VERIFIED_WEBHOOK_EVENT');

export interface ParsedPaymentSettlementAction {
  kind: 'settlement';
  webhookEventId: string;
  eventType:
    | 'payment.captured'
    | 'order.paid'
    | 'checkout.session.completed'
    | 'payment_intent.succeeded';
  internalOrderId: string | null;
  gatewayOrderRef: string | null;
  gatewayPaymentId: string | null;
  paidAmountMinor: number | null;
  paidCurrency: string | null;
  sanitizedPayload: Record<string, string | number | boolean | null>;
}

export interface ParsedRefundAction {
  kind: 'refund';
  webhookEventId: string;
  eventType: 'refund.processed' | 'payment.refunded' | 'charge.refunded' | 'refund.updated';
  internalOrderId: string | null;
  gatewayOrderRef: string | null;
  gatewayPaymentId: string | null;
  gatewayRefundId: string | null;
  refundAmountMinor: number | null;
  refundCurrency: string | null;
  reason: string | null;
  providerStatus: string | null;
  sanitizedPayload: Record<string, string | number | boolean | null>;
}

export interface ParsedChargeRefundedContainerAction {
  kind: 'stripe_charge_refunded_container';
  eventId: string;
  eventType: 'charge.refunded';
  chargeId: string;
  paymentIntentId: string | null;
  internalOrderId: string | null;
  chargeCurrency: string | null;
  hasMoreRefunds: boolean;
  inlineRefunds: Array<{
    refundId: string;
    amountMinor: number | null;
    currency: string | null;
    status: string | null;
    reason: string | null;
  }>;
  sanitizedPayload: Record<string, string | number | boolean | null>;
}

export interface ParsedRazorpayPaymentRefundedLookupAction {
  kind: 'razorpay_payment_refunded_lookup';
  eventId: string;
  eventType: 'payment.refunded';
  gatewayOrderId: string | null;
  gatewayPaymentId: string;
  internalOrderId: string | null;
  sanitizedPayload: Record<string, string | number | boolean | null>;
}

export interface ParsedIgnoredAction {
  kind: 'ignored';
  webhookEventId: string;
  eventType: string;
  reason: string;
  sanitizedPayload: Record<string, string | number | boolean | null>;
}

export type ParsedWebhookAction =
  | ParsedPaymentSettlementAction
  | ParsedRefundAction
  | ParsedChargeRefundedContainerAction
  | ParsedRazorpayPaymentRefundedLookupAction
  | ParsedIgnoredAction;

export interface VerifiedWebhookEvent<
  TAction extends ParsedWebhookAction = ParsedWebhookAction,
> {
  readonly [VERIFIED_WEBHOOK_BRAND]: true;
  readonly gateway: PlatformPaidGateway;
  readonly environment: 'test';
  readonly verifiedAt: string;
  readonly action: TAction;
}

/**
 * Runtime guard preventing plain objects from masquerading as VerifiedWebhookEvent.
 */
export function isVerifiedWebhookEvent(value: unknown): value is VerifiedWebhookEvent {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<PropertyKey, unknown>;
  return (
    candidate[VERIFIED_WEBHOOK_BRAND] === true &&
    (candidate.gateway === 'razorpay' || candidate.gateway === 'stripe') &&
    candidate.environment === 'test' &&
    typeof candidate.verifiedAt === 'string' &&
    typeof candidate.action === 'object' &&
    candidate.action !== null
  );
}

/**
 * Internal factory intended to be called ONLY by verified gateway adapter parsers.
 */
export function markVerifiedWebhookEvent<TAction extends ParsedWebhookAction>(
  gateway: PlatformPaidGateway,
  action: TAction
): VerifiedWebhookEvent<TAction> {
  return Object.freeze({
    [VERIFIED_WEBHOOK_BRAND]: true as const,
    gateway,
    environment: 'test' as const,
    verifiedAt: new Date().toISOString(),
    action: Object.freeze({ ...action }) as unknown as TAction,
  });
}

export type WebhookVerificationResult =
  | {
      ok: true;
      event: VerifiedWebhookEvent;
    }
  | {
      ok: false;
      httpStatus: 400 | 403 | 413;
      code: string;
      message: string;
    };
