/**
 * Typed frontend API client for the Global Paid Learning & Certification Platform (/api/platform).
 *
 * Phase 2A scope: read-only public catalog retrieval and safe formatting helpers.
 * Strictly isolated from Academic LMS APIs (/api/lms/*) and LMS authentication.
 */

import type {
  PlatformAuthSessionResponse,
  PlatformCertificateDto,
  PlatformCheckoutOrderResult,
  PlatformCurrency,
  PlatformEntitlementDto,
  PlatformFacultyIdentity,
  PlatformLearnerProfile,
  PlatformOrderDto,
  PlatformOrderStatus,
  PlatformEntitlementStatus,
  PlatformProductDetailDto,
  PlatformProductDto,
  PlatformProductType,
  PlatformResourceAccessDto,
  PlatformResourceType,
  PlatformResultVisibility,
} from '../types/platform';

export interface PlatformCatalogResponse {
  products: PlatformProductDto[];
  supportedCurrencies: PlatformCurrency[];
  paymentMode: 'test';
}

export interface PlatformProductDetailResponse {
  product: PlatformProductDetailDto;
}

export interface PlatformCatalogQuery {
  type?: PlatformProductType;
  isFree?: boolean;
  signal?: AbortSignal;
}

export interface PlatformSyllabusEntry {
  title: string;
  description?: string;
}

export class PlatformApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'PlatformApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function isPlatformDbUnavailableError(err: unknown): err is PlatformApiError {
  return (
    err instanceof PlatformApiError &&
    err.status === 503 &&
    err.code === 'PLATFORM_DB_UNAVAILABLE'
  );
}

export function isPlatformNotFoundError(err: unknown): err is PlatformApiError {
  return (
    err instanceof PlatformApiError &&
    ((err.status === 404 && err.code === 'PRODUCT_NOT_FOUND') ||
      (err.status === 400 && err.code === 'INVALID_SLUG') ||
      err.status === 404)
  );
}

const PRODUCT_TYPE_LABELS: Record<PlatformProductType, string> = {
  test: 'Practice Test',
  skill_assessment: 'Skill Assessment',
  certification_exam: 'Certification Exam',
  learning_bundle: 'Learning Bundle',
};

const RESOURCE_TYPE_LABELS: Record<PlatformResourceType, string> = {
  pdf: 'PDF Document',
  slides: 'Slide Deck',
  workbook: 'Workbook',
  cheatsheet: 'Reference Sheet',
  reference: 'Reference Guide',
};

const RESULT_VISIBILITY_LABELS: Record<PlatformResultVisibility, string> = {
  score_only: 'Score summary only',
  immediate_with_explanations: 'Score and answer explanations',
};

export function getProductTypeLabel(type: PlatformProductType): string {
  return PRODUCT_TYPE_LABELS[type] ?? 'Program';
}

export function getResourceTypeLabel(type: PlatformResourceType): string {
  return RESOURCE_TYPE_LABELS[type] ?? 'Learning Resource';
}

export function getResultVisibilityLabel(visibility: PlatformResultVisibility): string {
  return RESULT_VISIBILITY_LABELS[visibility] ?? 'Score summary';
}

export function parseSyllabusEntries(raw: unknown): PlatformSyllabusEntry[] {
  if (!Array.isArray(raw)) return [];
  const entries: PlatformSyllabusEntry[] = [];
  for (const item of raw) {
    if (typeof item === 'string') {
      const trimmed = item.trim();
      if (trimmed) entries.push({ title: trimmed });
      continue;
    }
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      const record = item as Record<string, unknown>;
      const titleCandidate =
        typeof record.title === 'string'
          ? record.title.trim()
          : typeof record.topic === 'string'
            ? record.topic.trim()
            : typeof record.name === 'string'
              ? record.name.trim()
              : '';
      const descCandidate =
        typeof record.description === 'string'
          ? record.description.trim()
          : typeof record.summary === 'string'
            ? record.summary.trim()
            : '';
      if (titleCandidate) {
        entries.push(
          descCandidate
            ? { title: titleCandidate, description: descCandidate }
            : { title: titleCandidate }
        );
      }
    }
  }
  return entries;
}

