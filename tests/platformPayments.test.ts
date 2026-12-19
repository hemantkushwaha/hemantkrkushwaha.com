import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  getRazorpayTestConfig,
  getStripeTestConfig,
  SUPPORTED_CURRENCY_CONFIG,
} from '../src/server/services/platformConfig.js';
import {
  assertProductPricingInvariant,
  assertValidFreeProductClaim,
  requireSupportedCurrency,
} from '../src/server/services/platformStore.js';
import {
  fetchRazorpayPaymentRefunds,
  verifyAndParseRazorpayWebhook,
} from '../src/server/services/paymentGateways/razorpayAdapter.js';
import {
  fetchStripeChargeRefunds,
  verifyAndParseStripeWebhook,
} from '../src/server/services/paymentGateways/stripeAdapter.js';
import {
  processRazorpayWebhookRaw,
  processStripeWebhookRaw,
} from '../src/server/services/platformWebhookService.js';
import { PlatformPgRepository } from '../src/server/services/platformPgRepository.js';

function signRazorpay(body: Buffer, secret: string): string {
  return crypto.createHmac('sha256', secret).update(body).digest('hex');
}

function signStripe(body: Buffer, secret: string, timestampSec: number): string {
  const signedPayload = Buffer.concat([Buffer.from(`${timestampSec}.`, 'utf8'), body]);
  const sig = crypto.createHmac('sha256', secret).update(signedPayload).digest('hex');
  return `t=${timestampSec},v1=${sig}`;
}

