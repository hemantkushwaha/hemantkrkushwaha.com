import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  fetchLearnerCertificates,
  fetchLearnerEntitlements,
  fetchLearnerOrderById,
  fetchLearnerOrders,
  fetchResourceAccess,
  getCertificateVerifyApiUrl,
  getEffectiveEntitlementStatus,
  getEntitlementStatusLabel,
  getOrderStatusLabel,
  isEntitlementActiveNow,
  isSafeSignedAccessUrl,
  PlatformApiError,
} from '../src/services/platformClient.js';

interface CapturedCall {
  url: string;
  init: RequestInit | undefined;
}

async function runTests() {
  console.log('================================================================');
  console.log('🧪 RUNNING PLATFORM LEARNER DASHBOARD CLIENT TESTS (MOCKED)');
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
    // 1. GET /api/platform/entitlements
    mockJsonFetch(200, {
      entitlements: [
        {
          id: 'ent-1',
          authUserId: 'user-1',
          productId: 'prod-1',
          status: 'active',
          sourceOrderId: 'ord-1',
          lastOrderId: 'ord-1',
          renewalCount: 0,
          grantedAt: '2026-12-01T00:00:00Z',
          expiresAt: '2027-12-01T00:00:00Z',
          revokedAt: null,
          revokeReason: null,
          updatedAt: '2026-12-01T00:00:00Z',
          product: {
            id: 'prod-1',
            slug: 'genai-cert',
            title: 'GenAI Certification',
            productType: 'certification_exam',
            grantsCertificate: true,
          },
        },
      ],
    });
    const entitlements = await fetchLearnerEntitlements();
    assert.equal(entitlements.length, 1);
    assert.equal(entitlements[0].product?.slug, 'genai-cert');
    assert.equal(calls.at(-1)?.url, '/api/platform/entitlements');
    assert.equal(calls.at(-1)?.init?.method, 'GET');
    assert.equal(calls.at(-1)?.init?.credentials, 'include');
    console.log('  ✅ PASS: 1. fetchLearnerEntitlements calls GET /api/platform/entitlements with credentials: include');

    // 2. GET /api/platform/resources/:resourceId/access enforces safe DTO & HTTPS signed URL
    mockJsonFetch(200, {
      access: {
        resourceId: 'res-1',
        title: 'Study Workbook',
        resourceType: 'workbook',
        mimeType: 'application/pdf',
        signedUrl: 'https://example.supabase.co/storage/v1/object/sign/bucket/item?token=abc',
        expiresInSeconds: 120,
        viewOnly: true,
        storageObjectPath: 'paid-platform/should-never-forward.pdf',
      },
    });
    const access = await fetchResourceAccess('res-1');
    assert.equal(calls.at(-1)?.url, '/api/platform/resources/res-1/access');
    assert.equal(calls.at(-1)?.init?.credentials, 'include');
    assert.equal(access.viewOnly, true);
    assert.equal('storageObjectPath' in access, false);
    console.log('  ✅ PASS: 2. fetchResourceAccess returns safe signed-link DTO and strips unexpected fields');

    // 3. Rejects insecure / javascript: signed URLs
    mockJsonFetch(200, {
      access: {
        resourceId: 'res-bad',
        title: 'Bad Resource',
        resourceType: 'pdf',
        mimeType: 'application/pdf',
        signedUrl: 'javascript:alert(1)',
        expiresInSeconds: 120,
        viewOnly: true,
      },
    });
    let badUrlErr: unknown;
    try {
      await fetchResourceAccess('res-bad');
    } catch (err) {
      badUrlErr = err;
    }
    assert.ok(badUrlErr instanceof PlatformApiError);
    assert.equal(badUrlErr.code, 'INVALID_RESOURCE_ACCESS');
    assert.equal(isSafeSignedAccessUrl('https://cdn.example.com/file.pdf'), true);
    assert.equal(isSafeSignedAccessUrl('http://insecure.example.com/file.pdf'), false);
    assert.equal(isSafeSignedAccessUrl('javascript:alert(1)'), false);
    console.log('  ✅ PASS: 3. Non-HTTPS signed resource URLs are rejected fail-closed');

    // 4. GET /api/platform/orders & GET /api/platform/orders/:orderId
    mockJsonFetch(200, {
      orders: [
        {
          id: 'ord-1',
          orderNumber: 'HKKO-20261219-ABCD1234',
          authUserId: 'user-1',
          productId: 'prod-1',
          environment: 'test',
          gateway: 'razorpay',
          currency: 'INR',
          amountMinor: 99900,
          taxAmountMinor: 0,
          totalAmountMinor: 99900,
          refundedAmountMinor: 0,
          status: 'paid',
          requiresFacultyReview: false,
          reviewNote: null,
          gatewayOrderId: 'order_123',
          gatewaySessionId: null,
          gatewayPaymentId: 'pay_123',
          buyerNameSnapshot: 'Ada Lovelace',
          buyerEmailSnapshot: 'ada@example.com',
          buyerCountrySnapshot: 'IN',
          productTitleSnapshot: 'GenAI Certification',
          accessDurationDaysSnapshot: 180,
          paidAt: '2026-12-19T00:00:00Z',
          refundedAt: null,
          refundReason: null,
          createdAt: '2026-12-19T00:00:00Z',
          updatedAt: '2026-12-19T00:00:00Z',
        },
      ],
    });
    const orders = await fetchLearnerOrders();
    assert.equal(orders.length, 1);
    assert.equal(calls.at(-1)?.url, '/api/platform/orders');
    assert.equal(calls.at(-1)?.init?.credentials, 'include');

    mockJsonFetch(200, { order: orders[0] });
    const singleOrder = await fetchLearnerOrderById('ord-1');
    assert.equal(singleOrder.orderNumber, 'HKKO-20261219-ABCD1234');
    assert.equal(calls.at(-1)?.url, '/api/platform/orders/ord-1');
    assert.equal(calls.at(-1)?.init?.credentials, 'include');
    assert.equal(getOrderStatusLabel('partially_refunded'), 'Partially Refunded');
    console.log('  ✅ PASS: 4. fetchLearnerOrders and fetchLearnerOrderById match backend contracts');

    // 5. GET /api/platform/certificates & public verification URL helper
    mockJsonFetch(200, {
      certificates: [
        {
          id: 'cert-1',
          certificateCode: 'HKK-ABCD-2345-WXYZ',
          authUserId: 'user-1',
          productId: 'prod-1',
          assessmentId: 'asmt-1',
          attemptId: 'att-1',
          learnerNameSnapshot: 'Ada Lovelace',
          productTitleSnapshot: 'GenAI Certification',
          scorePercentage: 88,
          status: 'valid',
          issuedAt: '2026-12-19T00:00:00Z',
          revokedAt: null,
          revokeReason: null,
        },
      ],
    });
    const certs = await fetchLearnerCertificates();
    assert.equal(certs.length, 1);
    assert.equal(calls.at(-1)?.url, '/api/platform/certificates');
    assert.equal(calls.at(-1)?.init?.credentials, 'include');
    assert.equal(
      getCertificateVerifyApiUrl('hkk-abcd-2345-wxyz'),
      '/api/platform/certificates/verify/HKK-ABCD-2345-WXYZ'
    );
    console.log('  ✅ PASS: 5. fetchLearnerCertificates and public verify endpoint helper verified');

    // 6. Effective entitlement expiry calculation
    const now = Date.parse('2026-12-19T12:00:00Z');
    assert.equal(isEntitlementActiveNow({ status: 'active', expiresAt: null }, now), true);
    assert.equal(
      isEntitlementActiveNow({ status: 'active', expiresAt: '2026-12-20T00:00:00Z' }, now),
      true
    );
    assert.equal(
      getEffectiveEntitlementStatus({ status: 'active', expiresAt: '2026-12-18T00:00:00Z' }, now),
      'expired'
    );
    assert.equal(
      getEffectiveEntitlementStatus({ status: 'revoked', expiresAt: null }, now),
      'revoked'
    );
    assert.equal(getEntitlementStatusLabel('expired'), 'Expired');
    console.log('  ✅ PASS: 6. Effective entitlement status & expiry calculations verified');

    // 7. Static isolation & route wiring check
    const rawDashboard = fs.readFileSync(
      path.join(process.cwd(), 'src/pages/platform/PlatformDashboardPage.tsx'),
      'utf8'
    );
    const dashboardCode = rawDashboard.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    assert.doesNotMatch(dashboardCode, /LmsAuthContext|useLmsAuth|\/api\/lms/);
    assert.doesNotMatch(dashboardCode, /localStorage|sessionStorage|window\.open|dangerouslySetInnerHTML/);
    assert.doesNotMatch(dashboardCode, /method:\s*['"]POST['"]/);
    const appSrc = fs.readFileSync(path.join(process.cwd(), 'src/App.tsx'), 'utf8');
    assert.match(appSrc, /path === '\/paid-services\/dashboard'/);
    assert.match(appSrc, /<PlatformDashboardPage \/>/);
    console.log('  ✅ PASS: 7. Dashboard static isolation check & App.tsx route wiring verified');
  } finally {
    globalThis.fetch = originalFetch;
  }

  console.log('================================================================');
  console.log('PLATFORM DASHBOARD CLIENT TEST SUMMARY: ALL 7 CHECKS PASSED');
  console.log('================================================================');
}

runTests().catch((err) => {
  console.error('Fatal error in platformDashboardClient test:', err);
  process.exit(1);
});