export function formatPlatformPrice(
  amountMinor: number,
  currency: PlatformCurrency
): string {
  const major = amountMinor / 100;
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: Number.isInteger(major) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(major);
}

export function isSafeImageUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

interface RawPlatformErrorBody {
  error?: unknown;
  message?: unknown;
  code?: unknown;
  details?: unknown;
}

interface PlatformRequestOptions {
  method?: 'GET' | 'POST' | 'PATCH';
  body?: Record<string, unknown>;
  signal?: AbortSignal;
}

async function requestPlatformJson<T>(
  endpoint: string,
  fallbackMessage: string,
  options?: PlatformRequestOptions | AbortSignal
): Promise<T> {
  const opts: PlatformRequestOptions =
    options && typeof AbortSignal !== 'undefined' && options instanceof AbortSignal
      ? { signal: options }
      : (options as PlatformRequestOptions | undefined) ?? {};

  const method = opts.method ?? 'GET';
  const headers: Record<string, string> = { Accept: 'application/json' };
  let encodedBody: string | undefined;
  if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    encodedBody = JSON.stringify(opts.body);
  }

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method,
      credentials: 'include',
      headers,
      body: encodedBody,
      signal: opts.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new PlatformApiError(
      0,
      'NETWORK_ERROR',
      'Unable to reach the service right now. Please try again.'
    );
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    const errBody = (body && typeof body === 'object' ? body : {}) as RawPlatformErrorBody;
    const code =
      typeof errBody.code === 'string' && errBody.code.trim()
        ? errBody.code.trim()
        : `HTTP_${response.status}`;
    const rawMessage =
      typeof errBody.error === 'string' && errBody.error.trim()
        ? errBody.error.trim()
        : typeof errBody.message === 'string' && errBody.message.trim()
          ? errBody.message.trim()
          : '';
    // Only expose backend message directly when it is a safe client-facing error (never 500 internals)
    const message =
      response.status >= 500 && code !== 'PLATFORM_DB_UNAVAILABLE'
        ? fallbackMessage
        : rawMessage || fallbackMessage;
    const details =
      errBody.details && typeof errBody.details === 'object' && !Array.isArray(errBody.details)
        ? (errBody.details as Record<string, unknown>)
        : undefined;
    throw new PlatformApiError(response.status, code, message, details);
  }

  return body as T;
}

export async function fetchPublishedProducts(
  query: PlatformCatalogQuery = {}
): Promise<PlatformCatalogResponse> {
  const params = new URLSearchParams();
  if (query.type) {
    params.set('type', query.type);
  }
  if (typeof query.isFree === 'boolean') {
    params.set('free', String(query.isFree));
  }

  const queryString = params.toString();
  const endpoint = queryString
    ? `/api/platform/products?${queryString}`
    : '/api/platform/products';

  const body = await requestPlatformJson<Partial<PlatformCatalogResponse>>(
    endpoint,
    'Unable to load the paid services catalog.',
    query.signal
  );

  const payload = body && typeof body === 'object' ? body : {};
  const products = Array.isArray(payload.products) ? payload.products : [];
  const supportedCurrencies = Array.isArray(payload.supportedCurrencies)
    ? payload.supportedCurrencies
    : (['INR', 'USD'] as PlatformCurrency[]);

  return {
    products,
    supportedCurrencies,
    paymentMode: 'test',
  };
}

export async function fetchProductDetailBySlug(
  slug: string,
  signal?: AbortSignal
): Promise<PlatformProductDetailDto> {
  const normalizedSlug = slug.trim().toLowerCase();
  const endpoint = `/api/platform/products/${encodeURIComponent(normalizedSlug)}`;
  const body = await requestPlatformJson<Partial<PlatformProductDetailResponse>>(
    endpoint,
    'Unable to load this program right now.',
    signal
  );

  if (!body || typeof body !== 'object' || !body.product) {
    throw new PlatformApiError(404, 'PRODUCT_NOT_FOUND', 'Program not found.');
  }

  return body.product;
}

// ---------------------------------------------------------------------------
// Isolated Paid Services Learner Authentication & Profile Client
// ---------------------------------------------------------------------------

