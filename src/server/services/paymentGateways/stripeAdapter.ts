/**
 * Zero-dependency Stripe TEST-MODE Adapter (USD only).
 *
 * Uses Node's native `fetch` and `node:crypto` HMAC-SHA256 with `crypto.timingSafeEqual`.
 * Enforces:
 *   - `sk_test_` prefix (strictly rejects `sk_live_`, `pk_live_`, `rk_live_`)
 *   - `Stripe-Signature` timestamp tolerance (<= 300s) and multiple `v1=` signature support
 *   - `event.livemode === false` strictly
 *   - `refund.updated` requires `status === 'succeeded'`
 *   - `charge.refunded` enumerates individual `charge.refunds.data[]` items (and flags `has_more`)
 *   - Never defaults missing currency to USD
 */

import crypto from 'node:crypto';
import {
  getStripeTestConfig,
  getStripeWebhookSecret,
  PLATFORM_MAX_WEBHOOK_BYTES,
  PLATFORM_STRIPE_TIMESTAMP_TOLERANCE_SECONDS,
} from '../platformConfig.js';
import {
  markVerifiedWebhookEvent,
  type ParsedRefundAction,
  type VerifiedWebhookEvent,
  type WebhookVerificationResult,
} from './types.js';

export interface StripeCheckoutCreateInput {
  amountMinor: number;
  currency: 'USD';
  productTitle: string;
  internalOrderId: string;
  orderNumber: string;
  productId: string;
  customerEmail: string;
  successUrl: string;
  cancelUrl: string;
}

export interface StripeCheckoutCreateResult {
  id: string;
  url: string;
  paymentIntentId: string | null;
  amountTotal: number;
  currency: 'USD';
}

export interface StripeRefundItem {
  id: string;
  amountMinor: number | null;
  currency: string | null;
  status: string | null;
  reason: string | null;
  paymentIntentId: string | null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asCleanString(value: unknown, maxLen = 160): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

function asInteger(value: unknown): number | null {
  if (typeof value === 'number' && Number.isSafeInteger(value)) {
    return value;
  }
  return null;
}

export function sanitizeStripePayload(input: {
  eventId?: string | null;
  eventType?: string | null;
  createdAt?: number | null;
  livemode?: boolean | null;
  objectId?: string | null;
  gatewayOrderId?: string | null;
  gatewayPaymentId?: string | null;
  gatewayRefundId?: string | null;
  amountMinor?: number | null;
  amountRefundedMinor?: number | null;
  currency?: string | null;
  paymentStatus?: string | null;
  refundStatus?: string | null;
  internalOrderId?: string | null;
}): Record<string, string | number | boolean | null> {
  const out: Record<string, string | number | boolean | null> = {};
  if (input.eventId !== undefined) out.eventId = input.eventId ? input.eventId.slice(0, 160) : null;
  if (input.eventType !== undefined) out.eventType = input.eventType ? input.eventType.slice(0, 100) : null;
  if (input.createdAt !== undefined) out.createdAt = input.createdAt;
  if (input.livemode !== undefined) out.livemode = input.livemode;
  if (input.objectId !== undefined) out.objectId = input.objectId ? input.objectId.slice(0, 160) : null;
  if (input.gatewayOrderId !== undefined) out.gatewayOrderId = input.gatewayOrderId ? input.gatewayOrderId.slice(0, 160) : null;
  if (input.gatewayPaymentId !== undefined) out.gatewayPaymentId = input.gatewayPaymentId ? input.gatewayPaymentId.slice(0, 160) : null;
  if (input.gatewayRefundId !== undefined) out.gatewayRefundId = input.gatewayRefundId ? input.gatewayRefundId.slice(0, 160) : null;
  if (input.amountMinor !== undefined) out.amountMinor = input.amountMinor;
  if (input.amountRefundedMinor !== undefined) out.amountRefundedMinor = input.amountRefundedMinor;
  if (input.currency !== undefined) out.currency = input.currency ? input.currency.toUpperCase().slice(0, 8) : null;
  if (input.paymentStatus !== undefined) out.paymentStatus = input.paymentStatus ? input.paymentStatus.slice(0, 40) : null;
  if (input.refundStatus !== undefined) out.refundStatus = input.refundStatus ? input.refundStatus.slice(0, 40) : null;
  if (input.internalOrderId !== undefined) out.internalOrderId = input.internalOrderId ? input.internalOrderId.slice(0, 64) : null;
  return out;
}

export async function createStripeTestCheckoutSession(
  input: StripeCheckoutCreateInput,
  fetchImpl: typeof fetch = fetch
): Promise<StripeCheckoutCreateResult> {
  if (input.currency !== 'USD') {
    throw new Error('UNSUPPORTED_GATEWAY_CURRENCY: Stripe supports USD only.');
  }
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor < 50) {
    throw new Error('INVALID_AMOUNT_MINOR: Stripe USD order must be >= 50 cents.');
  }

