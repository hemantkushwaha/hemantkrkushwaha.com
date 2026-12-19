/**
 * Typed frontend API client for the Global Paid Learning & Certification Platform (/api/platform).
 *
 * Phase 2A scope: read-only public catalog retrieval and safe formatting helpers.
 * Strictly isolated from Academic LMS APIs (/api/lms/*) and LMS authentication.
 */

import type {
  PlatformCurrency,
  PlatformProductDetailDto,
  PlatformProductDto,
  PlatformProductType,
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

async function requestPlatformJson<T>(
  endpoint: string,
  fallbackMessage: string,
  signal?: AbortSignal
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new PlatformApiError(
      0,
      'NETWORK_ERROR',
      'Unable to reach the catalog service right now. Please try again.'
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
    const message =
      typeof errBody.error === 'string' && errBody.error.trim()
        ? errBody.error.trim()
        : typeof errBody.message === 'string' && errBody.message.trim()
          ? errBody.message.trim()
          : fallbackMessage;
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