export type PlatformVerificationType = 'signup' | 'email' | 'magiclink';

export interface PlatformAuthStatusResponse {
  configured: boolean;
  paymentMode: 'test';
  supportedCurrencies: PlatformCurrency[];
  emailConfirmationRequired: boolean;
}

export interface PlatformRegisterRequest {
  fullName: string;
  email: string;
  password: string;
  countryCode?: string;
  preferredCurrency?: PlatformCurrency;
}

export interface PlatformRegisterResponse {
  registered: boolean;
  requiresEmailVerification: boolean;
  profile: PlatformLearnerProfile;
  message: string;
}

export interface PlatformVerifyEmailResponse {
  verified: boolean;
  profile: PlatformLearnerProfile | null;
  sessionEstablished: boolean;
}

export interface PlatformResendConfirmationResponse {
  sent: boolean;
  message: string;
}

export interface PlatformLoginResponse {
  authenticated: boolean;
  role: 'learner' | 'faculty' | 'admin';
  profile: PlatformLearnerProfile | null;
  faculty: PlatformFacultyIdentity | null;
}

export interface PlatformProfileUpdateRequest {
  fullName?: string;
  countryCode?: string;
  preferredCurrency?: PlatformCurrency;
}

export interface PlatformProfileUpdateResponse {
  profile: PlatformLearnerProfile;
}

export type PlatformVerifyEmailPayload =
  | { tokenHash: string; type?: PlatformVerificationType }
  | { email: string; code: string; type?: PlatformVerificationType };

export function sanitizePlatformReturnPath(raw: string | null | undefined): string {
  if (!raw) return '/paid-services';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/paid-services')) return '/paid-services';
  if (trimmed.startsWith('//') || trimmed.includes('\\')) return '/paid-services';
  // Prevent bouncing back into auth pages after sign-in
  if (
    trimmed.startsWith('/paid-services/login') ||
    trimmed.startsWith('/paid-services/register') ||
    trimmed.startsWith('/paid-services/verify')
  ) {
    return '/paid-services/account';
  }
  return trimmed;
}