  const config = getStripeTestConfig();
  const body = new URLSearchParams();
  body.set('mode', 'payment');
  body.set('client_reference_id', input.internalOrderId);
  body.set('customer_email', input.customerEmail);
  body.set('success_url', input.successUrl);
  body.set('cancel_url', input.cancelUrl);
  body.set('line_items[0][quantity]', '1');
  body.set('line_items[0][price_data][currency]', 'usd');
  body.set('line_items[0][price_data][unit_amount]', String(input.amountMinor));
  body.set('line_items[0][price_data][product_data][name]', input.productTitle.slice(0, 120));
  body.set('metadata[internal_order_id]', input.internalOrderId);
  body.set('metadata[order_number]', input.orderNumber);
  body.set('metadata[product_id]', input.productId);
  body.set('metadata[environment]', 'test');
  body.set('payment_intent_data[metadata][internal_order_id]', input.internalOrderId);
  body.set('payment_intent_data[metadata][order_number]', input.orderNumber);
  body.set('payment_intent_data[metadata][product_id]', input.productId);
  body.set('payment_intent_data[metadata][environment]', 'test');

  const response = await fetchImpl('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.secretKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  });

  const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!response.ok || !data || typeof data.id !== 'string' || typeof data.url !== 'string') {
    const errMsg = asRecord(data?.error)?.message;
    throw new Error(
      `STRIPE_CHECKOUT_CREATE_FAILED: ${typeof errMsg === 'string' ? errMsg : `HTTP ${response.status}`}`
    );
  }

  return {
    id: data.id,
    url: data.url,
    paymentIntentId: asCleanString(data.payment_intent, 160),
    amountTotal: asInteger(data.amount_total) ?? input.amountMinor,
    currency: 'USD',
  };
}

export async function fetchStripeChargeRefunds(
  chargeId: string,
  fetchImpl: typeof fetch = fetch,
  options?: { pageSize?: number; maxPages?: number }
): Promise<StripeRefundItem[]> {
  const cleanChargeId = asCleanString(chargeId, 160);
  if (!cleanChargeId) {
    throw new Error('INVALID_CHARGE_ID');
  }
  const pageSize = Math.min(Math.max(Math.trunc(options?.pageSize ?? 100), 1), 100);
  const maxPages = Math.min(Math.max(Math.trunc(options?.maxPages ?? 10), 1), 100);
  const config = getStripeTestConfig();
  const collected: StripeRefundItem[] = [];
  let startingAfter: string | null = null;
  let pages = 0;
  let hasMore = false;

  while (pages < maxPages) {
    pages += 1;
    const qs = new URLSearchParams({ charge: cleanChargeId, limit: String(pageSize) });
    if (startingAfter) qs.set('starting_after', startingAfter);

    const response = await fetchImpl(`https://api.stripe.com/v1/refunds?${qs.toString()}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${config.secretKey}`,
      },
    });
    const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    if (!response.ok || !data || !Array.isArray(data.data)) {
      throw new Error(`STRIPE_REFUNDS_FETCH_FAILED: HTTP ${response.status}`);
    }

    let lastId: string | null = null;
    for (const rawItem of data.data) {
      const item = asRecord(rawItem);
      const id = asCleanString(item?.id, 160);
      if (!id) continue;
      lastId = id;
      collected.push({
        id,
        amountMinor: asInteger(item?.amount),
        currency: asCleanString(item?.currency, 16)?.toUpperCase() ?? null,
        status: asCleanString(item?.status, 40)?.toLowerCase() ?? null,
        reason: asCleanString(item?.reason, 200),
        paymentIntentId: asCleanString(item?.payment_intent, 160),
      });
    }

    if (data.has_more === true) {
      if (!lastId) {
        throw new Error('STRIPE_REFUNDS_PAGINATION_INVALID_CURSOR: has_more=true without item cursor.');
      }
      hasMore = true;
      startingAfter = lastId;
    } else {
      hasMore = false;
      break;
    }
  }

  if (hasMore) {
    const err = new Error(
      `STRIPE_REFUNDS_PAGINATION_TRUNCATED: Reached maxPages=${maxPages} while has_more=true after fetching ${collected.length} refunds.`
    ) as Error & { code?: string; gateway?: string; fetchedCount?: number };
    err.code = 'REFUNDS_PAGINATION_TRUNCATED';
    err.gateway = 'stripe';
    err.fetchedCount = collected.length;
    throw err;
  }

  return collected;
}

