/**
 * Supabase PostgreSQL Repository for the Global Paid Learning & Certification Platform (Phase 1).
 *
 * ISOLATION & SECURITY INVARIANTS:
 * - Reuses `getLmsServerSupabaseClient()` and `createFreshLmsAuthSupabaseClient()` exclusively
 *   (same shared Supabase project; zero fallback to website Supabase client).
 * - Public learner auth NEVER reads, creates, or modifies `public.student_profiles`.
 * - Faculty/Admin authorization reads `public.student_profiles` strictly READ-ONLY.
 * - All commerce/entitlement/attempt/certificate mutations target isolated `platform_*` tables/RPCs.
 * - Paid settlement/refund RPCs require a runtime-verified `VerifiedWebhookEvent` token created
 *   strictly by raw-body HMAC gateway adapters.
 * - All canonical RPC payloads match the 11-parameter SQL migration signatures byte-for-byte.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  PlatformAssessmentSummaryDto,
  PlatformAttemptDto,
  PlatformCertificateDto,
  PlatformCurrency,
  PlatformEntitlementDto,
  PlatformEntitlementGrantDto,
  PlatformFacultyIdentity,
  PlatformLearnerProfile,
  PlatformLearnerQuestionDto,
  PlatformOrderDto,
  PlatformPaidGateway,
  PlatformProductDetailDto,
  PlatformProductDto,
  PlatformProductResourceSafeDto,
  PlatformProductStatus,
  PlatformProductType,
  PlatformPublicCertificateVerificationDto,
  PlatformQuestionType,
  PlatformResourceAccessDto,
  PlatformResourceType,
  PlatformResultVisibility,
} from '../../types/platform.js';
import {
  createFreshLmsAuthSupabaseClient,
  getLmsServerSupabaseClient,
  getLmsSupabaseConfigErrorMessage,
  getLmsSupabaseMissingConfigVars,
  isLmsSupabaseAuthConfigured,
} from '../lib/lmsSupabaseServer.js';
import {
  getPlatformStorageBucket,
  PLATFORM_SIGNED_URL_TTL_SECONDS,
} from './platformConfig.js';
import {
  isVerifiedWebhookEvent,
  type ParsedPaymentSettlementAction,
  type ParsedRefundAction,
  type VerifiedWebhookEvent,
} from './paymentGateways/types.js';
import {
  mapAssessmentSummaryRow,
  mapAttemptRow,
  mapCertificateRow,
  mapEntitlementRow,
  mapGrantRow,
  mapLearnerQuestionRow,
  mapOrderRow,
  mapProductRow,
  mapProfileRow,
  mapPublicCertificateVerificationRow,
  mapResourceSafeRow,
  PlatformDbUnavailableError,
  PlatformHttpError,
  validatePlatformStoragePath,
} from './platformStore.js';

export interface PlatformAuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface PlatformAuthenticatedUser {
  authUserId: string;
  email: string;
  emailConfirmedAt: string | null;
}

export interface PlatformRepoDeps {
  getServiceClient?: () => SupabaseClient | null;
  createAuthClient?: () => SupabaseClient | null;
  isConfigured?: () => boolean;
}

const DEFAULT_REPLAY_SAFE_SELECT =
  'id, product_id, title, resource_type, mime_type, sort_order, is_preview, is_published, created_at';

function mapRpcError(error: { code?: string; message?: string }, fallbackCode: string): PlatformHttpError {
  const msg = error.message || fallbackCode;
  if (msg.includes('UNAUTHORIZED_CALLER') || msg.includes('SIGNATURE_NOT_VERIFIED') || msg.includes('LIVE_MODE_DISABLED')) {
    return new PlatformHttpError(403, fallbackCode, 'Operation denied by platform security policy.');
  }
  if (msg.includes('FORBIDDEN_')) {
    return new PlatformHttpError(403, fallbackCode, msg.replace(/^[A-Z0-9_]+:\s*/, ''));
  }
  if (msg.includes('CERTIFICATE_REVOKED_NO_AUTO_REISSUE')) {
    return new PlatformHttpError(403, 'CERTIFICATE_REVOKED_NO_AUTO_REISSUE', 'This certificate was revoked and cannot be reissued automatically.');
  }
  if (msg.includes('MAX_ATTEMPTS_EXCEEDED')) {
    return new PlatformHttpError(409, 'MAX_ATTEMPTS_EXCEEDED', 'Maximum attempts reached for this assessment.');
  }
  if (msg.includes('ATTEMPT_ALREADY_CLOSED')) {
    return new PlatformHttpError(409, 'ATTEMPT_ALREADY_CLOSED', 'This assessment attempt has already been closed.');
  }
  if (msg.includes('ASSESSMENT_NOT_FOUND') || msg.includes('ATTEMPT_NOT_FOUND')) {
    return new PlatformHttpError(404, fallbackCode, 'Requested assessment record was not found.');
  }
  if (msg.includes('PRODUCT_NOT_CERTIFIABLE') || msg.includes('NO_PASSING_CERT_ATTEMPT')) {
    return new PlatformHttpError(409, fallbackCode, 'You have not yet met the requirements for this certificate.');
  }
  if (msg.includes('ASSESSMENT_HAS_NO_QUESTIONS')) {
    return new PlatformHttpError(409, 'ASSESSMENT_HAS_NO_QUESTIONS', 'This assessment has no published questions yet.');
  }
  if (error.code === '23505') {
    return new PlatformHttpError(409, 'CONFLICT', 'A conflicting record already exists.');
  }
  if (error.code === '22023') {
    return new PlatformHttpError(400, fallbackCode, msg);
  }
  return new PlatformHttpError(500, fallbackCode, 'Database operation failed.');
}

export class PlatformPgRepository {
  private readonly getServiceClientFn: () => SupabaseClient | null;
  private readonly createAuthClientFn: () => SupabaseClient | null;
  private readonly isConfiguredFn: () => boolean;

  constructor(deps: PlatformRepoDeps = {}) {
    this.getServiceClientFn = deps.getServiceClient ?? getLmsServerSupabaseClient;
    this.createAuthClientFn = deps.createAuthClient ?? createFreshLmsAuthSupabaseClient;
    this.isConfiguredFn = deps.isConfigured ?? isLmsSupabaseAuthConfigured;
  }

