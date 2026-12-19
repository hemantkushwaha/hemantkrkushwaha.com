import assert from 'node:assert/strict';
import express from 'express';
import type { AddressInfo } from 'node:net';
import {
  createPlatformRouter,
  shouldUseSecureCookie,
} from '../src/server/routes/platformRoutes.js';
import {
  PLATFORM_COOKIE_PATH,
  PLATFORM_REFRESH_COOKIE,
  PLATFORM_SESSION_COOKIE,
  PLATFORM_SIGNED_URL_TTL_SECONDS,
} from '../src/server/services/platformConfig.js';
import {
  mapLearnerQuestionRow,
  mapPublicCertificateVerificationRow,
  mapResourceSafeRow,
  validatePlatformStoragePath,
} from '../src/server/services/platformStore.js';
import {
  isVerifiedWebhookEvent,
} from '../src/server/services/paymentGateways/types.js';
import { PlatformPgRepository } from '../src/server/services/platformPgRepository.js';

function createMockRepo(overrides: Partial<PlatformPgRepository> = {}): PlatformPgRepository {
  const base = {
    isConfigured: () => true,
    getMissingConfigVars: () => [],
    signUpLearner: async (params: any) => ({
      authUserId: '11111111-1111-4111-8111-111111111111',
      emailConfirmed: false,
      tokens: null,
      profile: {
        id: '22222222-2222-4222-8222-222222222222',
        authUserId: '11111111-1111-4111-8111-111111111111',
        fullName: params.fullName,
        email: params.email,
        countryCode: params.countryCode,
        preferredCurrency: params.preferredCurrency,
        accountStatus: 'pending_verification',
        emailVerified: false,
        createdAt: '2026-12-19T00:00:00Z',
        updatedAt: '2026-12-19T00:00:00Z',
      },
    }),
    verifyEmailOtpOrTokenHash: async () => ({
      authUserId: '11111111-1111-4111-8111-111111111111',
      tokens: { accessToken: 'tok_acc', refreshToken: 'tok_ref', expiresIn: 3600 },
      profile: {
        id: '22222222-2222-4222-8222-222222222222',
        authUserId: '11111111-1111-4111-8111-111111111111',
        fullName: 'Global Learner',
        email: 'learner@example.com',
        countryCode: 'US',
        preferredCurrency: 'USD',
        accountStatus: 'active',
        emailVerified: true,
        createdAt: '2026-12-19T00:00:00Z',
        updatedAt: '2026-12-19T00:00:00Z',
      },
    }),
    loginWithPassword: async () => ({
      user: {
        authUserId: '11111111-1111-4111-8111-111111111111',
        email: 'learner@example.com',
        emailConfirmedAt: '2026-12-19T00:01:00Z',
      },
      tokens: { accessToken: 'tok_acc', refreshToken: 'tok_ref', expiresIn: 3600 },
    }),
    authenticateBearerToken: async (token: string) => {
      if (token === 'learner_token') {
        return {
          authUserId: '11111111-1111-4111-8111-111111111111',
          email: 'learner@example.com',
          emailConfirmedAt: '2026-12-19T00:01:00Z',
        };
      }
      if (token === 'faculty_token') {
        return {
          authUserId: '99999999-9999-4999-8999-999999999999',
          email: 'faculty@example.com',
          emailConfirmedAt: '2026-12-19T00:01:00Z',
        };
      }
      throw new Error('Unauthorized');
    },
    getProfileByAuthUserId: async (uid: string) =>
      uid === '11111111-1111-4111-8111-111111111111'
        ? {
            id: '22222222-2222-4222-8222-222222222222',
            authUserId: uid,
            fullName: 'Global Learner',
            email: 'learner@example.com',
            countryCode: 'US',
            preferredCurrency: 'USD',
            accountStatus: 'active',
            emailVerified: true,
            createdAt: '2026-12-19T00:00:00Z',
            updatedAt: '2026-12-19T00:00:00Z',
          }
        : null,
    activatePendingProfileIfConfirmed: async (uid: string) => ({
      id: '22222222-2222-4222-8222-222222222222',
      authUserId: uid,
      fullName: 'Global Learner',
      email: 'learner@example.com',
      countryCode: 'US',
      preferredCurrency: 'USD',
      accountStatus: 'active',
      emailVerified: true,
      createdAt: '2026-12-19T00:00:00Z',
      updatedAt: '2026-12-19T00:00:00Z',
    }),
    findFacultyByAuthUserId: async (uid: string) =>
      uid === '99999999-9999-4999-8999-999999999999'
        ? {
            authUserId: uid,
            studentProfileId: '88888888-8888-4888-8888-888888888888',
            fullName: 'Dr. Faculty',
            email: 'faculty@example.com',
            role: 'faculty',
          }
        : null,
    revokeBearerToken: async () => true,
    updateLearnerProfile: async (uid: string, patch: any) => ({
      id: '22222222-2222-4222-8222-222222222222',
      authUserId: uid,
      fullName: patch.fullName ?? 'Global Learner',
      email: 'learner@example.com',
      countryCode: patch.countryCode ?? 'US',
      preferredCurrency: patch.preferredCurrency ?? 'USD',
      accountStatus: 'active',
      emailVerified: true,
      createdAt: '2026-12-19T00:00:00Z',
      updatedAt: '2026-12-19T00:00:00Z',
    }),
    listAllProductsAdmin: async () => [],
    getResourceWithPathInternal: async () => ({
      id: '33333333-3333-4333-8333-333333333333',
      productId: '44444444-4444-4444-8444-444444444444',
      title: 'Paid Study Guide',
      resourceType: 'pdf',
      mimeType: 'application/pdf',
      storageObjectPath: 'paid-platform/genai/guide.pdf',
      isPreview: false,
      isPublished: true,
    }),
    hasActiveEntitlement: async () => false,
    createSignedResourceAccess: async (resource: any) => ({
      resourceId: resource.id,
      title: resource.title,
      resourceType: resource.resourceType,
      mimeType: resource.mimeType,
      signedUrl: 'https://example.supabase.co/storage/v1/object/sign/content-files/paid-platform/genai/guide.pdf?token=abc',
      expiresInSeconds: PLATFORM_SIGNED_URL_TTL_SECONDS,
      viewOnly: true,
    }),
    verifyCertificatePublic: async () =>
      mapPublicCertificateVerificationRow({
        certificate_code: 'HKK-AB12-CD34-EF56',
        status: 'valid',
        learner_name_snapshot: 'Asha Rao',
        learner_email_snapshot: 'secret@example.com',
        product_title_snapshot: 'AI Systems Certification',
        score_percentage: 92.5,
        issued_at: '2026-12-19T00:00:00Z',
        revoked_at: null,
      }),
    ...overrides,
  };
  return base as unknown as PlatformPgRepository;
}

