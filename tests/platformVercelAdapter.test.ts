import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import platformCatchAllHandler from '../api/platform/[...path].js';
import {
  config as rzpConfig,
  handleRazorpayWebhookRequest,
} from '../api/platform/webhooks/razorpay.js';
import {
  config as stripeConfig,
  handleStripeWebhookRequest,
} from '../api/platform/webhooks/stripe.js';

function createMockRes() {
  const res = new EventEmitter() as any;
  res.statusCode = 200;
  res.headers = new Map<string, string>();
  res.bodyChunks = [] as Buffer[];
  res.headersSent = false;

  res.setHeader = (key: string, val: unknown) => {
    res.headers.set(String(key).toLowerCase(), String(val));
  };
  res.getHeader = (key: string) => res.headers.get(String(key).toLowerCase());
  res.status = (code: number) => {
    res.statusCode = code;
    return res;
  };
  res.json = (payload: unknown) => {
    res.headersSent = true;
    res.setHeader('content-type', 'application/json');
    res.bodyChunks.push(Buffer.from(JSON.stringify(payload)));
    res.emit('finish');
    return res;
  };
  res.end = (chunk?: Buffer | string) => {
    res.headersSent = true;
    if (chunk) {
      res.bodyChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    }
    res.emit('finish');
    return res;
  };
  res.getJson = () => {
    const raw = Buffer.concat(res.bodyChunks).toString('utf8');
    return raw ? JSON.parse(raw) : null;
  };
  return res;
}

function createMockRawReq(method: string, rawBody: Buffer, headers: Record<string, string> = {}) {
  const req = new EventEmitter() as any;
  req.method = method;
  req.headers = headers;
  process.nextTick(() => {
    if (rawBody.length > 0) req.emit('data', rawBody);
    req.emit('end');
  });
  return req;
}

async function runTests() {
  console.log('================================================================');
  console.log('🧪 RUNNING PLATFORM VERCEL ADAPTER TESTS');
  console.log('================================================================');

  // 1. Standalone webhook configs disable bodyParser
  assert.equal(rzpConfig.api.bodyParser, false);
  assert.equal(stripeConfig.api.bodyParser, false);
  console.log('  ✅ PASS: 1. Both webhook Vercel handlers export bodyParser: false');

  // 2. Catch-all normalizes synthetic Vercel path param and serves /auth/status
  const statusReq = new EventEmitter() as any;
  statusReq.method = 'GET';
  statusReq.url = '/api/platform/[...path]?path=auth&path=status';
  statusReq.query = { path: ['auth', 'status'] };
  statusReq.headers = { host: 'www.hemantkrkushwaha.com' };
  const statusRes = createMockRes();
  await platformCatchAllHandler(statusReq, statusRes);
  assert.equal(statusRes.statusCode, 200);
  const statusJson = statusRes.getJson();
  assert.equal(statusJson.paymentMode, 'test');
  assert.deepEqual(statusJson.supportedCurrencies, ['INR', 'USD']);
  console.log('  ✅ PASS: 2. Catch-all normalizes Vercel [...path] query and returns /auth/status');

  // 3. Catch-all refuses /api/platform/webhooks/* defensively
  const blockedWebhookReq = new EventEmitter() as any;
  blockedWebhookReq.method = 'POST';
  blockedWebhookReq.url = '/api/platform/webhooks/stripe';
  blockedWebhookReq.headers = { 'content-type': 'application/json' };
  blockedWebhookReq.body = { forged: true };
  const blockedWebhookRes = createMockRes();
  await platformCatchAllHandler(blockedWebhookReq, blockedWebhookRes);
  assert.equal(blockedWebhookRes.statusCode, 404);
  assert.equal(blockedWebhookRes.getJson().code, 'WEBHOOK_ROUTE_ISOLATED');
  console.log('  ✅ PASS: 3. Catch-all rejects /api/platform/webhooks/* defensively');

  // 4. Non-POST returns 405 Method Not Allowed
  const rzpGetRes = createMockRes();
  await handleRazorpayWebhookRequest(createMockRawReq('GET', Buffer.alloc(0)), rzpGetRes);
  assert.equal(rzpGetRes.statusCode, 405);
  assert.equal(rzpGetRes.getHeader('allow'), 'POST');

  const stripeGetRes = createMockRes();
  await handleStripeWebhookRequest(createMockRawReq('GET', Buffer.alloc(0)), stripeGetRes);
  assert.equal(stripeGetRes.statusCode, 405);
  console.log('  ✅ PASS: 4. Webhook handlers reject non-POST with 405');

  // 5. Oversized payload (> 1 MB) returns 413
  const oversized = Buffer.alloc(1024 * 1024 + 16, 0x41);
  const rzpBigRes = createMockRes();
  await handleRazorpayWebhookRequest(createMockRawReq('POST', oversized), rzpBigRes);
  assert.equal(rzpBigRes.statusCode, 413);

  const stripeBigRes = createMockRes();
  await handleStripeWebhookRequest(createMockRawReq('POST', oversized), stripeBigRes);
  assert.equal(stripeBigRes.statusCode, 413);
  console.log('  ✅ PASS: 5. Webhook handlers enforce 1 MB raw stream cap with 413');

  // 6. Invalid HMAC returns 400
  const rawPayload = Buffer.from(JSON.stringify({ event: 'payment.captured' }), 'utf8');
  const rzpBadRes = createMockRes();
  await handleRazorpayWebhookRequest(
    createMockRawReq('POST', rawPayload, { 'x-razorpay-signature': 'a'.repeat(64) }),
    rzpBadRes,
    { webhookSecretOverride: 'whsec_test_1234' }
  );
  assert.equal(rzpBadRes.statusCode, 400);

  // 7. Valid raw-body whitespace-preserved HMAC succeeds
  const rawSpaced = Buffer.from('{  "id": "evt_1", "type": "unknown.event", "livemode": false, "data": { "object": { "id": "obj_1" } }  }', 'utf8');
  const ts = Math.floor(Date.now() / 1000);
  const secret = 'whsec_stripe_raw_test';
  const sig = crypto
    .createHmac('sha256', secret)
    .update(Buffer.concat([Buffer.from(`${ts}.`), rawSpaced]))
    .digest('hex');
  const stripeOkRes = createMockRes();
  await handleStripeWebhookRequest(
    createMockRawReq('POST', rawSpaced, { 'stripe-signature': `t=${ts},v1=${sig}` }),
    stripeOkRes,
    { webhookSecretOverride: secret, nowSeconds: ts }
  );
  assert.equal(stripeOkRes.statusCode, 200);
  assert.equal(stripeOkRes.getJson().status, 'ignored');
  console.log('  ✅ PASS: 6. Raw-body whitespace preserved across Stripe webhook verification (400 bad / 200 valid)');

  console.log('================================================================');
  console.log('PLATFORM VERCEL ADAPTER TEST SUMMARY: ALL 6 CHECKS PASSED');
  console.log('================================================================');
}

runTests().catch((err) => {
  console.error('Fatal error in platformVercelAdapter test:', err);
  process.exit(1);
});