  public isConfigured(): boolean {
    return this.isConfiguredFn();
  }

  public getMissingConfigVars(): string[] {
    return getLmsSupabaseMissingConfigVars([
      'LMS_SUPABASE_URL',
      'LMS_SUPABASE_ANON_KEY',
      'LMS_SUPABASE_SERVICE_ROLE_KEY',
    ]);
  }

  private requireServiceClient(): SupabaseClient {
    const client = this.getServiceClientFn();
    if (!client) {
      throw new PlatformDbUnavailableError(
        getLmsSupabaseConfigErrorMessage(['LMS_SUPABASE_URL', 'LMS_SUPABASE_SERVICE_ROLE_KEY']),
        this.getMissingConfigVars()
      );
    }
    return client;
  }

  private requireAuthClient(): SupabaseClient {
    const client = this.createAuthClientFn();
    if (!client) {
      throw new PlatformDbUnavailableError(
        getLmsSupabaseConfigErrorMessage(['LMS_SUPABASE_URL', 'LMS_SUPABASE_ANON_KEY']),
        this.getMissingConfigVars()
      );
    }
    return client;
  }

  // ---------------------------------------------------------------------------
  // Authentication (shared Supabase Auth; strictly platform_profiles only)
  // ---------------------------------------------------------------------------

  public async signUpLearner(params: {
    email: string;
    password: string;
    fullName: string;
    countryCode: string;
    preferredCurrency: PlatformCurrency;
    emailRedirectTo?: string;
  }): Promise<{
    authUserId: string;
    emailConfirmed: boolean;
    tokens: PlatformAuthTokens | null;
    profile: PlatformLearnerProfile;
  }> {
    const authClient = this.requireAuthClient();
    const service = this.requireServiceClient();

    const { data: signUpData, error: signUpErr } = await authClient.auth.signUp({
      email: params.email,
      password: params.password,
      options: {
        emailRedirectTo: params.emailRedirectTo,
        data: {
          full_name: params.fullName,
          platform_signup: true,
        },
      },
    });

    if (signUpErr || !signUpData.user) {
      const lower = (signUpErr?.message || '').toLowerCase();
      if (lower.includes('already registered') || lower.includes('already exists')) {
        throw new PlatformHttpError(
          409,
          'EMAIL_ALREADY_REGISTERED',
          'An account with this email address already exists. Please sign in or verify your email.'
        );
      }
      throw new PlatformHttpError(
        400,
        'SIGNUP_FAILED',
        signUpErr?.message || 'Unable to register learner account.'
      );
    }

    const authUser = signUpData.user;
    const emailConfirmed = Boolean(authUser.email_confirmed_at);

    // Strictly insert/read public.platform_profiles ONLY. Never touch student_profiles.
    const { data: existingProfile } = await service
      .from('platform_profiles')
      .select('*')
      .eq('auth_user_id', authUser.id)
      .maybeSingle();

    let profileRow = existingProfile as Record<string, unknown> | null;
    if (!profileRow) {
      const { data: inserted, error: insertErr } = await service
        .from('platform_profiles')
        .insert({
          auth_user_id: authUser.id,
          full_name: params.fullName,
          email: params.email,
          country_code: params.countryCode,
          preferred_currency: params.preferredCurrency,
          account_status: emailConfirmed ? 'active' : 'pending_verification',
          email_verified: emailConfirmed,
        })
        .select('*')
        .single();

      if (insertErr || !inserted) {
        if (insertErr?.code === '23505') {
          throw new PlatformHttpError(
            409,
            'EMAIL_ALREADY_REGISTERED',
            'An account with this email address already exists.'
          );
        }
        throw new PlatformHttpError(500, 'PROFILE_CREATE_FAILED', 'Unable to initialize learner profile.');
      }
      profileRow = inserted as Record<string, unknown>;
    }

    const tokens =
      signUpData.session?.access_token && signUpData.session?.refresh_token
        ? {
            accessToken: signUpData.session.access_token,
            refreshToken: signUpData.session.refresh_token,
            expiresIn: signUpData.session.expires_in ?? 3600,
          }
        : null;

    return {
      authUserId: authUser.id,
      emailConfirmed,
      tokens,
      profile: mapProfileRow(profileRow),
    };
  }

  public async verifyEmailOtpOrTokenHash(params: {
    email?: string;
    code?: string;
    tokenHash?: string;
    type?: 'signup' | 'email' | 'magiclink';
  }): Promise<{
    authUserId: string;
    tokens: PlatformAuthTokens | null;
    profile: PlatformLearnerProfile | null;
  }> {
    const authClient = this.requireAuthClient();

    const verifyResult = params.tokenHash
      ? await authClient.auth.verifyOtp({
          token_hash: params.tokenHash,
          type: params.type ?? 'email',
        })
      : await authClient.auth.verifyOtp({
          email: params.email || '',
          token: params.code || '',
          type: params.type ?? 'signup',
        });

    if (verifyResult.error || !verifyResult.data.user) {
      throw new PlatformHttpError(
        400,
        'INVALID_VERIFICATION_CODE',
        'Verification code or link is invalid or has expired.'
      );
    }

    const user = verifyResult.data.user;
    const profile = user.email_confirmed_at
      ? await this.activatePendingProfileIfConfirmed(user.id)
      : await this.getProfileByAuthUserId(user.id);

    const tokens =
      verifyResult.data.session?.access_token && verifyResult.data.session?.refresh_token
        ? {
            accessToken: verifyResult.data.session.access_token,
            refreshToken: verifyResult.data.session.refresh_token,
            expiresIn: verifyResult.data.session.expires_in ?? 3600,
          }
        : null;

    return {
      authUserId: user.id,
      tokens,
      profile,
    };
  }