async function withServer(repo: PlatformPgRepository, fn: (baseUrl: string) => Promise<void>) {
  const app = express();
  app.use(express.json());
  app.use('/api/platform', createPlatformRouter({ repo }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

async function runTests() {
  console.log('================================================================');
  console.log('🧪 RUNNING PLATFORM SECURITY & ISOLATION TESTS (MOCKED)');
  console.log('================================================================');

  // 1. Cookie Secure policy
  const prevNodeEnv = process.env.NODE_ENV;
  const prevVercel = process.env.VERCEL;
  try {
    process.env.NODE_ENV = 'production';
    delete process.env.VERCEL;
    assert.equal(
      shouldUseSecureCookie({ secure: false, headers: {} } as any),
      true,
      'Cookies must be Secure in production even without x-forwarded-proto'
    );
    process.env.NODE_ENV = 'development';
    process.env.VERCEL = '1';
    assert.equal(
      shouldUseSecureCookie({ secure: false, headers: {} } as any),
      true,
      'Cookies must be Secure when VERCEL=1'
    );
    delete process.env.VERCEL;
    assert.equal(
      shouldUseSecureCookie({ secure: false, headers: { 'x-forwarded-proto': 'https' } } as any),
      true,
      'Cookies must be Secure on HTTPS forwarded requests'
    );
    assert.equal(
      shouldUseSecureCookie({ secure: false, headers: {} } as any),
      false,
      'Cookies may omit Secure only on plain local HTTP dev'
    );
    console.log('  ✅ PASS: 1. Cookie Secure flag enforced in prod/Vercel/HTTPS, relaxed only on local HTTP');
  } finally {
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
  }

  // 2. DTO stripping & storage path validation
  const safeResource = mapResourceSafeRow({
    id: 'r1',
    product_id: 'p1',
    title: 'Guide',
    resource_type: 'pdf',
    storage_object_path: 'paid-platform/secret/file.pdf',
    mime_type: 'application/pdf',
    sort_order: 1,
    is_preview: false,
    is_published: true,
    created_at: '2026-12-19T00:00:00Z',
  });
  assert.equal('storage_object_path' in safeResource, false);
  assert.equal('storageObjectPath' in safeResource, false);

  const safeQuestion = mapLearnerQuestionRow({
    id: 'q1',
    assessment_id: 'a1',
    question_order: 1,
    question_type: 'mcq',
    prompt: 'What is RAG?',
    options: ['A', 'B', 'C', 'D'],
    correct_option_index: 2,
    explanation: 'Secret explanation',
    marks: 1,
    topic_tag: 'RAG',
  });
  assert.equal('correctOptionIndex' in safeQuestion, false);
  assert.equal('explanation' in safeQuestion, false);

  assert.throws(() => validatePlatformStoragePath('academic/cse407/lecture1.pdf'));
  assert.throws(() => validatePlatformStoragePath('paid-platform/../academic/secret.pdf'));
  assert.equal(validatePlatformStoragePath('paid-platform/ai/guide.pdf'), 'paid-platform/ai/guide.pdf');
  console.log('  ✅ PASS: 2. DTOs omit storage paths & answer keys; storage validator blocks traversal/non-prefix');

  // 3. Branded VerifiedWebhookEvent runtime guard rejects plain spoofed objects
  assert.equal(
    isVerifiedWebhookEvent({
      gateway: 'stripe',
      environment: 'test',
      verifiedAt: new Date().toISOString(),
      action: { kind: 'settlement' },
    }),
    false,
    'Plain objects must never pass VerifiedWebhookEvent runtime guard'
  );
  console.log('  ✅ PASS: 3. Unbranded webhook objects rejected at runtime');

  // 4. HTTP route checks (auth, cookies, dual-mode verify, CSRF, spoofed headers, RBAC, cert privacy)
  await withServer(createMockRepo(), async (baseUrl) => {
    // 4a. Login sets separate platform_* cookies scoped to /api/platform
    const loginRes = await fetch(`${baseUrl}/api/platform/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-proto': 'https' },
      body: JSON.stringify({ email: 'learner@example.com', password: 'password123' }),
    });
    assert.equal(loginRes.status, 200);
    const setCookies = loginRes.headers.getSetCookie();
    assert.ok(setCookies.some((c) => c.startsWith(`${PLATFORM_SESSION_COOKIE}=`)));
    assert.ok(setCookies.some((c) => c.includes(`Path=${PLATFORM_COOKIE_PATH}`)));
    assert.ok(setCookies.some((c) => c.includes('HttpOnly')));
    assert.ok(setCookies.some((c) => c.includes('SameSite=Lax')));
    assert.ok(setCookies.some((c) => c.includes('Secure')));
    assert.equal(setCookies.some((c) => c.includes('lms_')), false);
    console.log('  ✅ PASS: 4. Platform login issues isolated HttpOnly, Secure, SameSite=Lax, Path=/api/platform cookies');

    // 4b. Dual-mode email verification (OTP + tokenHash)
    const otpRes = await fetch(`${baseUrl}/api/platform/auth/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'learner@example.com', code: '123456' }),
    });
    assert.equal(otpRes.status, 200);
    const linkRes = await fetch(`${baseUrl}/api/platform/auth/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tokenHash: 'hashed-confirmation-token', type: 'email' }),
    });
    assert.equal(linkRes.status, 200);
    console.log('  ✅ PASS: 5. Dual-mode email verification accepts both OTP code and tokenHash link');

    // 4c. Spoofed identity headers do not grant faculty access
    const spoofRes = await fetch(`${baseUrl}/api/platform/admin/products`, {
      headers: {
        'x-user-id': '99999999-9999-4999-8999-999999999999',
        'x-user-role': 'admin',
      },
    });
    assert.equal(spoofRes.status, 401);

    // 4d. Authenticated learner denied faculty routes
    const learnerAdminRes = await fetch(`${baseUrl}/api/platform/admin/products`, {
      headers: { Authorization: 'Bearer learner_token' },
    });
    assert.equal(learnerAdminRes.status, 403);

    // 4e. Verified faculty allowed admin routes
    const facultyAdminRes = await fetch(`${baseUrl}/api/platform/admin/products`, {
      headers: { Authorization: 'Bearer faculty_token' },
    });
    assert.equal(facultyAdminRes.status, 200);
    console.log('  ✅ PASS: 6. Spoofed headers ignored; learners denied admin routes; faculty allowed');

    // 4f. CSRF origin check blocks cross-site cookie mutations
    const csrfRes = await fetch(`${baseUrl}/api/platform/auth/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `${PLATFORM_SESSION_COOKIE}=learner_token`,
        Origin: 'https://evil-attacker.example',
      },
      body: JSON.stringify({ fullName: 'Hacked Name' }),
    });
    assert.equal(csrfRes.status, 403);
    const csrfBody = await csrfRes.json();
    assert.equal(csrfBody.code, 'CSRF_ORIGIN_DENIED');
    console.log('  ✅ PASS: 7. Cross-site cookie mutation rejected by CSRF origin check');

    // 4g. Unentitled learner cannot get signed URL for paid resource
    const resAccessDenied = await fetch(
      `${baseUrl}/api/platform/resources/33333333-3333-4333-8333-333333333333/access`,
      { headers: { Authorization: 'Bearer learner_token' } }
    );
    assert.equal(resAccessDenied.status, 403);
    console.log('  ✅ PASS: 8. Unentitled learner denied signed resource URL');

    // 4h. Public certificate verification omits learner email/PII
    const certRes = await fetch(`${baseUrl}/api/platform/certificates/verify/HKK-AB12-CD34-EF56`);
    assert.equal(certRes.status, 200);
    const certBody = await certRes.json();
    assert.equal(certBody.valid, true);
    assert.equal(certBody.learnerName, 'Asha Rao');
    assert.equal('learnerEmail' in certBody, false);
    assert.equal('email' in certBody, false);
    assert.equal('authUserId' in certBody, false);
    console.log('  ✅ PASS: 9. Public certificate verification returns non-PII fields only');
  });

  // 5. M4: Suspended profile stays suspended and revokes issued tokens on login & refresh
  const revokedTokens: string[] = [];
  await withServer(
    createMockRepo({
      revokeBearerToken: async (tok: string) => {
        revokedTokens.push(tok);
        return true;
      },
      refreshSession: async () => ({
        user: {
          authUserId: '11111111-1111-4111-8111-111111111111',
          email: 'learner@example.com',
          emailConfirmedAt: '2026-12-19T00:01:00Z',
        },
        tokens: { accessToken: 'tok_refreshed_suspended', refreshToken: 'tok_ref_2', expiresIn: 3600 },
      }),
      activatePendingProfileIfConfirmed: async (uid: string) => ({
        id: '22222222-2222-4222-8222-222222222222',
        authUserId: uid,
        fullName: 'Suspended Learner',
        email: 'learner@example.com',
        countryCode: 'US',
        preferredCurrency: 'USD',
        accountStatus: 'suspended',
        emailVerified: true,
        createdAt: '2026-12-19T00:00:00Z',
        updatedAt: '2026-12-19T00:00:00Z',
      }),
    }),
    async (baseUrl) => {
      const suspendedLogin = await fetch(`${baseUrl}/api/platform/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'learner@example.com', password: 'password123' }),
      });
      assert.equal(suspendedLogin.status, 403);
      const data = await suspendedLogin.json();
      assert.equal(data.code, 'ACCOUNT_SUSPENDED');
      assert.ok(revokedTokens.includes('tok_acc'), 'Suspended login must revoke newly issued access token');

      const suspendedRefresh = await fetch(`${baseUrl}/api/platform/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: 'some_refresh_tok' }),
      });
      assert.equal(suspendedRefresh.status, 403);
      assert.ok(
        revokedTokens.includes('tok_refreshed_suspended'),
        'Suspended refresh must revoke newly issued access token'
      );
      console.log('  ✅ PASS: 10. Suspended learner profile never auto-activates and revokes tokens on login/refresh');
    }
  );

  // 6. M4: Logout falls back to platform_refresh cookie when access token is missing/expired & blocks cross-site CSRF
  const logoutRevoked: string[] = [];
  await withServer(
    createMockRepo({
      refreshSession: async (rt: string) => {
        assert.equal(rt, 'refresh_only_cookie');
        return {
          user: {
            authUserId: '11111111-1111-4111-8111-111111111111',
            email: 'learner@example.com',
            emailConfirmedAt: '2026-12-19T00:01:00Z',
          },
          tokens: { accessToken: 'tok_from_refresh_logout', refreshToken: 'tok_ref_next', expiresIn: 3600 },
        };
      },
      revokeBearerToken: async (tok: string) => {
        logoutRevoked.push(tok);
        return true;
      },
    }),
    async (baseUrl) => {
      const csrfLogout = await fetch(`${baseUrl}/api/platform/auth/logout`, {
        method: 'POST',
        headers: {
          Cookie: `${PLATFORM_REFRESH_COOKIE}=refresh_only_cookie`,
          Origin: 'https://evil-attacker.example',
        },
      });
      assert.equal(csrfLogout.status, 403);

      const okLogout = await fetch(`${baseUrl}/api/platform/auth/logout`, {
        method: 'POST',
        headers: {
          Cookie: `${PLATFORM_REFRESH_COOKIE}=refresh_only_cookie`,
          Origin: 'https://www.hemantkrkushwaha.com',
        },
      });
      assert.equal(okLogout.status, 200);
      assert.ok(logoutRevoked.includes('tok_from_refresh_logout'));
      console.log('  ✅ PASS: 11. Logout revokes session via refresh-cookie fallback and enforces CSRF on refresh-only logout');
    }
  );

  // 7. M3: revokeBearerToken calls ONLY service client admin.signOut (never anon authClient)
  let authClientCalled = false;
  let serviceSignOutCalls = 0;
  const directRepo = new PlatformPgRepository({
    createAuthClient: () => {
      authClientCalled = true;
      throw new Error('anon client must not be called during revocation');
    },
    getServiceClient: () =>
      ({
        auth: {
          admin: {
            signOut: async () => {
              serviceSignOutCalls += 1;
              return { error: null };
            },
          },
        },
      }) as any,
  });
  const okRevoke = await directRepo.revokeBearerToken('sample_jwt');
  assert.equal(okRevoke, true);
  assert.equal(authClientCalled, false);
  assert.equal(serviceSignOutCalls, 1);
  console.log('  ✅ PASS: 12. revokeBearerToken calls service client admin.signOut directly without anon client call');

  // 8. D2: Assessment submit enforces <= 500 keys and UUID question IDs
  let lastSubmittedAnswers: Record<string, number> | null = null;
  await withServer(
    createMockRepo({
      submitAttemptAtomic: async (_uid: string, _attemptId: string, answers: Record<string, number>) => {
        lastSubmittedAnswers = answers;
        return { attemptId: _attemptId, status: 'submitted' } as any;
      },
    }),
    async (baseUrl) => {
      const attemptId = '55555555-5555-4555-8555-555555555555';
      const url = `${baseUrl}/api/platform/attempts/${attemptId}/submit`;
      const headers = {
        'Content-Type': 'application/json',
        Authorization: 'Bearer learner_token',
      };

      // 8a. Reject > 500 keys
      const tooMany: Record<string, number> = {};
      for (let i = 0; i < 501; i++) {
        tooMany[`00000000-0000-4000-8000-${String(i).padStart(12, '0')}`] = 1;
      }
      const resTooMany = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({ idempotencyKey: 'submit-too-many-1', answers: tooMany }),
      });
      assert.equal(resTooMany.status, 400);
      assert.equal((await resTooMany.json()).code, 'INVALID_ANSWERS');

      // 8b. Reject non-UUID question key
      const resBadKey = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          idempotencyKey: 'submit-bad-key-1',
          answers: { 'not-a-uuid': 0 },
        }),
      });
      assert.equal(resBadKey.status, 400);
      assert.equal((await resBadKey.json()).code, 'INVALID_ANSWERS');

      // 8c. Accept valid UUID answer map (normalizing case to lowercase)
      const qUuidUpper = 'AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE';
      const resValid = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          idempotencyKey: 'submit-valid-key-1',
          answers: { [qUuidUpper]: 2 },
        }),
      });
      assert.equal(resValid.status, 200);
      assert.deepEqual(lastSubmittedAnswers, { [qUuidUpper.toLowerCase()]: 2 });

      // 8d. Preserve empty answer map submission
      const resEmpty = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({ idempotencyKey: 'submit-empty-key-1', answers: {} }),
      });
      assert.equal(resEmpty.status, 200);
      assert.deepEqual(lastSubmittedAnswers, {});
      console.log('  ✅ PASS: 13. Attempt submit rejects >500 keys & non-UUID question IDs with 400 INVALID_ANSWERS and preserves valid submits');
    }
  );

  console.log('================================================================');
  console.log('PLATFORM SECURITY TEST SUMMARY: ALL 13 CHECKS PASSED');
  console.log('================================================================');
}

runTests().catch((err) => {
  console.error('Fatal error in platformSecurity test:', err);
  process.exit(1);
});
