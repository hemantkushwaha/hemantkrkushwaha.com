/**
 * Vercel LMS Serverless Adapter (`/api/lms/[...path].ts`) & Revocation Hardening Tests
 *
 * All tests run in-process using mocked Supabase HTTP / client doubles and Node HTTP servers
 * (NOT live Vercel deployment or live Supabase database execution).
 */

import assert from 'node:assert/strict';
import http from 'node:http';
import { EventEmitter } from 'node:events';
import express from 'express';

import handler from '../api/lms/[...path].js';
import { getLmsServerSupabaseClient } from '../src/server/lib/lmsSupabaseServer.js';
import { LmsHttpError, SupabaseLmsRepository } from '../src/server/services/lmsPgRepository.js';
import { LmsStore } from '../src/server/services/lmsStore.js';
import { createLmsRouter } from '../src/server/routes/lmsRoutes.js';

const ENV_KEYS = [
  'VITE_SUPABASE_URL',
  'VITE_SUPABASE_PUBLISHABLE_KEY',
  'SUPABASE_URL',
  'SUPABASE_SECRET_KEY',
  'LMS_SUPABASE_URL',
  'LMS_SUPABASE_ANON_KEY',
  'LMS_SUPABASE_SERVICE_ROLE_KEY',
] as const;

function snapshotEnv() {
  const snap: Record<string, string | undefined> = {};
  for (const k of ENV_KEYS) snap[k] = process.env[k];
  return snap;
}

function restoreEnv(snap: Record<string, string | undefined>) {
  for (const k of ENV_KEYS) {
    if (snap[k] === undefined) delete process.env[k];
    else process.env[k] = snap[k];
  }
}

function createMockVercelReqRes(opts: {
  method?: string;
  url: string;
  headers?: Record<string, string>;
  body?: unknown;
  query?: Record<string, unknown>;
}) {
  const req: any = new EventEmitter();
  req.method = opts.method || 'GET';
  req.url = opts.url;
  req.headers = {
    'x-forwarded-proto': 'https',
    ...(opts.headers || {}),
  };
  if (opts.body !== undefined) {
    req.body = opts.body;
  }
  if (opts.query !== undefined) {
    req.query = opts.query;
  }

  const res: any = new EventEmitter();
  res.statusCode = 200;
  res.headersSent = false;
  res._headers = new Map<string, string | string[]>();
  res._chunks = [] as Buffer[];
  res.setHeader = (name: string, value: string | string[]) => {
    res._headers.set(name.toLowerCase(), value);
  };
  res.getHeader = (name: string) => res._headers.get(name.toLowerCase());
  res.removeHeader = (name: string) => res._headers.delete(name.toLowerCase());
  res.writeHead = (code: number, headers?: Record<string, string | string[]>) => {
    res.statusCode = code;
    if (headers) {
      for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
    }
  };
  res.write = (chunk: any) => {
    res._chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    return true;
  };
  res.end = (chunk?: any) => {
    if (chunk !== undefined) res.write(chunk);
    res.headersSent = true;
    res.finished = true;
    res.emit('finish');
  };

  return {
    req,
    res,
    getJson: () => {
      const text = Buffer.concat(res._chunks).toString('utf8');
      return text ? JSON.parse(text) : {};
    },
  };
}

