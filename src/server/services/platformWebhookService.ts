/**
 * Raw-body webhook orchestration service for Razorpay and Stripe (TEST MODE ONLY).
 *
 * SECURITY & RELIABILITY POLICY:
 * - Signature verification ALWAYS runs against exact raw bytes BEFORE any DB mutation.
 * - Invalid/missing signatures or stale Stripe timestamps return HTTP 400.
 * - Oversized bodies (> 1 MB) return HTTP 413.
 * - Live-mode events (`livemode !== false`) return HTTP 403.
 * - Valid-signature events persisted/reconciled by RPC return HTTP 200 (with structured
 *   warning log and `flaggedForReview: true` when conflicts occur) to avoid retry storms.
 * - Never logs raw webhook payloads, buyer emails, tokens, or secrets.
 */

import {
  deriveRazorpayRefundEventFromSummary,
  fetchRazorpayPaymentRefunds,
  verifyAndParseRazorpayWebhook,
} from './paymentGateways/razorpayAdapter.js';
import {
  deriveStripeRefundEventFromItem,
  fetchStripeChargeRefunds,
  verifyAndParseStripeWebhook,
} from './paymentGateways/stripeAdapter.js';
import type {
  ParsedPaymentSettlementAction,
  ParsedRefundAction,
  VerifiedWebhookEvent,
} from './paymentGateways/types.js';
import { defaultPlatformRepository, type PlatformPgRepository } from './platformPgRepository.js';

export interface WebhookProcessResponse {
  httpStatus: 200 | 400 | 403 | 413 | 503;
  body: Record<string, unknown>;
}

export interface WebhookLogger {
  warn: (message: string, meta?: Record<string, unknown>) => void;
  info: (message: string, meta?: Record<string, unknown>) => void;
}

const defaultLogger: WebhookLogger = {
  warn: (msg, meta) => console.warn(`[platform-webhook] ${msg}`, meta ?? {}),
  info: (msg, meta) => console.info(`[platform-webhook] ${msg}`, meta ?? {}),
};

export interface WebhookServiceDeps {
  repo?: Pick<
    PlatformPgRepository,
    | 'findOrderByGatewayRef'
    | 'settlePaidOrderFromVerifiedWebhook'
    | 'refundOrderFromVerifiedWebhook'
  > &
    Partial<Pick<PlatformPgRepository, 'getOrderById'>>;
  fetchImpl?: typeof fetch;
  logger?: WebhookLogger;
  webhookSecretOverride?: string;
  nowSeconds?: number;
}

function logIfFlagged(
  logger: WebhookLogger,
  gateway: 'razorpay' | 'stripe',
  eventType: string,
  result: Record<string, unknown>
): void {
  const hasConflictOrReview =
    result.requiresFacultyReview === true ||
    result.manualReviewRequired === true ||
    result.status === 'failed' ||
    Boolean(result.conflictType && result.conflictType !== 'webhook_event_id' && result.conflictType !== 'gateway_refund_id_same_order');

  if (hasConflictOrReview) {
    logger.warn('Webhook event flagged for review or reconciliation', {
      gateway,
      eventType,
      status: result.status,
      conflictType: result.conflictType ?? null,
      error: result.error ?? null,
      orderId: result.orderId ?? null,
      originalOrderId: result.originalOrderId ?? null,
      incomingOrderId: result.incomingOrderId ?? null,
      originalOrderRequiresFacultyReview: result.originalOrderRequiresFacultyReview ?? null,
      incomingOrderRequiresFacultyReview: result.incomingOrderRequiresFacultyReview ?? null,
      requiresFacultyReview: result.requiresFacultyReview ?? false,
    });
  }
}

function isUuidLike(value: string | null | undefined): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.trim())
  );
}

function isPaginationTruncatedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown }).code;
  const message = err instanceof Error ? err.message : '';
  return code === 'REFUNDS_PAGINATION_TRUNCATED' || message.includes('PAGINATION_TRUNCATED');
}

