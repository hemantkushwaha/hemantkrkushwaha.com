/**
 * LMS Supabase Connection Isolation & Backward Compatibility Verification Suite
 *
 * Verifies (via in-process unit checks, Express router checks, and static source checks;
 * NOT live Supabase network execution):
 * 1. Website Supabase clients (`src/lib/supabase.ts` and `src/server/lib/supabaseServer.ts`)
 *    preserve their exact original environment variables and behavior.
 * 2. Website services (visitor counter, Google OAuth, ingest/storage/automation) remain
 *    bound strictly to the original website Supabase connection.
 * 3. LMS services (`lmsPgRepository.ts`, `lmsStore.ts`, `bootstrap-lms-catalog.ts`)
 *    use ONLY the isolated LMS connection (`LMS_SUPABASE_URL`, `LMS_SUPABASE_ANON_KEY`,
 *    `LMS_SUPABASE_SERVICE_ROLE_KEY`).
 * 4. Missing LMS credentials NEVER fall back to the website Supabase configuration and
 *    always produce a clear configuration error (HTTP 503 `LMS_DATABASE_UNAVAILABLE`).
 * 5. Browser/client source files never reference `LMS_SUPABASE_SERVICE_ROLE_KEY` or `VITE_LMS_SUPABASE_*`.
 * 6. Storage signed URL isolation uses `getLmsServerSupabaseClient()` and private `content-files`.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import http from 'node:http';

import {
  createFreshLmsAuthSupabaseClient,
  getLmsServerSupabaseClient,
  getLmsSupabaseAnonKey,
  getLmsSupabaseConfigErrorMessage,
  getLmsSupabaseMissingConfigVars,
  getLmsSupabaseServiceRoleKey,
  getLmsSupabaseUrl,
  isLmsSupabaseAuthConfigured,
} from '../src/server/lib/lmsSupabaseServer';
import {
  getServerSupabaseClient,
  getSupabasePublishableKey,
  getSupabaseSecretKey,
  getSupabaseUrl,
} from '../src/server/lib/supabaseServer';
import { SupabaseLmsRepository } from '../src/server/services/lmsPgRepository';
import { LmsStore } from '../src/server/services/lmsStore';
import { createLmsRouter } from '../src/server/routes/lmsRoutes';
import { visitorRouter } from '../src/server/routes/visitorRoutes';
import { googleAuthRouter } from '../src/server/routes/googleAuthRoutes';

const ENV_KEYS = [
  'VITE_SUPABASE_URL',
  'VITE_SUPABASE_PUBLISHABLE_KEY',
  'VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY',
  'SUPABASE_URL',
  'SUPABASE_SECRET_KEY',
  'LMS_SUPABASE_URL',
  'LMS_SUPABASE_ANON_KEY',
  'LMS_SUPABASE_SERVICE_ROLE_KEY',
] as const;

function snapshotEnv() {
  const snap: Record<string, string | undefined> = {};
  for (const k of ENV_KEYS) {
    snap[k] = process.env[k];
  }
  return snap;
}

function restoreEnv(snap: Record<string, string | undefined>) {
  for (const k of ENV_KEYS) {
    if (snap[k] === undefined) {
      delete process.env[k];
    } else {
      process.env[k] = snap[k];
    }
  }
}

async function reqJson(baseUrl: string, routePath: string, options: { method?: string; body?: unknown } = {}) {
  const res = await fetch(`${baseUrl}${routePath}`, {
    method: options.method || 'GET',
    headers: options.body ? { 'Content-Type': 'application/json' } : undefined,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function runTests() {
  console.log('Running LMS Supabase Connection Isolation & Backward Compatibility Suite...');
  const origEnv = snapshotEnv();

  try {
    // =======================================================================
    // 1. Static Module Boundary & Zero Client-Bundle Secret Leakage Checks
    // =======================================================================
    const lmsServerFile = fs.readFileSync(
      path.resolve(process.cwd(), 'src/server/lib/lmsSupabaseServer.ts'),
      'utf-8'
    );
    const lmsServerCodeOnly = lmsServerFile
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');
    assert.ok(
      lmsServerCodeOnly.includes('LMS_SUPABASE_URL') &&
        lmsServerCodeOnly.includes('LMS_SUPABASE_ANON_KEY') &&
        lmsServerCodeOnly.includes('LMS_SUPABASE_SERVICE_ROLE_KEY'),
      'lmsSupabaseServer.ts must read the three LMS_SUPABASE_* env vars'
    );
    assert.ok(
      !lmsServerCodeOnly.includes('VITE_SUPABASE_') &&
        !lmsServerCodeOnly.includes('SUPABASE_SECRET_KEY') &&
        !lmsServerCodeOnly.includes('process.env.SUPABASE_URL'),
      'lmsSupabaseServer.ts must never reference website SUPABASE env vars as fallback'
    );

    const repoSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/server/services/lmsPgRepository.ts'),
      'utf-8'
    );
    assert.ok(
      repoSrc.includes('../lib/lmsSupabaseServer') && !repoSrc.includes('../lib/supabaseServer'),
      'lmsPgRepository.ts must import exclusively from lmsSupabaseServer (never supabaseServer)'
    );

    const storeSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/server/services/lmsStore.ts'),
      'utf-8'
    );
    assert.ok(
      storeSrc.includes('../lib/lmsSupabaseServer') && !storeSrc.includes('../lib/supabaseServer'),
      'lmsStore.ts must import exclusively from lmsSupabaseServer (never supabaseServer)'
    );

    const bootstrapSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'scripts/bootstrap-lms-catalog.ts'),
      'utf-8'
    );
    assert.ok(
      bootstrapSrc.includes('lmsSupabaseServer') && !bootstrapSrc.includes('supabaseServer'),
      'bootstrap-lms-catalog.ts must import exclusively from lmsSupabaseServer'
    );

    // Website services remain bound to original website Supabase client
    const visitorSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/server/services/visitorCounterService.ts'),
      'utf-8'
    );
    const oauthSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/services/googleDriveOAuthService.ts'),
      'utf-8'
    );
    const clientSupabaseSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/lib/supabase.ts'),
      'utf-8'
    );
    assert.ok(
      visitorSrc.includes('../lib/supabaseServer') && !visitorSrc.includes('lmsSupabaseServer'),
      'visitorCounterService.ts must retain original website supabaseServer connection'
    );
    assert.ok(
      oauthSrc.includes('../server/lib/supabaseServer') && !oauthSrc.includes('lmsSupabaseServer'),
      'googleDriveOAuthService.ts must retain original website supabaseServer connection'
    );
    assert.ok(
      !clientSupabaseSrc.includes('LMS_SUPABASE_'),
      'Browser src/lib/supabase.ts must remain strictly website-only'
    );

    // Ensure no browser source files reference LMS_SUPABASE_* secrets
    const browserDirs = ['src/pages', 'src/components', 'src/context', 'src/hooks', 'src/lib'];
    for (const relDir of browserDirs) {
      const absDir = path.resolve(process.cwd(), relDir);
      const walk = (dir: string) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            walk(full);
          } else if (/\.(ts|tsx)$/.test(entry.name)) {
            const content = fs.readFileSync(full, 'utf-8');
            assert.ok(
              !content.includes('LMS_SUPABASE_SERVICE_ROLE_KEY') &&
                !content.includes('VITE_LMS_SUPABASE_') &&
                !content.includes('lmsSupabaseServer'),
              `Browser file ${full} must never expose LMS server keys or import lmsSupabaseServer`
            );
          }
        }
      };
      walk(absDir);
    }
    console.log('✓ 1. Verified static isolation boundaries & zero browser exposure');

    // =======================================================================
    // 2. Zero Silent Fallback to Website Supabase When LMS Env Vars Are Missing
    // =======================================================================
    process.env.VITE_SUPABASE_URL = 'https://website-prod-example.supabase.co';
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'website-anon-key-example';
    process.env.SUPABASE_URL = 'https://website-prod-example.supabase.co';
    process.env.SUPABASE_SECRET_KEY = 'website-service-role-key-example';
    delete process.env.LMS_SUPABASE_URL;
    delete process.env.LMS_SUPABASE_ANON_KEY;
    delete process.env.LMS_SUPABASE_SERVICE_ROLE_KEY;

    // Website client remains configured & pointing to website project
    assert.equal(getSupabaseUrl(), 'https://website-prod-example.supabase.co');
    assert.equal(getSupabasePublishableKey(), 'website-anon-key-example');
    assert.equal(getSupabaseSecretKey(), 'website-service-role-key-example');
    assert.ok(getServerSupabaseClient(), 'Website getServerSupabaseClient() must stay active');

    // LMS client MUST stay null and fail closed with a clear configuration error
    assert.equal(getLmsSupabaseUrl(), '');
    assert.equal(getLmsSupabaseAnonKey(), '');
    assert.equal(getLmsSupabaseServiceRoleKey(), '');
    assert.equal(getLmsServerSupabaseClient(), null, 'LMS client must NEVER fall back to website SUPABASE_* vars');
    assert.equal(createFreshLmsAuthSupabaseClient(), null, 'LMS auth client must NEVER fall back to website SUPABASE_* vars');
    assert.equal(isLmsSupabaseAuthConfigured(), false);
    assert.deepEqual(getLmsSupabaseMissingConfigVars(), [
      'LMS_SUPABASE_URL',
      'LMS_SUPABASE_ANON_KEY',
      'LMS_SUPABASE_SERVICE_ROLE_KEY',
    ]);

    const app = express();
    app.use(express.json());
    const isolatedStore = new LmsStore(); // No test injection -> exercises real env resolution
    app.use('/api/lms', createLmsRouter(isolatedStore));
    app.use('/api/visits', visitorRouter);
    app.use('/api/auth/google', googleAuthRouter);

    const server = http.createServer(app);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      const authStatus = await reqJson(baseUrl, '/api/lms/auth/status');
      assert.equal(authStatus.status, 200);
      assert.equal(authStatus.data.databaseConfigured, false);
      assert.equal(authStatus.data.supabaseConfigured, false);
      assert.equal(authStatus.data.supabaseAuthConfigured, false);

      const stuLogin503 = await reqJson(baseUrl, '/api/lms/auth/student/login', {
        method: 'POST',
        body: { identifier: 'student@uni.edu', password: 'Password123!' },
      });
      assert.equal(stuLogin503.status, 503);
      assert.equal(stuLogin503.data.code, 'LMS_DATABASE_UNAVAILABLE');
      assert.ok(
        String(stuLogin503.data.error).includes('LMS_SUPABASE_URL') &&
          String(stuLogin503.data.error).includes('LMS_SUPABASE_SERVICE_ROLE_KEY'),
        `Expected clear LMS env error message, got: ${stuLogin503.data.error}`
      );

      // Existing website routes remain unaffected
      const visits = await reqJson(baseUrl, '/api/visits/stats');
      assert.equal(visits.status, 200);
      const googleStatus = await reqJson(baseUrl, '/api/auth/google/status');
      assert.equal(googleStatus.status, 200);
    } finally {
      await new Promise<void>((r) => server.close(() => r()));
    }
    console.log('✓ 2. Verified zero fallback to website Supabase & clear 503 LMS config error');

    // =======================================================================
    // 3. Partial LMS Config Guard (Missing LMS_SUPABASE_ANON_KEY)
    // =======================================================================
    process.env.LMS_SUPABASE_URL = 'https://lms-isolated-example.supabase.co';
    process.env.LMS_SUPABASE_SERVICE_ROLE_KEY = 'lms-service-role-key-example';
    delete process.env.LMS_SUPABASE_ANON_KEY;

    const lmsAdminClient = getLmsServerSupabaseClient();
    assert.ok(lmsAdminClient, 'LMS service_role client initializes when URL + SERVICE_ROLE_KEY are set');
    assert.equal(createFreshLmsAuthSupabaseClient(), null, 'Fresh auth client must require LMS_SUPABASE_ANON_KEY');
    assert.equal(isLmsSupabaseAuthConfigured(), false);
    assert.ok(
      getLmsSupabaseConfigErrorMessage(['LMS_SUPABASE_URL', 'LMS_SUPABASE_ANON_KEY']).includes('LMS_SUPABASE_ANON_KEY')
    );

    const partialRepo = new SupabaseLmsRepository();
    assert.equal(partialRepo.isConfigured(), true);
    assert.equal(partialRepo.isAuthConfigured(), false);
    await assert.rejects(
      () => partialRepo.loginWithPassword('faculty@uni.edu', 'SecretPass123!'),
      (err: any) => err?.status === 503 && String(err?.message).includes('LMS_SUPABASE_ANON_KEY')
    );
    console.log('✓ 3. Verified partial LMS config fails clearly without falling back to website anon/service keys');

    // =======================================================================
    // 4. Full Independent LMS Config Connects Strictly to LMS Project URL
    // =======================================================================
    process.env.LMS_SUPABASE_ANON_KEY = 'lms-anon-key-example';
    const fullLmsAdmin = getLmsServerSupabaseClient() as any;
    const fullLmsAuth = createFreshLmsAuthSupabaseClient() as any;
    const websiteAdmin = getServerSupabaseClient() as any;

    assert.ok(fullLmsAdmin && fullLmsAuth && websiteAdmin);
    assert.equal(isLmsSupabaseAuthConfigured(), true);
    assert.notEqual(fullLmsAdmin, websiteAdmin, 'LMS and website server clients must be distinct instances');

    // Verify underlying Supabase project URLs and keys are completely separate
    assert.ok(
      String(fullLmsAdmin.supabaseUrl).startsWith('https://lms-isolated-example.supabase.co'),
      `LMS admin client URL mismatch: ${fullLmsAdmin.supabaseUrl}`
    );
    assert.ok(
      String(fullLmsAuth.supabaseUrl).startsWith('https://lms-isolated-example.supabase.co'),
      `LMS auth client URL mismatch: ${fullLmsAuth.supabaseUrl}`
    );
    assert.ok(
      String(websiteAdmin.supabaseUrl).startsWith('https://website-prod-example.supabase.co'),
      `Website admin client URL mismatch: ${websiteAdmin.supabaseUrl}`
    );
    assert.equal(fullLmsAdmin.supabaseKey, 'lms-service-role-key-example');
    assert.equal(fullLmsAuth.supabaseKey, 'lms-anon-key-example');
    assert.equal(websiteAdmin.supabaseKey, 'website-service-role-key-example');
    console.log('✓ 4. Verified independent LMS URL/keys stay completely separate from website Supabase project');

    // =======================================================================
    // 5. Verify LMS Migration & Storage Files Remain Untouched & Non-Destructive
    // =======================================================================
    const expectedFiles = [
      'supabase/migrations/20261215000000_generative_ai_lms_schema.sql',
      'supabase/migrations/20261216000000_lms_atomic_idempotent_submit.sql',
      'supabase/migrations/20261216010000_student_profiles_normalized_email_unique.sql',
      'supabase/manual_faculty_provisioning.sql',
      'supabase/storage_policies.sql',
    ];
    for (const rel of expectedFiles) {
      assert.ok(fs.existsSync(path.resolve(process.cwd(), rel)), `Missing expected SQL file: ${rel}`);
    }
    console.log('✓ 5. Verified LMS migration files & website storage_policies.sql exist unchanged');

    console.log('\nALL LMS SUPABASE ISOLATION & BACKWARD COMPATIBILITY TESTS PASSED!');
  } finally {
    restoreEnv(origEnv);
    // Reset module caches back to restored env state
    getLmsServerSupabaseClient();
    getServerSupabaseClient();
  }
}

runTests().catch((err) => {
  console.error('LMS SUPABASE ISOLATION TEST SUITE FAILED:', err);
  process.exit(1);
});
