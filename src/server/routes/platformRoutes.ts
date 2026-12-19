/**
 * Express Router for the Global Paid Learning & Certification Platform (/api/platform).
 *
 * SECURITY & ISOLATION:
 * - Separate HttpOnly, SameSite=Lax, Path=/api/platform cookies (`platform_session`, `platform_refresh`).
 * - `Secure` attribute enforced in production, Vercel, or HTTPS requests; false only on local plain HTTP dev.
 * - CSRF Origin/Referer validation enforced on cookie-authenticated mutations.
 * - Public registration creates `platform_profiles` only (never `student_profiles`).
 * - Faculty/Admin routes verify active, email-verified `faculty`/`admin` in `student_profiles` READ-ONLY.
 * - Never trusts client-supplied price, amount, currency gateway pairing, role, or user ID headers.
 * - Raw-body payment webhooks are mounted separately BEFORE `express.json()`.
 */

import express, { type NextFunction, type Request, type Response, type Router } from 'express';
import type {
  PlatformCheckoutOrderResult,
  PlatformCurrency,
  PlatformFacultyIdentity,
  PlatformLearnerProfile,
  PlatformOrderDto,
} from '../../types/platform.js';
import {
  assertTestPaymentMode,
  getAllowedOrigins,
  getCurrencyConfig,
  getPlatformPublicBaseUrl,
  PLATFORM_COOKIE_PATH,
  PLATFORM_REFRESH_COOKIE,
  PLATFORM_SESSION_COOKIE,
  PlatformConfigError,
} from '../services/platformConfig.js';
import { createRazorpayTestOrder } from '../services/paymentGateways/razorpayAdapter.js';
import { createStripeTestCheckoutSession } from '../services/paymentGateways/stripeAdapter.js';
import {
  defaultPlatformRepository,
  type PlatformAuthenticatedUser,
  type PlatformPgRepository,
} from '../services/platformPgRepository.js';
import {
  assertProductPricingInvariant,
  assertValidFreeProductClaim,
  generateCertificateCode,
  generateOrderNumber,
  isValidProductStatus,
  isValidProductType,
  isValidQuestionType,
  isValidResourceType,
  isValidResultVisibility,
  normalizeCertificateCode,
  normalizeCountryCode,
  normalizeEmail,
  normalizeFullName,
  normalizeIdempotencyKey,
  normalizePassword,
  normalizeSlug,
  PlatformDbUnavailableError,
  PlatformHttpError,
  requireSupportedCurrency,
  validateOptionalHttpsUrl,
  validatePlatformStoragePath,
  validateUuid,
} from '../services/platformStore.js';

export interface PlatformRouterDeps {
  repo?: PlatformPgRepository;
  createRazorpayOrder?: typeof createRazorpayTestOrder;
  createStripeCheckout?: typeof createStripeTestCheckoutSession;
}

interface PlatformAuthContext {
  user: PlatformAuthenticatedUser;
  accessToken: string;
  authSource: 'bearer' | 'cookie';
  profile: PlatformLearnerProfile | null;
  faculty: PlatformFacultyIdentity | null;
}

interface PlatformRequest extends Request {
  platformAuth?: PlatformAuthContext;
}

export function parsePlatformCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

export function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const forwarded = req.headers['x-forwarded-proto'];
  if (typeof forwarded === 'string') {
    const first = forwarded.split(',')[0].trim().toLowerCase();
    if (first === 'https') return true;
  }
  return false;
}

export function shouldUseSecureCookie(req: Request): boolean {
  return (
    process.env.NODE_ENV === 'production' ||
    process.env.VERCEL === '1' ||
    isHttpsRequest(req)
  );
}

function setPlatformAuthCookies(
  req: Request,
  res: Response,
  tokens: { accessToken: string; refreshToken: string; expiresIn: number }
): void {
  const secure = shouldUseSecureCookie(req);
  res.cookie(PLATFORM_SESSION_COOKIE, tokens.accessToken, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: PLATFORM_COOKIE_PATH,
    maxAge: Math.max(60, tokens.expiresIn) * 1000,
  });
  res.cookie(PLATFORM_REFRESH_COOKIE, tokens.refreshToken, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: PLATFORM_COOKIE_PATH,
    maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
  });
}

function clearPlatformAuthCookies(req: Request, res: Response): void {
  const secure = shouldUseSecureCookie(req);
  const opts = {
    httpOnly: true,
    secure,
    sameSite: 'lax' as const,
    path: PLATFORM_COOKIE_PATH,
  };
  res.clearCookie(PLATFORM_SESSION_COOKIE, opts);
  res.clearCookie(PLATFORM_REFRESH_COOKIE, opts);
}

function extractToken(req: Request): { token: string | null; source: 'bearer' | 'cookie' | null } {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return { token, source: 'bearer' };
  }
  const cookies = parsePlatformCookies(req.headers.cookie);
  const cookieToken = cookies[PLATFORM_SESSION_COOKIE];
  if (cookieToken) return { token: cookieToken, source: 'cookie' };
  return { token: null, source: null };
}

function isOriginAllowed(req: Request): boolean {
  const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  const refererHeader = typeof req.headers.referer === 'string' ? req.headers.referer.trim() : '';
  const candidate = originHeader || refererHeader;

  // Missing Origin and Referer on a cookie-authenticated cross-site check: allow only if Sec-Fetch-Site is same-origin
  if (!candidate) {
    const secFetchSite =
      typeof req.headers['sec-fetch-site'] === 'string'
        ? req.headers['sec-fetch-site'].trim().toLowerCase()
        : '';
    return secFetchSite === 'same-origin' || secFetchSite === 'none';
  }

  let candidateOrigin: string;
  try {
    candidateOrigin = new URL(candidate).origin;
  } catch {
    return false;
  }

  const allowed = getAllowedOrigins();
  if (allowed.has(candidateOrigin)) return true;

  const host = typeof req.headers.host === 'string' ? req.headers.host.trim() : '';
  if (host) {
    const proto = isHttpsRequest(req) ? 'https' : 'http';
    if (candidateOrigin === `${proto}://${host}`) return true;
  }
  return false;
}

