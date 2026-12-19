/**
 * Zero-dependency Razorpay TEST-MODE Adapter (INR only).
 *
 * Uses Node's native `fetch` and `node:crypto` HMAC-SHA256 with `crypto.timingSafeEqual`.
 * Enforces raw-body signature verification, strict test-mode key prefixes (`rzp_test_`),
 * flat scalar allowlist payload sanitization, and never defaults missing currency to INR.
 */

import crypto from 'node:crypto';
import {
  getRazorpayTestConfig,
  getRazorpayWebhookSecret,
  PLATFORM_MAX_WEBHOOK_BYTES,
} from '../platformConfig.js';
import {
  markVerifiedWebhookEvent,
  type ParsedPaymentSettlementAction,
  type ParsedRefundAction,
  type VerifiedWebhookEvent,
  type WebhookVerificationResult,
} from './types.js';

export interface RazorpayOrderCreateInput {
  amountMinor: number;
  currency: 'INR';
  receipt: string;
  internalOrderId: string;
  productId: string;
}

export interface RazorpayOrderCreateResult {
  id: string;
  amount: number;
  currency: 'INR';
  receipt: string;
  status: string;
}

export interface RazorpayRefundSummary {
  id: string;
  paymentId: string;
  amountMinor: number | null;
  currency: string | null;
  status: string | null;
  reason: string | null;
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

function buildAuthHeader(keyId: string, keySecret: string): string {
  const encoded = Buffer.from(`${keyId}:${keySecret}`, 'utf8').toString('base64');
  return `Basic ${encoded}`;
}

export function sanitizeRazorpayPayload(input: {
  event?: string | null;
  accountId?: string | null;
  createdAt?: number | null;
  gatewayOrderId?: string | null;
  gatewayPaymentId?: string | null;
  gatewayRefundId?: string | null;
  amountMinor?: number | null;
  currency?: string | null;
  status?: string | null;
  methodType?: string | null;
}): Record<string, string | number | boolean | null> {
  const out: Record<string, string | number | boolean | null> = {};
  if (input.event !== undefined) out.event = input.event ? input.event.slice(0, 100) : null;
  if (input.accountId !== undefined) out.accountId = input.accountId ? input.accountId.slice(0, 100) : null;
  if (input.createdAt !== undefined) out.createdAt = input.createdAt;
  if (input.gatewayOrderId !== undefined) out.gatewayOrderId = input.gatewayOrderId ? input.gatewayOrderId.slice(0, 160) : null;
  if (input.gatewayPaymentId !== undefined) out.gatewayPaymentId = input.gatewayPaymentId ? input.gatewayPaymentId.slice(0, 160) : null;
  if (input.gatewayRefundId !== undefined) out.gatewayRefundId = input.gatewayRefundId ? input.gatewayRefundId.slice(0, 160) : null;
  if (input.amountMinor !== undefined) out.amountMinor = input.amountMinor;
  if (input.currency !== undefined) out.currency = input.currency ? input.currency.toUpperCase().slice(0, 8) : null;
  if (input.status !== undefined) out.status = input.status ? input.status.slice(0, 64) : null;
  if (input.methodType !== undefined) out.methodType = input.methodType ? input.methodType.slice(0, 40) : null;
  return out;
}

export async function createRazorpayTestOrder(
  input: RazorpayOrderCreateInput,
  fetchImpl: typeof fetch = fetch
): Promise<{ keyId: string; order: RazorpayOrderCreateResult }> {
  if (input.currency !== 'INR') {
    throw new Error('UNSUPPORTED_GATEWAY_CURRENCY: Razorpay supports INR only.');
  }
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor < 100) {
    throw new Error('INVALID_AMOUNT_MINOR: Razorpay INR order must be >= 100 paise.');
  }

