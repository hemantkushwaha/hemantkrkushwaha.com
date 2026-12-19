import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  fetchPlatformAuthMe,
  fetchPlatformAuthStatus,
  getSafePlatformAuthErrorMessage,
  isPlatformSessionExpiredError,
  loginPlatformLearner,
  logoutPlatformLearner,
  PlatformApiError,
  refreshPlatformSession,
  registerPlatformLearner,
  resendPlatformConfirmation,
  sanitizePlatformReturnPath,
  updatePlatformLearnerProfile,
  verifyPlatformEmail,
} from '../src/services/platformClient.js';

interface CapturedCall {
  url: string;
  init: RequestInit | undefined;
}

async function runTests() {
  console.log('================================================================');
  console.log('🧪 RUNNING PLATFORM LEARNER AUTH CLIENT & ISOLATION TESTS');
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
    // 1. GET /api/platform/auth/status
    mockJsonFetch(200, {
      configured: true,
      paymentMode: 'test',
      supportedCurrencies: ['INR', 'USD'],
      emailConfirmationRequired: true,
    });
    const status = await fetchPlatformAuthStatus();
    assert.equal(status.configured, true);
    assert.equal(status.emailConfirmationRequired, true);
    assert.equal(calls.at(-1)?.url, '/api/platform/auth/status');
    assert.equal(calls.at(-1)?.init?.method, 'GET');
    assert.equal(calls.at(-1)?.init?.credentials, 'include');
    console.log('  ✅ PASS: 1. fetchPlatformAuthStatus calls GET /api/platform/auth/status with credentials: include');

    // 2. GET /api/platform/auth/me strips missingConfigVars
    mockJsonFetch(200, {
      authenticated: false,
      configured: false,
      missingConfigVars: ['SECRET_INTERNAL_VAR'],
      role: null,
      profile: null,
      faculty: null,
    });
    const me = await fetchPlatformAuthMe();
    assert.equal(me.authenticated, false);
    assert.equal(me.configured, false);
    assert.equal('missingConfigVars' in me, false);
    assert.equal(calls.at(-1)?.url, '/api/platform/auth/me');
    assert.equal(calls.at(-1)?.init?.credentials, 'include');
    console.log('  ✅ PASS: 2. fetchPlatformAuthMe calls GET /api/platform/auth/me and strips internal config vars');

    // 3. POST /api/platform/auth/register sends exact DTO (no confirmPassword)
    mockJsonFetch(201, {
      registered: true,
      requiresEmailVerification: true,
      profile: {
        id: 'prof-1',
        authUserId: 'user-1',
        fullName: 'Ada Lovelace',
        email: 'ada@example.com',
        countryCode: 'GB',
        preferredCurrency: 'USD',
        accountStatus: 'pending_verification',
        emailVerified: false,
        createdAt: '2026-12-19T00:00:00Z',
        updatedAt: '2026-12-19T00:00:00Z',
      },
      message: 'Please check your email.',
    });
    const reg = await registerPlatformLearner({
      fullName: '  Ada Lovelace  ',
      email: '  Ada@Example.com ',
      password: 'Password123!',
      countryCode: 'gb',
      preferredCurrency: 'USD',
    });
    assert.equal(reg.requiresEmailVerification, true);
    assert.equal(calls.at(-1)?.url, '/api/platform/auth/register');
    assert.equal(calls.at(-1)?.init?.method, 'POST');
    assert.equal(calls.at(-1)?.init?.credentials, 'include');
    const regBody = JSON.parse(String(calls.at(-1)?.init?.body)) as Record<string, unknown>;
    assert.equal(regBody.fullName, 'Ada Lovelace');
    assert.equal(regBody.email, 'ada@example.com');
    assert.equal(regBody.countryCode, 'GB');
    assert.equal(regBody.preferredCurrency, 'USD');
    assert.equal('confirmPassword' in regBody, false);
    console.log('  ✅ PASS: 3. registerPlatformLearner sends exact normalized register DTO');

    // 4. POST /api/platform/auth/verify-email (both tokenHash and OTP code modes)
    mockJsonFetch(200, {
      verified: true,
      sessionEstablished: true,
      profile: {
        id: 'prof-1',
        authUserId: 'user-1',
        fullName: 'Ada Lovelace',
        email: 'ada@example.com',
        countryCode: 'GB',
        preferredCurrency: 'USD',
        accountStatus: 'active',
        emailVerified: true,
        createdAt: '2026-12-19T00:00:00Z',
        updatedAt: '2026-12-19T00:00:00Z',
      },
    });
    const vHash = await verifyPlatformEmail({ tokenHash: 'hash_abc123', type: 'email' });
    assert.equal(vHash.verified, true);
    assert.equal(calls.at(-1)?.url, '/api/platform/auth/verify-email');
    assert.equal(calls.at(-1)?.init?.credentials, 'include');
    assert.deepEqual(JSON.parse(String(calls.at(-1)?.init?.body)), {
      tokenHash: 'hash_abc123',
      type: 'email',
    });

    await verifyPlatformEmail({ email: 'Ada@Example.com', code: '123456', type: 'signup' });
    assert.deepEqual(JSON.parse(String(calls.at(-1)?.init?.body)), {
      email: 'ada@example.com',
      code: '123456',
      type: 'signup',
    });
    console.log('  ✅ PASS: 4. verifyPlatformEmail supports both tokenHash and OTP code flows');

    // 5. POST /api/platform/auth/resend-confirmation
    mockJsonFetch(200, { sent: true, message: 'Confirmation sent.' });
    const resend = await resendPlatformConfirmation('ADA@example.com');
    assert.equal(resend.sent, true);
    assert.equal(calls.at(-1)?.url, '/api/platform/auth/resend-confirmation');
    assert.equal(calls.at(-1)?.init?.credentials, 'include');
    assert.deepEqual(JSON.parse(String(calls.at(-1)?.init?.body)), { email: 'ada@example.com' });
    console.log('  ✅ PASS: 5. resendPlatformConfirmation calls POST /api/platform/auth/resend-confirmation');

    // 6. POST /api/platform/auth/login
    mockJsonFetch(200, {
      authenticated: true,
      role: 'learner',
      profile: {
        id: 'prof-1',
        authUserId: 'user-1',
        fullName: 'Ada Lovelace',
        email: 'ada@example.com',
        countryCode: 'GB',
        preferredCurrency: 'USD',
        accountStatus: 'active',
        emailVerified: true,
        createdAt: '2026-12-19T00:00:00Z',
        updatedAt: '2026-12-19T00:00:00Z',
      },
      faculty: null,
    });
    const loginRes = await loginPlatformLearner('ADA@example.com', 'Password123!');
    assert.equal(loginRes.authenticated, true);
    assert.equal(calls.at(-1)?.url, '/api/platform/auth/login');
    assert.equal(calls.at(-1)?.init?.method, 'POST');
    assert.equal(calls.at(-1)?.init?.credentials, 'include');
    assert.deepEqual(JSON.parse(String(calls.at(-1)?.init?.body)), {
      email: 'ada@example.com',
      password: 'Password123!',
    });
    console.log('  ✅ PASS: 6. loginPlatformLearner calls POST /api/platform/auth/login with credentials: include');

    // 7. POST /api/platform/auth/refresh sends no JS token
    mockJsonFetch(200, {
      authenticated: true,
      role: 'learner',
      profile: null,
      faculty: null,
    });
    await refreshPlatformSession();
    assert.equal(calls.at(-1)?.url, '/api/platform/auth/refresh');
    assert.equal(calls.at(-1)?.init?.method, 'POST');
    assert.equal(calls.at(-1)?.init?.credentials, 'include');
    assert.deepEqual(JSON.parse(String(calls.at(-1)?.init?.body)), {});
    console.log('  ✅ PASS: 7. refreshPlatformSession relies exclusively on HttpOnly refresh cookie');

    // 8. POST /api/platform/auth/logout
    mockJsonFetch(200, { loggedOut: true });
    const logoutRes = await logoutPlatformLearner();
    assert.equal(logoutRes.loggedOut, true);
    assert.equal(calls.at(-1)?.url, '/api/platform/auth/logout');
    assert.equal(calls.at(-1)?.init?.method, 'POST');
    assert.equal(calls.at(-1)?.init?.credentials, 'include');
    console.log('  ✅ PASS: 8. logoutPlatformLearner calls POST /api/platform/auth/logout with credentials: include');

    // 9. PATCH /api/platform/auth/profile strictly forwards supported fields only
    mockJsonFetch(200, {
      profile: {
        id: 'prof-1',
        authUserId: 'user-1',
        fullName: 'Ada Byron',
        email: 'ada@example.com',
        countryCode: 'US',
        preferredCurrency: 'USD',
        accountStatus: 'active',
        emailVerified: true,
        createdAt: '2026-12-19T00:00:00Z',
        updatedAt: '2026-12-19T00:00:00Z',
      },
    });
    const patched = await updatePlatformLearnerProfile({
      fullName: '  Ada Byron ',
      countryCode: 'us',
      preferredCurrency: 'USD',
      ...({ email: 'evil@example.com', role: 'admin' } as Record<string, unknown>),
    });
    assert.equal(patched.profile.fullName, 'Ada Byron');
    assert.equal(calls.at(-1)?.url, '/api/platform/auth/profile');
    assert.equal(calls.at(-1)?.init?.method, 'PATCH');
    assert.equal(calls.at(-1)?.init?.credentials, 'include');
    assert.deepEqual(JSON.parse(String(calls.at(-1)?.init?.body)), {
      fullName: 'Ada Byron',
      countryCode: 'US',
      preferredCurrency: 'USD',
    });
    console.log('  ✅ PASS: 9. updatePlatformLearnerProfile forwards only fullName, countryCode, preferredCurrency');

    // 10. Error sanitization, session-expiry detection & open-redirect guard
    mockJsonFetch(500, {
      code: 'INTERNAL_SERVER_ERROR',
      error: 'SELECT * FROM secret_table failed at pg_pool.ts:42',
    });
    let err500: unknown;
    try {
      await loginPlatformLearner('ada@example.com', 'Password123!');
    } catch (err) {
      err500 = err;
    }
    assert.ok(err500 instanceof PlatformApiError);
    assert.equal(err500.message, 'Unable to sign in right now. Please try again.');
    assert.equal(
      getSafePlatformAuthErrorMessage(err500, 'Fallback safe message.'),
      'Fallback safe message.'
    );

    assert.equal(
      isPlatformSessionExpiredError(new PlatformApiError(401, 'UNAUTHORIZED', 'Expired')),
      true
    );
    assert.equal(
      isPlatformSessionExpiredError(new PlatformApiError(403, 'ACCOUNT_SUSPENDED', 'Suspended')),
      false
    );

    assert.equal(sanitizePlatformReturnPath('https://evil.example/phish'), '/paid-services');
    assert.equal(sanitizePlatformReturnPath('//evil.example/phish'), '/paid-services');
    assert.equal(sanitizePlatformReturnPath('/student/login'), '/paid-services');
    assert.equal(sanitizePlatformReturnPath('/paid-services/login'), '/paid-services/account');
    assert.equal(
      sanitizePlatformReturnPath('/paid-services/product/genai-cert'),
      '/paid-services/product/genai-cert'
    );
    console.log('  ✅ PASS: 10. 500 internal error sanitization, session expiry check & return path guard verified');

    // 11. Static isolation & storage security audit on all Phase 2C files
    const phase2cFiles = [
      'src/services/platformClient.ts',
      'src/context/PlatformAuthContext.tsx',
      'src/components/platform/PlatformAuthBar.tsx',
      'src/pages/platform/PlatformLoginPage.tsx',
      'src/pages/platform/PlatformRegisterPage.tsx',
      'src/pages/platform/PlatformVerifyEmailPage.tsx',
      'src/pages/platform/PlatformAccountPage.tsx',
    ];

    for (const rel of phase2cFiles) {
      const raw = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
      const content = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      assert.doesNotMatch(content, /LmsAuthContext|useLmsAuth/, `${rel} must not reference LmsAuthContext`);
      assert.doesNotMatch(content, /StudentLoginPage|FacultyLoginPage/, `${rel} must not reference LMS login pages`);
      assert.doesNotMatch(content, /\/api\/lms/, `${rel} must not call /api/lms/* endpoints`);
      assert.doesNotMatch(content, /localStorage|sessionStorage/, `${rel} must not use browser storage for auth`);
      assert.doesNotMatch(content, /dangerouslySetInnerHTML|\.innerHTML/, `${rel} must not inject raw HTML`);
    }

    const appSrc = fs.readFileSync(path.join(process.cwd(), 'src/App.tsx'), 'utf8');
    assert.match(appSrc, /path === '\/paid-services\/login'/);
    assert.match(appSrc, /path === '\/paid-services\/register'/);
    assert.match(appSrc, /path === '\/paid-services\/verify'/);
    assert.match(appSrc, /path === '\/learn\/verify-email'/);
    assert.match(appSrc, /path === '\/paid-services\/account'/);
    assert.match(appSrc, /<PlatformAuthProvider>/);
    console.log('  ✅ PASS: 11. Static isolation audit passed (zero LMS coupling, zero browser storage, all routes wired)');
  } finally {
    globalThis.fetch = originalFetch;
  }

  console.log('================================================================');
  console.log('PLATFORM AUTH CLIENT TEST SUMMARY: ALL 11 CHECKS PASSED');
  console.log('================================================================');
}

runTests().catch((err) => {
  console.error('Fatal error in platformAuthClient test:', err);
  process.exit(1);
});