function paymentIdsConflict(gateway: 'razorpay' | 'stripe', stored: string, incoming: string): boolean {
  if (gateway === 'stripe') {
    const storedPrefix = stored.split('_')[0];
    const incomingPrefix = incoming.split('_')[0];
    // Avoid false conflict when comparing a Stripe Charge ID (ch_) against a PaymentIntent ID (pi_)
    if (storedPrefix !== incomingPrefix) return false;
  }
  return stored !== incoming;
}

type OrderResolution =
  | { ok: true; orderId: string | null }
  | { ok: false; code: 'ORDER_GATEWAY_REF_MISMATCH'; reason: string };

function buildMismatchResponse(
  logger: WebhookLogger,
  label: string,
  eventType: string,
  resolution: OrderResolution
): WebhookProcessResponse {
  const code = resolution.ok === false ? resolution.code : 'ORDER_GATEWAY_REF_MISMATCH';
  logger.warn(label, { eventType, code });
  return {
    httpStatus: 200,
    body: {
      received: true,
      status: 'failed',
      error: code,
      flaggedForReview: true,
    },
  };
}

async function resolveOrderId(
  repo: NonNullable<WebhookServiceDeps['repo']>,
  gateway: 'razorpay' | 'stripe',
  params: {
    internalOrderId: string | null;
    gatewayOrderId?: string | null;
    gatewaySessionId?: string | null;
    gatewayPaymentId?: string | null;
  }
): Promise<OrderResolution> {
  const byRef = await repo.findOrderByGatewayRef({
    gateway,
    gatewayOrderId: params.gatewayOrderId,
    gatewaySessionId: params.gatewaySessionId,
    gatewayPaymentId: params.gatewayPaymentId,
  });

  if (isUuidLike(params.internalOrderId)) {
    const cleanInternalId = params.internalOrderId.trim().toLowerCase();

    if (byRef && byRef.id.toLowerCase() !== cleanInternalId) {
      return {
        ok: false,
        code: 'ORDER_GATEWAY_REF_MISMATCH',
        reason: 'Webhook internalOrderId conflicts with the order matched by gateway reference.',
      };
    }

    if (typeof repo.getOrderById === 'function') {
      const internalOrder = await repo.getOrderById(cleanInternalId);
      if (internalOrder) {
        if (internalOrder.gateway !== gateway || internalOrder.environment !== 'test') {
          return {
            ok: false,
            code: 'ORDER_GATEWAY_REF_MISMATCH',
            reason: 'Webhook gateway or environment does not match the referenced order.',
          };
        }
        if (
          params.gatewayOrderId &&
          internalOrder.gatewayOrderId &&
          internalOrder.gatewayOrderId !== params.gatewayOrderId
        ) {
          return {
            ok: false,
            code: 'ORDER_GATEWAY_REF_MISMATCH',
            reason: 'Webhook gateway_order_id does not match the referenced order.',
          };
        }
        if (
          params.gatewaySessionId &&
          internalOrder.gatewaySessionId &&
          internalOrder.gatewaySessionId !== params.gatewaySessionId
        ) {
          return {
            ok: false,
            code: 'ORDER_GATEWAY_REF_MISMATCH',
            reason: 'Webhook gateway_session_id does not match the referenced order.',
          };
        }
        if (
          params.gatewayPaymentId &&
          internalOrder.gatewayPaymentId &&
          paymentIdsConflict(gateway, internalOrder.gatewayPaymentId, params.gatewayPaymentId)
        ) {
          return {
            ok: false,
            code: 'ORDER_GATEWAY_REF_MISMATCH',
            reason: 'Webhook gateway_payment_id does not match the referenced order.',
          };
        }
      }
    }

    return { ok: true, orderId: cleanInternalId };
  }

  return { ok: true, orderId: byRef?.id ?? null };
}