function handleError(res: Response, err: unknown): void {
  if (err instanceof PlatformDbUnavailableError) {
    res.status(503).json({
      error: err.message,
      code: err.code,
      ...(err.details ? { details: err.details } : {}),
    });
    return;
  }
  if (err instanceof PlatformHttpError || err instanceof PlatformConfigError) {
    res.status(err.status).json({
      error: err.message,
      code: err.code,
      ...(err instanceof PlatformHttpError && err.details ? { details: err.details } : {}),
    });
    return;
  }
  res.status(500).json({
    error: 'An unexpected server error occurred.',
    code: 'INTERNAL_SERVER_ERROR',
  });
}

function isBodyObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function getBody(req: Request): Record<string, unknown> {
  return isBodyObject(req.body) ? req.body : {};
}

export function createPlatformRouter(deps: PlatformRouterDeps = {}): Router {
  const repo = deps.repo ?? defaultPlatformRepository;
  const razorpayOrderCreator = deps.createRazorpayOrder ?? createRazorpayTestOrder;
  const stripeCheckoutCreator = deps.createStripeCheckout ?? createStripeTestCheckoutSession;

  const router = express.Router();

  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  async function requireAuth(req: PlatformRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const { token, source } = extractToken(req);
      if (!token || !source) {
        res.status(401).json({ error: 'Authentication required.', code: 'UNAUTHORIZED' });
        return;
      }

      // Enforce CSRF Origin check on cookie-authenticated mutations
      const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase());
      if (source === 'cookie' && isMutation && !isOriginAllowed(req)) {
        res.status(403).json({
          error: 'Cross-site request rejected.',
          code: 'CSRF_ORIGIN_DENIED',
        });
        return;
      }

      const user = await repo.authenticateBearerToken(token);
      const [profile, faculty] = await Promise.all([
        repo.getProfileByAuthUserId(user.authUserId),
        repo.findFacultyByAuthUserId(user.authUserId),
      ]);

      req.platformAuth = { user, accessToken: token, authSource: source, profile, faculty };
      next();
    } catch (err) {
      handleError(res, err);
    }
  }

  async function requireVerifiedLearner(
    req: PlatformRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    await requireAuth(req, res, () => {
      const auth = req.platformAuth;
      if (!auth) return;
      if (!auth.user.emailConfirmedAt) {
        res.status(403).json({
          error: 'Please verify your email address to access this feature.',
          code: 'EMAIL_NOT_VERIFIED',
        });
        return;
      }
      if (!auth.profile) {
        res.status(403).json({
          error: 'A public learner profile is required. Please register on the learning platform.',
          code: 'LEARNER_PROFILE_REQUIRED',
        });
        return;
      }
      if (auth.profile.accountStatus === 'suspended') {
        res.status(403).json({
          error: 'Your learning platform account is suspended.',
          code: 'ACCOUNT_SUSPENDED',
        });
        return;
      }
      if (auth.profile.accountStatus !== 'active' || !auth.profile.emailVerified) {
        res.status(403).json({
          error: 'Your account email verification is still pending.',
          code: 'ACCOUNT_PENDING_VERIFICATION',
        });
        return;
      }
      next();
    });
  }

  async function requirePlatformFaculty(
    req: PlatformRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    await requireAuth(req, res, () => {
      const auth = req.platformAuth;
      if (!auth) return;
      if (!auth.faculty) {
        res.status(403).json({
          error: 'Faculty or administrator access is required.',
          code: 'FORBIDDEN_FACULTY_ONLY',
        });
        return;
      }
      next();
    });
  }

  // ---------------------------------------------------------------------------
  // Authentication Endpoints
  // ---------------------------------------------------------------------------

  router.get('/auth/status', (_req, res) => {
    const configured = repo.isConfigured();
    res.json({
      configured,
      paymentMode: 'test',
      supportedCurrencies: ['INR', 'USD'],
      emailConfirmationRequired: true,
      ...(configured ? {} : { missingConfigVars: repo.getMissingConfigVars() }),
    });
  });

  router.post('/auth/register', async (req, res) => {
    try {
      const body = getBody(req);
      const email = normalizeEmail(body.email);
      const password = normalizePassword(body.password);
      const fullName = normalizeFullName(body.fullName);
      const countryCode = normalizeCountryCode(body.countryCode, 'IN');
      const preferredCurrency: PlatformCurrency = body.preferredCurrency
        ? requireSupportedCurrency(body.preferredCurrency)
        : countryCode === 'IN'
          ? 'INR'
          : 'USD';

      const emailRedirectTo = `${getPlatformPublicBaseUrl()}/learn/verify-email`;
      const result = await repo.signUpLearner({
        email,
        password,
        fullName,
        countryCode,
        preferredCurrency,
        emailRedirectTo,
      });

      if (result.tokens && result.emailConfirmed) {
        setPlatformAuthCookies(req, res, result.tokens);
      }

      res.status(201).json({
        registered: true,
        requiresEmailVerification: !result.emailConfirmed,
        profile: result.profile,
        message: result.emailConfirmed
          ? 'Account created and active.'
          : 'Account created. Please check your email to confirm your address before signing in.',
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/auth/verify-email', async (req, res) => {
    try {
      const body = getBody(req);
      const tokenHash = typeof body.tokenHash === 'string' ? body.tokenHash.trim() : '';
      const rawType = typeof body.type === 'string' ? body.type.trim().toLowerCase() : '';
      const allowedTypes = new Set(['signup', 'email', 'magiclink']);
      const type = allowedTypes.has(rawType)
        ? (rawType as 'signup' | 'email' | 'magiclink')
        : tokenHash
          ? 'email'
          : 'signup';

      let verified: Awaited<ReturnType<PlatformPgRepository['verifyEmailOtpOrTokenHash']>>;
      if (tokenHash) {
        verified = await repo.verifyEmailOtpOrTokenHash({ tokenHash, type });
      } else {
        const email = normalizeEmail(body.email);
        const code = typeof body.code === 'string' ? body.code.trim() : '';
        if (!/^\d{6,8}$/.test(code)) {
          throw new PlatformHttpError(
            400,
            'INVALID_VERIFICATION_CODE',
            'Enter the 6-to-8 digit verification code sent to your email.'
          );
        }
        verified = await repo.verifyEmailOtpOrTokenHash({ email, code, type });
      }

      if (verified.tokens && verified.profile?.accountStatus === 'active') {
        setPlatformAuthCookies(req, res, verified.tokens);
      }

      res.json({
        verified: true,
        profile: verified.profile,
        sessionEstablished: Boolean(verified.tokens && verified.profile?.accountStatus === 'active'),
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/auth/resend-confirmation', async (req, res) => {
    try {
      const body = getBody(req);
      const email = normalizeEmail(body.email);
      await repo.resendConfirmationEmail(email, `${getPlatformPublicBaseUrl()}/learn/verify-email`);
      res.json({
        sent: true,
        message: 'If an unconfirmed account exists for this email, a confirmation message has been sent.',
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/auth/login', async (req, res) => {
    try {
      const body = getBody(req);
      const email = normalizeEmail(body.email);
      const password = normalizePassword(body.password);

      const { user, tokens } = await repo.loginWithPassword(email, password);
      if (!user.emailConfirmedAt) {
        if (tokens?.accessToken) {
          await repo.revokeBearerToken(tokens.accessToken).catch(() => false);
        }
        clearPlatformAuthCookies(req, res);
        throw new PlatformHttpError(
          403,
          'EMAIL_NOT_CONFIRMED',
          'Please verify your email address before signing in.'
        );
      }

      // Activate pending_verification profile ONLY (never suspended)
      const [profile, faculty] = await Promise.all([
        repo.activatePendingProfileIfConfirmed(user.authUserId),
        repo.findFacultyByAuthUserId(user.authUserId),
      ]);

      if (profile && profile.accountStatus === 'suspended') {
        if (tokens?.accessToken) {
          await repo.revokeBearerToken(tokens.accessToken).catch(() => false);
        }
        clearPlatformAuthCookies(req, res);
        throw new PlatformHttpError(
          403,
          'ACCOUNT_SUSPENDED',
          'Your learning platform account is suspended.'
        );
      }

      if (!profile && !faculty) {
        throw new PlatformHttpError(
          403,
          'LEARNER_PROFILE_REQUIRED',
          'No learning platform account exists for this login. Please register first.'
        );
      }

      setPlatformAuthCookies(req, res, tokens);
      res.json({
        authenticated: true,
        role: faculty ? faculty.role : 'learner',
        profile,
        faculty,
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/auth/refresh', async (req, res) => {
    try {
      const cookies = parsePlatformCookies(req.headers.cookie);
      const body = getBody(req);
      const fromCookie = cookies[PLATFORM_REFRESH_COOKIE];
      const refreshToken =
        fromCookie || (typeof body.refreshToken === 'string' ? body.refreshToken.trim() : '');

      if (!refreshToken) {
        throw new PlatformHttpError(401, 'MISSING_REFRESH_TOKEN', 'Refresh token is required.');
      }
      if (fromCookie && !isOriginAllowed(req)) {
        throw new PlatformHttpError(403, 'CSRF_ORIGIN_DENIED', 'Cross-site request rejected.');
      }

      const { user, tokens } = await repo.refreshSession(refreshToken);
      const [profile, faculty] = await Promise.all([
        user.emailConfirmedAt
          ? repo.activatePendingProfileIfConfirmed(user.authUserId)
          : repo.getProfileByAuthUserId(user.authUserId),
        repo.findFacultyByAuthUserId(user.authUserId),
      ]);

      if (profile && profile.accountStatus === 'suspended') {
        if (tokens?.accessToken) {
          await repo.revokeBearerToken(tokens.accessToken).catch(() => false);
        }
        clearPlatformAuthCookies(req, res);
        throw new PlatformHttpError(403, 'ACCOUNT_SUSPENDED', 'Account is suspended.');
      }

      setPlatformAuthCookies(req, res, tokens);
      res.json({
        authenticated: true,
        role: faculty ? faculty.role : 'learner',
        profile,
        faculty,
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/auth/logout', async (req, res) => {
    const { token, source } = extractToken(req);
    const cookies = parsePlatformCookies(req.headers.cookie);
    const refreshCookie = cookies[PLATFORM_REFRESH_COOKIE];

    if ((source === 'cookie' || (!source && Boolean(refreshCookie))) && !isOriginAllowed(req)) {
      res.status(403).json({ error: 'Cross-site request rejected.', code: 'CSRF_ORIGIN_DENIED' });
      return;
    }

    let revoked = false;
    if (token) {
      revoked = await repo.revokeBearerToken(token).catch(() => false);
    }
    if (!revoked && refreshCookie && typeof repo.refreshSession === 'function') {
      try {
        const refreshed = await repo.refreshSession(refreshCookie);
        if (refreshed?.tokens?.accessToken) {
          await repo.revokeBearerToken(refreshed.tokens.accessToken).catch(() => false);
        }
      } catch {
        // Refresh token may already be expired/revoked; always clear cookies below.
      }
    }
    clearPlatformAuthCookies(req, res);
    res.json({ loggedOut: true });
  });

  router.get('/auth/me', async (req, res) => {
    if (!repo.isConfigured()) {
      res.json({
        authenticated: false,
        configured: false,
        missingConfigVars: repo.getMissingConfigVars(),
        role: null,
        profile: null,
        faculty: null,
      });
      return;
    }
    const { token } = extractToken(req);
    if (!token) {
      res.json({
        authenticated: false,
        configured: true,
        role: null,
        profile: null,
        faculty: null,
      });
      return;
    }
    try {
      const user = await repo.authenticateBearerToken(token);
      const [profile, faculty] = await Promise.all([
        repo.getProfileByAuthUserId(user.authUserId),
        repo.findFacultyByAuthUserId(user.authUserId),
      ]);
      res.json({
        authenticated: true,
        configured: true,
        role: faculty ? faculty.role : profile ? 'learner' : null,
        profile,
        faculty,
      });
    } catch {
      res.json({
        authenticated: false,
        configured: true,
        role: null,
        profile: null,
        faculty: null,
      });
    }
  });

  router.patch('/auth/profile', requireVerifiedLearner, async (req: PlatformRequest, res) => {
    try {
      const auth = req.platformAuth!;
      const body = getBody(req);
      const patch: {
        fullName?: string;
        countryCode?: string;
        preferredCurrency?: PlatformCurrency;
      } = {};
      if (body.fullName !== undefined) patch.fullName = normalizeFullName(body.fullName);
      if (body.countryCode !== undefined) patch.countryCode = normalizeCountryCode(body.countryCode);
      if (body.preferredCurrency !== undefined) {
        patch.preferredCurrency = requireSupportedCurrency(body.preferredCurrency);
      }

      const updated = await repo.updateLearnerProfile(auth.user.authUserId, patch);
      res.json({ profile: updated });
    } catch (err) {
      handleError(res, err);
    }
  });

  // ---------------------------------------------------------------------------
  // Public Catalog & Protected Resource Delivery
  // ---------------------------------------------------------------------------

  router.get('/products', async (req, res) => {
    try {
      const typeRaw = typeof req.query.type === 'string' ? req.query.type.trim() : '';
      const type = typeRaw && isValidProductType(typeRaw) ? typeRaw : undefined;
      const freeRaw = typeof req.query.free === 'string' ? req.query.free.trim().toLowerCase() : '';
      const isFree = freeRaw === 'true' ? true : freeRaw === 'false' ? false : undefined;

      const products = await repo.listPublishedProducts({ type, isFree });
      res.json({ products, supportedCurrencies: ['INR', 'USD'], paymentMode: 'test' });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.get('/products/:slug', async (req, res) => {
    try {
      const slug = normalizeSlug(req.params.slug);
      let hasEntitlement = false;
      const { token } = extractToken(req);

      const detail = await repo.getPublishedProductDetailBySlug(slug, false);
      if (!detail) {
        throw new PlatformHttpError(404, 'PRODUCT_NOT_FOUND', 'Product not found.');
      }

      if (token) {
        try {
          const user = await repo.authenticateBearerToken(token);
          const faculty = await repo.findFacultyByAuthUserId(user.authUserId);
          hasEntitlement = faculty
            ? true
            : await repo.hasActiveEntitlement(user.authUserId, detail.id);
        } catch {
          hasEntitlement = false;
        }
      }

      const hydrated = hasEntitlement
        ? await repo.getPublishedProductDetailBySlug(slug, true)
        : detail;

      res.json({ product: hydrated });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post(
    '/products/:productId/claim-free',
    requireVerifiedLearner,
    async (req: PlatformRequest, res) => {
      try {
        const auth = req.platformAuth!;
        const productId = validateUuid(req.params.productId, 'product ID');
        const body = getBody(req);
        const idempotencyKey = normalizeIdempotencyKey(body.idempotencyKey, `free-${productId.slice(0, 8)}`);

        const product = await repo.getProductById(productId);
        if (!product) {
          throw new PlatformHttpError(404, 'PRODUCT_NOT_FOUND', 'Product not found.');
        }
        assertValidFreeProductClaim(product);

        const currency = auth.profile?.preferredCurrency ?? 'INR';
        const existingOrder = await repo.findOrderByIdempotencyKey(
          auth.user.authUserId,
          idempotencyKey
        );
        const order: PlatformOrderDto =
          existingOrder ??
          (await repo.createOrderRecord({
            orderNumber: generateOrderNumber(),
            authUserId: auth.user.authUserId,
            productId: product.id,
            gateway: 'free',
            currency,
            amountMinor: 0,
            taxAmountMinor: 0,
            totalAmountMinor: 0,
            idempotencyKey,
            buyerNameSnapshot: auth.profile!.fullName,
            buyerEmailSnapshot: auth.profile!.email,
            buyerCountrySnapshot: auth.profile!.countryCode,
            productTitleSnapshot: product.title,
            accessDurationDaysSnapshot: product.accessDurationDays,
          }));

        if (order.productId !== product.id || order.gateway !== 'free' || order.totalAmountMinor !== 0) {
          throw new PlatformHttpError(
            409,
            'IDEMPOTENCY_KEY_CONFLICT',
            'This idempotency key was already used for a different order.'
          );
        }

        const settlement = await repo.claimFreeOrderAtomic(order.id, order.currency);
        res.status(200).json({
          claimed: true,
          orderId: order.id,
          ...settlement,
        });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  router.get('/entitlements', requireVerifiedLearner, async (req: PlatformRequest, res) => {
    try {
      const auth = req.platformAuth!;
      const entitlements = await repo.listLearnerEntitlementsWithGrants(auth.user.authUserId);
      res.json({ entitlements });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.get('/resources/:resourceId/access', async (req, res) => {
    try {
      const resourceId = validateUuid(req.params.resourceId, 'resource ID');
      const resource = await repo.getResourceWithPathInternal(resourceId);
      if (!resource) {
        throw new PlatformHttpError(404, 'RESOURCE_NOT_FOUND', 'Resource not found.');
      }

      if (!resource.isPublished || !resource.isPreview) {
        const { token } = extractToken(req);
        if (!token) {
          throw new PlatformHttpError(401, 'UNAUTHORIZED', 'Sign in to access this resource.');
        }
        const user = await repo.authenticateBearerToken(token);
        const faculty = await repo.findFacultyByAuthUserId(user.authUserId);
        if (!faculty) {
          if (!resource.isPublished) {
            throw new PlatformHttpError(404, 'RESOURCE_NOT_FOUND', 'Resource not available.');
          }
          const profile = await repo.getProfileByAuthUserId(user.authUserId);
          if (!profile || profile.accountStatus !== 'active' || !profile.emailVerified) {
            throw new PlatformHttpError(403, 'FORBIDDEN_INACTIVE_LEARNER', 'Active verified learner account required.');
          }
          const entitled = await repo.hasActiveEntitlement(user.authUserId, resource.productId);
          if (!entitled) {
            throw new PlatformHttpError(403, 'FORBIDDEN_NO_ENTITLEMENT', 'Purchase or claim this product to access this resource.');
          }
        }
      }

      const access = await repo.createSignedResourceAccess(resource);
      res.json({ access });
    } catch (err) {
      handleError(res, err);
    }
  });

  // ---------------------------------------------------------------------------
  // Orders & Test-Mode Checkout Creation
  // ---------------------------------------------------------------------------

  router.post('/orders', requireVerifiedLearner, async (req: PlatformRequest, res) => {
    try {
      assertTestPaymentMode();
      const auth = req.platformAuth!;
      const body = getBody(req);
      const productId = validateUuid(body.productId, 'product ID');
      const currency = requireSupportedCurrency(body.currency);
      const idempotencyKey = normalizeIdempotencyKey(body.idempotencyKey, `ord-${productId.slice(0, 8)}`);

      const currencyConfig = getCurrencyConfig(currency);
      const product = await repo.getProductById(productId);
      if (!product || product.status !== 'published') {
        throw new PlatformHttpError(404, 'PRODUCT_NOT_FOUND', 'Product is not available for purchase.');
      }

      if (product.isFree) {
        throw new PlatformHttpError(
          400,
          'USE_FREE_CLAIM_ENDPOINT',
          'Free products must be claimed using /api/platform/products/:productId/claim-free.'
        );
      }

      // Strictly server-derived pricing — ignore any client price/amount/tax/gateway fields
      const serverPriceMinor = currency === 'INR' ? product.priceInrMinor : product.priceUsdMinor;
      if (serverPriceMinor < currencyConfig.minAmountMinor) {
        throw new PlatformHttpError(
          400,
          'CURRENCY_NOT_ENABLED_FOR_PRODUCT',
          `This product is not priced for ${currency} checkout.`
        );
      }

      const existing = await repo.findOrderByIdempotencyKey(auth.user.authUserId, idempotencyKey);
      if (existing) {
        if (existing.productId !== product.id || existing.currency !== currency) {
          throw new PlatformHttpError(
            409,
            'IDEMPOTENCY_KEY_CONFLICT',
            'This idempotency key was already used for a different product or currency.'
          );
        }
        const response: PlatformCheckoutOrderResult = {
          order: existing,
          paymentMode: 'test',
          idempotentReplay: true,
        };
        res.status(200).json(response);
        return;
      }

      let order = await repo.createOrderRecord({
        orderNumber: generateOrderNumber(),
        authUserId: auth.user.authUserId,
        productId: product.id,
        gateway: currencyConfig.gateway,
        currency,
        amountMinor: serverPriceMinor,
        taxAmountMinor: 0,
        totalAmountMinor: serverPriceMinor,
        idempotencyKey,
        buyerNameSnapshot: auth.profile!.fullName,
        buyerEmailSnapshot: auth.profile!.email,
        buyerCountrySnapshot: auth.profile!.countryCode,
        productTitleSnapshot: product.title,
        accessDurationDaysSnapshot: product.accessDurationDays,
      });

      try {
        if (currencyConfig.gateway === 'razorpay') {
          const rzp = await razorpayOrderCreator({
            amountMinor: order.totalAmountMinor,
            currency: 'INR',
            receipt: order.orderNumber,
            internalOrderId: order.id,
            productId: product.id,
          });
          order = await repo.attachGatewayReferencesToOrder(order.id, {
            gatewayOrderId: rzp.order.id,
          });
          res.status(201).json({
            order,
            paymentMode: 'test',
            checkout: {
              gateway: 'razorpay',
              keyId: rzp.keyId,
              razorpayOrderId: rzp.order.id,
              amountMinor: order.totalAmountMinor,
              currency: 'INR',
            },
          } satisfies PlatformCheckoutOrderResult);
          return;
        }

        const baseUrl = getPlatformPublicBaseUrl();
        const session = await stripeCheckoutCreator({
          amountMinor: order.totalAmountMinor,
          currency: 'USD',
          productTitle: product.title,
          internalOrderId: order.id,
          orderNumber: order.orderNumber,
          productId: product.id,
          customerEmail: auth.profile!.email,
          successUrl: `${baseUrl}/learn/orders/${order.id}?status=success`,
          cancelUrl: `${baseUrl}/learn/orders/${order.id}?status=cancelled`,
        });
        order = await repo.attachGatewayReferencesToOrder(order.id, {
          gatewaySessionId: session.id,
          gatewayPaymentId: session.paymentIntentId,
        });
        res.status(201).json({
          order,
          paymentMode: 'test',
          checkout: {
            gateway: 'stripe',
            sessionId: session.id,
            checkoutUrl: session.url,
            amountMinor: order.totalAmountMinor,
            currency: 'USD',
          },
        } satisfies PlatformCheckoutOrderResult);
      } catch (gatewayErr) {
        await repo.markOrderFailed(
          order.id,
          `Gateway initialization failed: ${gatewayErr instanceof Error ? gatewayErr.name : 'ERROR'}`
        );
        throw gatewayErr;
      }
    } catch (err) {
      handleError(res, err);
    }
  });

  router.get('/orders', requireVerifiedLearner, async (req: PlatformRequest, res) => {
    try {
      const orders = await repo.listLearnerOrders(req.platformAuth!.user.authUserId);
      res.json({ orders });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.get('/orders/:orderId', requireAuth, async (req: PlatformRequest, res) => {
    try {
      const orderId = validateUuid(req.params.orderId, 'order ID');
      const order = await repo.getOrderById(orderId);
      if (!order) {
        throw new PlatformHttpError(404, 'ORDER_NOT_FOUND', 'Order not found.');
      }
      const auth = req.platformAuth!;
      if (order.authUserId !== auth.user.authUserId && !auth.faculty) {
        throw new PlatformHttpError(403, 'FORBIDDEN', 'You do not have access to this order.');
      }
      res.json({ order });
    } catch (err) {
      handleError(res, err);
    }
  });

  // ---------------------------------------------------------------------------
  // Assessments & Server-Graded Attempts
  // ---------------------------------------------------------------------------

  router.get(
    '/assessments/:assessmentId',
    requireVerifiedLearner,
    async (req: PlatformRequest, res) => {
      try {
        const auth = req.platformAuth!;
        const assessmentId = validateUuid(req.params.assessmentId, 'assessment ID');
        const assessment = await repo.getAssessmentById(assessmentId);
        if (!assessment || (!assessment.isPublished && !auth.faculty)) {
          throw new PlatformHttpError(404, 'ASSESSMENT_NOT_FOUND', 'Assessment not found.');
        }

        if (!auth.faculty) {
          const entitled = await repo.hasActiveEntitlement(
            auth.user.authUserId,
            assessment.productId
          );
          if (!entitled) {
            throw new PlatformHttpError(
              403,
              'FORBIDDEN_NO_ENTITLEMENT',
              'Active product access is required to view this assessment.'
            );
          }
        }

        const questions = await repo.listLearnerSafeQuestions(assessmentId);
        res.json({ assessment, questions });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  router.post(
    '/assessments/:assessmentId/start',
    requireVerifiedLearner,
    async (req: PlatformRequest, res) => {
      try {
        const auth = req.platformAuth!;
        const assessmentId = validateUuid(req.params.assessmentId, 'assessment ID');
        const result = await repo.startAttemptAtomic(auth.user.authUserId, assessmentId);
        res.status(200).json(result);
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  router.post(
    '/attempts/:attemptId/submit',
    requireVerifiedLearner,
    async (req: PlatformRequest, res) => {
      try {
        const auth = req.platformAuth!;
        const attemptId = validateUuid(req.params.attemptId, 'attempt ID');
        const body = getBody(req);
        const idempotencyKey = normalizeIdempotencyKey(body.idempotencyKey);
        if (!isBodyObject(body.answers)) {
          throw new PlatformHttpError(400, 'INVALID_ANSWERS', 'Answers must be an object mapping question IDs to option indexes.');
        }

        const answerKeys = Object.keys(body.answers);
        if (answerKeys.length > 500) {
          throw new PlatformHttpError(
            400,
            'INVALID_ANSWERS',
            'Answers cannot contain more than 500 question entries.'
          );
        }

        const questionUuidRe =
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        const sanitizedAnswers: Record<string, number> = {};
        for (const qId of answerKeys) {
          if (!questionUuidRe.test(qId)) {
            throw new PlatformHttpError(
              400,
              'INVALID_ANSWERS',
              'Each answer key must be a valid question UUID.'
            );
          }
          const val = body.answers[qId];
          if (typeof val === 'number' && Number.isSafeInteger(val) && val >= -1 && val <= 100) {
            sanitizedAnswers[qId.toLowerCase()] = val;
          }
        }

        const result = await repo.submitAttemptAtomic(
          auth.user.authUserId,
          attemptId,
          sanitizedAnswers,
          idempotencyKey
        );
        res.status(200).json(result);
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  router.get('/attempts', requireVerifiedLearner, async (req: PlatformRequest, res) => {
    try {
      const assessmentId =
        typeof req.query.assessmentId === 'string' && req.query.assessmentId.trim()
          ? validateUuid(req.query.assessmentId, 'assessment ID')
          : undefined;
      const attempts = await repo.listLearnerAttempts(
        req.platformAuth!.user.authUserId,
        assessmentId
      );
      res.json({ attempts });
    } catch (err) {
      handleError(res, err);
    }
  });

  // ---------------------------------------------------------------------------
  // Certificates & Public Non-PII Verification
  // ---------------------------------------------------------------------------

  router.post(
    '/certificates/:productId/issue',
    requireVerifiedLearner,
    async (req: PlatformRequest, res) => {
      try {
        const productId = validateUuid(req.params.productId, 'product ID');
        const code = generateCertificateCode();
        const result = await repo.issueCertificateAtomic(
          req.platformAuth!.user.authUserId,
          productId,
          code
        );
        res.status(200).json(result);
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  router.get('/certificates', requireVerifiedLearner, async (req: PlatformRequest, res) => {
    try {
      const certificates = await repo.listLearnerCertificates(req.platformAuth!.user.authUserId);
      res.json({ certificates });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.get('/certificates/verify/:code', async (req, res) => {
    try {
      const code = normalizeCertificateCode(req.params.code);
      const verification = await repo.verifyCertificatePublic(code);
      if (!verification) {
        res.status(404).json({ valid: false, certificateCode: code, error: 'Certificate not found.' });
        return;
      }
      res.json(verification);
    } catch (err) {
      handleError(res, err);
    }
  });

  // ---------------------------------------------------------------------------
  // Faculty / Admin Endpoints (Read-Only student_profiles RBAC)
  // ---------------------------------------------------------------------------

  router.get('/admin/products', requirePlatformFaculty, async (_req, res) => {
    try {
      const products = await repo.listAllProductsAdmin();
      res.json({ products });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/admin/products', requirePlatformFaculty, async (req: PlatformRequest, res) => {
    try {
      const body = getBody(req);
      const slug = normalizeSlug(body.slug);
      if (!isValidProductType(body.productType)) {
        throw new PlatformHttpError(400, 'INVALID_PRODUCT_TYPE', 'Invalid product type.');
      }
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      if (title.length < 3 || title.length > 160) {
        throw new PlatformHttpError(400, 'INVALID_TITLE', 'Title must be 3-160 characters.');
      }
      const isFree = Boolean(body.isFree);
      const priceInrMinor = Number(body.priceInrMinor ?? 0);
      const priceUsdMinor = Number(body.priceUsdMinor ?? 0);
      assertProductPricingInvariant({ isFree, priceInrMinor, priceUsdMinor });

      const status = body.status !== undefined ? body.status : 'draft';
      if (!isValidProductStatus(status)) {
        throw new PlatformHttpError(400, 'INVALID_STATUS', 'Invalid product status.');
      }

      const accessDurationDays =
        body.accessDurationDays === null || body.accessDurationDays === undefined
          ? null
          : Number(body.accessDurationDays);
      if (
        accessDurationDays !== null &&
        (!Number.isSafeInteger(accessDurationDays) || accessDurationDays <= 0)
      ) {
        throw new PlatformHttpError(400, 'INVALID_DURATION', 'accessDurationDays must be null or a positive integer.');
      }

      const passingPercentage = Number(body.passingPercentage ?? 70);
      if (Number.isNaN(passingPercentage) || passingPercentage < 0 || passingPercentage > 100) {
        throw new PlatformHttpError(400, 'INVALID_PASSING_SCORE', 'passingPercentage must be 0-100.');
      }

      const product = await repo.createProductAdmin({
        slug,
        productType: body.productType,
        title,
        subtitle: typeof body.subtitle === 'string' ? body.subtitle.trim().slice(0, 240) : '',
        description: typeof body.description === 'string' ? body.description.trim().slice(0, 4000) : '',
        syllabusSummary: Array.isArray(body.syllabusSummary) ? body.syllabusSummary : [],
        thumbnailUrl: validateOptionalHttpsUrl(body.thumbnailUrl),
        isFree,
        priceInrMinor,
        priceUsdMinor,
        accessDurationDays,
        grantsCertificate: Boolean(body.grantsCertificate),
        passingPercentage,
        status,
        createdBy: req.platformAuth!.user.authUserId,
      });

      res.status(201).json({ product });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.patch(
    '/admin/products/:productId',
    requirePlatformFaculty,
    async (req: PlatformRequest, res) => {
      try {
        const productId = validateUuid(req.params.productId, 'product ID');
        const existing = await repo.getProductById(productId);
        if (!existing) {
          throw new PlatformHttpError(404, 'PRODUCT_NOT_FOUND', 'Product not found.');
        }

        const body = getBody(req);
        const patch: Record<string, unknown> = {};
        if (body.title !== undefined) {
          const title = typeof body.title === 'string' ? body.title.trim() : '';
          if (title.length < 3 || title.length > 160) {
            throw new PlatformHttpError(400, 'INVALID_TITLE', 'Title must be 3-160 characters.');
          }
          patch.title = title;
        }
        if (body.subtitle !== undefined && typeof body.subtitle === 'string') {
          patch.subtitle = body.subtitle.trim().slice(0, 240);
        }
        if (body.description !== undefined && typeof body.description === 'string') {
          patch.description = body.description.trim().slice(0, 4000);
        }
        if (body.status !== undefined) {
          if (!isValidProductStatus(body.status)) {
            throw new PlatformHttpError(400, 'INVALID_STATUS', 'Invalid product status.');
          }
          patch.status = body.status;
        }
        if (body.isFree !== undefined || body.priceInrMinor !== undefined || body.priceUsdMinor !== undefined) {
          const isFree = body.isFree !== undefined ? Boolean(body.isFree) : existing.isFree;
          const priceInrMinor =
            body.priceInrMinor !== undefined ? Number(body.priceInrMinor) : existing.priceInrMinor;
          const priceUsdMinor =
            body.priceUsdMinor !== undefined ? Number(body.priceUsdMinor) : existing.priceUsdMinor;
          assertProductPricingInvariant({ isFree, priceInrMinor, priceUsdMinor });
          patch.is_free = isFree;
          patch.price_inr_minor = priceInrMinor;
          patch.price_usd_minor = priceUsdMinor;
        }

        const product = await repo.updateProductAdmin(productId, patch);
        res.json({ product });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  router.post(
    '/admin/products/:productId/resources',
    requirePlatformFaculty,
    async (req: PlatformRequest, res) => {
      try {
        const productId = validateUuid(req.params.productId, 'product ID');
        const body = getBody(req);
        if (!isValidResourceType(body.resourceType)) {
          throw new PlatformHttpError(400, 'INVALID_RESOURCE_TYPE', 'Invalid resource type.');
        }
        const title = typeof body.title === 'string' ? body.title.trim() : '';
        if (title.length < 2 || title.length > 160) {
          throw new PlatformHttpError(400, 'INVALID_TITLE', 'Resource title must be 2-160 characters.');
        }
        const storageObjectPath = validatePlatformStoragePath(body.storageObjectPath);
        const sortOrder = Number(body.sortOrder ?? 1);
        if (!Number.isSafeInteger(sortOrder) || sortOrder <= 0) {
          throw new PlatformHttpError(400, 'INVALID_SORT_ORDER', 'sortOrder must be a positive integer.');
        }

        const resource = await repo.createProductResourceAdmin({
          productId,
          title,
          resourceType: body.resourceType,
          storageObjectPath,
          mimeType: typeof body.mimeType === 'string' ? body.mimeType.trim() : 'application/pdf',
          sortOrder,
          isPreview: Boolean(body.isPreview),
          isPublished: Boolean(body.isPublished),
        });
        res.status(201).json({ resource });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  router.post('/admin/assessments', requirePlatformFaculty, async (req: PlatformRequest, res) => {
    try {
      const body = getBody(req);
      const productId = validateUuid(body.productId, 'product ID');
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      if (title.length < 3 || title.length > 160) {
        throw new PlatformHttpError(400, 'INVALID_TITLE', 'Title must be 3-160 characters.');
      }
      const durationMinutes = Number(body.durationMinutes ?? 30);
      if (!Number.isSafeInteger(durationMinutes) || durationMinutes <= 0 || durationMinutes > 240) {
        throw new PlatformHttpError(400, 'INVALID_DURATION', 'durationMinutes must be 1-240.');
      }
      const passingPercentage = Number(body.passingPercentage ?? 70);
      if (Number.isNaN(passingPercentage) || passingPercentage < 0 || passingPercentage > 100) {
        throw new PlatformHttpError(400, 'INVALID_PASSING_SCORE', 'passingPercentage must be 0-100.');
      }
      const maxAttempts = Number(body.maxAttempts ?? 3);
      if (!Number.isSafeInteger(maxAttempts) || maxAttempts <= 0 || maxAttempts > 20) {
        throw new PlatformHttpError(400, 'INVALID_MAX_ATTEMPTS', 'maxAttempts must be 1-20.');
      }
      const resultVisibility = body.resultVisibility ?? 'immediate_with_explanations';
      if (!isValidResultVisibility(resultVisibility)) {
        throw new PlatformHttpError(400, 'INVALID_VISIBILITY', 'Invalid resultVisibility value.');
      }

      const assessment = await repo.createAssessmentAdmin({
        productId,
        title,
        instructions: typeof body.instructions === 'string' ? body.instructions.trim().slice(0, 4000) : '',
        durationMinutes,
        passingPercentage,
        maxAttempts,
        resultVisibility,
        isCertificationExam: Boolean(body.isCertificationExam),
        isPublished: Boolean(body.isPublished),
      });
      res.status(201).json({ assessment });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post(
    '/admin/assessments/:assessmentId/questions',
    requirePlatformFaculty,
    async (req: PlatformRequest, res) => {
      try {
        const assessmentId = validateUuid(req.params.assessmentId, 'assessment ID');
        const body = getBody(req);
        const questionOrder = Number(body.questionOrder ?? 1);
        const questionType = body.questionType ?? 'mcq';
        if (!isValidQuestionType(questionType)) {
          throw new PlatformHttpError(400, 'INVALID_QUESTION_TYPE', 'Invalid questionType.');
        }
        const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
        const options = Array.isArray(body.options) ? body.options.map((v) => String(v)) : [];
        const correctOptionIndex = Number(body.correctOptionIndex);
        const marks = Number(body.marks ?? 1);

        if (
          !prompt ||
          options.length < 2 ||
          !Number.isSafeInteger(correctOptionIndex) ||
          correctOptionIndex < 0 ||
          correctOptionIndex >= options.length ||
          Number.isNaN(marks) ||
          marks <= 0
        ) {
          throw new PlatformHttpError(400, 'INVALID_QUESTION', 'Question payload failed validation.');
        }

        const question = await repo.addQuestionAdmin({
          assessmentId,
          questionOrder,
          questionType,
          prompt,
          options,
          correctOptionIndex,
          marks,
          explanation: typeof body.explanation === 'string' ? body.explanation.trim() : '',
          topicTag: typeof body.topicTag === 'string' && body.topicTag.trim() ? body.topicTag.trim() : 'General',
        });
        res.status(201).json({ question });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  router.get('/admin/orders', requirePlatformFaculty, async (req, res) => {
    try {
      const reviewOnly = req.query.reviewOnly === 'true';
      const orders = await repo.listOrdersAdmin({ reviewOnly });
      res.json({ orders });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post(
    '/admin/orders/:orderId/resolve-review',
    requirePlatformFaculty,
    async (req: PlatformRequest, res) => {
      try {
        const orderId = validateUuid(req.params.orderId, 'order ID');
        const body = getBody(req);
        const note = typeof body.resolutionNote === 'string' ? body.resolutionNote.trim() : '';
        if (note.length < 5 || note.length > 500) {
          throw new PlatformHttpError(400, 'INVALID_NOTE', 'Resolution note must be 5-500 characters.');
        }
        const order = await repo.resolveOrderReviewAdmin(
          orderId,
          note,
          req.platformAuth!.faculty!.email
        );
        res.json({ order });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  router.post(
    '/admin/certificates/:certificateId/revoke',
    requirePlatformFaculty,
    async (req: PlatformRequest, res) => {
      try {
        const certificateId = validateUuid(req.params.certificateId, 'certificate ID');
        const body = getBody(req);
        const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
        if (reason.length < 5 || reason.length > 500) {
          throw new PlatformHttpError(400, 'INVALID_REASON', 'Revocation reason must be 5-500 characters.');
        }
        const certificate = await repo.revokeCertificateAdmin(certificateId, reason);
        res.json({ certificate });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  return router;
}

export const platformRouter = createPlatformRouter();
export default platformRouter;