  const config = getRazorpayTestConfig();
  const response = await fetchImpl('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: buildAuthHeader(config.keyId, config.keySecret),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: input.amountMinor,
      currency: 'INR',
      receipt: input.receipt.slice(0, 40),
      notes: {
        internal_order_id: input.internalOrderId,
        product_id: input.productId,
        environment: 'test',
      },
    }),
  });

  const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!response.ok || !data || typeof data.id !== 'string') {
    const errMsg = asRecord(data?.error)?.description;
    throw new Error(
      `RAZORPAY_ORDER_CREATE_FAILED: ${typeof errMsg === 'string' ? errMsg : `HTTP ${response.status}`}`
    );
  }

  return {
    keyId: config.keyId,
    order: {
      id: data.id,
      amount: asInteger(data.amount) ?? input.amountMinor,
      currency: 'INR',
      receipt: asCleanString(data.receipt, 64) ?? input.receipt,
      status: asCleanString(data.status, 32) ?? 'created',
    },
  };
}

export class RefundPaginationTruncatedError extends Error {
  public readonly code = 'REFUNDS_PAGINATION_TRUNCATED';
  public readonly gateway: 'razorpay' | 'stripe';
  public readonly fetchedCount: number;

  constructor(gateway: 'razorpay' | 'stripe', fetchedCount: number, message: string) {
    super(message);
    this.name = 'RefundPaginationTruncatedError';
    this.gateway = gateway;
    this.fetchedCount = fetchedCount;
  }
}