async function runTests() {
  console.log('Running LMS Vercel Serverless Adapter & Cross-Instance Logout Tests...');
  const origEnv = snapshotEnv();

  try {
    // =======================================================================
    // 1. Direct Handler Path Normalization, Pre-Parsed Bodies & Fail-Closed 503
    // =======================================================================
    process.env.VITE_SUPABASE_URL = 'https://website-only.supabase.co';
    process.env.SUPABASE_SECRET_KEY = 'website-secret-only';
    delete process.env.LMS_SUPABASE_URL;
    delete process.env.LMS_SUPABASE_ANON_KEY;
    delete process.env.LMS_SUPABASE_SERVICE_ROLE_KEY;
    getLmsServerSupabaseClient();

    // 1a. Rewritten catch-all URL + synthetic query path
    {
      const { req, res, getJson } = createMockVercelReqRes({
        method: 'GET',
        url: '/api/lms/[...path]?path=auth&path=status',
        query: { path: ['auth', 'status'] },
      });
      await handler(req, res);
      assert.equal(res.statusCode, 200);
      assert.equal(req.originalUrl, '/api/lms/auth/status');
      assert.equal((req.query as any).path, undefined);
      const body = getJson();
      assert.equal(body.success, true);
      assert.equal(body.databaseConfigured, false);
    }

    // 1b. Preserves real query parameters while stripping synthetic catch-all path
    {
      const { req, res, getJson } = createMockVercelReqRes({
        method: 'GET',
        url: '/api/lms/resources/ppt-1-1/access?path=resources&path=ppt-1-1&path=access&lectureNumber=1',
        query: { path: ['resources', 'ppt-1-1', 'access'], lectureNumber: '1' },
      });
      await handler(req, res);
      assert.equal(res.statusCode, 401);
      assert.equal(req.originalUrl, '/api/lms/resources/ppt-1-1/access?lectureNumber=1');
      assert.equal((req.query as any).lectureNumber, '1');
      assert.equal((req.query as any).path, undefined);
      assert.equal(getJson().success, false);
    }

    // 1c. Base /api/lms path itself returns clean JSON 404 (not SPA HTML)
    {
      const { req, res, getJson } = createMockVercelReqRes({
        method: 'GET',
        url: '/api/lms',
      });
      await handler(req, res);
      assert.equal(res.statusCode, 404);
      assert.equal(getJson().success, false);
    }

    // 1d. Pre-parsed object body (already consumed stream by Vercel) does not hang Express
    {
      const { req, res, getJson } = createMockVercelReqRes({
        method: 'POST',
        url: '/api/lms/auth/student/login',
        headers: { 'content-type': 'application/json' },
        body: { identifier: '23DS001', password: 'Password123!' },
      });
      await handler(req, res);
      assert.equal(res.statusCode, 503);
      assert.equal(getJson().code, 'LMS_DATABASE_UNAVAILABLE');
      assert.equal((req as any)._body, true);
    }

    // 1e. Stringified valid JSON and malformed JSON body handling
    {
      const validStr = createMockVercelReqRes({
        method: 'POST',
        url: '/api/lms/auth/faculty/login',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'faculty@uni.edu', password: 'Password123!' }),
      });
      await handler(validStr.req, validStr.res);
      assert.equal(validStr.res.statusCode, 503);

      const badStr = createMockVercelReqRes({
        method: 'POST',
        url: '/api/lms/auth/faculty/login',
        headers: { 'content-type': 'application/json' },
        body: '{invalid-json',
      });
      await handler(badStr.req, badStr.res);
      assert.equal(badStr.res.statusCode, 400);
      assert.equal(badStr.getJson().success, false);
    }
    console.log('✓ 1. Verified catch-all normalization, query preservation, pre-parsed bodies, and 503 isolation');

    // =======================================================================
    // 2. End-to-End Adapter HTTP Tests (Cookies, Refresh, Bearer, Logout)
    // =======================================================================
    const revokedTokens = new Set<string>();
    const activeToken = 'mock-lms-jwt-1';
    const refreshedToken = 'mock-lms-jwt-2';
    const mockRefreshToken = 'mock-lms-refresh-1';
    const studentProfileRow = {
      id: 'stu-prof-1',
      auth_user_id: 'auth-stu-1',
      role: 'student',
      university_roll_number: '23DS100',
      full_name: 'Ananya Verma',
      email: 'ananya@student.edu',
      mobile_number: '+919999999999',
      account_status: 'active',
      email_verified: true,
      mobile_verified: false,
      registered_at: '2026-12-01T00:00:00.000Z',
      course_enrollments: [
        {
          course_code: 'CSE407',
          section: 'A',
          enrollment_status: 'active',
          enrolled_at: '2026-12-01T00:00:00.000Z',
        },
      ],
    };

    const mockSupabaseSrv = http.createServer(async (sReq, sRes) => {
      const chunks: Buffer[] = [];
      for await (const c of sReq) chunks.push(c as Buffer);
      const rawBody = Buffer.concat(chunks).toString('utf8');
      const parsedBody = rawBody ? JSON.parse(rawBody) : {};
      const reqUrl = new URL(sReq.url || '/', 'http://127.0.0.1');
      const authHeader = String(sReq.headers.authorization || '');

      sRes.setHeader('Content-Type', 'application/json');

      if (reqUrl.pathname === '/auth/v1/token') {
        const grant = reqUrl.searchParams.get('grant_type');
        if (grant === 'password' && parsedBody.email === 'ananya@student.edu') {
          sRes.end(
            JSON.stringify({
              access_token: activeToken,
              refresh_token: mockRefreshToken,
              token_type: 'bearer',
              expires_in: 3600,
              user: { id: 'auth-stu-1', email: 'ananya@student.edu' },
            })
          );
          return;
        }
        if (grant === 'refresh_token' && parsedBody.refresh_token === mockRefreshToken) {
          sRes.end(
            JSON.stringify({
              access_token: refreshedToken,
              refresh_token: 'mock-lms-refresh-2',
              token_type: 'bearer',
              expires_in: 3600,
              user: { id: 'auth-stu-1', email: 'ananya@student.edu' },
            })
          );
          return;
        }
        sRes.statusCode = 400;
        sRes.end(JSON.stringify({ error: 'invalid_grant', error_description: 'Invalid login credentials' }));
        return;
      }

      if (reqUrl.pathname === '/auth/v1/user') {
        const token = authHeader.replace(/^Bearer\s+/i, '').trim();
        if (!token || revokedTokens.has(token) || (token !== activeToken && token !== refreshedToken)) {
          sRes.statusCode = 401;
          sRes.end(JSON.stringify({ message: 'Invalid or revoked JWT', code: 'session_not_found' }));
          return;
        }
        sRes.end(JSON.stringify({ id: 'auth-stu-1', email: 'ananya@student.edu' }));
        return;
      }

      if (reqUrl.pathname === '/auth/v1/logout') {
        const token = authHeader.replace(/^Bearer\s+/i, '').trim();
        if (token) revokedTokens.add(token);
        sRes.statusCode = 204;
        sRes.end();
        return;
      }

      if (reqUrl.pathname === '/rest/v1/student_profiles') {
        if (reqUrl.searchParams.get('select') === 'email') {
          sRes.end(JSON.stringify({ email: 'ananya@student.edu' }));
          return;
        }
        if (reqUrl.searchParams.get('auth_user_id') === 'eq.auth-stu-1' || reqUrl.searchParams.get('id') === 'eq.stu-prof-1') {
          sRes.end(JSON.stringify(studentProfileRow));
          return;
        }
        sRes.end(JSON.stringify([]));
        return;
      }

      sRes.statusCode = 404;
      sRes.end(JSON.stringify({ message: 'Unhandled mock route' }));
    });

    await new Promise<void>((r) => mockSupabaseSrv.listen(0, '127.0.0.1', () => r()));
    const sbAddr = mockSupabaseSrv.address() as { port: number };

    process.env.LMS_SUPABASE_URL = `http://127.0.0.1:${sbAddr.port}`;
    process.env.LMS_SUPABASE_ANON_KEY = 'lms-test-anon-key';
    process.env.LMS_SUPABASE_SERVICE_ROLE_KEY = 'lms-test-service-role-key';
    getLmsServerSupabaseClient();

    // Real Node HTTP server invoking the Vercel adapter handler directly (streaming raw JSON bodies)
    const adapterHttpSrv = http.createServer((req, res) => {
      req.headers['x-forwarded-proto'] = 'https';
      void handler(req, res);
    });
    await new Promise<void>((r) => adapterHttpSrv.listen(0, '127.0.0.1', () => r()));
    const adAddr = adapterHttpSrv.address() as { port: number };
    const adapterBase = `http://127.0.0.1:${adAddr.port}`;

    try {
      // Login via roll number over real HTTP stream -> verify Set-Cookie attributes
      const loginRes = await fetch(`${adapterBase}/api/lms/auth/student/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: '23DS100', password: 'StudentPassword!123' }),
      });
      assert.equal(loginRes.status, 200);
      const loginJson: any = await loginRes.json();
      assert.equal(loginJson.success, true);
      assert.equal(loginJson.token, activeToken);
      assert.equal(loginJson.user.universityRollNumber, '23DS100');

      const setCookies = loginRes.headers.getSetCookie();
      assert.ok(setCookies.length >= 2, 'Expected both lms_session and lms_refresh Set-Cookie headers');
      const sessionCookie = setCookies.find((c) => c.startsWith('lms_session='))!;
      const refreshCookie = setCookies.find((c) => c.startsWith('lms_refresh='))!;
      assert.ok(
        sessionCookie.includes('HttpOnly') &&
          sessionCookie.includes('SameSite=Lax') &&
          sessionCookie.includes('Path=/api/lms') &&
          sessionCookie.includes('Secure'),
        `Unexpected session cookie attributes: ${sessionCookie}`
      );
      assert.ok(refreshCookie.includes('HttpOnly') && refreshCookie.includes('SameSite=Lax'));

      // Authenticate /auth/me via HttpOnly cookie alone
      const cookiePair = `${sessionCookie.split(';')[0]}; ${refreshCookie.split(';')[0]}`;
      const meByCookie = await fetch(`${adapterBase}/api/lms/auth/me`, {
        headers: { Cookie: cookiePair },
      });
      assert.equal(meByCookie.status, 200);
      assert.equal((await meByCookie.json() as any).user.email, 'ananya@student.edu');

      // Authenticate /auth/me via lms_refresh cookie when access cookie is expired/absent
      const meByRefresh = await fetch(`${adapterBase}/api/lms/auth/me`, {
        headers: { Cookie: refreshCookie.split(';')[0] },
      });
      assert.equal(meByRefresh.status, 200);
      const rotatedCookies = meByRefresh.headers.getSetCookie();
      assert.ok(
        rotatedCookies.some((c) => c.startsWith(`lms_session=${refreshedToken}`)),
        'Refresh flow must rotate lms_session cookie'
      );

      // Logout revokes token on LMS Supabase Auth and clears cookies
      const logoutRes = await fetch(`${adapterBase}/api/lms/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${activeToken}` },
      });
      assert.equal(logoutRes.status, 200);
      const clearedCookies = logoutRes.headers.getSetCookie();
      assert.ok(
        clearedCookies.some((c) => c.startsWith('lms_session=;') || c.includes('Expires=Thu, 01 Jan 1970')),
        'Logout must clear lms_session cookie'
      );

      // Subsequent request with revoked token fails even on a fresh repository instance (cross-instance)
      const secondInstanceRepo = new SupabaseLmsRepository();
      assert.equal(await secondInstanceRepo.authenticateBearerToken(activeToken), null);
    } finally {
      await new Promise<void>((r) => adapterHttpSrv.close(() => r()));
      await new Promise<void>((r) => mockSupabaseSrv.close(() => r()));
    }
    console.log('✓ 2. Verified full HTTP adapter flow: login, HttpOnly SameSite=Lax cookies, refresh rotation, and cross-instance logout');

    // =======================================================================
    // 3. Revocation Error Inspection (Do Not Silently Ignore signOut Errors)
    // =======================================================================
    const secretToken = 'super-sensitive-jwt-do-not-leak';
    const failingSignOutClient: any = {
      auth: {
        async getUser() {
          return { data: { user: { id: 'auth-1' } }, error: null };
        },
        admin: {
          async signOut() {
            return { data: null, error: { message: `internal failure for ${secretToken}`, status: 500 } };
          },
        },
      },
      from() {
        const b: any = {
          select: () => b,
          eq: () => b,
          maybeSingle: async () => ({
            data: {
              id: 'acc-1',
              auth_user_id: 'auth-1',
              role: 'student',
              university_roll_number: '23DS001',
              full_name: 'Student One',
              email: 'one@uni.edu',
              mobile_number: '9999999999',
              account_status: 'active',
              email_verified: true,
              mobile_verified: false,
              registered_at: '2026-12-01T00:00:00.000Z',
              course_enrollments: [],
            },
            error: null,
          }),
        };
        return b;
      },
    };

    const failRepo = new SupabaseLmsRepository(failingSignOutClient);
    await assert.rejects(
      () => failRepo.revokeBearerToken(secretToken),
      (err: any) =>
        err instanceof LmsHttpError &&
        err.status === 502 &&
        err.code === 'LOGOUT_REVOCATION_FAILED' &&
        !String(err.message).includes(secretToken)
    );

    // Through lmsRouter: /auth/logout clears cookies and returns 502 without leaking secret token
    const secretTokenHttp = 'super-sensitive-jwt-http-do-not-leak';
    const failStore = new LmsStore({ repository: failRepo });
    const failApp = express();
    failApp.use(createLmsRouter(failStore));
    const failSrv = http.createServer((req, res) => {
      failApp(req, res);
    });
    await new Promise<void>((r) => failSrv.listen(0, '127.0.0.1', () => r()));
    const failAddr = failSrv.address() as { port: number };
    try {
      const res = await fetch(`http://127.0.0.1:${failAddr.port}/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${secretTokenHttp}` },
      });
      assert.equal(res.status, 502);
      const body: any = await res.json();
      assert.equal(body.success, false);
      assert.equal(body.code, 'LOGOUT_REVOCATION_FAILED');
      assert.ok(!JSON.stringify(body).includes(secretTokenHttp), 'Error payload must never leak token');
      const setCookies = res.headers.getSetCookie();
      assert.ok(setCookies.some((c) => c.startsWith('lms_session=;')));
    } finally {
      await new Promise<void>((r) => failSrv.close(() => r()));
    }

    // Idempotent 404 session_not_found from signOut succeeds cleanly
    const alreadyExpiredRepo = new SupabaseLmsRepository({
      auth: {
        admin: {
          async signOut() {
            return { data: null, error: { message: 'session_not_found', status: 404 } };
          },
        },
      },
    } as any);
    await alreadyExpiredRepo.revokeBearerToken('expired-jwt');
    console.log('✓ 3. Verified revokeBearerToken inspects signOut { error }, fails safely without token leakage, and handles already-expired sessions');

    console.log('\nALL LMS VERCEL ADAPTER & LOGOUT REVOCATION TESTS PASSED!');
  } finally {
    restoreEnv(origEnv);
    getLmsServerSupabaseClient();
  }
}

runTests().catch((err) => {
  console.error('LMS VERCEL ADAPTER TEST SUITE FAILED:', err);
  process.exit(1);
});