export function verifyStripeSignature(params: {
  rawBody: Buffer;
  signatureHeader: string | undefined;
  secret: string;
  nowSeconds?: number;
  toleranceSeconds?: number;
}): { ok: true } | { ok: false; code: string; message: string } {
  const header = params.signatureHeader;
  if (!header || typeof header !== 'string') {
    return { ok: false, code: 'MISSING_STRIPE_SIGNATURE', message: 'Stripe-Signature header is missing.' };
  }

  const parts = header.split(',');
  let timestampRaw: string | null = null;
  const v1Signatures: string[] = [];

  for (const rawPart of parts) {
    const eqIndex = rawPart.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = rawPart.slice(0, eqIndex).trim();
    const val = rawPart.slice(eqIndex + 1).trim();
    if (key === 't' && !timestampRaw) {
      timestampRaw = val;
    } else if (key === 'v1' && /^[a-f0-9]{64}$/i.test(val)) {
      v1Signatures.push(val.toLowerCase());
    }
  }

  if (!timestampRaw || !/^\d{10,}$/.test(timestampRaw) || v1Signatures.length === 0) {
    return {
      ok: false,
      code: 'MALFORMED_STRIPE_SIGNATURE',
      message: 'Stripe-Signature header is malformed.',
    };
  }

  const timestampSec = Number(timestampRaw);
  const nowSec = params.nowSeconds ?? Math.floor(Date.now() / 1000);
  const tolerance = params.toleranceSeconds ?? PLATFORM_STRIPE_TIMESTAMP_TOLERANCE_SECONDS;
  if (!Number.isSafeInteger(timestampSec) || Math.abs(nowSec - timestampSec) > tolerance) {
    return {
      ok: false,
      code: 'STRIPE_TIMESTAMP_OUT_OF_RANGE',
      message: 'Stripe webhook timestamp is outside the allowed tolerance window.',
    };
  }

  const signedPayload = Buffer.concat([
    Buffer.from(`${timestampRaw}.`, 'utf8'),
    params.rawBody,
  ]);
  const expectedHex = crypto
    .createHmac('sha256', params.secret)
    .update(signedPayload)
    .digest('hex')
    .toLowerCase();
  const expectedBuf = Buffer.from(expectedHex, 'hex');

  for (const sig of v1Signatures) {
    const candidateBuf = Buffer.from(sig, 'hex');
    if (candidateBuf.length === expectedBuf.length && crypto.timingSafeEqual(expectedBuf, candidateBuf)) {
      return { ok: true };
    }
  }

  return {
    ok: false,
    code: 'INVALID_STRIPE_SIGNATURE',
    message: 'Stripe webhook signature verification failed.',
  };
}