export function getSafePlatformAuthErrorMessage(
  err: unknown,
  fallback = 'Unable to complete this request right now. Please try again.'
): string {
  if (!(err instanceof PlatformApiError)) {
    return fallback;
  }
  switch (err.code) {
    case 'PLATFORM_DB_UNAVAILABLE':
      return 'Learner accounts are currently being configured. Please check back soon.';
    case 'INVALID_CREDENTIALS':
      return 'Invalid email address or password.';
    case 'EMAIL_NOT_CONFIRMED':
    case 'EMAIL_NOT_VERIFIED':
      return 'Please verify your email address before signing in.';
    case 'ACCOUNT_PENDING_VERIFICATION':
      return 'Your email verification is still pending. Check your inbox or request a new link.';
    case 'ACCOUNT_SUSPENDED':
      return 'This account is currently suspended. Please contact support for assistance.';
    case 'EMAIL_ALREADY_REGISTERED':
      return 'An account with this email already exists. Try signing in or verifying your email.';
    case 'LEARNER_PROFILE_REQUIRED':
      return 'No learner profile exists for this login yet. Please register on Paid Services first.';
    case 'INVALID_EMAIL':
      return 'Please enter a valid email address.';
    case 'INVALID_PASSWORD':
      return 'Password must be between 8 and 128 characters.';
    case 'INVALID_NAME':
      return 'Full name must be between 2 and 120 characters.';
    case 'INVALID_COUNTRY':
      return 'Please select a valid 2-letter country code.';
    case 'UNSUPPORTED_CURRENCY':
      return 'Supported currencies are INR and USD.';
    case 'INVALID_VERIFICATION_CODE':
      return 'This verification link or code is invalid or has expired. Request a new confirmation email below.';
    case 'RATE_LIMITED':
      return 'Too many requests. Please wait a moment before trying again.';
    case 'CSRF_ORIGIN_DENIED':
      return 'Request could not be verified from this origin. Please refresh the page and try again.';
    case 'UNAUTHORIZED':
    case 'MISSING_REFRESH_TOKEN':
    case 'INVALID_REFRESH_TOKEN':
      return 'Your session has expired. Please sign in again.';
    case 'RAZORPAY_NOT_CONFIGURED':
    case 'RAZORPAY_WEBHOOK_NOT_CONFIGURED':
      return 'Razorpay test checkout is not configured on the server yet.';
    case 'STRIPE_NOT_CONFIGURED':
    case 'STRIPE_WEBHOOK_NOT_CONFIGURED':
      return 'Stripe test checkout is not configured on the server yet.';
    case 'LIVE_MODE_DISABLED':
    case 'LIVE_CREDENTIAL_REJECTED':
    case 'INVALID_RAZORPAY_TEST_KEY':
    case 'INVALID_STRIPE_TEST_KEY':
      return 'Only test-mode payment credentials are permitted in this phase.';
    case 'CURRENCY_NOT_ENABLED_FOR_PRODUCT':
      return 'This currency is not enabled for the selected program.';
    case 'PRODUCT_NOT_FREE':
      return 'This program requires paid checkout and cannot be claimed as free.';
    case 'USE_FREE_CLAIM_ENDPOINT':
      return 'This program is free and should be enrolled using free access.';
    case 'PRODUCT_NOT_AVAILABLE':
    case 'PRODUCT_NOT_FOUND':
      return 'This program is not currently available.';
    case 'IDEMPOTENCY_KEY_CONFLICT':
      return 'This enrollment attempt conflicts with an earlier request. Please refresh and start a new attempt.';
    case 'ORDER_NOT_FOUND':
      return 'We could not find this order.';
    case 'FORBIDDEN':
      return 'You do not have permission to view this order.';
    case 'NETWORK_ERROR':
      return 'Unable to reach the authentication service right now. Please check your connection.';
    case 'SIGNUP_FAILED':
    case 'RESEND_FAILED':
    case 'PROFILE_CREATE_FAILED':
    case 'PROFILE_UPDATE_FAILED':
    case 'FREE_CLAIM_FAILED':
    case 'ORDER_CREATE_FAILED':
    case 'INTERNAL_SERVER_ERROR':
      return fallback;
    default:
      return fallback;
  }
}

export const PLATFORM_COUNTRY_OPTIONS: ReadonlyArray<{
  code: string;
  label: string;
  defaultCurrency: PlatformCurrency;
}> = Object.freeze([
  { code: 'IN', label: 'India (IN)', defaultCurrency: 'INR' },
  { code: 'US', label: 'United States (US)', defaultCurrency: 'USD' },
  { code: 'GB', label: 'United Kingdom (GB)', defaultCurrency: 'USD' },
  { code: 'CA', label: 'Canada (CA)', defaultCurrency: 'USD' },
  { code: 'AU', label: 'Australia (AU)', defaultCurrency: 'USD' },
  { code: 'SG', label: 'Singapore (SG)', defaultCurrency: 'USD' },
  { code: 'DE', label: 'Germany (DE)', defaultCurrency: 'USD' },
  { code: 'FR', label: 'France (FR)', defaultCurrency: 'USD' },
  { code: 'NL', label: 'Netherlands (NL)', defaultCurrency: 'USD' },
  { code: 'AE', label: 'United Arab Emirates (AE)', defaultCurrency: 'USD' },
  { code: 'JP', label: 'Japan (JP)', defaultCurrency: 'USD' },
]);

export function isPlatformAuthConfiguredError(err: unknown): boolean {
  return err instanceof PlatformApiError && err.code === 'PLATFORM_DB_UNAVAILABLE';
}

export function isPlatformSessionExpiredError(err: unknown): boolean {
  return (
    err instanceof PlatformApiError &&
    (err.status === 401 ||
      err.code === 'UNAUTHORIZED' ||
      err.code === 'INVALID_REFRESH_TOKEN' ||
      err.code === 'MISSING_REFRESH_TOKEN')
  );
}