  public async resendConfirmationEmail(email: string, emailRedirectTo?: string): Promise<void> {
    const authClient = this.requireAuthClient();
    const { error } = await authClient.auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo },
    });
    if (error) {
      const lower = error.message.toLowerCase();
      if (lower.includes('rate limit') || lower.includes('too many')) {
        throw new PlatformHttpError(429, 'RATE_LIMITED', 'Please wait before requesting another confirmation email.');
      }
      throw new PlatformHttpError(400, 'RESEND_FAILED', 'Unable to resend confirmation email right now.');
    }
  }

  public async loginWithPassword(
    email: string,
    password: string
  ): Promise<{
    user: PlatformAuthenticatedUser;
    tokens: PlatformAuthTokens;
  }> {
    const authClient = this.requireAuthClient();
    const { data, error } = await authClient.auth.signInWithPassword({ email, password });
    if (error || !data.user || !data.session) {
      const lower = (error?.message || '').toLowerCase();
      if (lower.includes('email not confirmed')) {
        throw new PlatformHttpError(
          403,
          'EMAIL_NOT_CONFIRMED',
          'Please verify your email address before signing in.'
        );
      }
      throw new PlatformHttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    }

    return {
      user: {
        authUserId: data.user.id,
        email: (data.user.email || email).toLowerCase(),
        emailConfirmedAt: data.user.email_confirmed_at ?? null,
      },
      tokens: {
        accessToken: data.session.access_token,
        refreshToken: data.session.refresh_token,
        expiresIn: data.session.expires_in ?? 3600,
      },
    };
  }

  public async refreshSession(refreshToken: string): Promise<{
    user: PlatformAuthenticatedUser;
    tokens: PlatformAuthTokens;
  }> {
    const authClient = this.requireAuthClient();
    const { data, error } = await authClient.auth.refreshSession({ refresh_token: refreshToken });
    if (error || !data.user || !data.session) {
      throw new PlatformHttpError(401, 'INVALID_REFRESH_TOKEN', 'Your session has expired. Please sign in again.');
    }
    return {
      user: {
        authUserId: data.user.id,
        email: (data.user.email || '').toLowerCase(),
        emailConfirmedAt: data.user.email_confirmed_at ?? null,
      },
      tokens: {
        accessToken: data.session.access_token,
        refreshToken: data.session.refresh_token,
        expiresIn: data.session.expires_in ?? 3600,
      },
    };
  }

  public async authenticateBearerToken(accessToken: string): Promise<PlatformAuthenticatedUser> {
    const authClient = this.requireAuthClient();
    const { data, error } = await authClient.auth.getUser(accessToken);
    if (error || !data.user) {
      throw new PlatformHttpError(401, 'UNAUTHORIZED', 'Invalid or expired authentication session.');
    }
    return {
      authUserId: data.user.id,
      email: (data.user.email || '').toLowerCase(),
      emailConfirmedAt: data.user.email_confirmed_at ?? null,
    };
  }

  public async revokeBearerToken(accessToken: string): Promise<boolean> {
    if (!accessToken) return true;
    try {
      const service = this.requireServiceClient();
      const { error } = await service.auth.admin.signOut(accessToken, 'local');
      if (error) {
        console.warn('[platform] signOut revocation returned error status', {
          code: error.name || 'SIGN_OUT_ERROR',
        });
        return false;
      }
      return true;
    } catch {
      console.warn('[platform] signOut revocation threw unexpected error');
      return false;
    }
  }

  public async getProfileByAuthUserId(authUserId: string): Promise<PlatformLearnerProfile | null> {
    const service = this.requireServiceClient();
    const { data, error } = await service
      .from('platform_profiles')
      .select('*')
      .eq('auth_user_id', authUserId)
      .maybeSingle();

    if (error) {
      throw new PlatformHttpError(500, 'PROFILE_LOOKUP_FAILED', 'Unable to load learner profile.');
    }
    return data ? mapProfileRow(data as Record<string, unknown>) : null;
  }

  /**
   * Activates a `pending_verification` platform profile once Supabase Auth confirms email.
   * NEVER activates a `suspended` profile.
   */
  public async activatePendingProfileIfConfirmed(
    authUserId: string
  ): Promise<PlatformLearnerProfile | null> {
    const existing = await this.getProfileByAuthUserId(authUserId);
    if (!existing) return null;
    if (existing.accountStatus === 'suspended') {
      return existing;
    }
    if (existing.accountStatus === 'active' && existing.emailVerified) {
      return existing;
    }

    const service = this.requireServiceClient();
    const { data, error } = await service
      .from('platform_profiles')
      .update({
        account_status: 'active',
        email_verified: true,
        updated_at: new Date().toISOString(),
      })
      .eq('auth_user_id', authUserId)
      .eq('account_status', 'pending_verification')
      .select('*')
      .maybeSingle();

    if (error) {
      throw new PlatformHttpError(500, 'PROFILE_ACTIVATION_FAILED', 'Unable to activate learner profile.');
    }
    return data ? mapProfileRow(data as Record<string, unknown>) : existing;
  }

  public async updateLearnerProfile(
    authUserId: string,
    patch: {
      fullName?: string;
      countryCode?: string;
      preferredCurrency?: PlatformCurrency;
    }
  ): Promise<PlatformLearnerProfile> {
    const service = this.requireServiceClient();
    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.fullName !== undefined) updates.full_name = patch.fullName;
    if (patch.countryCode !== undefined) updates.country_code = patch.countryCode;
    if (patch.preferredCurrency !== undefined) updates.preferred_currency = patch.preferredCurrency;

    const { data, error } = await service
      .from('platform_profiles')
      .update(updates)
      .eq('auth_user_id', authUserId)
      .select('*')
      .single();

    if (error || !data) {
      throw new PlatformHttpError(500, 'PROFILE_UPDATE_FAILED', 'Unable to update learner profile.');
    }
    return mapProfileRow(data as Record<string, unknown>);
  }

  /**
   * STRICTLY READ-ONLY lookup against existing public.student_profiles for faculty/admin RBAC.
   * Never creates or modifies student_profiles rows.
   */
  public async findFacultyByAuthUserId(authUserId: string): Promise<PlatformFacultyIdentity | null> {
    const service = this.requireServiceClient();
    const { data, error } = await service
      .from('student_profiles')
      .select('id, auth_user_id, full_name, email, role, account_status, email_verified')
      .eq('auth_user_id', authUserId)
      .eq('account_status', 'active')
      .eq('email_verified', true)
      .in('role', ['faculty', 'admin'])
      .maybeSingle();

    if (error || !data) {
      return null;
    }
    const row = data as Record<string, unknown>;
    if (row.role !== 'faculty' && row.role !== 'admin') {
      return null;
    }
    return {
      authUserId: String(row.auth_user_id),
      studentProfileId: String(row.id),
      fullName: String(row.full_name),
      email: String(row.email),
      role: row.role,
    };
  }

  // ---------------------------------------------------------------------------
  // Catalog, Products, Safe Resources & Assessments
  // ---------------------------------------------------------------------------

  public async listPublishedProducts(filters?: {
    type?: PlatformProductType;
    isFree?: boolean;
  }): Promise<PlatformProductDto[]> {
    const service = this.requireServiceClient();
    let query = service
      .from('platform_products')
      .select('*')
      .eq('status', 'published')
      .order('created_at', { ascending: false });

    if (filters?.type) query = query.eq('product_type', filters.type);
    if (filters?.isFree !== undefined) query = query.eq('is_free', filters.isFree);

    const { data, error } = await query;
    if (error) {
      throw new PlatformHttpError(500, 'CATALOG_LOAD_FAILED', 'Unable to load learning catalog.');
    }
    return (data ?? []).map((row) => mapProductRow(row as Record<string, unknown>));
  }

  public async listAllProductsAdmin(): Promise<PlatformProductDto[]> {
    const service = this.requireServiceClient();
    const { data, error } = await service
      .from('platform_products')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) {
      throw new PlatformHttpError(500, 'CATALOG_LOAD_FAILED', 'Unable to load products.');
    }
    return (data ?? []).map((row) => mapProductRow(row as Record<string, unknown>));
  }

  public async getProductById(productId: string): Promise<PlatformProductDto | null> {
    const service = this.requireServiceClient();
    const { data, error } = await service
      .from('platform_products')
      .select('*')
      .eq('id', productId)
      .maybeSingle();
    if (error) {
      throw new PlatformHttpError(500, 'PRODUCT_LOOKUP_FAILED', 'Unable to load product.');
    }
    return data ? mapProductRow(data as Record<string, unknown>) : null;
  }

  public async getPublishedProductDetailBySlug(
    slug: string,
    hasActiveEntitlement = false
  ): Promise<PlatformProductDetailDto | null> {
    const service = this.requireServiceClient();
    const { data: prodRow, error: prodErr } = await service
      .from('platform_products')
      .select('*')
      .eq('slug', slug)
      .eq('status', 'published')
      .maybeSingle();

    if (prodErr) {
      throw new PlatformHttpError(500, 'PRODUCT_LOOKUP_FAILED', 'Unable to load product detail.');
    }
    if (!prodRow) return null;

    const product = mapProductRow(prodRow as Record<string, unknown>);

    const { data: resRows } = await service
      .from('platform_product_resources')
      .select(DEFAULT_REPLAY_SAFE_SELECT)
      .eq('product_id', product.id)
      .eq('is_published', true)
      .order('sort_order', { ascending: true });

    const { data: asmtRows } = await service
      .from('platform_assessments')
      .select('*')
      .eq('product_id', product.id)
      .eq('is_published', true)
      .order('created_at', { ascending: true });

    const resources = (resRows ?? [])
      .map((r) => mapResourceSafeRow(r as Record<string, unknown>))
      .filter((r) => r.isPreview || hasActiveEntitlement);

    const assessments = (asmtRows ?? []).map((a) =>
      mapAssessmentSummaryRow(a as Record<string, unknown>)
    );

    return {
      ...product,
      resources,
      assessments,
      hasActiveEntitlement,
    };
  }

  public async createProductAdmin(input: {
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
    createdBy: string;
  }): Promise<PlatformProductDto> {
    const service = this.requireServiceClient();
    const { data, error } = await service
      .from('platform_products')
      .insert({
        slug: input.slug,
        product_type: input.productType,
        title: input.title,
        subtitle: input.subtitle,
        description: input.description,
        syllabus_summary: input.syllabusSummary,
        thumbnail_url: input.thumbnailUrl,
        is_free: input.isFree,
        price_inr_minor: input.priceInrMinor,
        price_usd_minor: input.priceUsdMinor,
        access_duration_days: input.accessDurationDays,
        grants_certificate: input.grantsCertificate,
        passing_percentage: input.passingPercentage,
        status: input.status,
        created_by: input.createdBy,
      })
      .select('*')
      .single();

    if (error || !data) {
      throw mapRpcError(error ?? { message: 'PRODUCT_CREATE_FAILED' }, 'PRODUCT_CREATE_FAILED');
    }
    return mapProductRow(data as Record<string, unknown>);
  }

  public async updateProductAdmin(
    productId: string,
    patch: Record<string, unknown>
  ): Promise<PlatformProductDto> {
    const service = this.requireServiceClient();
    const { data, error } = await service
      .from('platform_products')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('id', productId)
      .select('*')
      .single();

    if (error || !data) {
      throw mapRpcError(error ?? { message: 'PRODUCT_UPDATE_FAILED' }, 'PRODUCT_UPDATE_FAILED');
    }
    return mapProductRow(data as Record<string, unknown>);
  }

  public async createProductResourceAdmin(input: {
    productId: string;
    title: string;
    resourceType: PlatformResourceType;
    storageObjectPath: string;
    mimeType: string;
    sortOrder: number;
    isPreview: boolean;
    isPublished: boolean;
  }): Promise<PlatformProductResourceSafeDto> {
    const safePath = validatePlatformStoragePath(input.storageObjectPath);
    const service = this.requireServiceClient();
    const { data, error } = await service
      .from('platform_product_resources')
      .insert({
        product_id: input.productId,
        title: input.title,
        resource_type: input.resourceType,
        storage_object_path: safePath,
        mime_type: input.mimeType,
        sort_order: input.sortOrder,
        is_preview: input.isPreview,
        is_published: input.isPublished,
      })
      .select(DEFAULT_REPLAY_SAFE_SELECT)
      .single();

    if (error || !data) {
      throw mapRpcError(error ?? { message: 'RESOURCE_CREATE_FAILED' }, 'RESOURCE_CREATE_FAILED');
    }
    return mapResourceSafeRow(data as Record<string, unknown>);
  }

  public async getResourceWithPathInternal(resourceId: string): Promise<{
    id: string;
    productId: string;
    title: string;
    resourceType: PlatformResourceType;
    mimeType: string;
    storageObjectPath: string;
    isPreview: boolean;
    isPublished: boolean;
  } | null> {
    const service = this.requireServiceClient();
    const { data, error } = await service
      .from('platform_product_resources')
      .select(
        'id, product_id, title, resource_type, mime_type, storage_object_path, is_preview, is_published'
      )
      .eq('id', resourceId)
      .maybeSingle();

    if (error) {
      throw new PlatformHttpError(500, 'RESOURCE_LOOKUP_FAILED', 'Unable to inspect resource.');
    }
    if (!data) return null;
    const row = data as Record<string, unknown>;
    return {
      id: String(row.id),
      productId: String(row.product_id),
      title: String(row.title),
      resourceType: row.resource_type as PlatformResourceType,
      mimeType: String(row.mime_type ?? 'application/pdf'),
      storageObjectPath: String(row.storage_object_path),
      isPreview: Boolean(row.is_preview),
      isPublished: Boolean(row.is_published),
    };
  }

  public async createSignedResourceAccess(resource: {
    id: string;
    title: string;
    resourceType: PlatformResourceType;
    mimeType: string;
    storageObjectPath: string;
  }): Promise<PlatformResourceAccessDto> {
    const validPath = validatePlatformStoragePath(resource.storageObjectPath);
    const service = this.requireServiceClient();
    const bucket = getPlatformStorageBucket();
    const { data, error } = await service.storage
      .from(bucket)
      .createSignedUrl(validPath, PLATFORM_SIGNED_URL_TTL_SECONDS);

    if (error || !data?.signedUrl) {
      throw new PlatformHttpError(502, 'SIGNED_URL_FAILED', 'Unable to generate temporary resource access link.');
    }

    return {
      resourceId: resource.id,
      title: resource.title,
      resourceType: resource.resourceType,
      mimeType: resource.mimeType,
      signedUrl: data.signedUrl,
      expiresInSeconds: PLATFORM_SIGNED_URL_TTL_SECONDS,
      viewOnly: true,
    };
  }

  // ---------------------------------------------------------------------------
  // Orders, Entitlements & Grants
  // ---------------------------------------------------------------------------

  public async findOrderByIdempotencyKey(
    authUserId: string,
    idempotencyKey: string
  ): Promise<PlatformOrderDto | null> {
    const service = this.requireServiceClient();
    const { data, error } = await service
      .from('platform_orders')
      .select('*')
      .eq('auth_user_id', authUserId)
      .eq('idempotency_key', idempotencyKey)
      .maybeSingle();

    if (error) {
      throw new PlatformHttpError(500, 'ORDER_LOOKUP_FAILED', 'Unable to look up order.');
    }
    return data ? mapOrderRow(data as Record<string, unknown>) : null;
  }

  public async getOrderById(orderId: string): Promise<PlatformOrderDto | null> {
    const service = this.requireServiceClient();
    const { data, error } = await service
      .from('platform_orders')
      .select('*')
      .eq('id', orderId)
      .maybeSingle();

    if (error) {
      throw new PlatformHttpError(500, 'ORDER_LOOKUP_FAILED', 'Unable to load order.');
    }
    return data ? mapOrderRow(data as Record<string, unknown>) : null;
  }

  public async findOrderByGatewayRef(params: {
    gateway: PlatformPaidGateway;
    gatewayOrderId?: string | null;
    gatewaySessionId?: string | null;
    gatewayPaymentId?: string | null;
  }): Promise<PlatformOrderDto | null> {
    const service = this.requireServiceClient();
    if (params.gatewayOrderId) {
      const { data } = await service
        .from('platform_orders')
        .select('*')
        .eq('gateway', params.gateway)
        .eq('environment', 'test')
        .eq('gateway_order_id', params.gatewayOrderId)
        .maybeSingle();
      if (data) return mapOrderRow(data as Record<string, unknown>);
    }
    if (params.gatewaySessionId) {
      const { data } = await service
        .from('platform_orders')
        .select('*')
        .eq('gateway', params.gateway)
        .eq('environment', 'test')
        .eq('gateway_session_id', params.gatewaySessionId)
        .maybeSingle();
      if (data) return mapOrderRow(data as Record<string, unknown>);
    }
    if (params.gatewayPaymentId) {
      const { data } = await service
        .from('platform_orders')
        .select('*')
        .eq('gateway', params.gateway)
        .eq('environment', 'test')
        .eq('gateway_payment_id', params.gatewayPaymentId)
        .maybeSingle();
      if (data) return mapOrderRow(data as Record<string, unknown>);
    }
    return null;
  }

  public async createOrderRecord(input: {
    orderNumber: string;
    authUserId: string;
    productId: string;
    gateway: 'free' | 'razorpay' | 'stripe';
    currency: PlatformCurrency;
    amountMinor: number;
    taxAmountMinor: number;
    totalAmountMinor: number;
    idempotencyKey: string;
    buyerNameSnapshot: string;
    buyerEmailSnapshot: string;
    buyerCountrySnapshot: string;
    productTitleSnapshot: string;
    accessDurationDaysSnapshot: number | null;
  }): Promise<PlatformOrderDto> {
    const service = this.requireServiceClient();
    const { data, error } = await service
      .from('platform_orders')
      .insert({
        order_number: input.orderNumber,
        auth_user_id: input.authUserId,
        product_id: input.productId,
        environment: 'test',
        gateway: input.gateway,
        currency: input.currency,
        amount_minor: input.amountMinor,
        tax_amount_minor: input.taxAmountMinor,
        total_amount_minor: input.totalAmountMinor,
        refunded_amount_minor: 0,
        status: 'pending',
        idempotency_key: input.idempotencyKey,
        buyer_name_snapshot: input.buyerNameSnapshot,
        buyer_email_snapshot: input.buyerEmailSnapshot,
        buyer_country_snapshot: input.buyerCountrySnapshot,
        product_title_snapshot: input.productTitleSnapshot,
        access_duration_days_snapshot: input.accessDurationDaysSnapshot,
      })
      .select('*')
      .single();

    if (error || !data) {
      throw mapRpcError(error ?? { message: 'ORDER_CREATE_FAILED' }, 'ORDER_CREATE_FAILED');
    }
    return mapOrderRow(data as Record<string, unknown>);
  }

  public async attachGatewayReferencesToOrder(
    orderId: string,
    refs: {
      gatewayOrderId?: string | null;
      gatewaySessionId?: string | null;
      gatewayPaymentId?: string | null;
    }
  ): Promise<PlatformOrderDto> {
    const service = this.requireServiceClient();
    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (refs.gatewayOrderId !== undefined) updates.gateway_order_id = refs.gatewayOrderId;
    if (refs.gatewaySessionId !== undefined) updates.gateway_session_id = refs.gatewaySessionId;
    if (refs.gatewayPaymentId !== undefined) updates.gateway_payment_id = refs.gatewayPaymentId;

    const { data, error } = await service
      .from('platform_orders')
      .update(updates)
      .eq('id', orderId)
      .select('*')
      .single();

    if (error || !data) {
      throw mapRpcError(error ?? { message: 'ORDER_UPDATE_FAILED' }, 'ORDER_UPDATE_FAILED');
    }
    return mapOrderRow(data as Record<string, unknown>);
  }

  public async markOrderFailed(orderId: string, reason: string): Promise<void> {
    const service = this.requireServiceClient();
    await service
      .from('platform_orders')
      .update({
        status: 'failed',
        review_note: reason.slice(0, 2000),
        updated_at: new Date().toISOString(),
      })
      .eq('id', orderId)
      .eq('status', 'pending');
  }

  public async listLearnerOrders(authUserId: string): Promise<PlatformOrderDto[]> {
    const service = this.requireServiceClient();
    const { data, error } = await service
      .from('platform_orders')
      .select('*')
      .eq('auth_user_id', authUserId)
      .order('created_at', { ascending: false });

    if (error) {
      throw new PlatformHttpError(500, 'ORDERS_LOAD_FAILED', 'Unable to load orders.');
    }
    return (data ?? []).map((row) => mapOrderRow(row as Record<string, unknown>));
  }

  public async listOrdersAdmin(filters?: { reviewOnly?: boolean }): Promise<PlatformOrderDto[]> {
    const service = this.requireServiceClient();
    let query = service
      .from('platform_orders')
      .select('*')
      .order('updated_at', { ascending: false })
      .limit(200);
    if (filters?.reviewOnly) {
      query = query.eq('requires_faculty_review', true);
    }
    const { data, error } = await query;
    if (error) {
      throw new PlatformHttpError(500, 'ORDERS_LOAD_FAILED', 'Unable to load admin orders.');
    }
    return (data ?? []).map((row) => mapOrderRow(row as Record<string, unknown>));
  }

  public async resolveOrderReviewAdmin(
    orderId: string,
    resolutionNote: string,
    facultyEmail: string
  ): Promise<PlatformOrderDto> {
    const service = this.requireServiceClient();
    const existing = await this.getOrderById(orderId);
    if (!existing) {
      throw new PlatformHttpError(404, 'ORDER_NOT_FOUND', 'Order not found.');
    }
    const entry = `Resolved by ${facultyEmail} at ${new Date().toISOString()}: ${resolutionNote.trim()}`;
    const combined = (existing.reviewNote ? `${existing.reviewNote}\n${entry}` : entry).slice(-2000);

    const { data, error } = await service
      .from('platform_orders')
      .update({
        requires_faculty_review: false,
        review_note: combined,
        updated_at: new Date().toISOString(),
      })
      .eq('id', orderId)
      .select('*')
      .single();

    if (error || !data) {
      throw new PlatformHttpError(500, 'ORDER_REVIEW_RESOLVE_FAILED', 'Unable to resolve order review.');
    }
    return mapOrderRow(data as Record<string, unknown>);
  }

  public async listLearnerEntitlementsWithGrants(
    authUserId: string
  ): Promise<PlatformEntitlementDto[]> {
    const service = this.requireServiceClient();
    const { data: entRows, error: entErr } = await service
      .from('platform_entitlements')
      .select('*')
      .eq('auth_user_id', authUserId)
      .order('updated_at', { ascending: false });

    if (entErr) {
      throw new PlatformHttpError(500, 'ENTITLEMENTS_LOAD_FAILED', 'Unable to load entitlements.');
    }
    const entitlements = (entRows ?? []).map((r) => mapEntitlementRow(r as Record<string, unknown>));
    if (entitlements.length === 0) return [];

    const { data: grantRows } = await service
      .from('platform_entitlement_grants')
      .select('*')
      .eq('auth_user_id', authUserId)
      .order('created_at', { ascending: false });

    const grantsByEnt = new Map<string, PlatformEntitlementGrantDto[]>();
    for (const rawGrant of grantRows ?? []) {
      const mapped = mapGrantRow(rawGrant as Record<string, unknown>);
      const bucket = grantsByEnt.get(mapped.entitlementId) ?? [];
      bucket.push(mapped);
      grantsByEnt.set(mapped.entitlementId, bucket);
    }

    const productIds = Array.from(new Set(entitlements.map((e) => e.productId)));
    const { data: prodRows } = await service
      .from('platform_products')
      .select('id, slug, title, product_type, grants_certificate')
      .in('id', productIds);
    const prodMap = new Map<string, PlatformEntitlementDto['product']>();
    for (const rawProd of prodRows ?? []) {
      const p = rawProd as Record<string, unknown>;
      prodMap.set(String(p.id), {
        id: String(p.id),
        slug: String(p.slug),
        title: String(p.title),
        productType: p.product_type as PlatformProductType,
        grantsCertificate: Boolean(p.grants_certificate),
      });
    }

    return entitlements.map((ent) => ({
      ...ent,
      product: prodMap.get(ent.productId),
      grants: grantsByEnt.get(ent.id) ?? [],
    }));
  }

  public async hasActiveEntitlement(authUserId: string, productId: string): Promise<boolean> {
    const service = this.requireServiceClient();
    const { data, error } = await service
      .from('platform_entitlements')
      .select('id, status, expires_at')
      .eq('auth_user_id', authUserId)
      .eq('product_id', productId)
      .eq('status', 'active')
      .maybeSingle();

    if (error || !data) return false;
    const row = data as Record<string, unknown>;
    if (!row.expires_at) return true;
    return new Date(String(row.expires_at)).getTime() > Date.now();
  }

  // ---------------------------------------------------------------------------
  // Canonical 11-Parameter Payment RPC Wrappers
  // ---------------------------------------------------------------------------

  /**
   * Claims a verified free product order via `platform_settle_order_atomic`.
   * Hardcodes gateway='free', amount=0, p_signature_verified=false.
   */
  public async claimFreeOrderAtomic(
    orderId: string,
    currency: PlatformCurrency
  ): Promise<Record<string, unknown>> {
    const service = this.requireServiceClient();
    const { data, error } = await service.rpc('platform_settle_order_atomic', {
      p_order_id: orderId,
      p_gateway: 'free',
      p_environment: 'test',
      p_gateway_order_ref: null,
      p_gateway_payment_id: null,
      p_paid_amount_minor: 0,
      p_paid_currency: currency,
      p_webhook_event_id: `free_${orderId}`,
      p_event_type: 'free.claim',
      p_signature_verified: false,
      p_payload: {},
    });

    if (error) {
      throw mapRpcError(error, 'FREE_CLAIM_FAILED');
    }
    return (data ?? {}) as Record<string, unknown>;
  }

  /**
   * Settles a paid order ONLY from a runtime-verified `VerifiedWebhookEvent`.
   * Rejects any unbranded/forged object fail-closed.
   */
  public async settlePaidOrderFromVerifiedWebhook(
    verifiedEvent: VerifiedWebhookEvent<ParsedPaymentSettlementAction>,
    resolvedOrderId: string | null
  ): Promise<Record<string, unknown>> {
    if (!isVerifiedWebhookEvent(verifiedEvent) || verifiedEvent.action.kind !== 'settlement') {
      throw new PlatformHttpError(
        403,
        'SIGNATURE_NOT_VERIFIED',
        'Paid settlement requires a cryptographically verified webhook event.'
      );
    }

    const action = verifiedEvent.action;
    const service = this.requireServiceClient();
    const { data, error } = await service.rpc('platform_settle_order_atomic', {
      p_order_id: resolvedOrderId,
      p_gateway: verifiedEvent.gateway,
      p_environment: 'test',
      p_gateway_order_ref: action.gatewayOrderRef,
      p_gateway_payment_id: action.gatewayPaymentId,
      p_paid_amount_minor: action.paidAmountMinor,
      p_paid_currency: action.paidCurrency,
      p_webhook_event_id: action.webhookEventId,
      p_event_type: action.eventType,
      p_signature_verified: true,
      p_payload: action.sanitizedPayload,
    });

    if (error) {
      throw mapRpcError(error, 'SETTLEMENT_RPC_FAILED');
    }
    return (data ?? {}) as Record<string, unknown>;
  }

  /**
   * Processes a refund ONLY from a runtime-verified `VerifiedWebhookEvent`.
   * Rejects any unbranded/forged object fail-closed.
   */
  public async refundOrderFromVerifiedWebhook(
    verifiedEvent: VerifiedWebhookEvent<ParsedRefundAction>,
    resolvedOrderId: string | null
  ): Promise<Record<string, unknown>> {
    if (!isVerifiedWebhookEvent(verifiedEvent) || verifiedEvent.action.kind !== 'refund') {
      throw new PlatformHttpError(
        403,
        'SIGNATURE_NOT_VERIFIED',
        'Refund processing requires a cryptographically verified webhook event.'
      );
    }

    const action = verifiedEvent.action;
    const service = this.requireServiceClient();
    const { data, error } = await service.rpc('platform_refund_order_atomic', {
      p_order_id: resolvedOrderId,
      p_gateway: verifiedEvent.gateway,
      p_environment: 'test',
      p_gateway_refund_id: action.gatewayRefundId,
      p_refund_amount_minor: action.refundAmountMinor,
      p_refund_currency: action.refundCurrency,
      p_webhook_event_id: action.webhookEventId,
      p_event_type: action.eventType,
      p_reason: action.reason,
      p_signature_verified: true,
      p_payload: action.sanitizedPayload,
    });

    if (error) {
      throw mapRpcError(error, 'REFUND_RPC_FAILED');
    }
    return (data ?? {}) as Record<string, unknown>;
  }

  // ---------------------------------------------------------------------------
  // Assessments, Attempts & Certificates
  // ---------------------------------------------------------------------------

  public async getAssessmentById(assessmentId: string): Promise<PlatformAssessmentSummaryDto | null> {
    const service = this.requireServiceClient();
    const { data, error } = await service
      .from('platform_assessments')
      .select('*')
      .eq('id', assessmentId)
      .maybeSingle();
    if (error) {
      throw new PlatformHttpError(500, 'ASSESSMENT_LOOKUP_FAILED', 'Unable to load assessment.');
    }
    return data ? mapAssessmentSummaryRow(data as Record<string, unknown>) : null;
  }

  public async listLearnerSafeQuestions(assessmentId: string): Promise<PlatformLearnerQuestionDto[]> {
    const service = this.requireServiceClient();
    // Explicit column allowlist: never selects correct_option_index or explanation
    const { data, error } = await service
      .from('platform_assessment_questions')
      .select('id, assessment_id, question_order, question_type, prompt, options, marks, topic_tag')
      .eq('assessment_id', assessmentId)
      .order('question_order', { ascending: true });

    if (error) {
      throw new PlatformHttpError(500, 'QUESTIONS_LOAD_FAILED', 'Unable to load assessment questions.');
    }
    return (data ?? []).map((row) => mapLearnerQuestionRow(row as Record<string, unknown>));
  }

  public async createAssessmentAdmin(input: {
    productId: string;
    title: string;
    instructions: string;
    durationMinutes: number;
    passingPercentage: number;
    maxAttempts: number;
    resultVisibility: PlatformResultVisibility;
    isCertificationExam: boolean;
    isPublished: boolean;
  }): Promise<PlatformAssessmentSummaryDto> {
    const service = this.requireServiceClient();
    const { data, error } = await service
      .from('platform_assessments')
      .insert({
        product_id: input.productId,
        title: input.title,
        instructions: input.instructions,
        duration_minutes: input.durationMinutes,
        passing_percentage: input.passingPercentage,
        max_attempts: input.maxAttempts,
        result_visibility: input.resultVisibility,
        is_certification_exam: input.isCertificationExam,
        is_published: input.isPublished,
      })
      .select('*')
      .single();

    if (error || !data) {
      throw mapRpcError(error ?? { message: 'ASSESSMENT_CREATE_FAILED' }, 'ASSESSMENT_CREATE_FAILED');
    }
    return mapAssessmentSummaryRow(data as Record<string, unknown>);
  }

  public async addQuestionAdmin(input: {
    assessmentId: string;
    questionOrder: number;
    questionType: PlatformQuestionType;
    prompt: string;
    options: string[];
    correctOptionIndex: number;
    marks: number;
    explanation: string;
    topicTag: string;
  }): Promise<Record<string, unknown>> {
    const service = this.requireServiceClient();
    const { data, error } = await service
      .from('platform_assessment_questions')
      .insert({
        assessment_id: input.assessmentId,
        question_order: input.questionOrder,
        question_type: input.questionType,
        prompt: input.prompt,
        options: input.options,
        correct_option_index: input.correctOptionIndex,
        marks: input.marks,
        explanation: input.explanation,
        topic_tag: input.topicTag,
      })
      .select('*')
      .single();

    if (error || !data) {
      throw mapRpcError(error ?? { message: 'QUESTION_CREATE_FAILED' }, 'QUESTION_CREATE_FAILED');
    }
    return data as Record<string, unknown>;
  }

  public async startAttemptAtomic(
    authUserId: string,
    assessmentId: string
  ): Promise<Record<string, unknown>> {
    const service = this.requireServiceClient();
    const { data, error } = await service.rpc('platform_start_attempt_atomic', {
      p_auth_user_id: authUserId,
      p_assessment_id: assessmentId,
    });
    if (error) {
      throw mapRpcError(error, 'START_ATTEMPT_FAILED');
    }
    return (data ?? {}) as Record<string, unknown>;
  }

  public async submitAttemptAtomic(
    authUserId: string,
    attemptId: string,
    answers: Record<string, number>,
    idempotencyKey: string
  ): Promise<Record<string, unknown>> {
    const service = this.requireServiceClient();
    const { data, error } = await service.rpc('platform_submit_attempt_atomic', {
      p_auth_user_id: authUserId,
      p_attempt_id: attemptId,
      p_answers: answers,
      p_idempotency_key: idempotencyKey,
    });
    if (error) {
      throw mapRpcError(error, 'SUBMIT_ATTEMPT_FAILED');
    }
    return (data ?? {}) as Record<string, unknown>;
  }

  public async listLearnerAttempts(
    authUserId: string,
    assessmentId?: string
  ): Promise<PlatformAttemptDto[]> {
    const service = this.requireServiceClient();
    let query = service
      .from('platform_assessment_attempts')
      .select(
        'id, product_id, assessment_id, attempt_number, status, started_at, expires_at, submitted_at, score, max_marks, percentage, passed, weak_topics, feedback'
      )
      .eq('auth_user_id', authUserId)
      .order('created_at', { ascending: false });
    if (assessmentId) query = query.eq('assessment_id', assessmentId);

    const { data, error } = await query;
    if (error) {
      throw new PlatformHttpError(500, 'ATTEMPTS_LOAD_FAILED', 'Unable to load assessment attempts.');
    }
    return (data ?? []).map((row) => mapAttemptRow(row as Record<string, unknown>));
  }

  public async issueCertificateAtomic(
    authUserId: string,
    productId: string,
    certificateCode: string
  ): Promise<Record<string, unknown>> {
    const service = this.requireServiceClient();
    const { data, error } = await service.rpc('platform_issue_certificate_atomic', {
      p_auth_user_id: authUserId,
      p_product_id: productId,
      p_certificate_code: certificateCode,
    });
    if (error) {
      throw mapRpcError(error, 'CERTIFICATE_ISSUE_FAILED');
    }
    return (data ?? {}) as Record<string, unknown>;
  }

  public async listLearnerCertificates(authUserId: string): Promise<PlatformCertificateDto[]> {
    const service = this.requireServiceClient();
    const { data, error } = await service
      .from('platform_certificates')
      .select(
        'id, certificate_code, auth_user_id, product_id, assessment_id, attempt_id, learner_name_snapshot, product_title_snapshot, score_percentage, status, issued_at, revoked_at, revoke_reason'
      )
      .eq('auth_user_id', authUserId)
      .order('issued_at', { ascending: false });
    if (error) {
      throw new PlatformHttpError(500, 'CERTIFICATES_LOAD_FAILED', 'Unable to load certificates.');
    }
    return (data ?? []).map((row) => mapCertificateRow(row as Record<string, unknown>));
  }

  public async verifyCertificatePublic(
    certificateCode: string
  ): Promise<PlatformPublicCertificateVerificationDto | null> {
    const service = this.requireServiceClient();
    // Explicit non-PII column list: omits learner_email_snapshot, auth_user_id, attempt_id
    const { data, error } = await service
      .from('platform_certificates')
      .select('certificate_code, status, learner_name_snapshot, product_title_snapshot, score_percentage, issued_at, revoked_at')
      .eq('certificate_code', certificateCode)
      .maybeSingle();

    if (error) {
      throw new PlatformHttpError(500, 'CERTIFICATE_VERIFY_FAILED', 'Unable to verify certificate.');
    }
    return data ? mapPublicCertificateVerificationRow(data as Record<string, unknown>) : null;
  }

  public async revokeCertificateAdmin(
    certificateId: string,
    reason: string
  ): Promise<PlatformCertificateDto> {
    const service = this.requireServiceClient();
    const { data, error } = await service
      .from('platform_certificates')
      .update({
        status: 'revoked',
        revoked_at: new Date().toISOString(),
        revoke_reason: reason.trim().slice(0, 500),
      })
      .eq('id', certificateId)
      .eq('status', 'valid')
      .select(
        'id, certificate_code, auth_user_id, product_id, assessment_id, attempt_id, learner_name_snapshot, product_title_snapshot, score_percentage, status, issued_at, revoked_at, revoke_reason'
      )
      .single();

    if (error || !data) {
      throw mapRpcError(error ?? { message: 'CERTIFICATE_REVOKE_FAILED' }, 'CERTIFICATE_REVOKE_FAILED');
    }
    return mapCertificateRow(data as Record<string, unknown>);
  }
}

export const defaultPlatformRepository = new PlatformPgRepository();
