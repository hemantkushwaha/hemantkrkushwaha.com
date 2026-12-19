/**
 * Shared TypeScript types for the Global Paid Learning & Certification Platform (Phase 1).
 *
 * Strictly isolated from academic LMS types (src/types/lms.ts).
 * Public learner DTOs never expose storage_object_path, answer keys, webhook secrets,
 * or private internal database fields.
 */

export type PlatformCurrency = 'INR' | 'USD';
export type PlatformGateway = 'free' | 'razorpay' | 'stripe';
export type PlatformPaidGateway = 'razorpay' | 'stripe';
export type PlatformEnvironment = 'test';

export type PlatformProductType =
  | 'test'
  | 'skill_assessment'
  | 'certification_exam'
  | 'learning_bundle';

export type PlatformProductStatus = 'draft' | 'published' | 'archived';

export type PlatformResourceType = 'pdf' | 'slides' | 'workbook' | 'cheatsheet' | 'reference';

export type PlatformResultVisibility = 'score_only' | 'immediate_with_explanations';

export type PlatformQuestionType = 'mcq' | 'scenario' | 'code' | 'numerical';

export type PlatformAccountStatus = 'active' | 'suspended' | 'pending_verification';

export type PlatformOrderStatus =
  | 'pending'
  | 'paid'
  | 'partially_refunded'
  | 'failed'
  | 'cancelled'
  | 'refunded';

export type PlatformEntitlementStatus = 'active' | 'expired' | 'revoked';

export type PlatformAttemptStatus = 'in_progress' | 'submitted' | 'expired';

export type PlatformCertificateStatus = 'valid' | 'revoked';

export type PlatformFacultyRole = 'faculty' | 'admin';