export async function fetchPlatformAuthStatus(
  signal?: AbortSignal
): Promise<PlatformAuthStatusResponse> {
  const body = await requestPlatformJson<Partial<PlatformAuthStatusResponse>>(
    '/api/platform/auth/status',
    'Unable to check account service status.',
    { method: 'GET', signal }
  );
  return {
    configured: Boolean(body?.configured),
    paymentMode: 'test',
    supportedCurrencies: Array.isArray(body?.supportedCurrencies)
      ? body.supportedCurrencies
      : ['INR', 'USD'],
    emailConfirmationRequired: body?.emailConfirmationRequired !== false,
  };
}

export async function fetchPlatformAuthMe(
  signal?: AbortSignal
): Promise<PlatformAuthSessionResponse> {
  const body = await requestPlatformJson<Partial<PlatformAuthSessionResponse>>(
    '/api/platform/auth/me',
    'Unable to verify your session.',
    { method: 'GET', signal }
  );
  // Strip any internal missingConfigVars list before surfacing to UI state
  return {
    authenticated: Boolean(body?.authenticated),
    configured: Boolean(body?.configured),
    role: body?.role ?? null,
    profile: body?.profile ?? null,
    faculty: body?.faculty ?? null,
  };
}

export async function registerPlatformLearner(
  payload: PlatformRegisterRequest
): Promise<PlatformRegisterResponse> {
  const body: Record<string, unknown> = {
    fullName: payload.fullName.trim(),
    email: payload.email.trim().toLowerCase(),
    password: payload.password,
  };
  if (payload.countryCode) {
    body.countryCode = payload.countryCode.trim().toUpperCase();
  }
  if (payload.preferredCurrency) {
    body.preferredCurrency = payload.preferredCurrency;
  }

  return requestPlatformJson<PlatformRegisterResponse>(
    '/api/platform/auth/register',
    'Unable to create your account right now. Please try again.',
    { method: 'POST', body }
  );
}

export async function verifyPlatformEmail(
  payload: PlatformVerifyEmailPayload
): Promise<PlatformVerifyEmailResponse> {
  const body: Record<string, unknown> =
    'tokenHash' in payload
      ? {
          tokenHash: payload.tokenHash.trim(),
          ...(payload.type ? { type: payload.type } : {}),
        }
      : {
          email: payload.email.trim().toLowerCase(),
          code: payload.code.trim(),
          ...(payload.type ? { type: payload.type } : {}),
        };

  return requestPlatformJson<PlatformVerifyEmailResponse>(
    '/api/platform/auth/verify-email',
    'Unable to verify your email address right now. Please try again.',
    { method: 'POST', body }
  );
}

export async function resendPlatformConfirmation(
  email: string
): Promise<PlatformResendConfirmationResponse> {
  return requestPlatformJson<PlatformResendConfirmationResponse>(
    '/api/platform/auth/resend-confirmation',
    'Unable to resend the confirmation email right now. Please try again.',
    { method: 'POST', body: { email: email.trim().toLowerCase() } }
  );
}

export async function loginPlatformLearner(
  email: string,
  password: string
): Promise<PlatformLoginResponse> {
  return requestPlatformJson<PlatformLoginResponse>(
    '/api/platform/auth/login',
    'Unable to sign in right now. Please try again.',
    {
      method: 'POST',
      body: {
        email: email.trim().toLowerCase(),
        password,
      },
    }
  );
}

export async function refreshPlatformSession(): Promise<PlatformLoginResponse> {
  return requestPlatformJson<PlatformLoginResponse>(
    '/api/platform/auth/refresh',
    'Your session has expired. Please sign in again.',
    { method: 'POST', body: {} }
  );
}

export async function logoutPlatformLearner(): Promise<{ loggedOut: boolean }> {
  return requestPlatformJson<{ loggedOut: boolean }>(
    '/api/platform/auth/logout',
    'Unable to complete sign out cleanly.',
    { method: 'POST', body: {} }
  );
}