export function deriveStripeRefundEventFromItem(params: {
  baseEventId: string;
  eventType: 'charge.refunded' | 'refund.updated';
  item: StripeRefundItem;
  internalOrderId: string | null;
  chargeId: string | null;
  paymentIntentId: string | null;
  fallbackCurrency: string | null;
  createdAt: number | null;
}): VerifiedWebhookEvent<ParsedRefundAction> {
  const compositeEventId = `${params.baseEventId}:${params.item.id}`.slice(0, 160);
  const resolvedCurrency = params.item.currency ?? params.fallbackCurrency;
  const resolvedPaymentId = params.item.paymentIntentId ?? params.paymentIntentId ?? params.chargeId;

  return markVerifiedWebhookEvent('stripe', {
    kind: 'refund',
    webhookEventId: compositeEventId,
    eventType: params.eventType,
    internalOrderId: params.internalOrderId,
    gatewayOrderRef: params.chargeId,
    gatewayPaymentId: resolvedPaymentId,
    gatewayRefundId: params.item.id,
    refundAmountMinor: params.item.amountMinor,
    refundCurrency: resolvedCurrency,
    reason: params.item.reason ?? params.eventType,
    providerStatus: params.item.status,
    sanitizedPayload: sanitizeStripePayload({
      eventId: compositeEventId,
      eventType: params.eventType,
      createdAt: params.createdAt,
      livemode: false,
      objectId: params.item.id,
      gatewayPaymentId: resolvedPaymentId,
      gatewayRefundId: params.item.id,
      amountRefundedMinor: params.item.amountMinor,
      currency: resolvedCurrency,
      refundStatus: params.item.status,
      internalOrderId: params.internalOrderId,
    }),
  });
}