export async function processRazorpayWebhookRaw(
  params: {
    rawBody: Buffer;
    signatureHeader: string | undefined;
    eventIdHeader?: string | undefined;
  },
  deps: WebhookServiceDeps = {}
): Promise<WebhookProcessResponse> {
  const repo = deps.repo ?? defaultPlatformRepository;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const logger = deps.logger ?? defaultLogger;

  const verification = verifyAndParseRazorpayWebhook({
    rawBody: params.rawBody,
    signatureHeader: params.signatureHeader,
    eventIdHeader: params.eventIdHeader,
    webhookSecretOverride: deps.webhookSecretOverride,
  });

  if (verification.ok !== true) {
    const failure = verification as {
      ok: false;
      httpStatus: 400 | 403 | 413;
      code: string;
      message: string;
    };
    return {
      httpStatus: failure.httpStatus,
      body: { received: false, code: failure.code, error: failure.message },
    };
  }

  const event = verification.event;
  const action = event.action;

  if (action.kind === 'ignored') {
    return {
      httpStatus: 200,
      body: {
        received: true,
        status: 'ignored',
        eventType: action.eventType,
        reason: action.reason,
      },
    };
  }

  try {
    if (action.kind === 'settlement') {
      const resolution = await resolveOrderId(repo, 'razorpay', {
        internalOrderId: action.internalOrderId,
        gatewayOrderId: action.gatewayOrderRef,
        gatewayPaymentId: action.gatewayPaymentId,
      });
      if (resolution.ok !== true) {
        return buildMismatchResponse(
          logger,
          'Razorpay webhook order reference mismatch blocked',
          action.eventType,
          resolution
        );
      }
      const result = await repo.settlePaidOrderFromVerifiedWebhook(
        event as VerifiedWebhookEvent<ParsedPaymentSettlementAction>,
        resolution.orderId
      );
      logIfFlagged(logger, 'razorpay', action.eventType, result);
      return {
        httpStatus: 200,
        body: {
          received: true,
          ...result,
          flaggedForReview: Boolean(result.manualReviewRequired || result.status === 'failed'),
        },
      };
    }

    if (action.kind === 'refund') {
      const resolution = await resolveOrderId(repo, 'razorpay', {
        internalOrderId: action.internalOrderId,
        gatewayOrderId: action.gatewayOrderRef,
        gatewayPaymentId: action.gatewayPaymentId,
      });
      if (resolution.ok !== true) {
        return buildMismatchResponse(
          logger,
          'Razorpay refund webhook order reference mismatch blocked',
          action.eventType,
          resolution
        );
      }
      const result = await repo.refundOrderFromVerifiedWebhook(
        event as VerifiedWebhookEvent<ParsedRefundAction>,
        resolution.orderId
      );
      logIfFlagged(logger, 'razorpay', action.eventType, result);
      return {
        httpStatus: 200,
        body: {
          received: true,
          ...result,
          flaggedForReview: Boolean(result.requiresFacultyReview || result.status === 'failed'),
        },
      };
    }

    if (action.kind !== 'razorpay_payment_refunded_lookup') {
      return {
        httpStatus: 200,
        body: { received: true, status: 'ignored' },
      };
    }

    // razorpay_payment_refunded_lookup: fetch individual refund records from Razorpay test API
    const refunds = await fetchRazorpayPaymentRefunds(action.gatewayPaymentId, fetchImpl);
    const processedRefunds = refunds.filter((r) => r.status === 'processed');
    const results: Array<Record<string, unknown>> = [];
    const resolution = await resolveOrderId(repo, 'razorpay', {
      internalOrderId: action.internalOrderId,
      gatewayOrderId: action.gatewayOrderId,
      gatewayPaymentId: action.gatewayPaymentId,
    });
    if (resolution.ok !== true) {
      return buildMismatchResponse(
        logger,
        'Razorpay payment.refunded order reference mismatch blocked',
        action.eventType,
        resolution
      );
    }
    const orderId = resolution.orderId;

    for (const refundSummary of processedRefunds) {
      const derived = deriveRazorpayRefundEventFromSummary(
        action.eventId,
        'payment.refunded',
        refundSummary,
        orderId,
        action.gatewayOrderId
      );
      const res = await repo.refundOrderFromVerifiedWebhook(derived, orderId);
      logIfFlagged(logger, 'razorpay', 'payment.refunded', res);
      results.push(res);
    }

    return {
      httpStatus: 200,
      body: {
        received: true,
        status: processedRefunds.length > 0 ? 'processed_batch' : 'ignored',
        processedCount: results.length,
        skippedCount: refunds.length - processedRefunds.length,
        results,
        flaggedForReview: results.some((r) => Boolean(r.requiresFacultyReview || r.status === 'failed')),
      },
    };
  } catch (err) {
    if (isPaginationTruncatedError(err)) {
      logger.warn('Razorpay refund pagination truncated before completion', {
        eventType: action.eventType,
        code: 'REFUNDS_PAGINATION_TRUNCATED',
      });
      return {
        httpStatus: 503,
        body: {
          received: false,
          code: 'REFUNDS_PAGINATION_TRUNCATED',
          truncated: true,
          error: 'Refund list pagination limit reached before retrieving all refund records.',
        },
      };
    }
    logger.warn('Razorpay webhook processing encountered an error', {
      eventType: action.eventType,
      code: err instanceof Error ? err.name : 'UNKNOWN_ERROR',
    });
    return {
      httpStatus: 503,
      body: {
        received: false,
        code: 'WEBHOOK_PROCESSING_ERROR',
        error: 'Unable to persist verified webhook event right now.',
      },
    };
  }
}

