/**
 * Pure validation, normalization, error classes, code generators, and DTO mappers
 * for the Global Paid Learning & Certification Platform (Phase 1).
 *
 * Strictly zero secret leakage and zero exposure of `storage_object_path`,
 * `correct_option_index`, `explanation` (pre-submission), or learner email on
 * public verification endpoints.
 */

import crypto from 'node:crypto';
import type {
  PlatformAssessmentSummaryDto,
  PlatformAttemptDto,
  PlatformCertificateDto,
  PlatformCurrency,
  PlatformEntitlementDto,
  PlatformEntitlementGrantDto,
  PlatformLearnerProfile,
  PlatformLearnerQuestionDto,
  PlatformOrderDto,
  PlatformProductDto,
  PlatformProductResourceSafeDto,
  PlatformProductStatus,
  PlatformProductType,
  PlatformPublicCertificateVerificationDto,
  PlatformQuestionType,
  PlatformResourceType,
  PlatformResultVisibility,
} from '../../types/platform.js';
import {
  normalizeSupportedCurrency,
  PLATFORM_STORAGE_PREFIX,
} from './platformConfig.js';

export class PlatformHttpError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'PlatformHttpError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export class PlatformDbUnavailableError extends PlatformHttpError {
  constructor(
    message = 'Platform database service is temporarily unavailable.',
    missingConfigVars?: string[]
  ) {
    super(
      503,
      'PLATFORM_DB_UNAVAILABLE',
      message,
      missingConfigVars && missingConfigVars.length > 0
        ? { missingConfigVars }
        : undefined
    );
    this.name = 'PlatformDbUnavailableError';
  }
}

export function normalizeEmail(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new PlatformHttpError(400, 'INVALID_EMAIL', 'A valid email address is required.');
  }
  const email = raw.trim().toLowerCase();
  if (email.length < 5 || email.length > 180 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new PlatformHttpError(400, 'INVALID_EMAIL', 'Please enter a valid email address.');
  }
  return email;
}

export function normalizeFullName(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new PlatformHttpError(400, 'INVALID_NAME', 'Full name is required.');
  }
  const name = raw.trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 120) {
    throw new PlatformHttpError(
      400,
      'INVALID_NAME',
      'Full name must be between 2 and 120 characters.'
    );
  }
  return name;
}

export function normalizeCountryCode(raw: unknown, fallback = 'IN'): string {
  if (raw === undefined || raw === null || raw === '') return fallback;
  if (typeof raw !== 'string') {
    throw new PlatformHttpError(400, 'INVALID_COUNTRY', 'Country code must be a 2-letter ISO code.');
  }
  const code = raw.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) {
    throw new PlatformHttpError(400, 'INVALID_COUNTRY', 'Country code must be a 2-letter ISO code.');
  }
  return code;
}

export function requireSupportedCurrency(raw: unknown): PlatformCurrency {
  const normalized = normalizeSupportedCurrency(raw);
  if (!normalized) {
    throw new PlatformHttpError(
      400,
      'UNSUPPORTED_CURRENCY',
      'Phase 1 supports INR (India/Razorpay test) and USD (International/Stripe test) only.'
    );
  }
  return normalized;
}

export function normalizePassword(raw: unknown): string {
  if (typeof raw !== 'string' || raw.length < 8 || raw.length > 128) {
    throw new PlatformHttpError(
      400,
      'INVALID_PASSWORD',
      'Password must be between 8 and 128 characters.'
    );
  }
  return raw;
}

export function normalizeIdempotencyKey(raw: unknown, fallbackPrefix?: string): string {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (/^[A-Za-z0-9._:-]{8,128}$/.test(trimmed)) {
      return trimmed;
    }
    throw new PlatformHttpError(
      400,
      'INVALID_IDEMPOTENCY_KEY',
      'Idempotency key must be 8-128 characters using letters, numbers, ., _, :, or -.'
    );
  }
  if (fallbackPrefix) {
    return `${fallbackPrefix}-${crypto.randomBytes(12).toString('hex')}`;
  }
  throw new PlatformHttpError(400, 'INVALID_IDEMPOTENCY_KEY', 'Idempotency key is required.');
}