export function verifyAndParseStripeWebhook(params: {
  rawBody: Buffer;
  signatureHeader: string | undefined;
  webhookSecretOverride?: string;
  nowSeconds?: number;
}): WebhookVerificationResult {
  if (!Buffer.isBuffer(params.rawBody) || params.rawBody.length === 0) {
    return {
      ok: false,
      httpStatus: 400,
      code: 'EMPTY_WEBHOOK_BODY',
      message: 'Webhook request body is empty.',
    };
  }
  if (params.rawBody.length > PLATFORM_MAX_WEBHOOK_BYTES) {
    return {
      ok: false,
      httpStatus: 413,
      code: 'WEBHOOK_PAYLOAD_TOO_LARGE',
      message: 'Webhook payload exceeds 1 MB maximum size.',
    };
  }

  let secret: string;
  try {
    secret = params.webhookSecretOverride?.trim() || getStripeWebhookSecret();
  } catch (err) {
    return {
      ok: false,
      httpStatus: 403,
      code: 'WEBHOOK_CONFIG_ERROR',
      message: err instanceof Error ? err.message : 'Stripe webhook is not configured.',
    };
  }

  const sigCheck = verifyStripeSignature({
    rawBody: params.rawBody,
    signatureHeader: params.signatureHeader,
    secret,
    nowSeconds: params.nowSeconds,
  });
  if (sigCheck.ok !== true) {
    const failure = sigCheck as { ok: false; code: string; message: string };
    return {
      ok: false,
      httpStatus: 400,
      code: failure.code,
      message: failure.message,
    };
  }

  let root: Record<string, unknown> | null = null;
  try {
    root = asRecord(JSON.parse(params.rawBody.toString('utf8')));
  } catch {
    return {
      ok: false,
      httpStatus: 400,
      code: 'INVALID_WEBHOOK_JSON',
      message: 'Webhook body is not valid JSON.',
    };
  }

  if (!root) {
    return {
      ok: false,
      httpStatus: 400,
      code: 'INVALID_WEBHOOK_JSON',
      message: 'Webhook payload must be a JSON object.',
    };
  }

  if (root.livemode !== false) {
    return {
      ok: false,
      httpStatus: 403,
      code: 'LIVE_MODE_WEBHOOK_REJECTED',
      message: 'Phase 1 accepts Stripe test-mode webhooks (livemode=false) only.',
    };
  }

  const eventId = asCleanString(root.id, 160);
  const eventType = asCleanString(root.type, 100);
  const createdAt = asInteger(root.created);
  const obj = asRecord(asRecord(root.data)?.object);
  if (!eventId || !eventType || !obj) {
    return {
      ok: false,
      httpStatus: 400,
      code: 'MALFORMED_STRIPE_EVENT',
      message: 'Stripe event is missing id, type, or data.object.',
    };
  }

  const metadata = asRecord(obj.metadata);
  const internalOrderId =
    asCleanString(metadata?.internal_order_id, 64) ??
    asCleanString(obj.client_reference_id, 64) ??
    null;

  if (eventType === 'checkout.session.completed') {
    const sessionId = asCleanString(obj.id, 160);
    const paymentIntentId = asCleanString(obj.payment_intent, 160);
    const paymentStatus = asCleanString(obj.payment_status, 40)?.toLowerCase() ?? null;
    const amountTotal = asInteger(obj.amount_total);
    const currency = asCleanString(obj.currency, 16)?.toUpperCase() ?? null;

    if (paymentStatus !== 'paid') {
      return {
        ok: true,
        event: markVerifiedWebhookEvent('stripe', {
          kind: 'ignored',
          webhookEventId: eventId,
          eventType,
          reason: `STRIPE_SESSION_NOT_PAID:${paymentStatus ?? 'missing'}`,
          sanitizedPayload: sanitizeStripePayload({
            eventId,
            eventType,
            createdAt,
            livemode: false,
            objectId: sessionId,
            gatewayOrderId: sessionId,
            gatewayPaymentId: paymentIntentId,
            amountMinor: amountTotal,
            currency,
            paymentStatus,
            internalOrderId,
          }),
        }),
      };
    }

    return {
      ok: true,
      event: markVerifiedWebhookEvent('stripe', {
        kind: 'settlement',
        webhookEventId: eventId,
        eventType: 'checkout.session.completed',
        internalOrderId,
        gatewayOrderRef: sessionId,
        gatewayPaymentId: paymentIntentId,
        paidAmountMinor: amountTotal,
        paidCurrency: currency,
        sanitizedPayload: sanitizeStripePayload({
          eventId,
          eventType,
          createdAt,
          livemode: false,
          objectId: sessionId,
          gatewayOrderId: sessionId,
          gatewayPaymentId: paymentIntentId,
          amountMinor: amountTotal,
          currency,
          paymentStatus,
          internalOrderId,
        }),
      }),
    };
  }

  if (eventType === 'payment_intent.succeeded') {
    const paymentIntentId = asCleanString(obj.id, 160);
    const amountReceived = asInteger(obj.amount_received) ?? asInteger(obj.amount);
    const currency = asCleanString(obj.currency, 16)?.toUpperCase() ?? null;
    const status = asCleanString(obj.status, 40)?.toLowerCase() ?? null;

    return {
      ok: true,
      event: markVerifiedWebhookEvent('stripe', {
        kind: 'settlement',
        webhookEventId: eventId,
        eventType: 'payment_intent.succeeded',
        internalOrderId,
        gatewayOrderRef: paymentIntentId,
        gatewayPaymentId: paymentIntentId,
        paidAmountMinor: amountReceived,
        paidCurrency: currency,
        sanitizedPayload: sanitizeStripePayload({
          eventId,
          eventType,
          createdAt,
          livemode: false,
          objectId: paymentIntentId,
          gatewayOrderId: paymentIntentId,
          gatewayPaymentId: paymentIntentId,
          amountMinor: amountReceived,
          currency,
          paymentStatus: status,
          internalOrderId,
        }),
      }),
    };
  }

  if (eventType === 'refund.updated') {
    const refundId = asCleanString(obj.id, 160);
    const refundStatus = asCleanString(obj.status, 40)?.toLowerCase() ?? null;
    const refundAmountMinor = asInteger(obj.amount);
    const refundCurrency = asCleanString(obj.currency, 16)?.toUpperCase() ?? null;
    const paymentIntentId = asCleanString(obj.payment_intent, 160);
    const chargeId = asCleanString(obj.charge, 160);

    if (refundStatus !== 'succeeded') {
      return {
        ok: true,
        event: markVerifiedWebhookEvent('stripe', {
          kind: 'ignored',
          webhookEventId: eventId,
          eventType,
          reason: `STRIPE_REFUND_STATUS_NOT_SUCCEEDED:${refundStatus ?? 'missing'}`,
          sanitizedPayload: sanitizeStripePayload({
            eventId,
            eventType,
            createdAt,
            livemode: false,
            objectId: refundId,
            gatewayPaymentId: paymentIntentId ?? chargeId,
            gatewayRefundId: refundId,
            amountRefundedMinor: refundAmountMinor,
            currency: refundCurrency,
            refundStatus,
            internalOrderId,
          }),
        }),
      };
    }

    return {
      ok: true,
      event: markVerifiedWebhookEvent('stripe', {
        kind: 'refund',
        webhookEventId: eventId,
        eventType: 'refund.updated',
        internalOrderId,
        gatewayOrderRef: chargeId,
        gatewayPaymentId: paymentIntentId ?? chargeId,
        gatewayRefundId: refundId,
        refundAmountMinor,
        refundCurrency,
        reason: asCleanString(obj.reason, 200) ?? 'refund.updated',
        providerStatus: refundStatus,
        sanitizedPayload: sanitizeStripePayload({
          eventId,
          eventType,
          createdAt,
          livemode: false,
          objectId: refundId,
          gatewayPaymentId: paymentIntentId ?? chargeId,
          gatewayRefundId: refundId,
          amountRefundedMinor: refundAmountMinor,
          currency: refundCurrency,
          refundStatus,
          internalOrderId,
        }),
      }),
    };
  }

  if (eventType === 'charge.refunded') {
    const chargeId = asCleanString(obj.id, 160);
    const paymentIntentId = asCleanString(obj.payment_intent, 160);
    const chargeCurrency = asCleanString(obj.currency, 16)?.toUpperCase() ?? null;
    const refundsContainer = asRecord(obj.refunds);
    const hasMoreRefunds = refundsContainer?.has_more === true;
    const rawList = Array.isArray(refundsContainer?.data) ? refundsContainer.data : [];

    const inlineRefunds = rawList
      .map((item) => asRecord(item))
      .filter((item): item is Record<string, unknown> => item !== null)
      .map((item) => ({
        refundId: asCleanString(item.id, 160) ?? '',
        amountMinor: asInteger(item.amount),
        currency: asCleanString(item.currency, 16)?.toUpperCase() ?? null,
        status: asCleanString(item.status, 40)?.toLowerCase() ?? null,
        reason: asCleanString(item.reason, 200),
      }))
      .filter((item) => item.refundId.length > 0);

    if (!chargeId) {
      return {
        ok: false,
        httpStatus: 400,
        code: 'MISSING_CHARGE_ID',
        message: 'charge.refunded event is missing charge id.',
      };
    }

    return {
      ok: true,
      event: markVerifiedWebhookEvent('stripe', {
        kind: 'stripe_charge_refunded_container',
        eventId,
        eventType: 'charge.refunded',
        chargeId,
        paymentIntentId,
        internalOrderId,
        chargeCurrency,
        hasMoreRefunds,
        inlineRefunds,
        sanitizedPayload: sanitizeStripePayload({
          eventId,
          eventType,
          createdAt,
          livemode: false,
          objectId: chargeId,
          gatewayPaymentId: paymentIntentId ?? chargeId,
          amountMinor: asInteger(obj.amount),
          amountRefundedMinor: asInteger(obj.amount_refunded),
          currency: chargeCurrency,
          paymentStatus: obj.paid === true ? 'paid' : null,
          internalOrderId,
        }),
      }),
    };
  }

  return {
    ok: true,
    event: markVerifiedWebhookEvent('stripe', {
      kind: 'ignored',
      webhookEventId: eventId,
      eventType,
      reason: 'UNHANDLED_EVENT_TYPE',
      sanitizedPayload: sanitizeStripePayload({
        eventId,
        eventType,
        createdAt,
        livemode: false,
        objectId: asCleanString(obj.id, 160),
        internalOrderId,
      }),
    }),
  };
}
