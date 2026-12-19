import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { siteConfig } from '../src/config/site.js';
import {
  fetchProductDetailBySlug,
  fetchPublishedProducts,
  formatPlatformPrice,
  getProductTypeLabel,
  getResourceTypeLabel,
  getResultVisibilityLabel,
  isPlatformDbUnavailableError,
  isPlatformNotFoundError,
  isSafeImageUrl,
  parseSyllabusEntries,
  PlatformApiError,
} from '../src/services/platformClient.js';

async function runTests() {
  console.log('================================================================');
  console.log('🧪 RUNNING PLATFORM CATALOG CLIENT & NAV TESTS (MOCKED)');
  console.log('================================================================');

  // 1. Shared navigation includes Paid Services -> /paid-services
  const paidLink = siteConfig.navLinks.find((l) => l.href === '/paid-services');
  assert.ok(paidLink, 'siteConfig.navLinks must include /paid-services');
  assert.equal(paidLink.label, 'Paid Services');
  console.log('  ✅ PASS: 1. siteConfig.navLinks includes "Paid Services" -> /paid-services');

  // 2. Price formatting, category labels & safe image URL guard
  assert.equal(formatPlatformPrice(49900, 'INR'), '₹499');
  assert.equal(formatPlatformPrice(1999, 'USD'), '$19.99');
  assert.equal(getProductTypeLabel('certification_exam'), 'Certification Exam');
  assert.equal(getProductTypeLabel('skill_assessment'), 'Skill Assessment');
  assert.equal(isSafeImageUrl('https://cdn.example.com/thumb.jpg'), true);
  assert.equal(isSafeImageUrl('/images/catalog.png'), true);
  assert.equal(isSafeImageUrl('http://insecure.example.com/a.jpg'), false);
  assert.equal(isSafeImageUrl('javascript:alert(1)'), false);
  assert.equal(isSafeImageUrl('//evil.example.com/a.jpg'), false);
  assert.equal(isSafeImageUrl(null), false);
  console.log('  ✅ PASS: 2. Formatting helpers & safe image URL validation verified');

  const originalFetch = globalThis.fetch;
  try {
    // 3. Successful fetch + query parameters + credentials: 'include'
    let capturedUrl = '';
    let capturedInit: RequestInit | undefined;
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      capturedUrl = String(url);
      capturedInit = init;
      return new Response(
        JSON.stringify({
          products: [
            {
              id: 'prod-1',
              slug: 'genai-cert',
              productType: 'certification_exam',
              title: 'GenAI Certification',
              subtitle: 'Comprehensive exam',
              description: 'Test mastery across LLMs and RAG.',
              syllabusSummary: [],
              thumbnailUrl: null,
              isFree: false,
              priceInrMinor: 99900,
              priceUsdMinor: 1900,
              accessDurationDays: 180,
              grantsCertificate: true,
              passingPercentage: 70,
              status: 'published',
              createdAt: '2026-12-19T00:00:00Z',
              updatedAt: '2026-12-19T00:00:00Z',
            },
          ],
          supportedCurrencies: ['INR', 'USD'],
          paymentMode: 'test',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const okRes = await fetchPublishedProducts({ type: 'certification_exam', isFree: false });
    assert.equal(capturedUrl, '/api/platform/products?type=certification_exam&free=false');
    assert.equal(capturedInit?.credentials, 'include');
    assert.equal(capturedInit?.method, 'GET');
    assert.equal(okRes.products.length, 1);
    assert.equal(okRes.products[0].slug, 'genai-cert');
    console.log('  ✅ PASS: 3. fetchPublishedProducts fetches GET /api/platform/products with typed response');

    // 4. 503 PLATFORM_DB_UNAVAILABLE mapped cleanly
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          code: 'PLATFORM_DB_UNAVAILABLE',
          error: 'Platform database service is not configured.',
        }),
        { status: 503, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch;

    let caught503: unknown;
    try {
      await fetchPublishedProducts();
    } catch (err) {
      caught503 = err;
    }
    assert.ok(isPlatformDbUnavailableError(caught503), '503 PLATFORM_DB_UNAVAILABLE must be recognized');
    assert.equal((caught503 as PlatformApiError).status, 503);
    console.log('  ✅ PASS: 4. 503 PLATFORM_DB_UNAVAILABLE recognized for setup-pending UI state');

    // 5. Generic 500 error mapped safely without leaking internal backend text
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ code: 'INTERNAL_ERROR', error: 'Unexpected failure.' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;

    let caught500: unknown;
    try {
      await fetchPublishedProducts();
    } catch (err) {
      caught500 = err;
    }
    assert.ok(caught500 instanceof PlatformApiError);
    assert.equal(isPlatformDbUnavailableError(caught500), false);
    assert.equal((caught500 as PlatformApiError).message, 'Unable to load the paid services catalog.');
    console.log('  ✅ PASS: 5. Non-503 500 errors surface safely as PlatformApiError with fallback message');

    // 6. Empty catalog response handled safely
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ products: [], supportedCurrencies: ['INR', 'USD'], paymentMode: 'test' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch;
    const emptyRes = await fetchPublishedProducts();
    assert.deepEqual(emptyRes.products, []);
    console.log('  ✅ PASS: 6. Empty catalog payload handled cleanly');

    // 7. fetchProductDetailBySlug fetches /api/platform/products/:slug with full DTO
    let detailUrl = '';
    globalThis.fetch = (async (url: string | URL | Request) => {
      detailUrl = String(url);
      return new Response(
        JSON.stringify({
          product: {
            id: 'prod-1',
            slug: 'genai-cert',
            productType: 'certification_exam',
            title: 'GenAI Certification',
            subtitle: 'Comprehensive exam',
            description: 'Test mastery across LLMs and RAG.',
            syllabusSummary: [
              'Foundations of Transformers',
              { title: 'RAG Pipelines', description: 'Chunking, indexing, and grounding.' },
              { invalid: true },
            ],
            thumbnailUrl: null,
            isFree: false,
            priceInrMinor: 99900,
            priceUsdMinor: 1900,
            accessDurationDays: 180,
            grantsCertificate: true,
            passingPercentage: 70,
            status: 'published',
            createdAt: '2026-12-19T00:00:00Z',
            updatedAt: '2026-12-19T00:00:00Z',
            resources: [
              {
                id: 'res-1',
                productId: 'prod-1',
                title: 'Exam Syllabus PDF',
                resourceType: 'pdf',
                mimeType: 'application/pdf',
                sortOrder: 1,
                isPreview: true,
                isPublished: true,
                createdAt: '2026-12-19T00:00:00Z',
              },
            ],
            assessments: [
              {
                id: 'asmt-1',
                productId: 'prod-1',
                title: 'Final Certification Exam',
                instructions: 'Complete in one sitting.',
                durationMinutes: 60,
                passingPercentage: 70,
                maxAttempts: 2,
                resultVisibility: 'score_only',
                isCertificationExam: true,
                isPublished: true,
                createdAt: '2026-12-19T00:00:00Z',
              },
            ],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const detail = await fetchProductDetailBySlug('GenAI-Cert');
    assert.equal(detailUrl, '/api/platform/products/genai-cert');
    assert.equal(detail.resources.length, 1);
    assert.equal(detail.assessments.length, 1);
    console.log('  ✅ PASS: 7. fetchProductDetailBySlug calls GET /api/platform/products/:slug and returns detail DTO');

    // 8. 404 PRODUCT_NOT_FOUND & 400 INVALID_SLUG classified as not found
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ code: 'PRODUCT_NOT_FOUND', error: 'Product not found.' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;
    let err404: unknown;
    try {
      await fetchProductDetailBySlug('missing-item');
    } catch (err) {
      err404 = err;
    }
    assert.ok(isPlatformNotFoundError(err404));

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ code: 'INVALID_SLUG', error: 'Invalid slug.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;
    let errBadSlug: unknown;
    try {
      await fetchProductDetailBySlug('bad_slug!');
    } catch (err) {
      errBadSlug = err;
    }
    assert.ok(isPlatformNotFoundError(errBadSlug));
    console.log('  ✅ PASS: 8. 404 PRODUCT_NOT_FOUND and 400 INVALID_SLUG map to not-found state');

    // 9. 503 PLATFORM_DB_UNAVAILABLE handled cleanly on product detail fetch
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ code: 'PLATFORM_DB_UNAVAILABLE', error: 'DB unavailable.' }),
        { status: 503, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch;
    let detail503: unknown;
    try {
      await fetchProductDetailBySlug('genai-cert');
    } catch (err) {
      detail503 = err;
    }
    assert.ok(isPlatformDbUnavailableError(detail503));
    console.log('  ✅ PASS: 9. Detail fetch recognizes 503 PLATFORM_DB_UNAVAILABLE');

    // 10. Resource, result visibility, and syllabus helpers
    assert.equal(getResourceTypeLabel('cheatsheet'), 'Reference Sheet');
    assert.equal(getResultVisibilityLabel('immediate_with_explanations'), 'Score and answer explanations');
    assert.deepEqual(
      parseSyllabusEntries([
        'Intro',
        { title: 'Topic A', description: 'Details A' },
        { foo: 'ignored' },
        '',
      ]),
      [{ title: 'Intro' }, { title: 'Topic A', description: 'Details A' }]
    );
    console.log('  ✅ PASS: 10. Resource labels, visibility labels, and syllabusSummary parser verified');

    // 11. ProductCard link target matches App.tsx /paid-services/product/:slug route
    const cardSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/platform/ProductCard.tsx'),
      'utf8'
    );
    const appSrc = fs.readFileSync(path.join(process.cwd(), 'src/App.tsx'), 'utf8');
    assert.match(cardSrc, /\/paid-services\/product\/\$\{encodeURIComponent\(product\.slug\)\}/);
    assert.match(appSrc, /path\.startsWith\('\/paid-services\/product\/'\)/);
    assert.match(appSrc, /<ProductDetailPage slug=\{decodedSlug\}/);
    console.log('  ✅ PASS: 11. ProductCard detail href aligns with App.tsx /paid-services/product/:slug route');
  } finally {
    globalThis.fetch = originalFetch;
  }

  console.log('================================================================');
  console.log('PLATFORM CATALOG CLIENT TEST SUMMARY: ALL 11 CHECKS PASSED');
  console.log('================================================================');
}

runTests().catch((err) => {
  console.error('Fatal error in platformCatalogClient test:', err);
  process.exit(1);
});