export async function updatePlatformLearnerProfile(
  patch: PlatformProfileUpdateRequest
): Promise<PlatformProfileUpdateResponse> {
  // Strictly forward only backend-supported profile fields
  const body: Record<string, unknown> = {};
  if (patch.fullName !== undefined) {
    body.fullName = patch.fullName.trim();
  }
  if (patch.countryCode !== undefined) {
    body.countryCode = patch.countryCode.trim().toUpperCase();
  }
  if (patch.preferredCurrency !== undefined) {
    body.preferredCurrency = patch.preferredCurrency;
  }

  return requestPlatformJson<PlatformProfileUpdateResponse>(
    '/api/platform/auth/profile',
    'Unable to save your profile changes right now. Please try again.',
    { method: 'PATCH', body }
  );
}

// ---------------------------------------------------------------------------
// Paid Services Learner Dashboard Client (Phase 2D)
// ---------------------------------------------------------------------------

export interface PlatformEntitlementsResponse {
  entitlements: PlatformEntitlementDto[];
}

export interface PlatformResourceAccessResponse {
  access: PlatformResourceAccessDto;
}

export interface PlatformOrdersResponse {
  orders: PlatformOrderDto[];
}

export interface PlatformOrderDetailResponse {
  order: PlatformOrderDto;
}

export interface PlatformCertificatesResponse {
  certificates: PlatformCertificateDto[];
}

const ORDER_STATUS_LABELS: Record<PlatformOrderStatus, string> = {
  pending: 'Pending',
  paid: 'Paid',
  partially_refunded: 'Partially Refunded',
  failed: 'Failed',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
};

const ENTITLEMENT_STATUS_LABELS: Record<PlatformEntitlementStatus, string> = {
  active: 'Active',
  expired: 'Expired',
  revoked: 'Revoked',
};

export function getOrderStatusLabel(status: PlatformOrderStatus): string {
  return ORDER_STATUS_LABELS[status] ?? status;
}

export function getEntitlementStatusLabel(status: PlatformEntitlementStatus): string {
  return ENTITLEMENT_STATUS_LABELS[status] ?? status;
}

export function isEntitlementActiveNow(
  entitlement: Pick<PlatformEntitlementDto, 'status' | 'expiresAt'>,
  nowMs = Date.now()
): boolean {
  if (entitlement.status !== 'active') return false;
  if (!entitlement.expiresAt) return true;
  const expiryMs = new Date(entitlement.expiresAt).getTime();
  return Number.isFinite(expiryMs) && expiryMs > nowMs;
}

export function getEffectiveEntitlementStatus(
  entitlement: Pick<PlatformEntitlementDto, 'status' | 'expiresAt'>,
  nowMs = Date.now()
): PlatformEntitlementStatus {
  if (entitlement.status === 'revoked') return 'revoked';
  if (entitlement.status === 'expired') return 'expired';
  return isEntitlementActiveNow(entitlement, nowMs) ? 'active' : 'expired';
}

export function formatPlatformDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function isSafeSignedAccessUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function getCertificateVerifyApiUrl(code: string): string {
  return `/api/platform/certificates/verify/${encodeURIComponent(code.trim().toUpperCase())}`;
}

export async function fetchLearnerEntitlements(
  signal?: AbortSignal
): Promise<PlatformEntitlementDto[]> {
  const body = await requestPlatformJson<Partial<PlatformEntitlementsResponse>>(
    '/api/platform/entitlements',
    'Unable to load your learning access right now.',
    { method: 'GET', signal }
  );
  return Array.isArray(body?.entitlements) ? body.entitlements : [];
}

export async function fetchResourceAccess(
  resourceId: string,
  signal?: AbortSignal
): Promise<PlatformResourceAccessDto> {
  const endpoint = `/api/platform/resources/${encodeURIComponent(resourceId.trim())}/access`;
  const body = await requestPlatformJson<Partial<PlatformResourceAccessResponse>>(
    endpoint,
    'Unable to generate temporary access for this resource.',
    { method: 'GET', signal }
  );

  const access = body?.access;
  if (!access || !isSafeSignedAccessUrl(access.signedUrl)) {
    throw new PlatformApiError(
      502,
      'INVALID_RESOURCE_ACCESS',
      'Unable to provide a safe access link for this resource right now.'
    );
  }

  // Strictly return only safe DTO fields (never forward unexpected internal fields)
  return {
    resourceId: access.resourceId,
    title: access.title,
    resourceType: access.resourceType,
    mimeType: access.mimeType,
    signedUrl: access.signedUrl,
    expiresInSeconds: access.expiresInSeconds,
    viewOnly: true,
  };
}