async function runTests() {
  console.log('================================================================');
  console.log('🧪 RUNNING PLATFORM PAYMENTS & WEBHOOK TESTS (MOCKED)');
  console.log('================================================================');

  const rzpSecret = 'whsec_rzp_test_mock_secret_12345';
  const stripeSecret = 'whsec_stripe_test_mock_secret_12345';
  const nowSec = Math.floor(Date.now() / 1000);

  // 1. Live credentials rejected strictly
  const prevEnv = {
    mode: process.env.PLATFORM_PAYMENT_MODE,
    rzpId: process.env.PLATFORM_RAZORPAY_KEY_ID,
    rzpSec: process.env.PLATFORM_RAZORPAY_KEY_SECRET,
    stripeSec: process.env.PLATFORM_STRIPE_SECRET_KEY,
  };
  try {
    process.env.PLATFORM_PAYMENT_MODE = 'live';
    assert.throws(() => getRazorpayTestConfig(), /LIVE_MODE_DISABLED|test/);

    process.env.PLATFORM_PAYMENT_MODE = 'test';
    process.env.PLATFORM_RAZORPAY_KEY_ID = 'rzp_live_12345';
    process.env.PLATFORM_RAZORPAY_KEY_SECRET = 'secret';
    assert.throws(() => getRazorpayTestConfig(), /live credential prefix/);

    process.env.PLATFORM_STRIPE_SECRET_KEY = 'sk_live_12345';
    assert.throws(() => getStripeTestConfig(), /live credential prefix/);
    console.log('  ✅ PASS: 1. Test-mode guards reject live mode, rzp_live_*, and sk_live_*');
  } finally {
    if (prevEnv.mode === undefined) delete process.env.PLATFORM_PAYMENT_MODE;
    else process.env.PLATFORM_PAYMENT_MODE = prevEnv.mode;
    if (prevEnv.rzpId === undefined) delete process.env.PLATFORM_RAZORPAY_KEY_ID;
    else process.env.PLATFORM_RAZORPAY_KEY_ID = prevEnv.rzpId;
    if (prevEnv.rzpSec === undefined) delete process.env.PLATFORM_RAZORPAY_KEY_SECRET;
    else process.env.PLATFORM_RAZORPAY_KEY_SECRET = prevEnv.rzpSec;
    if (prevEnv.stripeSec === undefined) delete process.env.PLATFORM_STRIPE_SECRET_KEY;
    else process.env.PLATFORM_STRIPE_SECRET_KEY = prevEnv.stripeSec;
  }

  // 2. Supported currency config & free/paid pricing invariants
  assert.equal(SUPPORTED_CURRENCY_CONFIG.INR.gateway, 'razorpay');
  assert.equal(SUPPORTED_CURRENCY_CONFIG.INR.minAmountMinor, 100);
  assert.equal(SUPPORTED_CURRENCY_CONFIG.USD.gateway, 'stripe');
  assert.equal(SUPPORTED_CURRENCY_CONFIG.USD.minAmountMinor, 50);
  assert.equal(requireSupportedCurrency('inr'), 'INR');
  assert.equal(requireSupportedCurrency('USD'), 'USD');
  assert.throws(() => requireSupportedCurrency('EUR'));
  assert.throws(() => requireSupportedCurrency('JPY'));

  assert.throws(() =>
    assertProductPricingInvariant({ isFree: false, priceInrMinor: 0, priceUsdMinor: 0 })
  );
  assert.throws(() =>
    assertProductPricingInvariant({ isFree: false, priceInrMinor: 50, priceUsdMinor: 0 })
  );
  assert.throws(() =>
    assertProductPricingInvariant({ isFree: true, priceInrMinor: 100, priceUsdMinor: 0 })
  );
  assert.throws(() =>
    assertValidFreeProductClaim({
      id: 'p1',
      slug: 'paid',
      productType: 'test',
      title: 'Paid Test',
      subtitle: '',
      description: '',
      syllabusSummary: [],
      thumbnailUrl: null,
      isFree: false,
      priceInrMinor: 49900,
      priceUsdMinor: 999,
      accessDurationDays: 90,
      grantsCertificate: false,
      passingPercentage: 70,
      status: 'published',
      createdAt: '',
      updatedAt: '',
    })
  );
  console.log('  ✅ PASS: 2. Currency scope (INR/USD only), minimum floors, and free-claim checks enforced');

  // 3. Razorpay raw-body HMAC & PII allowlist sanitization
  const rzpRaw = Buffer.from(
    JSON.stringify({
      event: 'payment.captured',
      account_id: 'acc_test_1',
      created_at: nowSec,
      payload: {
        payment: {
          entity: {
            id: 'pay_rzp_123',
            order_id: 'order_rzp_456',
            amount: 49900,
            currency: 'INR',
            status: 'captured',
            method: 'card',
            email: 'PRIVATE_EMAIL@example.com',
            contact: '+919999999999',
            vpa: 'secret@upi',
            card: { last4: '4242', name: 'SECRET NAME' },
            notes: { internal_order_id: '11111111-1111-4111-8111-111111111111' },
          },
        },
      },
    }),
    'utf8'
  );
  const rzpBadSig = verifyAndParseRazorpayWebhook({
    rawBody: rzpRaw,
    signatureHeader: '0'.repeat(64),
    webhookSecretOverride: rzpSecret,
  });
  assert.equal(rzpBadSig.ok, false);
  if (!rzpBadSig.ok) assert.equal(rzpBadSig.httpStatus, 400);

  const rzpGood = verifyAndParseRazorpayWebhook({
    rawBody: rzpRaw,
    signatureHeader: signRazorpay(rzpRaw, rzpSecret),
    eventIdHeader: 'evt_rzp_1',
    webhookSecretOverride: rzpSecret,
  });
  assert.equal(rzpGood.ok, true);
  if (rzpGood.ok) {
    assert.equal(rzpGood.event.action.kind, 'settlement');
    const serialized = JSON.stringify(rzpGood.event.action.sanitizedPayload);
    assert.equal(serialized.includes('PRIVATE_EMAIL'), false);
    assert.equal(serialized.includes('9999999999'), false);
    assert.equal(serialized.includes('secret@upi'), false);
    assert.equal(serialized.includes('4242'), false);
  }
  console.log('  ✅ PASS: 3. Razorpay HMAC verification & flat scalar PII stripping verified');

  // 4. Stripe stale timestamp & livemode=true rejection
  const stripePaidRaw = Buffer.from(
    JSON.stringify({
      id: 'evt_stripe_1',
      type: 'checkout.session.completed',
      created: nowSec,
      livemode: false,
      data: {
        object: {
          id: 'cs_test_123',
          payment_intent: 'pi_test_123',
          payment_status: 'paid',
          amount_total: 1999,
          currency: 'usd',
          customer_email: 'BUYER_PII@example.com',
          metadata: { internal_order_id: '11111111-1111-4111-8111-111111111111' },
        },
      },
    }),
    'utf8'
  );
  const staleRes = verifyAndParseStripeWebhook({
    rawBody: stripePaidRaw,
    signatureHeader: signStripe(stripePaidRaw, stripeSecret, nowSec - 600),
    webhookSecretOverride: stripeSecret,
    nowSeconds: nowSec,
  });
  assert.equal(staleRes.ok, false);
  if (!staleRes.ok) assert.equal(staleRes.code, 'STRIPE_TIMESTAMP_OUT_OF_RANGE');

  const liveEventRaw = Buffer.from(
    JSON.stringify({
      id: 'evt_stripe_live',
      type: 'checkout.session.completed',
      livemode: true,
      data: { object: { id: 'cs_live_1', payment_status: 'paid', amount_total: 1999, currency: 'usd' } },
    }),
    'utf8'
  );
  const liveRes = verifyAndParseStripeWebhook({
    rawBody: liveEventRaw,
    signatureHeader: signStripe(liveEventRaw, stripeSecret, nowSec),
    webhookSecretOverride: stripeSecret,
    nowSeconds: nowSec,
  });
  assert.equal(liveRes.ok, false);
  if (!liveRes.ok) assert.equal(liveRes.httpStatus, 403);
  console.log('  ✅ PASS: 4. Stripe rejects stale timestamps (>300s) and livemode=true events');

  // 5. Stripe refund.updated ignores pending/failed statuses
  const pendingRefundRaw = Buffer.from(
    JSON.stringify({
      id: 'evt_ref_pending',
      type: 'refund.updated',
      livemode: false,
      data: { object: { id: 're_pending_1', status: 'pending', amount: 500, currency: 'usd' } },
    }),
    'utf8'
  );
  const pendingRefundRes = verifyAndParseStripeWebhook({
    rawBody: pendingRefundRaw,
    signatureHeader: signStripe(pendingRefundRaw, stripeSecret, nowSec),
    webhookSecretOverride: stripeSecret,
    nowSeconds: nowSec,
  });
  assert.equal(pendingRefundRes.ok, true);
  if (pendingRefundRes.ok) assert.equal(pendingRefundRes.event.action.kind, 'ignored');
  console.log('  ✅ PASS: 5. Unsuccessful Stripe refund.updated status (pending) ignored');

  // 6. Stripe charge.refunded with has_more=true fetches full list & processes succeeded items individually
  const prevStripeKey = process.env.PLATFORM_STRIPE_SECRET_KEY;
  process.env.PLATFORM_STRIPE_SECRET_KEY = 'sk_test_mock_key_for_unit_test';
  try {
    const chargeRefundedRaw = Buffer.from(
      JSON.stringify({
        id: 'evt_chg_ref_1',
        type: 'charge.refunded',
        created: nowSec,
        livemode: false,
        data: {
          object: {
            id: 'ch_test_1',
            payment_intent: 'pi_test_1',
            currency: 'usd',
            amount: 2000,
            amount_refunded: 1200,
            metadata: { internal_order_id: '11111111-1111-4111-8111-111111111111' },
            refunds: { has_more: true, data: [] },
          },
        },
      }),
      'utf8'
    );

    const processedRefundCalls: Array<{ refundId: string | null; webhookEventId: string }> = [];
    const warnings: Array<string> = [];
    const res = await processStripeWebhookRaw(
      {
        rawBody: chargeRefundedRaw,
        signatureHeader: signStripe(chargeRefundedRaw, stripeSecret, nowSec),
      },
      {
        webhookSecretOverride: stripeSecret,
        nowSeconds: nowSec,
        logger: {
          warn: (msg) => warnings.push(msg),
          info: () => {},
        },
        fetchImpl: async () =>
          new Response(
            JSON.stringify({
              has_more: false,
              data: [
                { id: 're_ok_1', amount: 700, currency: 'usd', status: 'succeeded', payment_intent: 'pi_test_1' },
                { id: 're_skip_2', amount: 500, currency: 'usd', status: 'failed', payment_intent: 'pi_test_1' },
                { id: 're_ok_3', amount: 500, currency: 'usd', status: 'succeeded', payment_intent: 'pi_test_1' },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          ),
        repo: {
          findOrderByGatewayRef: async () => null,
          settlePaidOrderFromVerifiedWebhook: async () => ({}),
          refundOrderFromVerifiedWebhook: async (evt, orderId) => {
            assert.equal(orderId, '11111111-1111-4111-8111-111111111111');
            processedRefundCalls.push({
              refundId: evt.action.gatewayRefundId,
              webhookEventId: evt.action.webhookEventId,
            });
            return {
              status: 'partially_refunded',
              requiresFacultyReview: true,
              orderId,
            };
          },
        },
      }
    );

    assert.equal(res.httpStatus, 200);
    assert.equal(processedRefundCalls.length, 2);
    assert.deepEqual(processedRefundCalls.map((c) => c.refundId), ['re_ok_1', 're_ok_3']);
    assert.deepEqual(
      processedRefundCalls.map((c) => c.webhookEventId),
      ['evt_chg_ref_1:re_ok_1', 'evt_chg_ref_1:re_ok_3']
    );
    assert.equal(res.body.skippedCount, 1);
    assert.equal(warnings.length, 2);
    console.log('  ✅ PASS: 6. Stripe charge.refunded (has_more=true) fetches & processes succeeded refunds individually');
  } finally {
    if (prevStripeKey === undefined) delete process.env.PLATFORM_STRIPE_SECRET_KEY;
    else process.env.PLATFORM_STRIPE_SECRET_KEY = prevStripeKey;
  }

  // 7. Repository rejects forged/unbranded objects before invoking paid RPCs
  const repo = new PlatformPgRepository({
    getServiceClient: () => {
      throw new Error('Service client must NOT be called for unverified events');
    },
  });
  await assert.rejects(
    () => repo.settlePaidOrderFromVerifiedWebhook({} as any, '11111111-1111-4111-8111-111111111111'),
    /cryptographically verified/
  );
  await assert.rejects(
    () => repo.refundOrderFromVerifiedWebhook({} as any, '11111111-1111-4111-8111-111111111111'),
    /cryptographically verified/
  );
  console.log('  ✅ PASS: 7. Repository enforces branded VerifiedWebhookEvent before touching Supabase RPC');

  // 8. Canonical 11-parameter RPC payload keys match SQL migration byte-for-byte
  const capturedRpcCalls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const mockSupabase = {
    from: () => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        maybeSingle: async () => ({ data: null, error: null }),
      };
      return chain;
    },
    rpc: async (name: string, args: Record<string, unknown>) => {
      capturedRpcCalls.push({ name, args });
      return { data: { status: 'paid', httpStatus: 200 }, error: null };
    },
  };
  const rpcRepo = new PlatformPgRepository({ getServiceClient: () => mockSupabase as any });
  await processRazorpayWebhookRaw(
    {
      rawBody: rzpRaw,
      signatureHeader: signRazorpay(rzpRaw, rzpSecret),
      eventIdHeader: 'evt_rzp_canonical_1',
    },
    {
      webhookSecretOverride: rzpSecret,
      repo: rpcRepo,
    }
  );
  assert.equal(capturedRpcCalls.length, 1);
  assert.equal(capturedRpcCalls[0].name, 'platform_settle_order_atomic');
  assert.deepEqual(Object.keys(capturedRpcCalls[0].args).sort(), [
    'p_environment',
    'p_event_type',
    'p_gateway',
    'p_gateway_order_ref',
    'p_gateway_payment_id',
    'p_order_id',
    'p_paid_amount_minor',
    'p_paid_currency',
    'p_payload',
    'p_signature_verified',
    'p_webhook_event_id',
  ]);
  assert.equal(capturedRpcCalls[0].args.p_gateway_order_ref, 'order_rzp_456');
  assert.equal(capturedRpcCalls[0].args.p_signature_verified, true);
  console.log('  ✅ PASS: 8. Canonical 11-param settle RPC payload matches migration signature byte-for-byte');

  // 9. M6: Razorpay count/skip pagination, deduplication, and explicit truncation error
  const prevRzpKeyId = process.env.PLATFORM_RAZORPAY_KEY_ID;
  const prevRzpKeySec = process.env.PLATFORM_RAZORPAY_KEY_SECRET;
  process.env.PLATFORM_RAZORPAY_KEY_ID = 'rzp_test_mock_id';
  process.env.PLATFORM_RAZORPAY_KEY_SECRET = 'rzp_test_mock_secret';
  try {
    const requestedUrls: string[] = [];
    const rzpPaged = await fetchRazorpayPaymentRefunds(
      'pay_rzp_paged',
      async (url) => {
        requestedUrls.push(String(url));
        const parsed = new URL(String(url));
        const skip = Number(parsed.searchParams.get('skip'));
        if (skip === 0) {
          return new Response(
            JSON.stringify({
              items: [
                { id: 'rfnd_1', payment_id: 'pay_rzp_paged', amount: 100, currency: 'INR', status: 'processed' },
                { id: 'rfnd_2', payment_id: 'pay_rzp_paged', amount: 200, currency: 'INR', status: 'processed' },
              ],
            }),
            { status: 200 }
          );
        }
        if (skip === 2) {
          return new Response(
            JSON.stringify({
              items: [
                // duplicate rfnd_2 across page shift should be deduplicated
                { id: 'rfnd_2', payment_id: 'pay_rzp_paged', amount: 200, currency: 'INR', status: 'processed' },
                { id: 'rfnd_3', payment_id: 'pay_rzp_paged', amount: 300, currency: 'INR', status: 'processed' },
              ],
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ items: [] }), { status: 200 });
      },
      { pageSize: 2, maxPages: 5 }
    );
    assert.ok(requestedUrls.some((u) => u.includes('skip=0')));
    assert.ok(requestedUrls.some((u) => u.includes('skip=2')));
    assert.ok(requestedUrls.some((u) => u.includes('skip=4')));
    assert.deepEqual(rzpPaged.map((r) => r.id), ['rfnd_1', 'rfnd_2', 'rfnd_3']);
  } finally {
    // restore after truncation check below
    if (prevRzpKeyId === undefined) delete process.env.PLATFORM_RAZORPAY_KEY_ID;
    else process.env.PLATFORM_RAZORPAY_KEY_ID = prevRzpKeyId;
    if (prevRzpKeySec === undefined) delete process.env.PLATFORM_RAZORPAY_KEY_SECRET;
    else process.env.PLATFORM_RAZORPAY_KEY_SECRET = prevRzpKeySec;
  }
  console.log('  ✅ PASS: 9a. Razorpay refund fetch paginates with count/skip and deduplicates items');

  // 9b. Razorpay truncation error when maxPages hit on full page
  process.env.PLATFORM_RAZORPAY_KEY_ID = 'rzp_test_mock_id';
  process.env.PLATFORM_RAZORPAY_KEY_SECRET = 'rzp_test_mock_secret';
  try {
    await assert.rejects(
      () =>
        fetchRazorpayPaymentRefunds(
          'pay_rzp_trunc',
          async () =>
            new Response(
              JSON.stringify({
                items: [
                  { id: 'rfnd_a', payment_id: 'pay_rzp_trunc', amount: 100, currency: 'INR', status: 'processed' },
                  { id: 'rfnd_b', payment_id: 'pay_rzp_trunc', amount: 100, currency: 'INR', status: 'processed' },
                ],
              }),
              { status: 200 }
            ),
          { pageSize: 2, maxPages: 2 }
        ),
      /RAZORPAY_REFUNDS_PAGINATION_TRUNCATED/
    );
    console.log('  ✅ PASS: 9b. Razorpay refund fetch throws explicit truncation error at maxPages');
  } finally {
    if (prevRzpKeyId === undefined) delete process.env.PLATFORM_RAZORPAY_KEY_ID;
    else process.env.PLATFORM_RAZORPAY_KEY_ID = prevRzpKeyId;
    if (prevRzpKeySec === undefined) delete process.env.PLATFORM_RAZORPAY_KEY_SECRET;
    else process.env.PLATFORM_RAZORPAY_KEY_SECRET = prevRzpKeySec;
  }

  // 10. M6: Stripe truncation throws explicit error & webhook returns 503 REFUNDS_PAGINATION_TRUNCATED
  const prevStripeKey2 = process.env.PLATFORM_STRIPE_SECRET_KEY;
  process.env.PLATFORM_STRIPE_SECRET_KEY = 'sk_test_mock_key_for_unit_test';
  try {
    await assert.rejects(
      () =>
        fetchStripeChargeRefunds(
          'ch_trunc_1',
          async () =>
            new Response(
              JSON.stringify({
                has_more: true,
                data: [{ id: 're_loop_1', amount: 100, currency: 'usd', status: 'succeeded' }],
              }),
              { status: 200 }
            ),
          { pageSize: 1, maxPages: 2 }
        ),
      /STRIPE_REFUNDS_PAGINATION_TRUNCATED/
    );

    const truncWebhookRaw = Buffer.from(
      JSON.stringify({
        id: 'evt_chg_trunc',
        type: 'charge.refunded',
        created: nowSec,
        livemode: false,
        data: {
          object: {
            id: 'ch_trunc_1',
            payment_intent: 'pi_trunc_1',
            currency: 'usd',
            amount: 5000,
            amount_refunded: 5000,
            metadata: { internal_order_id: '11111111-1111-4111-8111-111111111111' },
            refunds: { has_more: true, data: [] },
          },
        },
      }),
      'utf8'
    );
    const truncRes = await processStripeWebhookRaw(
      {
        rawBody: truncWebhookRaw,
        signatureHeader: signStripe(truncWebhookRaw, stripeSecret, nowSec),
      },
      {
        webhookSecretOverride: stripeSecret,
        nowSeconds: nowSec,
        logger: { warn: () => {}, info: () => {} },
        fetchImpl: async () =>
          new Response(
            JSON.stringify({
              has_more: true,
              data: [{ id: 're_loop_1', amount: 100, currency: 'usd', status: 'succeeded' }],
            }),
            { status: 200 }
          ),
        repo: {
          findOrderByGatewayRef: async () => null,
          settlePaidOrderFromVerifiedWebhook: async () => ({}),
          refundOrderFromVerifiedWebhook: async () => ({}),
        },
      }
    );
    assert.equal(truncRes.httpStatus, 503);
    assert.equal(truncRes.body.code, 'REFUNDS_PAGINATION_TRUNCATED');
    assert.equal(truncRes.body.truncated, true);
    console.log('  ✅ PASS: 10. Stripe refund pagination truncation raises error and returns HTTP 503 (never silent success)');
  } finally {
    if (prevStripeKey2 === undefined) delete process.env.PLATFORM_STRIPE_SECRET_KEY;
    else process.env.PLATFORM_STRIPE_SECRET_KEY = prevStripeKey2;
  }

  // 11. M5: internalOrderId metadata conflicting with gateway reference is blocked before RPC
  let settleCalledOnMismatch = false;
  const mismatchRes = await processRazorpayWebhookRaw(
    {
      rawBody: rzpRaw,
      signatureHeader: signRazorpay(rzpRaw, rzpSecret),
      eventIdHeader: 'evt_rzp_mismatch_1',
    },
    {
      webhookSecretOverride: rzpSecret,
      logger: { warn: () => {}, info: () => {} },
      repo: {
        findOrderByGatewayRef: async () => ({
          id: '22222222-2222-4222-8222-222222222222',
        } as any),
        getOrderById: async () => ({
          id: '11111111-1111-4111-8111-111111111111',
          gateway: 'razorpay',
          environment: 'test',
          gatewayOrderId: 'order_DIFFERENT_999',
          gatewaySessionId: null,
          gatewayPaymentId: null,
        } as any),
        settlePaidOrderFromVerifiedWebhook: async () => {
          settleCalledOnMismatch = true;
          return {};
        },
        refundOrderFromVerifiedWebhook: async () => ({}),
      },
    }
  );
  assert.equal(settleCalledOnMismatch, false);
  assert.equal(mismatchRes.httpStatus, 200);
  assert.equal(mismatchRes.body.status, 'failed');
  assert.equal(mismatchRes.body.error, 'ORDER_GATEWAY_REF_MISMATCH');
  assert.equal(mismatchRes.body.flaggedForReview, true);
  console.log('  ✅ PASS: 11. Mismatched internalOrderId vs gateway reference blocked before invoking settle/refund RPC');

  // 12. D1: Unsigned X-Razorpay-Event-Id never overrides signed body deduplication key
  const rzpEventHeaderA = verifyAndParseRazorpayWebhook({
    rawBody: rzpRaw,
    signatureHeader: signRazorpay(rzpRaw, rzpSecret),
    eventIdHeader: 'forged_header_a',
    webhookSecretOverride: rzpSecret,
  });
  const rzpEventHeaderB = verifyAndParseRazorpayWebhook({
    rawBody: rzpRaw,
    signatureHeader: signRazorpay(rzpRaw, rzpSecret),
    eventIdHeader: 'forged_header_b',
    webhookSecretOverride: rzpSecret,
  });
  assert.equal(rzpEventHeaderA.ok, true);
  assert.equal(rzpEventHeaderB.ok, true);
  if (rzpEventHeaderA.ok && rzpEventHeaderB.ok) {
    assert.equal(rzpEventHeaderA.event.action.kind, 'settlement');
    assert.equal(rzpEventHeaderB.event.action.kind, 'settlement');
    const idA = rzpEventHeaderA.event.action.webhookEventId;
    const idB = rzpEventHeaderB.event.action.webhookEventId;
    assert.equal(idA, idB, 'Mutated X-Razorpay-Event-Id must yield identical deduplication key');
    assert.notEqual(idA, 'forged_header_a');
    assert.notEqual(idB, 'forged_header_b');
    assert.match(idA, /^rzp_payment\.captured_pay_rzp_123_[0-9a-f]{32}$/);
  }

  const makeRefundRaw = (refundId: string, amount: number) =>
    Buffer.from(
      JSON.stringify({
        event: 'refund.processed',
        account_id: 'acc_test_1',
        created_at: nowSec,
        payload: {
          refund: {
            entity: {
              id: refundId,
              payment_id: 'pay_rzp_123',
              amount,
              currency: 'INR',
              status: 'processed',
              notes: { internal_order_id: '11111111-1111-4111-8111-111111111111' },
            },
          },
        },
      }),
      'utf8'
    );
  const rfndRaw1 = makeRefundRaw('rfnd_distinct_1', 10000);
  const rfndRaw2 = makeRefundRaw('rfnd_distinct_2', 15000);
  const rfnd1a = verifyAndParseRazorpayWebhook({
    rawBody: rfndRaw1,
    signatureHeader: signRazorpay(rfndRaw1, rzpSecret),
    eventIdHeader: 'same_header_should_not_collide',
    webhookSecretOverride: rzpSecret,
  });
  const rfnd1Retry = verifyAndParseRazorpayWebhook({
    rawBody: rfndRaw1,
    signatureHeader: signRazorpay(rfndRaw1, rzpSecret),
    eventIdHeader: 'different_retry_header',
    webhookSecretOverride: rzpSecret,
  });
  const rfnd2 = verifyAndParseRazorpayWebhook({
    rawBody: rfndRaw2,
    signatureHeader: signRazorpay(rfndRaw2, rzpSecret),
    eventIdHeader: 'same_header_should_not_collide',
    webhookSecretOverride: rzpSecret,
  });
  assert.equal(rfnd1a.ok && rfnd1Retry.ok && rfnd2.ok, true);
  if (rfnd1a.ok && rfnd1Retry.ok && rfnd2.ok) {
    assert.equal(rfnd1a.event.action.kind, 'refund');
    assert.equal(rfnd1Retry.event.action.kind, 'refund');
    assert.equal(rfnd2.event.action.kind, 'refund');
    assert.equal(rfnd1a.event.action.webhookEventId, rfnd1Retry.event.action.webhookEventId);
    assert.notEqual(rfnd1a.event.action.webhookEventId, rfnd2.event.action.webhookEventId);
  }
  console.log('  ✅ PASS: 12. Razorpay deduplication key derived from signed raw body & entities (ignores unsigned eventId header)');

  console.log('================================================================');
  console.log('PLATFORM PAYMENTS TEST SUMMARY: ALL 12 CHECKS PASSED');
  console.log('================================================================');
}

runTests().catch((err) => {
  console.error('Fatal error in platformPayments test:', err);
  process.exit(1);
});
