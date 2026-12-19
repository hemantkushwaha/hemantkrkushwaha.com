import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  claimFreeProduct,
  createPlatformOrder,
  generatePlatformIdempotencyKey,
  getSafePlatformAuthErrorMessage,
  isSafeStripeCheckoutUrl,
  isValidRazorpayTestKeyId,
  PlatformApiError,
} from '../src/services/platformClient.js';

interface CapturedCall {
  url: string;
  init: RequestInit | undefined;
}

async function runTests() {
  console.log('================================================================');
  console.log('🧪 RUNNING PLATFORM FREE ENROLMENT & CHECKOUT CLIENT TESTS');
  console.log('================================================================');

  const originalFetch = globalThis.fetch;
  const calls: CapturedCall[] = [];

  const mockJsonFetch = (status: number, body: Record<string, unknown>) => {
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;
  };

  try {
    // 1. Idempotency key format matches backend /^[A-Za-z0-9._:-]{8,128}$/
    const freeKey = generatePlatformIdempotencyKey('free-prod1234');
    const orderKey = generatePlatformIdempotencyKey('ord-inr');
    assert.match(freeKey, /^[A-Za-z0-9._:-]{8,128}$/);
    assert.match(orderKey, /^[A-Za-z0-9._:-]{8,128}$/);
    assert.notEqual(freeKey, generatePlatformIdempotencyKey('free-prod1234'));
    console.log('  ✅ PASS: 1. generatePlatformIdempotencyKey matches backend validation regex');

    // 2. Free claim success & duplicate/idempotent replay
    mockJsonFetch(200, {
      claimed: true,
      orderId: 'ord-free-1',
      status: 'paid',
      entitlementId: 'ent-free-1',
      entitlementStatus: 'active',
      idempotentReplay: false,
    });
    const freeOk = await claimFreeProduct('prod-free-1', freeKey);
    assert.equal(freeOk.claimed, true);
    assert.equal(freeOk.status, 'paid');
    assert.equal(calls.at(-1)?.url, '/api/platform/products/prod-free-1/claim-free');
    assert.equal(calls.at(-1)?.init?.method, 'POST');
    assert.equal(calls.at(-1)?.init?.credentials, 'include');
    assert.deepEqual(JSON.parse(String(calls.at(-1)?.init?.body)), { idempotencyKey: freeKey });

    mockJsonFetch(200, {
      claimed: true,
      orderId: 'ord-free-1',
      status: 'paid',
      idempotentReplay: true,
    });
    const freeDup = await claimFreeProduct('prod-free-1', freeKey);
    assert.equal(freeDup.idempotentReplay, true);
    console.log('  ✅ PASS: 2. Free enrollment success and idempotent duplicate replay verified');

    // 3. Free claim failures (unverified, suspended, DB unavailable)
    mockJsonFetch(403, { code: 'EMAIL_NOT_VERIFIED', error: 'Verify email first.' });
    await assert.rejects(
      () => claimFreeProduct('prod-free-1', freeKey),
      (err: unknown) =>
        err instanceof PlatformApiError &&
        err.code === 'EMAIL_NOT_VERIFIED' &&
        getSafePlatformAuthErrorMessage(err).includes('verify your email')
    );

    mockJsonFetch(403, { code: 'ACCOUNT_SUSPENDED', error: 'Suspended.' });
    await assert.rejects(
      () => claimFreeProduct('prod-free-1', freeKey),
      (err: unknown) =>
        err instanceof PlatformApiError &&
        getSafePlatformAuthErrorMessage(err).toLowerCase().includes('suspended')
    );

    mockJsonFetch(503, { code: 'PLATFORM_DB_UNAVAILABLE', error: 'DB missing.' });
    await assert.rejects(
      () => claimFreeProduct('prod-free-1', freeKey),
      (err: unknown) => err instanceof PlatformApiError && err.status === 503
    );
    console.log('  ✅ PASS: 3. Free claim error states (unverified, suspended, 503 DB unavailable) verified');

    // 4. Paid order creation INR (Razorpay test mode) — ignores client price fields
    const sampleInrOrder = {
      id: 'ord-inr-1',
      orderNumber: 'HKKO-20261219-INR12345',
      authUserId: 'user-1',
      productId: 'prod-paid-1',
      environment: 'test',
      gateway: 'razorpay',
      currency: 'INR',
      amountMinor: 99900,
      taxAmountMinor: 0,
      totalAmountMinor: 99900,
      refundedAmountMinor: 0,
      status: 'pending',
      requiresFacultyReview: false,
      reviewNote: null,
      gatewayOrderId: 'order_test_123',
      gatewaySessionId: null,
      gatewayPaymentId: null,
      buyerNameSnapshot: 'Ada Lovelace',
      buyerEmailSnapshot: 'ada@example.com',
      buyerCountrySnapshot: 'IN',
      productTitleSnapshot: 'GenAI Certification',
      accessDurationDaysSnapshot: 180,
      paidAt: null,
      refundedAt: null,
      refundReason: null,
      createdAt: '2026-12-19T00:00:00Z',
      updatedAt: '2026-12-19T00:00:00Z',
    };
    mockJsonFetch(201, {
      order: sampleInrOrder,
      paymentMode: 'test',
      checkout: {
        gateway: 'razorpay',
        keyId: 'rzp_test_ABC123',
        razorpayOrderId: 'order_test_123',
        amountMinor: 99900,
        currency: 'INR',
      },
    });
    const inrRes = await createPlatformOrder({
      productId: 'prod-paid-1',
      currency: 'INR',
      idempotencyKey: orderKey,
      ...({ amountMinor: 1, price: 0, gateway: 'free' } as Record<string, unknown>),
    });
    assert.equal(calls.at(-1)?.url, '/api/platform/orders');
    assert.equal(calls.at(-1)?.init?.method, 'POST');
    assert.equal(calls.at(-1)?.init?.credentials, 'include');
    assert.deepEqual(JSON.parse(String(calls.at(-1)?.init?.body)), {
      productId: 'prod-paid-1',
      currency: 'INR',
      idempotencyKey: orderKey,
    });
    assert.equal(inrRes.paymentMode, 'test');
    assert.equal(inrRes.checkout?.gateway, 'razorpay');
    console.log('  ✅ PASS: 4. INR Razorpay test order creation strips non-contract fields and uses credentials: include');

    // 5. Paid order creation USD (Stripe test mode)
    mockJsonFetch(201, {
      order: { ...sampleInrOrder, id: 'ord-usd-1', gateway: 'stripe', currency: 'USD', totalAmountMinor: 1900 },
      paymentMode: 'test',
      checkout: {
        gateway: 'stripe',
        sessionId: 'cs_test_123',
        checkoutUrl: 'https://checkout.stripe.com/c/pay/cs_test_123',
        amountMinor: 1900,
        currency: 'USD',
      },
    });
    const usdRes = await createPlatformOrder({
      productId: 'prod-paid-1',
      currency: 'USD',
      idempotencyKey: generatePlatformIdempotencyKey('ord-usd'),
    });
    assert.equal(usdRes.checkout?.gateway, 'stripe');
    console.log('  ✅ PASS: 5. USD Stripe test order creation verified');

    // 6. Idempotent order replay (200, no checkout object) & conflict (409)
    mockJsonFetch(200, {
      order: sampleInrOrder,
      paymentMode: 'test',
      idempotentReplay: true,
    });
    const replayRes = await createPlatformOrder({
      productId: 'prod-paid-1',
      currency: 'INR',
      idempotencyKey: orderKey,
    });
    assert.equal(replayRes.idempotentReplay, true);
    assert.equal(replayRes.checkout, undefined);

    mockJsonFetch(409, { code: 'IDEMPOTENCY_KEY_CONFLICT', error: 'Conflict' });
    await assert.rejects(
      () => createPlatformOrder({ productId: 'prod-paid-1', currency: 'USD', idempotencyKey: orderKey }),
      (err: unknown) => err instanceof PlatformApiError && err.code === 'IDEMPOTENCY_KEY_CONFLICT'
    );
    console.log('  ✅ PASS: 6. Idempotent order replay and 409 conflict handled safely');

    // 7. Strict test-mode gateway key & redirect URL guards
    assert.equal(isValidRazorpayTestKeyId('rzp_test_123456'), true);
    assert.equal(isValidRazorpayTestKeyId('rzp_live_123456'), false);
    assert.equal(isValidRazorpayTestKeyId('rzp_test_'), false);
    assert.equal(isValidRazorpayTestKeyId(''), false);

    assert.equal(isSafeStripeCheckoutUrl('https://checkout.stripe.com/c/pay/cs_test_123'), true);
    assert.equal(isSafeStripeCheckoutUrl('http://checkout.stripe.com/c/pay/cs_test_123'), false);
    assert.equal(isSafeStripeCheckoutUrl('https://evil.example/checkout.stripe.com'), false);
    assert.equal(isSafeStripeCheckoutUrl('javascript:alert(1)'), false);
    console.log('  ✅ PASS: 7. Razorpay rzp_test_* prefix and Stripe HTTPS host allowlist verified');

    // 8. Gateway misconfiguration & live-mode rejection error mappings
    const unconfiguredCodes = [
      'RAZORPAY_NOT_CONFIGURED',
      'STRIPE_NOT_CONFIGURED',
      'LIVE_MODE_DISABLED',
      'LIVE_CREDENTIAL_REJECTED',
      'CURRENCY_NOT_ENABLED_FOR_PRODUCT',
    ];
    for (const code of unconfiguredCodes) {
      const msg = getSafePlatformAuthErrorMessage(new PlatformApiError(503, code, 'internal'));
      assert.ok(msg.length > 10 && msg !== 'internal');
    }
    console.log('  ✅ PASS: 8. Gateway config & live-mode rejection messages sanitized');

    // 9. Static audit: zero live keys, zero secrets, zero LMS imports, zero browser storage, routes wired
    const phase2eFiles = [
      'src/services/platformCheckoutLauncher.ts',
      'src/components/platform/ProductCheckoutPanel.tsx',
      'src/pages/platform/PlatformOrderStatusPage.tsx',
      'src/pages/platform/ProductDetailPage.tsx',
    ];
    for (const rel of phase2eFiles) {
      const raw = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
      const code = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      assert.doesNotMatch(code, /rzp_live_|sk_live_|pk_live_|keySecret|PLATFORM_STRIPE_SECRET_KEY|PLATFORM_RAZORPAY_KEY_SECRET/);
      assert.doesNotMatch(code, /LmsAuthContext|useLmsAuth|\/api\/lms/);
      assert.doesNotMatch(code, /localStorage|sessionStorage|window\.open|window\.alert|dangerouslySetInnerHTML/);
    }
    const appSrc = fs.readFileSync(path.join(process.cwd(), 'src/App.tsx'), 'utf8');
    assert.match(appSrc, /path\.startsWith\('\/paid-services\/orders\/'\)/);
    assert.match(appSrc, /path\.startsWith\('\/learn\/orders\/'\)/);
    assert.match(appSrc, /<PlatformOrderStatusPage orderId=\{decodedOrderId\}/);
    console.log('  ✅ PASS: 9. Static security audit & /paid-services/orders + /learn/orders route wiring passed');
  } finally {
    globalThis.fetch = originalFetch;
  }

  console.log('================================================================');
  console.log('PLATFORM CHECKOUT CLIENT TEST SUMMARY: ALL 9 CHECKS PASSED');
  console.log('================================================================');
}

runTests().catch((err) => {
  console.error('Fatal error in platformCheckoutClient test:', err);
  process.exit(1);
});