export async function fetchLearnerOrders(
  signal?: AbortSignal
): Promise<PlatformOrderDto[]> {
  const body = await requestPlatformJson<Partial<PlatformOrdersResponse>>(
    '/api/platform/orders',
    'Unable to load your order history right now.',
    { method: 'GET', signal }
  );
  return Array.isArray(body?.orders) ? body.orders : [];
}

export async function fetchLearnerOrderById(
  orderId: string,
  signal?: AbortSignal
): Promise<PlatformOrderDto> {
  const endpoint = `/api/platform/orders/${encodeURIComponent(orderId.trim())}`;
  const body = await requestPlatformJson<Partial<PlatformOrderDetailResponse>>(
    endpoint,
    'Unable to load details for this order.',
    { method: 'GET', signal }
  );

  if (!body?.order) {
    throw new PlatformApiError(404, 'ORDER_NOT_FOUND', 'Order not found.');
  }

  return body.order;
}

export async function fetchLearnerCertificates(
  signal?: AbortSignal
): Promise<PlatformCertificateDto[]> {
  const body = await requestPlatformJson<Partial<PlatformCertificatesResponse>>(
    '/api/platform/certificates',
    'Unable to load your certificates right now.',
    { method: 'GET', signal }
  );
  return Array.isArray(body?.certificates) ? body.certificates : [];
}

// ---------------------------------------------------------------------------
// Paid Services Free Enrolment & TEST-MODE Checkout Client (Phase 2E)
// ---------------------------------------------------------------------------

export interface PlatformFreeClaimResponse {
  claimed: boolean;
  orderId: string;
  status?: string;
  entitlementId?: string;
  entitlementStatus?: PlatformEntitlementStatus;
  entitlementExpiresAt?: string | null;
  renewalCount?: number;
  idempotentReplay?: boolean;
  manualReviewRequired?: boolean;
  httpStatus?: number;
}

export interface PlatformCreateOrderRequest {
  productId: string;
  currency: PlatformCurrency;
  idempotencyKey: string;
}

export function generatePlatformIdempotencyKey(prefix: string): string {
  const safePrefix = prefix.replace(/[^A-Za-z0-9._:-]/g, '').slice(0, 24) || 'req';
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `${safePrefix}-${globalThis.crypto.randomUUID()}`;
  }
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${safePrefix}-${hex}`;
}

export function isValidRazorpayTestKeyId(keyId: string | null | undefined): keyId is string {
  if (!keyId || typeof keyId !== 'string') return false;
  const trimmed = keyId.trim();
  return trimmed.startsWith('rzp_test_') && trimmed.length > 'rzp_test_'.length;
}

export function isSafeStripeCheckoutUrl(url: string | null | undefined): url is string {
  if (!url || typeof url !== 'string') return false;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'checkout.stripe.com' || host.endsWith('.stripe.com');
  } catch {
    return false;
  }
}

export async function claimFreeProduct(
  productId: string,
  idempotencyKey: string
): Promise<PlatformFreeClaimResponse> {
  const endpoint = `/api/platform/products/${encodeURIComponent(productId.trim())}/claim-free`;
  return requestPlatformJson<PlatformFreeClaimResponse>(
    endpoint,
    'Unable to claim free access right now. Please try again.',
    {
      method: 'POST',
      body: { idempotencyKey },
    }
  );
}

export async function createPlatformOrder(
  payload: PlatformCreateOrderRequest
): Promise<PlatformCheckoutOrderResult> {
  // Strictly send only productId, currency, and idempotencyKey (server derives price & gateway)
  return requestPlatformJson<PlatformCheckoutOrderResult>(
    '/api/platform/orders',
    'Unable to create your test order right now. Please try again.',
    {
      method: 'POST',
      body: {
        productId: payload.productId.trim(),
        currency: payload.currency,
        idempotencyKey: payload.idempotencyKey,
      },
    }
  );
}