export async function fetchRazorpayPaymentRefunds(
  paymentId: string,
  fetchImpl: typeof fetch = fetch,
  options?: { pageSize?: number; maxPages?: number }
): Promise<RazorpayRefundSummary[]> {
  const cleanId = asCleanString(paymentId, 120);
  if (!cleanId) {
    throw new Error('INVALID_PAYMENT_ID');
  }
  const pageSize = Math.min(Math.max(Math.trunc(options?.pageSize ?? 100), 1), 100);
  const maxPages = Math.min(Math.max(Math.trunc(options?.maxPages ?? 50), 1), 100);
  const config = getRazorpayTestConfig();
  const results: RazorpayRefundSummary[] = [];
  const seenIds = new Set<string>();
  let skip = 0;
  let pages = 0;
  let mayHaveMore = false;

  while (pages < maxPages) {
    pages += 1;
    const qs = new URLSearchParams({
      count: String(pageSize),
      skip: String(skip),
    });
    const response = await fetchImpl(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(cleanId)}/refunds?${qs.toString()}`,
      {
        method: 'GET',
        headers: {
          Authorization: buildAuthHeader(config.keyId, config.keySecret),
        },
      }
    );
    const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    if (!response.ok || !data || !Array.isArray(data.items)) {
      throw new Error(`RAZORPAY_REFUNDS_FETCH_FAILED: HTTP ${response.status}`);
    }

    const batch = data.items;
    for (const rawItem of batch) {
      const item = asRecord(rawItem);
      const id = asCleanString(item?.id, 160);
      if (!id || seenIds.has(id)) continue;
      seenIds.add(id);
      const notes = asRecord(item?.notes);
      results.push({
        id,
        paymentId: asCleanString(item?.payment_id, 160) ?? cleanId,
        amountMinor: asInteger(item?.amount),
        currency: asCleanString(item?.currency, 16)?.toUpperCase() ?? null,
        status: asCleanString(item?.status, 40)?.toLowerCase() ?? null,
        reason: asCleanString(notes?.reason, 200) ?? null,
      });
    }

    if (batch.length < pageSize) {
      mayHaveMore = false;
      break;
    }
    skip += batch.length;
    mayHaveMore = true;
  }

  if (mayHaveMore) {
    throw new RefundPaginationTruncatedError(
      'razorpay',
      results.length,
      `RAZORPAY_REFUNDS_PAGINATION_TRUNCATED: Reached maxPages=${maxPages} after fetching ${results.length} refunds.`
    );
  }

  return results;
}

export function verifyRazorpaySignature(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  secret: string
): boolean {
  if (!signatureHeader || typeof signatureHeader !== 'string') return false;
  const candidateHex = signatureHeader.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(candidateHex)) return false;

  const expectedHex = crypto
    .createHmac('sha256', secret)
    .update(rawBody)
    .digest('hex')
    .toLowerCase();

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const candidateBuf = Buffer.from(candidateHex, 'hex');
  if (expectedBuf.length !== candidateBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, candidateBuf);
}

export function deriveRazorpayRefundEventFromSummary(
  baseEventId: string,
  eventType: 'payment.refunded' | 'refund.processed',
  summary: RazorpayRefundSummary,
  internalOrderId: string | null,
  gatewayOrderId: string | null
): VerifiedWebhookEvent<ParsedRefundAction> {
  const compositeEventId = `${baseEventId}:${summary.id}`.slice(0, 160);
  return markVerifiedWebhookEvent('razorpay', {
    kind: 'refund',
    webhookEventId: compositeEventId,
    eventType,
    internalOrderId,
    gatewayOrderRef: gatewayOrderId,
    gatewayPaymentId: summary.paymentId,
    gatewayRefundId: summary.id,
    refundAmountMinor: summary.amountMinor,
    refundCurrency: summary.currency,
    reason: summary.reason ?? 'razorpay_refund',
    providerStatus: summary.status,
    sanitizedPayload: sanitizeRazorpayPayload({
      event: eventType,
      gatewayOrderId,
      gatewayPaymentId: summary.paymentId,
      gatewayRefundId: summary.id,
      amountMinor: summary.amountMinor,
      currency: summary.currency,
      status: summary.status,
    }),
  });
}

export function verifyAndParseRazorpayWebhook(params: {
  rawBody: Buffer;
  signatureHeader: string | undefined;
  eventIdHeader?: string | undefined;
  webhookSecretOverride?: string;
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
    secret = params.webhookSecretOverride?.trim() || getRazorpayWebhookSecret();
  } catch (err) {
    return {
      ok: false,
      httpStatus: 403,
      code: 'WEBHOOK_CONFIG_ERROR',
      message: err instanceof Error ? err.message : 'Razorpay webhook is not configured.',
    };
  }

  if (!verifyRazorpaySignature(params.rawBody, params.signatureHeader, secret)) {
    return {
      ok: false,
      httpStatus: 400,
      code: 'INVALID_RAZORPAY_SIGNATURE',
      message: 'Invalid Razorpay webhook signature.',
    };
  }

  let parsedRoot: Record<string, unknown> | null = null;
  try {
    parsedRoot = asRecord(JSON.parse(params.rawBody.toString('utf8')));
  } catch {
    return {
      ok: false,
      httpStatus: 400,
      code: 'INVALID_WEBHOOK_JSON',
      message: 'Webhook body is not valid JSON.',
    };
  }

  if (!parsedRoot) {
    return {
      ok: false,
      httpStatus: 400,
      code: 'INVALID_WEBHOOK_JSON',
      message: 'Webhook payload must be a JSON object.',
    };
  }

  const eventType = asCleanString(parsedRoot.event, 100);
  if (!eventType) {
    return {
      ok: false,
      httpStatus: 400,
      code: 'MISSING_EVENT_TYPE',
      message: 'Razorpay event name is missing.',
    };
  }

  const accountId = asCleanString(parsedRoot.account_id, 100);
  const createdAt = asInteger(parsedRoot.created_at);
  const payload = asRecord(parsedRoot.payload);
  const paymentEntity = asRecord(asRecord(payload?.payment)?.entity);
  const orderEntity = asRecord(asRecord(payload?.order)?.entity);
  const refundEntity = asRecord(asRecord(payload?.refund)?.entity);

  // Derive deduplication key strictly from HMAC-verified raw body fields and digest.
  // Unsigned HTTP headers (such as X-Razorpay-Event-Id) are never trusted as primary keys.
  const rawBodyHash = crypto
    .createHash('sha256')
    .update(params.rawBody)
    .digest('hex')
    .slice(0, 32);
  const safeEventPart = eventType.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 64) || 'event';
  const signedEntityId =
    asCleanString(refundEntity?.id, 48) ??
    asCleanString(paymentEntity?.id, 48) ??
    asCleanString(orderEntity?.id, 48) ??
    'none';
  const safeEntityPart = signedEntityId.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 48) || 'none';
  const webhookEventId = `rzp_${safeEventPart}_${safeEntityPart}_${rawBodyHash}`;

  const paymentNotes = asRecord(paymentEntity?.notes);
  const orderNotes = asRecord(orderEntity?.notes);
  const refundNotes = asRecord(refundEntity?.notes);

  const internalOrderId =
    asCleanString(paymentNotes?.internal_order_id, 64) ??
    asCleanString(orderNotes?.internal_order_id, 64) ??
    asCleanString(refundNotes?.internal_order_id, 64) ??
    null;

  const gatewayOrderId =
    asCleanString(paymentEntity?.order_id, 160) ??
    asCleanString(orderEntity?.id, 160) ??
    null;
  const gatewayPaymentId =
    asCleanString(paymentEntity?.id, 160) ??
    asCleanString(refundEntity?.payment_id, 160) ??
    null;

  if (eventType === 'payment.captured' || eventType === 'order.paid') {
    const amountMinor =
      eventType === 'order.paid'
        ? asInteger(orderEntity?.amount_paid) ?? asInteger(paymentEntity?.amount)
        : asInteger(paymentEntity?.amount);
    const currency =
      (
        asCleanString(paymentEntity?.currency, 16) ??
        asCleanString(orderEntity?.currency, 16)
      )?.toUpperCase() ?? null;

    const action: ParsedPaymentSettlementAction = {
      kind: 'settlement',
      webhookEventId,
      eventType,
      internalOrderId,
      gatewayOrderRef: gatewayOrderId,
      gatewayPaymentId,
      paidAmountMinor: amountMinor,
      paidCurrency: currency,
      sanitizedPayload: sanitizeRazorpayPayload({
        event: eventType,
        accountId,
        createdAt,
        gatewayOrderId,
        gatewayPaymentId,
        amountMinor,
        currency,
        status: asCleanString(paymentEntity?.status, 40) ?? asCleanString(orderEntity?.status, 40),
        methodType: asCleanString(paymentEntity?.method, 40),
      }),
    };
    return { ok: true, event: markVerifiedWebhookEvent('razorpay', action) };
  }

  if (eventType === 'refund.processed') {
    const refundId = asCleanString(refundEntity?.id, 160);
    const refundStatus = asCleanString(refundEntity?.status, 40)?.toLowerCase() ?? null;
    const refundAmountMinor = asInteger(refundEntity?.amount);
    const refundCurrency = asCleanString(refundEntity?.currency, 16)?.toUpperCase() ?? null;

    if (refundStatus !== 'processed') {
      return {
        ok: true,
        event: markVerifiedWebhookEvent('razorpay', {
          kind: 'ignored',
          webhookEventId,
          eventType,
          reason: `RAZORPAY_REFUND_STATUS_NOT_PROCESSED:${refundStatus ?? 'missing'}`,
          sanitizedPayload: sanitizeRazorpayPayload({
            event: eventType,
            accountId,
            createdAt,
            gatewayOrderId,
            gatewayPaymentId,
            gatewayRefundId: refundId,
            amountMinor: refundAmountMinor,
            currency: refundCurrency,
            status: refundStatus,
          }),
        }),
      };
    }

    const action: ParsedRefundAction = {
      kind: 'refund',
      webhookEventId,
      eventType: 'refund.processed',
      internalOrderId,
      gatewayOrderRef: gatewayOrderId,
      gatewayPaymentId,
      gatewayRefundId: refundId,
      refundAmountMinor,
      refundCurrency,
      reason: asCleanString(refundNotes?.reason, 200) ?? 'refund.processed',
      providerStatus: refundStatus,
      sanitizedPayload: sanitizeRazorpayPayload({
        event: eventType,
        accountId,
        createdAt,
        gatewayOrderId,
        gatewayPaymentId,
        gatewayRefundId: refundId,
        amountMinor: refundAmountMinor,
        currency: refundCurrency,
        status: refundStatus,
      }),
    };
    return { ok: true, event: markVerifiedWebhookEvent('razorpay', action) };
  }

  if (eventType === 'payment.refunded') {
    const refundId = asCleanString(refundEntity?.id, 160);
    if (refundId) {
      const refundStatus = asCleanString(refundEntity?.status, 40)?.toLowerCase() ?? null;
      const refundAmountMinor = asInteger(refundEntity?.amount);
      const refundCurrency = asCleanString(refundEntity?.currency, 16)?.toUpperCase() ?? null;

      if (refundStatus !== 'processed') {
        return {
          ok: true,
          event: markVerifiedWebhookEvent('razorpay', {
            kind: 'ignored',
            webhookEventId,
            eventType,
            reason: `RAZORPAY_REFUND_STATUS_NOT_PROCESSED:${refundStatus ?? 'missing'}`,
            sanitizedPayload: sanitizeRazorpayPayload({
              event: eventType,
              accountId,
              createdAt,
              gatewayOrderId,
              gatewayPaymentId,
              gatewayRefundId: refundId,
              amountMinor: refundAmountMinor,
              currency: refundCurrency,
              status: refundStatus,
            }),
          }),
        };
      }

      return {
        ok: true,
        event: markVerifiedWebhookEvent('razorpay', {
          kind: 'refund',
          webhookEventId,
          eventType: 'payment.refunded',
          internalOrderId,
          gatewayOrderRef: gatewayOrderId,
          gatewayPaymentId,
          gatewayRefundId: refundId,
          refundAmountMinor,
          refundCurrency,
          reason: asCleanString(refundNotes?.reason, 200) ?? 'payment.refunded',
          providerStatus: refundStatus,
          sanitizedPayload: sanitizeRazorpayPayload({
            event: eventType,
            accountId,
            createdAt,
            gatewayOrderId,
            gatewayPaymentId,
            gatewayRefundId: refundId,
            amountMinor: refundAmountMinor,
            currency: refundCurrency,
            status: refundStatus,
          }),
        }),
      };
    }

    if (gatewayPaymentId) {
      return {
        ok: true,
        event: markVerifiedWebhookEvent('razorpay', {
          kind: 'razorpay_payment_refunded_lookup',
          eventId: webhookEventId,
          eventType: 'payment.refunded',
          gatewayOrderId,
          gatewayPaymentId,
          internalOrderId,
          sanitizedPayload: sanitizeRazorpayPayload({
            event: eventType,
            accountId,
            createdAt,
            gatewayOrderId,
            gatewayPaymentId,
            amountMinor: asInteger(paymentEntity?.amount_refunded) ?? asInteger(paymentEntity?.amount),
            currency: asCleanString(paymentEntity?.currency, 16)?.toUpperCase() ?? null,
            status: asCleanString(paymentEntity?.status, 40),
          }),
        }),
      };
    }
  }

  return {
    ok: true,
    event: markVerifiedWebhookEvent('razorpay', {
      kind: 'ignored',
      webhookEventId,
      eventType,
      reason: 'UNHANDLED_EVENT_TYPE',
      sanitizedPayload: sanitizeRazorpayPayload({
        event: eventType,
        accountId,
        createdAt,
        gatewayOrderId,
        gatewayPaymentId,
      }),
    }),
  };
}
