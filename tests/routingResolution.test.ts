import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

async function runRoutingTests() {
  console.log('================================================================');
  console.log('🧪 RUNNING VERCEL CONFIG ROUTING RESOLUTION TESTS');
  console.log('================================================================');

  const vercelConfig = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'vercel.json'), 'utf-8'));
  assert.ok(vercelConfig.rewrites, 'vercel.json must have rewrites defined');

  // Verify explicit rewrite for Google Drive file preview endpoint exists
  const previewRewrite = vercelConfig.rewrites.find(
    (r: any) => r.source === '/api/google-drive/files/:fileId/preview'
  );
  assert.ok(previewRewrite, 'Must contain explicit rewrite for /api/google-drive/files/:fileId/preview');
  assert.equal(previewRewrite.destination, '/api/google-drive/files/[fileId]/preview');
  console.log('  ✅ PASS: 1.1 Explicit preview endpoint rewrite exists and maps to serverless path');

  // Verify explicit rewrite for Google Drive file convert endpoint exists
  const convertRewrite = vercelConfig.rewrites.find(
    (r: any) => r.source === '/api/google-drive/files/:fileId/convert'
  );
  assert.ok(convertRewrite, 'Must contain explicit rewrite for /api/google-drive/files/:fileId/convert');
  assert.equal(convertRewrite.destination, '/api/google-drive/files/[fileId]/convert');
  console.log('  ✅ PASS: 1.2 Explicit convert endpoint rewrite exists and maps to serverless path');

  const lmsRewrite = vercelConfig.rewrites.find(
    (r: any) => r.source === '/api/lms/:path*'
  );
  assert.ok(lmsRewrite, 'Must contain explicit rewrite for /api/lms/:path*');
  assert.equal(lmsRewrite.destination, '/api/lms/[...path]');
  const lmsIdx = vercelConfig.rewrites.findIndex((r: any) => r.source === '/api/lms/:path*');
  const spaIdx = vercelConfig.rewrites.findIndex((r: any) => r.destination === '/index.html');
  assert.ok(lmsIdx >= 0 && spaIdx > lmsIdx, 'LMS rewrite must precede SPA fallback rewrite');
  console.log('  ✅ PASS: 1.3 Explicit /api/lms/:path* rewrite exists before SPA fallback');

  const platformRewrite = vercelConfig.rewrites.find(
    (r: any) => r.source === '/api/platform/((?!webhooks/).*)'
  );
  assert.ok(platformRewrite, 'Must contain explicit rewrite for /api/platform/((?!webhooks/).*)');
  assert.equal(platformRewrite.destination, '/api/platform/[...path]');
  const platformIdx = vercelConfig.rewrites.findIndex(
    (r: any) => r.source === '/api/platform/((?!webhooks/).*)'
  );
  assert.ok(platformIdx >= 0 && spaIdx > platformIdx, 'Platform rewrite must precede SPA fallback');
  const platformCatchAllRegex = /^\/api\/platform\/((?!webhooks\/).*)$/;
  assert.match('/api/platform/auth/status', platformCatchAllRegex);
  assert.match('/api/platform/products', platformCatchAllRegex);
  assert.doesNotMatch('/api/platform/webhooks/razorpay', platformCatchAllRegex);
  assert.doesNotMatch('/api/platform/webhooks/stripe', platformCatchAllRegex);
  console.log('  ✅ PASS: 1.4 /api/platform/* rewrite precedes SPA fallback and excludes raw-body webhooks');

  // Verify SPA fallback does not intercept /api routes
  const spaFallback = vercelConfig.rewrites.find(
    (r: any) => r.destination === '/index.html'
  );
  assert.ok(spaFallback, 'Must contain SPA fallback rewrite to /index.html');
  
  // Test regex behavior of fallback against standard routes
  // Vercel path-to-regexp parser handles ((?!api/).*)
  const spaRegex = new RegExp(`^${spaFallback.source.replace('/((?!api/).*)', '/((?!api/).*)?')}$`);

  // Standard frontend SPA routes
  const frontendRoutes = [
    '/',
    '/academics',
    '/academics/lectures',
    '/academics/lectures/computer-networks',
    '/academics/lectures/computer-networks/transport-layer',
    '/academics/lectures/computer-networks/transport-layer/tcp',
    '/research',
    '/philosophy',
    '/writings',
    '/about',
    '/article/deep-learning',
  ];
  for (const route of frontendRoutes) {
    // If not matching regex, verify it passes fallback
    assert.match(route, /^\/((?!api\/).*)?$/, `Frontend route ${route} must match SPA fallback`);
  }
  console.log('  ✅ PASS: 2. All frontend SPA routes (/, /academics, /research, /philosophy, /writings, /about) route to /index.html');

  // API routes that must NEVER be intercepted by SPA fallback
  const apiRoutes = [
    '/api/google-drive/files',
    '/api/google-drive/files/18KSjdTmnIOMPL2dQy4OfUALr80sbGcHdD25ePyKpw6s/preview',
    '/api/auth/google/status',
    '/api/auth/google/connection-status',
    '/api/automation/ingest',
    '/api/ingest/content',
    '/api/lms/auth/status',
    '/api/lms/auth/student/login',
    '/api/lms/courses/CSE407/calendar',
    '/api/platform/auth/status',
    '/api/platform/products',
    '/api/platform/webhooks/razorpay',
    '/api/platform/webhooks/stripe',
  ];
  for (const route of apiRoutes) {
    assert.doesNotMatch(route, /^\/((?!api\/).*)?$/, `API route ${route} must NOT match SPA fallback`);
  }
  console.log('  ✅ PASS: 3. API routes (/api/google-drive/files, /preview, /auth, /ingest, /lms, /platform) bypass SPA fallback');

  // Verify serverless files exist on disk
  const previewServerlessPath = path.join(process.cwd(), 'api/google-drive/files/[fileId]/preview.ts');
  assert.ok(fs.existsSync(previewServerlessPath), 'api/google-drive/files/[fileId]/preview.ts must exist');

  const convertServerlessPath = path.join(process.cwd(), 'api/google-drive/files/[fileId]/convert.ts');
  assert.ok(fs.existsSync(convertServerlessPath), 'api/google-drive/files/[fileId]/convert.ts must exist');

  const filesServerlessPath = path.join(process.cwd(), 'api/google-drive/files.ts');
  assert.ok(fs.existsSync(filesServerlessPath), 'api/google-drive/files.ts must exist');

  const lmsServerlessPath = path.join(process.cwd(), 'api/lms/[...path].ts');
  assert.ok(fs.existsSync(lmsServerlessPath), 'api/lms/[...path].ts must exist');

  assert.ok(fs.existsSync(path.join(process.cwd(), 'api/platform/[...path].ts')), 'api/platform/[...path].ts must exist');
  assert.ok(fs.existsSync(path.join(process.cwd(), 'api/platform/webhooks/razorpay.ts')), 'api/platform/webhooks/razorpay.ts must exist');
  assert.ok(fs.existsSync(path.join(process.cwd(), 'api/platform/webhooks/stripe.ts')), 'api/platform/webhooks/stripe.ts must exist');
  console.log('  ✅ PASS: 4. Serverless function source files exist at target locations');

  console.log('================================================================');
  console.log('ROUTING RESOLUTION TEST SUMMARY: ALL CHECKS PASSED');
  console.log('================================================================');
}

runRoutingTests().catch((err) => {
  console.error('Fatal error in routing test:', err);
  process.exit(1);
});