export async function processStripeWebhookRaw(
  params: {
    rawBody: Buffer;
    signatureHeader: string | undefined;
  },
  deps: WebhookServiceDeps = {}
): Promise<WebhookProcessResponse> {
  const repo = deps.repo ?? defaultPlatformRepository;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const logger = deps.logger ?? defaultLogger;

  const verification = verifyAndParseStripeWebhook({
    rawBody: params.rawBody,
    signatureHeader: params.signatureHeader,
    webhookSecretOverride: deps.webhookSecretOverride,
    nowSeconds: deps.nowSeconds,
  });

  if (verification.ok !== true) {
    const failure = verification as {
      ok: false;
      httpStatus: 400 | 403 | 413;
      code: string;
      message: string;
    };
    return {
      httpStatus: failure.httpStatus,
      body: { received: false, code: failure.code, error: failure.message },
    };
  }

  const event = verification.event;
  const action = event.action;

  if (action.kind === 'ignored') {
    return {
      httpStatus: 200,
      body: {
        received: true,
        status: 'ignored',
        eventType: action.eventType,
        reason: action.reason,
      },
    };
  }

  try {
    if (action.kind === 'settlement') {
      const resolution = await resolveOrderId(repo, 'stripe', {
        internalOrderId: action.internalOrderId,
        gatewaySessionId:
          action.eventType === 'checkout.session.completed' ? action.gatewayOrderRef : null,
        gatewayPaymentId: action.gatewayPaymentId,
      });
      if (resolution.ok !== true) {
        return buildMismatchResponse(
          logger,
          'Stripe webhook order reference mismatch blocked',
          action.eventType,
          resolution
        );
      }
      const result = await repo.settlePaidOrderFromVerifiedWebhook(
        event as VerifiedWebhookEvent<ParsedPaymentSettlementAction>,
        resolution.orderId
      );
      logIfFlagged(logger, 'stripe', action.eventType, result);
      return {
        httpStatus: 200,
        body: {
          received: true,
          ...result,
          flaggedForReview: Boolean(result.manualReviewRequired || result.status === 'failed'),
        },
      };
    }

    if (action.kind === 'refund') {
      const resolution = await resolveOrderId(repo, 'stripe', {
        internalOrderId: action.internalOrderId,
        gatewayPaymentId: action.gatewayPaymentId,
      });
      if (resolution.ok !== true) {
        return buildMismatchResponse(
          logger,
          'Stripe refund webhook order reference mismatch blocked',
          action.eventType,
          resolution
        );
      }
      const result = await repo.refundOrderFromVerifiedWebhook(
        event as VerifiedWebhookEvent<ParsedRefundAction>,
        resolution.orderId
      );
      logIfFlagged(logger, 'stripe', action.eventType, result);
      return {
        httpStatus: 200,
        body: {
          received: true,
          ...result,
          flaggedForReview: Boolean(result.requiresFacultyReview || result.status === 'failed'),
        },
      };
    }

    if (action.kind === 'stripe_charge_refunded_container') {
      const refundItems = action.hasMoreRefunds
        ? await fetchStripeChargeRefunds(action.chargeId, fetchImpl)
        : action.inlineRefunds.map((item) => ({
            id: item.refundId,
            amountMinor: item.amountMinor,
            currency: item.currency,
            status: item.status,
            reason: item.reason,
            paymentIntentId: action.paymentIntentId,
          }));

      const succeededItems = refundItems.filter((item) => item.status === 'succeeded');
      const resolution = await resolveOrderId(repo, 'stripe', {
        internalOrderId: action.internalOrderId,
        gatewayPaymentId: action.paymentIntentId ?? action.chargeId,
      });
      if (resolution.ok !== true) {
        return buildMismatchResponse(
          logger,
          'Stripe charge.refunded order reference mismatch blocked',
          action.eventType,
          resolution
        );
      }
      const orderId = resolution.orderId;

      const results: Array<Record<string, unknown>> = [];
      for (const item of succeededItems) {
        const derived = deriveStripeRefundEventFromItem({
          baseEventId: action.eventId,
          eventType: 'charge.refunded',
          item,
          internalOrderId: orderId,
          chargeId: action.chargeId,
          paymentIntentId: action.paymentIntentId,
          fallbackCurrency: action.chargeCurrency,
          createdAt:
            typeof action.sanitizedPayload.createdAt === 'number'
              ? action.sanitizedPayload.createdAt
              : null,
        });
        const res = await repo.refundOrderFromVerifiedWebhook(derived, orderId);
        logIfFlagged(logger, 'stripe', 'charge.refunded', res);
        results.push(res);
      }

      return {
        httpStatus: 200,
        body: {
          received: true,
          status: succeededItems.length > 0 ? 'processed_batch' : 'ignored',
          fetchedAllRefunds: action.hasMoreRefunds,
          processedCount: results.length,
          skippedCount: refundItems.length - succeededItems.length,
          results,
          flaggedForReview: results.some((r) => Boolean(r.requiresFacultyReview || r.status === 'failed')),
        },
      };
    }

    return {
      httpStatus: 200,
      body: { received: true, status: 'ignored' },
    };
  } catch (err) {
    if (isPaginationTruncatedError(err)) {
      logger.warn('Stripe refund pagination truncated before completion', {
        eventType: action.eventType,
        code: 'REFUNDS_PAGINATION_TRUNCATED',
      });
      return {
        httpStatus: 503,
        body: {
          received: false,
          code: 'REFUNDS_PAGINATION_TRUNCATED',
          truncated: true,
          error: 'Refund list pagination limit reached while has_more=true.',
        },
      };
    }
    logger.warn('Stripe webhook processing encountered an error', {
      eventType: action.eventType,
      code: err instanceof Error ? err.name : 'UNKNOWN_ERROR',
    });
    return {
      httpStatus: 503,
      body: {
        received: false,
        code: 'WEBHOOK_PROCESSING_ERROR',
        error: 'Unable to persist verified webhook event right now.',
      },
    };
  }
}