export function validateUuid(raw: unknown, label = 'identifier'): string {
  if (typeof raw !== 'string') {
    throw new PlatformHttpError(400, 'INVALID_ID', `Invalid ${label}.`);
  }
  const trimmed = raw.trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed)) {
    throw new PlatformHttpError(400, 'INVALID_ID', `Invalid ${label} format.`);
  }
  return trimmed.toLowerCase();
}

export function normalizeSlug(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new PlatformHttpError(400, 'INVALID_SLUG', 'Product slug is required.');
  }
  const slug = raw.trim().toLowerCase();
  if (slug.length < 3 || slug.length > 100 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw new PlatformHttpError(
      400,
      'INVALID_SLUG',
      'Slug must use lowercase letters, digits, and single hyphens (3-100 chars).'
    );
  }
  return slug;
}

export function validatePlatformStoragePath(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new PlatformHttpError(400, 'INVALID_STORAGE_PATH', 'Storage object path is required.');
  }
  const path = raw.trim();
  if (
    !path.startsWith(PLATFORM_STORAGE_PREFIX) ||
    path.includes('..') ||
    path.includes('\\') ||
    path.length <= PLATFORM_STORAGE_PREFIX.length ||
    path.length > 300
  ) {
    throw new PlatformHttpError(
      400,
      'INVALID_STORAGE_PATH',
      `Storage path must start with "${PLATFORM_STORAGE_PREFIX}" and must not contain traversal segments.`
    );
  }
  return path;
}

export function validateOptionalHttpsUrl(raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw !== 'string') {
    throw new PlatformHttpError(400, 'INVALID_URL', 'URL must be a string.');
  }
  const trimmed = raw.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      throw new PlatformHttpError(400, 'INVALID_URL', 'URL must use https://.');
    }
    return parsed.toString();
  } catch (err) {
    if (err instanceof PlatformHttpError) throw err;
    throw new PlatformHttpError(400, 'INVALID_URL', 'Malformed URL.');
  }
}

export function normalizeCertificateCode(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new PlatformHttpError(400, 'INVALID_CERTIFICATE_CODE', 'Certificate code is required.');
  }
  const code = raw.trim().toUpperCase();
  if (!/^HKK-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code)) {
    throw new PlatformHttpError(
      400,
      'INVALID_CERTIFICATE_CODE',
      'Certificate code must match HKK-XXXX-XXXX-XXXX.'
    );
  }
  return code;
}