export interface PlatformLearnerProfile {
  id: string;
  authUserId: string;
  fullName: string;
  email: string;
  countryCode: string;
  preferredCurrency: PlatformCurrency;
  accountStatus: PlatformAccountStatus;
  emailVerified: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PlatformFacultyIdentity {
  authUserId: string;
  studentProfileId: string;
  fullName: string;
  email: string;
  role: PlatformFacultyRole;
}

export interface PlatformAuthSessionResponse {
  authenticated: boolean;
  configured: boolean;
  missingConfigVars?: string[];
  role: 'learner' | 'faculty' | 'admin' | null;
  profile: PlatformLearnerProfile | null;
  faculty?: PlatformFacultyIdentity | null;
}

export interface PlatformProductDto {
  id: string;
  slug: string;
  productType: PlatformProductType;
  title: string;
  subtitle: string;
  description: string;
  syllabusSummary: unknown[];
  thumbnailUrl: string | null;
  isFree: boolean;
  priceInrMinor: number;
  priceUsdMinor: number;
  accessDurationDays: number | null;
  grantsCertificate: boolean;
  passingPercentage: number;
  status: PlatformProductStatus;
  createdAt: string;
  updatedAt: string;
}

export interface PlatformProductResourceSafeDto {
  id: string;
  productId: string;
  title: string;
  resourceType: PlatformResourceType;
  mimeType: string;
  sortOrder: number;
  isPreview: boolean;
  isPublished: boolean;
  createdAt: string;
}

export interface PlatformAssessmentSummaryDto {
  id: string;
  productId: string;
  title: string;
  instructions: string;
  durationMinutes: number;
  passingPercentage: number;
  maxAttempts: number;
  resultVisibility: PlatformResultVisibility;
  isCertificationExam: boolean;
  isPublished: boolean;
  createdAt: string;
}

/**
 * Learner-safe assessment question payload.
 * Never includes `correctOptionIndex` or `explanation`.
 */
export interface PlatformLearnerQuestionDto {
  id: string;
  assessmentId: string;
  questionOrder: number;
  questionType: PlatformQuestionType;
  prompt: string;
  options: string[];
  marks: number;
  topicTag: string;
}

export interface PlatformProductDetailDto extends PlatformProductDto {
  resources: PlatformProductResourceSafeDto[];
  assessments: PlatformAssessmentSummaryDto[];
  hasActiveEntitlement?: boolean;
}

export interface PlatformOrderDto {
  id: string;
  orderNumber: string;
  authUserId: string;
  productId: string;
  environment: PlatformEnvironment;
  gateway: PlatformGateway;
  currency: PlatformCurrency;
  amountMinor: number;
  taxAmountMinor: number;
  totalAmountMinor: number;
  refundedAmountMinor: number;
  status: PlatformOrderStatus;
  requiresFacultyReview: boolean;
  reviewNote: string | null;
  gatewayOrderId: string | null;
  gatewaySessionId: string | null;
  gatewayPaymentId: string | null;
  buyerNameSnapshot: string;
  buyerEmailSnapshot: string;
  buyerCountrySnapshot: string;
  productTitleSnapshot: string;
  accessDurationDaysSnapshot: number | null;
  paidAt: string | null;
  refundedAt: string | null;
  refundReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PlatformCheckoutOrderResult {
  order: PlatformOrderDto;
  paymentMode: 'test';
  checkout?: {
    gateway: 'razorpay';
    keyId: string;
    razorpayOrderId: string;
    amountMinor: number;
    currency: 'INR';
  } | {
    gateway: 'stripe';
    sessionId: string;
    checkoutUrl: string;
    amountMinor: number;
    currency: 'USD';
  };
  entitlementId?: string;
  entitlementStatus?: PlatformEntitlementStatus;
  idempotentReplay?: boolean;
}

export interface PlatformEntitlementGrantDto {
  id: string;
  entitlementId: string;
  orderId: string;
  status: 'active' | 'revoked';
  startsAt: string;
  endsAt: string | null;
  revokedAt: string | null;
  revokeReason: string | null;
  createdAt: string;
}

export interface PlatformEntitlementDto {
  id: string;
  authUserId: string;
  productId: string;
  status: PlatformEntitlementStatus;
  sourceOrderId: string;
  lastOrderId: string;
  renewalCount: number;
  grantedAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  revokeReason: string | null;
  updatedAt: string;
  product?: Pick<PlatformProductDto, 'id' | 'slug' | 'title' | 'productType' | 'grantsCertificate'>;
  grants?: PlatformEntitlementGrantDto[];
}

export interface PlatformAttemptFeedbackItem {
  questionId: string;
  selectedOptionIndex: number;
  isCorrect: boolean;
  marksAwarded: number;
  maxMarks: number;
  correctOptionIndex?: number;
  explanation?: string;
}

export interface PlatformAttemptDto {
  id: string;
  productId: string;
  assessmentId: string;
  attemptNumber: number;
  status: PlatformAttemptStatus;
  startedAt: string;
  expiresAt: string;
  submittedAt: string | null;
  score: number | null;
  maxMarks: number | null;
  percentage: number | null;
  passed: boolean | null;
  weakTopics: string[];
  feedback: PlatformAttemptFeedbackItem[];
}

export interface PlatformCertificateDto {
  id: string;
  certificateCode: string;
  authUserId: string;
  productId: string;
  assessmentId: string;
  attemptId: string;
  learnerNameSnapshot: string;
  productTitleSnapshot: string;
  scorePercentage: number;
  status: PlatformCertificateStatus;
  issuedAt: string;
  revokedAt: string | null;
  revokeReason: string | null;
}

/**
 * Public non-PII certificate verification payload.
 * Never includes learner email, auth_user_id, order IDs, or payment info.
 */
export interface PlatformPublicCertificateVerificationDto {
  valid: boolean;
  certificateCode: string;
  status: PlatformCertificateStatus;
  learnerName: string;
  productTitle: string;
  scorePercentage: number;
  issuedAt: string;
  revokedAt: string | null;
}

export interface PlatformResourceAccessDto {
  resourceId: string;
  title: string;
  resourceType: PlatformResourceType;
  mimeType: string;
  signedUrl: string;
  expiresInSeconds: number;
  viewOnly: true;
}

export interface PlatformSupportedCurrencyConfig {
  currency: PlatformCurrency;
  exponent: 2;
  minAmountMinor: number;
  gateway: PlatformPaidGateway;
}