const CERT_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateCertificateCode(): string {
  const bytes = crypto.randomBytes(12);
  let chars = '';
  for (let i = 0; i < 12; i += 1) {
    chars += CERT_ALPHABET[bytes[i] % CERT_ALPHABET.length];
  }
  return `HKK-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

export function generateOrderNumber(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randPart = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `HKKO-${datePart}-${randPart}`;
}

export function isValidProductType(value: unknown): value is PlatformProductType {
  return (
    value === 'test' ||
    value === 'skill_assessment' ||
    value === 'certification_exam' ||
    value === 'learning_bundle'
  );
}

export function isValidProductStatus(value: unknown): value is PlatformProductStatus {
  return value === 'draft' || value === 'published' || value === 'archived';
}

export function isValidResourceType(value: unknown): value is PlatformResourceType {
  return (
    value === 'pdf' ||
    value === 'slides' ||
    value === 'workbook' ||
    value === 'cheatsheet' ||
    value === 'reference'
  );
}

export function isValidResultVisibility(value: unknown): value is PlatformResultVisibility {
  return value === 'score_only' || value === 'immediate_with_explanations';
}

export function isValidQuestionType(value: unknown): value is PlatformQuestionType {
  return value === 'mcq' || value === 'scenario' || value === 'code' || value === 'numerical';
}

export function assertProductPricingInvariant(params: {
  isFree: boolean;
  priceInrMinor: number;
  priceUsdMinor: number;
}): void {
  if (!Number.isSafeInteger(params.priceInrMinor) || !Number.isSafeInteger(params.priceUsdMinor)) {
    throw new PlatformHttpError(400, 'INVALID_PRICE', 'Prices must be integer minor units.');
  }
  if (params.isFree) {
    if (params.priceInrMinor !== 0 || params.priceUsdMinor !== 0) {
      throw new PlatformHttpError(
        400,
        'INVALID_FREE_PRODUCT_PRICE',
        'Free products must have zero price in both INR and USD.'
      );
    }
    return;
  }
  const validInr = params.priceInrMinor === 0 || params.priceInrMinor >= 100;
  const validUsd = params.priceUsdMinor === 0 || params.priceUsdMinor >= 50;
  if (!validInr || !validUsd) {
    throw new PlatformHttpError(
      400,
      'PRICE_BELOW_MINIMUM',
      'Paid prices must be 0 (unavailable) or at least 100 paise (INR) / 50 cents (USD).'
    );
  }
  if (params.priceInrMinor < 100 && params.priceUsdMinor < 50) {
    throw new PlatformHttpError(
      400,
      'PAID_PRODUCT_REQUIRES_PRICE',
      'Paid products must configure at least one valid INR (>= 100 paise) or USD (>= 50 cents) price.'
    );
  }
}

export function mapProfileRow(row: Record<string, unknown>): PlatformLearnerProfile {
  return {
    id: String(row.id),
    authUserId: String(row.auth_user_id),
    fullName: String(row.full_name),
    email: String(row.email),
    countryCode: String(row.country_code),
    preferredCurrency: row.preferred_currency === 'USD' ? 'USD' : 'INR',
    accountStatus:
      row.account_status === 'active' || row.account_status === 'suspended'
        ? row.account_status
        : 'pending_verification',
    emailVerified: Boolean(row.email_verified),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapProductRow(row: Record<string, unknown>): PlatformProductDto {
  return {
    id: String(row.id),
    slug: String(row.slug),
    productType: row.product_type as PlatformProductType,
    title: String(row.title),
    subtitle: String(row.subtitle ?? ''),
    description: String(row.description ?? ''),
    syllabusSummary: Array.isArray(row.syllabus_summary) ? row.syllabus_summary : [],
    thumbnailUrl: row.thumbnail_url ? String(row.thumbnail_url) : null,
    isFree: Boolean(row.is_free),
    priceInrMinor: Number(row.price_inr_minor ?? 0),
    priceUsdMinor: Number(row.price_usd_minor ?? 0),
    accessDurationDays:
      row.access_duration_days === null || row.access_duration_days === undefined
        ? null
        : Number(row.access_duration_days),
    grantsCertificate: Boolean(row.grants_certificate),
    passingPercentage: Number(row.passing_percentage ?? 70),
    status: row.status as PlatformProductStatus,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

/**
 * Intentionally omits `storage_object_path`.
 */
export function mapResourceSafeRow(row: Record<string, unknown>): PlatformProductResourceSafeDto {
  return {
    id: String(row.id),
    productId: String(row.product_id),
    title: String(row.title),
    resourceType: row.resource_type as PlatformResourceType,
    mimeType: String(row.mime_type ?? 'application/pdf'),
    sortOrder: Number(row.sort_order ?? 1),
    isPreview: Boolean(row.is_preview),
    isPublished: Boolean(row.is_published),
    createdAt: String(row.created_at),
  };
}

export function mapAssessmentSummaryRow(row: Record<string, unknown>): PlatformAssessmentSummaryDto {
  return {
    id: String(row.id),
    productId: String(row.product_id),
    title: String(row.title),
    instructions: String(row.instructions ?? ''),
    durationMinutes: Number(row.duration_minutes ?? 30),
    passingPercentage: Number(row.passing_percentage ?? 70),
    maxAttempts: Number(row.max_attempts ?? 3),
    resultVisibility: row.result_visibility as PlatformResultVisibility,
    isCertificationExam: Boolean(row.is_certification_exam),
    isPublished: Boolean(row.is_published),
    createdAt: String(row.created_at),
  };
}

/**
 * Intentionally omits `correct_option_index` and `explanation`.
 */
export function mapLearnerQuestionRow(row: Record<string, unknown>): PlatformLearnerQuestionDto {
  return {
    id: String(row.id),
    assessmentId: String(row.assessment_id),
    questionOrder: Number(row.question_order ?? 1),
    questionType: row.question_type as PlatformQuestionType,
    prompt: String(row.prompt),
    options: Array.isArray(row.options) ? row.options.map((v) => String(v)) : [],
    marks: Number(row.marks ?? 1),
    topicTag: String(row.topic_tag ?? 'General'),
  };
}

export function mapOrderRow(row: Record<string, unknown>): PlatformOrderDto {
  return {
    id: String(row.id),
    orderNumber: String(row.order_number),
    authUserId: String(row.auth_user_id),
    productId: String(row.product_id),
    environment: 'test',
    gateway: row.gateway as PlatformOrderDto['gateway'],
    currency: row.currency === 'USD' ? 'USD' : 'INR',
    amountMinor: Number(row.amount_minor ?? 0),
    taxAmountMinor: Number(row.tax_amount_minor ?? 0),
    totalAmountMinor: Number(row.total_amount_minor ?? 0),
    refundedAmountMinor: Number(row.refunded_amount_minor ?? 0),
    status: row.status as PlatformOrderDto['status'],
    requiresFacultyReview: Boolean(row.requires_faculty_review),
    reviewNote: row.review_note ? String(row.review_note) : null,
    gatewayOrderId: row.gateway_order_id ? String(row.gateway_order_id) : null,
    gatewaySessionId: row.gateway_session_id ? String(row.gateway_session_id) : null,
    gatewayPaymentId: row.gateway_payment_id ? String(row.gateway_payment_id) : null,
    buyerNameSnapshot: String(row.buyer_name_snapshot ?? ''),
    buyerEmailSnapshot: String(row.buyer_email_snapshot ?? ''),
    buyerCountrySnapshot: String(row.buyer_country_snapshot ?? 'IN'),
    productTitleSnapshot: String(row.product_title_snapshot ?? ''),
    accessDurationDaysSnapshot:
      row.access_duration_days_snapshot === null || row.access_duration_days_snapshot === undefined
        ? null
        : Number(row.access_duration_days_snapshot),
    paidAt: row.paid_at ? String(row.paid_at) : null,
    refundedAt: row.refunded_at ? String(row.refunded_at) : null,
    refundReason: row.refund_reason ? String(row.refund_reason) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapGrantRow(row: Record<string, unknown>): PlatformEntitlementGrantDto {
  return {
    id: String(row.id),
    entitlementId: String(row.entitlement_id),
    orderId: String(row.order_id),
    status: row.status === 'revoked' ? 'revoked' : 'active',
    startsAt: String(row.starts_at),
    endsAt: row.ends_at ? String(row.ends_at) : null,
    revokedAt: row.revoked_at ? String(row.revoked_at) : null,
    revokeReason: row.revoke_reason ? String(row.revoke_reason) : null,
    createdAt: String(row.created_at),
  };
}

export function mapEntitlementRow(row: Record<string, unknown>): PlatformEntitlementDto {
  return {
    id: String(row.id),
    authUserId: String(row.auth_user_id),
    productId: String(row.product_id),
    status: row.status as PlatformEntitlementDto['status'],
    sourceOrderId: String(row.source_order_id),
    lastOrderId: String(row.last_order_id),
    renewalCount: Number(row.renewal_count ?? 0),
    grantedAt: String(row.granted_at),
    expiresAt: row.expires_at ? String(row.expires_at) : null,
    revokedAt: row.revoked_at ? String(row.revoked_at) : null,
    revokeReason: row.revoke_reason ? String(row.revoke_reason) : null,
    updatedAt: String(row.updated_at),
  };
}

export function mapAttemptRow(row: Record<string, unknown>): PlatformAttemptDto {
  return {
    id: String(row.id),
    productId: String(row.product_id),
    assessmentId: String(row.assessment_id),
    attemptNumber: Number(row.attempt_number ?? 1),
    status: row.status as PlatformAttemptDto['status'],
    startedAt: String(row.started_at),
    expiresAt: String(row.expires_at),
    submittedAt: row.submitted_at ? String(row.submitted_at) : null,
    score: row.score === null || row.score === undefined ? null : Number(row.score),
    maxMarks: row.max_marks === null || row.max_marks === undefined ? null : Number(row.max_marks),
    percentage:
      row.percentage === null || row.percentage === undefined ? null : Number(row.percentage),
    passed: row.passed === null || row.passed === undefined ? null : Boolean(row.passed),
    weakTopics: Array.isArray(row.weak_topics) ? row.weak_topics.map((t) => String(t)) : [],
    feedback: Array.isArray(row.feedback) ? (row.feedback as PlatformAttemptDto['feedback']) : [],
  };
}

export function mapCertificateRow(row: Record<string, unknown>): PlatformCertificateDto {
  return {
    id: String(row.id),
    certificateCode: String(row.certificate_code),
    authUserId: String(row.auth_user_id),
    productId: String(row.product_id),
    assessmentId: String(row.assessment_id),
    attemptId: String(row.attempt_id),
    learnerNameSnapshot: String(row.learner_name_snapshot),
    productTitleSnapshot: String(row.product_title_snapshot),
    scorePercentage: Number(row.score_percentage ?? 0),
    status: row.status === 'revoked' ? 'revoked' : 'valid',
    issuedAt: String(row.issued_at),
    revokedAt: row.revoked_at ? String(row.revoked_at) : null,
    revokeReason: row.revoke_reason ? String(row.revoke_reason) : null,
  };
}

/**
 * Intentionally omits learner_email_snapshot, auth_user_id, product_id, order_id, payment info.
 */
export function mapPublicCertificateVerificationRow(
  row: Record<string, unknown>
): PlatformPublicCertificateVerificationDto {
  const status = row.status === 'revoked' ? 'revoked' : 'valid';
  return {
    valid: status === 'valid',
    certificateCode: String(row.certificate_code),
    status,
    learnerName: String(row.learner_name_snapshot),
    productTitle: String(row.product_title_snapshot),
    scorePercentage: Number(row.score_percentage ?? 0),
    issuedAt: String(row.issued_at),
    revokedAt: row.revoked_at ? String(row.revoked_at) : null,
  };
}

/**
 * Helper to validate free-claim invariants before invoking the SQL RPC.
 */
export function assertValidFreeProductClaim(product: PlatformProductDto): void {
  if (product.status !== 'published') {
    throw new PlatformHttpError(404, 'PRODUCT_NOT_AVAILABLE', 'This product is not currently published.');
  }
  if (!product.isFree || product.priceInrMinor !== 0 || product.priceUsdMinor !== 0) {
    throw new PlatformHttpError(
      400,
      'PRODUCT_NOT_FREE',
      'Paid products cannot be claimed through the free enrollment endpoint.'
    );
  }
}

export function isEntitlementCurrentlyActive(
  entitlement: Pick<PlatformEntitlementDto, 'status' | 'expiresAt'>,
  nowMs = Date.now()
): boolean {
  if (entitlement.status !== 'active') return false;
  if (!entitlement.expiresAt) return true;
  return new Date(entitlement.expiresAt).getTime() > nowMs;
}
