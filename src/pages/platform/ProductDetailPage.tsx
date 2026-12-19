import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  BookOpen,
  ChevronRight,
  Clock,
  FileText,
  RefreshCw,
} from 'lucide-react';
import type { PlatformProductDetailDto } from '../../types/platform';
import { Container } from '../../components/common/Container';
import { Link } from '../../router/RouterContext';
import { usePageMetadata } from '../../hooks/usePageMetadata';
import {
  fetchProductDetailBySlug,
  formatPlatformPrice,
  getProductTypeLabel,
  getResourceTypeLabel,
  getResultVisibilityLabel,
  isPlatformDbUnavailableError,
  isPlatformNotFoundError,
  isSafeImageUrl,
  parseSyllabusEntries,
  PlatformApiError,
} from '../../services/platformClient';

interface ProductDetailPageProps {
  slug: string;
}

type ProductDetailState =
  | { status: 'loading' }
  | { status: 'ready'; product: PlatformProductDetailDto }
  | { status: 'not_found' }
  | { status: 'setup_pending'; message: string }
  | { status: 'error'; message: string };

export function ProductDetailPage({ slug }: ProductDetailPageProps) {
  const [state, setState] = useState<ProductDetailState>({ status: 'loading' });
  const [imageFailed, setImageFailed] = useState(false);
  const [ctaNoticeVisible, setCtaNoticeVisible] = useState(false);

  const loadProduct = useCallback(
    async (signal?: AbortSignal) => {
      setState({ status: 'loading' });
      setImageFailed(false);
      setCtaNoticeVisible(false);
      try {
        const product = await fetchProductDetailBySlug(slug, signal);
        setState({ status: 'ready', product });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        if (isPlatformDbUnavailableError(err)) {
          setState({
            status: 'setup_pending',
            message:
              'The paid learning and certification catalog is being configured. Please check back once catalog setup is complete.',
          });
          return;
        }
        if (isPlatformNotFoundError(err)) {
          setState({ status: 'not_found' });
          return;
        }
        const message =
          err instanceof PlatformApiError
            ? err.message
            : 'Unable to load this program right now. Please try again.';
        setState({ status: 'error', message });
      }
    },
    [slug]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadProduct(controller.signal);
    return () => controller.abort();
  }, [loadProduct]);

  usePageMetadata({
    title:
      state.status === 'ready'
        ? `${state.product.title} | Paid Services | Hemant Kumar Kushwaha`
        : 'Program Details | Paid Services | Hemant Kumar Kushwaha',
    description:
      state.status === 'ready'
        ? state.product.subtitle || state.product.description
        : 'View program structure, pricing, access duration, resources, and certification requirements.',
  });

  const syllabusEntries = useMemo(
    () => (state.status === 'ready' ? parseSyllabusEntries(state.product.syllabusSummary) : []),
    [state]
  );

  return (
    <div className="space-y-10 sm:space-y-12 pb-20">
      {/* Top Breadcrumb & Back Navigation */}
      <div className="border-b border-stone-200/80 bg-stone-100/40 py-6 sm:py-8">
        <Container size="xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <nav
              aria-label="Breadcrumb"
              className="flex flex-wrap items-center gap-1.5 text-xs text-stone-500"
            >
              <Link href="/" className="hover:text-stone-900 transition-colors py-0.5">
                Home
              </Link>
              <ChevronRight className="w-3.5 h-3.5 text-stone-400 shrink-0" aria-hidden="true" />
              <Link
                href="/paid-services"
                className="hover:text-stone-900 transition-colors py-0.5"
              >
                Paid Services
              </Link>
              <ChevronRight className="w-3.5 h-3.5 text-stone-400 shrink-0" aria-hidden="true" />
              <span className="font-medium text-stone-900 truncate max-w-[240px] sm:max-w-md" aria-current="page">
                {state.status === 'ready' ? state.product.title : 'Program Details'}
              </span>
            </nav>

            <Link
              href="/paid-services"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-700 hover:text-stone-950 transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Back to Paid Services</span>
            </Link>
          </div>
        </Container>
      </div>

      <Container size="xl">
        {/* Loading Skeleton */}
        {state.status === 'loading' && (
          <div
            role="status"
            aria-live="polite"
            aria-label="Loading program details"
            className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 animate-pulse"
          >
            <div className="lg:col-span-8 space-y-6">
              <div className="h-4 w-40 rounded bg-stone-200/80" />
              <div className="h-10 w-4/5 rounded bg-stone-200" />
              <div className="h-5 w-2/3 rounded bg-stone-200/70" />
              <div className="aspect-[16/9] w-full rounded-xl bg-stone-200/70" />
              <div className="space-y-3 pt-2">
                <div className="h-4 w-full rounded bg-stone-200/70" />
                <div className="h-4 w-full rounded bg-stone-200/70" />
                <div className="h-4 w-3/4 rounded bg-stone-200/70" />
              </div>
            </div>
            <div className="lg:col-span-4">
              <div className="rounded-xl border border-stone-200 bg-white p-6 space-y-4">
                <div className="h-8 w-1/2 rounded bg-stone-200" />
                <div className="h-11 w-full rounded-lg bg-stone-200" />
                <div className="h-4 w-full rounded bg-stone-200/70" />
                <div className="h-4 w-5/6 rounded bg-stone-200/70" />
              </div>
            </div>
            <span className="sr-only">Loading program details...</span>
          </div>
        )}

        {/* 503 PLATFORM_DB_UNAVAILABLE Friendly Setup State */}
        {state.status === 'setup_pending' && (
          <section
            role="status"
            aria-live="polite"
            className="rounded-xl border border-stone-200 bg-white p-8 sm:p-12 text-center max-w-2xl mx-auto space-y-4"
          >
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-stone-100 text-stone-700">
              <Clock className="w-6 h-6" aria-hidden="true" />
            </div>
            <h1 className="font-serif text-2xl sm:text-3xl font-medium text-stone-950">
              Catalog setup pending
            </h1>
            <p className="text-sm sm:text-base text-stone-600 leading-relaxed">
              {state.message}
            </p>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => void loadProduct()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-stone-300 bg-white text-stone-800 text-sm font-medium hover:bg-stone-50 hover:border-stone-400 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-stone-900"
              >
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
                <span>Check Again</span>
              </button>
              <Link
                href="/paid-services"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-stone-900 text-stone-50 text-sm font-medium hover:bg-stone-800 transition-colors"
              >
                <span>Return to Catalog</span>
              </Link>
            </div>
          </section>
        )}

        {/* Product Not Found State */}
        {state.status === 'not_found' && (
          <section className="rounded-xl border border-stone-200 bg-white p-8 sm:p-12 text-center max-w-2xl mx-auto space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-stone-100 text-stone-600">
              <BookOpen className="w-6 h-6" aria-hidden="true" />
            </div>
            <h1 className="font-serif text-2xl sm:text-3xl font-medium text-stone-950">
              Program not found
            </h1>
            <p className="text-sm text-stone-600 leading-relaxed">
              This program may have been unpublished, moved, or the address may be incorrect.
            </p>
            <div className="pt-2">
              <Link
                href="/paid-services"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-stone-900 text-stone-50 text-sm font-medium hover:bg-stone-800 transition-colors focus-visible:outline-2 focus-visible:outline-stone-900"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>Browse Paid Services</span>
              </Link>
            </div>
          </section>
        )}

        {/* Error State */}
        {state.status === 'error' && (
          <section
            role="alert"
            className="rounded-xl border border-stone-300 bg-white p-8 sm:p-12 text-center max-w-2xl mx-auto space-y-4"
          >
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-stone-100 text-stone-800">
              <AlertCircle className="w-6 h-6" aria-hidden="true" />
            </div>
            <h1 className="font-serif text-2xl font-medium text-stone-950">
              Unable to load program
            </h1>
            <p className="text-sm text-stone-600 leading-relaxed">{state.message}</p>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => void loadProduct()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-stone-900 text-stone-50 text-sm font-medium hover:bg-stone-800 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-stone-900"
              >
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
                <span>Try Again</span>
              </button>
              <Link
                href="/paid-services"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-stone-300 bg-white text-stone-800 text-sm font-medium hover:bg-stone-50 hover:border-stone-400 transition-colors"
              >
                <span>Back to Catalog</span>
              </Link>
            </div>
          </section>
        )}

        {/* Product Detail Content */}
        {state.status === 'ready' && (() => {
          const { product } = state;
          const categoryLabel = getProductTypeLabel(product.productType);
          const hasInr = !product.isFree && product.priceInrMinor > 0;
          const hasUsd = !product.isFree && product.priceUsdMinor > 0;
          const hasValidThumbnail = !imageFailed && isSafeImageUrl(product.thumbnailUrl);
          const accessSummary =
            product.accessDurationDays && product.accessDurationDays > 0
              ? `${product.accessDurationDays} days access`
              : 'Lifetime access';
          const resources = Array.isArray(product.resources) ? product.resources : [];
          const assessments = Array.isArray(product.assessments) ? product.assessments : [];
          const hasCertificationAssessment = assessments.some((a) => a.isCertificationExam);
          const ctaLabel = product.isFree ? 'Get Free Access' : 'Continue to Purchase';

          return (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
              {/* Primary Content Column */}
              <div className="lg:col-span-8 space-y-10">
                <header className="space-y-4">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-stone-500">
                    <span className="font-medium text-stone-800">{categoryLabel}</span>
                    <span aria-hidden="true">&middot;</span>
                    <span>{product.isFree ? 'Free' : 'Paid'}</span>
                    <span aria-hidden="true">&middot;</span>
                    <span>{accessSummary}</span>
                    {product.grantsCertificate && (
                      <>
                        <span aria-hidden="true">&middot;</span>
                        <span>Certificate included</span>
                      </>
                    )}
                  </div>

                  <h1 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-medium tracking-tight text-stone-950 leading-tight [text-wrap:balance]">
                    {product.title}
                  </h1>

                  {product.subtitle && (
                    <p className="text-lg text-stone-600 leading-relaxed max-w-2xl">
                      {product.subtitle}
                    </p>
                  )}
                </header>

                {/* Optional Thumbnail Media */}
                {hasValidThumbnail && (
                  <div className="aspect-[16/9] w-full overflow-hidden rounded-xl border border-stone-200/80 bg-stone-100">
                    <img
                      src={product.thumbnailUrl!}
                      alt={product.title}
                      referrerPolicy="no-referrer"
                      onError={() => setImageFailed(true)}
                      className="h-full w-full object-cover"
                    />
                  </div>
                )}

                {/* Full Description */}
                <section aria-labelledby="product-overview-heading" className="space-y-3 pt-2 border-t border-stone-200">
                  <h2
                    id="product-overview-heading"
                    className="font-serif text-2xl font-medium text-stone-950 pt-4"
                  >
                    Overview
                  </h2>
                  <p className="text-base text-stone-700 leading-relaxed whitespace-pre-line max-w-[70ch]">
                    {product.description || product.subtitle || 'Details for this program will be updated by the instructor.'}
                  </p>
                </section>

                {/* Syllabus / Learning Outcomes (strictly from backend syllabusSummary) */}
                {syllabusEntries.length > 0 && (
                  <section aria-labelledby="product-syllabus-heading" className="space-y-4 pt-2 border-t border-stone-200">
                    <h2
                      id="product-syllabus-heading"
                      className="font-serif text-2xl font-medium text-stone-950 pt-4"
                    >
                      Syllabus &amp; Learning Outcomes
                    </h2>
                    <ol className="divide-y divide-stone-200/80 border-t border-b border-stone-200/80">
                      {syllabusEntries.map((entry, idx) => (
                        <li key={`${idx}-${entry.title}`} className="py-4 flex items-start gap-4">
                          <span className="font-mono text-xs text-stone-400 tabular-nums pt-1 shrink-0 w-6">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <div className="space-y-1">
                            <p className="text-sm font-medium text-stone-950">{entry.title}</p>
                            {entry.description && (
                              <p className="text-sm text-stone-600 leading-relaxed">
                                {entry.description}
                              </p>
                            )}
                          </div>
                        </li>
                      ))}
                    </ol>
                  </section>
                )}

                {/* Published Learning Resources & Previews */}
                <section aria-labelledby="product-resources-heading" className="space-y-4 pt-2 border-t border-stone-200">
                  <div className="pt-4 space-y-1">
                    <h2
                      id="product-resources-heading"
                      className="font-serif text-2xl font-medium text-stone-950"
                    >
                      Learning Resources
                    </h2>
                    <p className="text-sm text-stone-600">
                      Published preview materials returned for this program. Full enrolled materials are unlocked after account verification and access activation.
                    </p>
                  </div>

                  {resources.length > 0 ? (
                    <ul className="divide-y divide-stone-200/80 border-t border-b border-stone-200/80">
                      {resources.map((res) => (
                        <li key={res.id} className="py-4 flex items-start justify-between gap-4">
                          <div className="flex items-start gap-3">
                            <FileText className="w-4 h-4 text-stone-500 mt-1 shrink-0" aria-hidden="true" />
                            <div className="space-y-0.5">
                              <p className="text-sm font-medium text-stone-950">{res.title}</p>
                              <p className="text-xs text-stone-500">
                                {getResourceTypeLabel(res.resourceType)}
                                {res.mimeType ? ` · ${res.mimeType}` : ''}
                              </p>
                            </div>
                          </div>
                          <span className="text-xs text-stone-600 whitespace-nowrap shrink-0">
                            {res.isPreview ? 'Preview available' : 'Included with access'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-stone-500 py-4 border-t border-b border-stone-200/80">
                      No public preview resources are currently listed for this program.
                    </p>
                  )}
                </section>

                {/* Published Assessments (strictly from backend assessments array) */}
                {assessments.length > 0 && (
                  <section aria-labelledby="product-assessments-heading" className="space-y-4 pt-2 border-t border-stone-200">
                    <h2
                      id="product-assessments-heading"
                      className="font-serif text-2xl font-medium text-stone-950 pt-4"
                    >
                      Assessments
                    </h2>
                    <ul className="divide-y divide-stone-200/80 border-t border-b border-stone-200/80">
                      {assessments.map((asmt) => (
                        <li key={asmt.id} className="py-4 space-y-1.5">
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <h3 className="text-base font-medium text-stone-950">{asmt.title}</h3>
                            {asmt.isCertificationExam && (
                              <span className="text-xs text-stone-700 font-medium">
                                Certification exam
                              </span>
                            )}
                          </div>
                          {asmt.instructions && (
                            <p className="text-sm text-stone-600 leading-relaxed">
                              {asmt.instructions}
                            </p>
                          )}
                          <p className="text-xs text-stone-500 tabular-nums">
                            {asmt.durationMinutes} min · Passing score {asmt.passingPercentage}% · Max {asmt.maxAttempts} {asmt.maxAttempts === 1 ? 'attempt' : 'attempts'} · {getResultVisibilityLabel(asmt.resultVisibility)}
                          </p>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                {/* Certification Requirements */}
                <section aria-labelledby="product-cert-heading" className="space-y-3 pt-2 border-t border-stone-200">
                  <h2
                    id="product-cert-heading"
                    className="font-serif text-2xl font-medium text-stone-950 pt-4"
                  >
                    Certification
                  </h2>
                  {product.grantsCertificate ? (
                    <div className="flex items-start gap-3 text-sm text-stone-700 leading-relaxed">
                      <Award className="w-5 h-5 text-stone-700 shrink-0 mt-0.5" aria-hidden="true" />
                      <div className="space-y-1">
                        <p className="font-medium text-stone-950">
                          Certificate available upon meeting completion requirements.
                        </p>
                        <p className="text-stone-600 tabular-nums">
                          Minimum passing score required: {product.passingPercentage}%.
                          {hasCertificationAssessment
                            ? ' Includes a designated certification exam listed above.'
                            : ''}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm text-stone-600">
                      This program does not issue a certificate.
                    </p>
                  )}
                </section>
              </div>

              {/* Sticky Purchase / Access Summary Column */}
              <aside className="lg:col-span-4 lg:sticky lg:top-28">
                <div className="rounded-xl border border-stone-200/90 bg-white p-6 space-y-6">
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-stone-500">
                      {product.isFree ? 'Access' : 'Pricing'}
                    </p>
                    {product.isFree ? (
                      <p className="font-serif text-3xl font-medium text-stone-950">Free</p>
                    ) : hasInr || hasUsd ? (
                      <div className="space-y-1 tabular-nums">
                        {hasInr && (
                          <p className="font-serif text-3xl font-medium text-stone-950">
                            {formatPlatformPrice(product.priceInrMinor, 'INR')}
                            <span className="ml-2 font-sans text-xs font-normal text-stone-500">
                              INR
                            </span>
                          </p>
                        )}
                        {hasUsd && (
                          <p
                            className={
                              hasInr
                                ? 'text-base font-medium text-stone-700'
                                : 'font-serif text-3xl font-medium text-stone-950'
                            }
                          >
                            {formatPlatformPrice(product.priceUsdMinor, 'USD')}
                            <span className="ml-2 font-sans text-xs font-normal text-stone-500">
                              USD
                            </span>
                          </p>
                        )}
                      </div>
                    ) : (
                      <p className="text-base font-medium text-stone-700">Pricing unavailable</p>
                    )}
                  </div>

                  {/* Primary CTA (Non-destructive placeholder for next phase) */}
                  <div className="space-y-3">
                    <button
                      type="button"
                      onClick={() => setCtaNoticeVisible(true)}
                      className="w-full inline-flex items-center justify-center px-5 py-3 rounded-lg bg-stone-900 text-stone-50 text-sm font-medium hover:bg-stone-800 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-stone-900"
                    >
                      {ctaLabel}
                    </button>

                    {ctaNoticeVisible && (
                      <div
                        role="status"
                        aria-live="polite"
                        className="rounded-lg border border-stone-200 bg-stone-50 p-3.5 text-xs text-stone-700 leading-relaxed"
                      >
                        Learner accounts and{' '}
                        {product.isFree ? 'free access claiming' : 'checkout'} will be available in the next phase. No order or access request has been submitted.
                      </div>
                    )}
                  </div>

                  {/* Factual Program Summary */}
                  <dl className="divide-y divide-stone-200/80 border-t border-stone-200/80 text-sm">
                    <div className="py-3 flex items-center justify-between gap-4">
                      <dt className="text-stone-500">Category</dt>
                      <dd className="font-medium text-stone-900 text-right">{categoryLabel}</dd>
                    </div>
                    <div className="py-3 flex items-center justify-between gap-4">
                      <dt className="text-stone-500">Type</dt>
                      <dd className="font-medium text-stone-900 text-right">
                        {product.isFree ? 'Free' : 'Paid'}
                      </dd>
                    </div>
                    <div className="py-3 flex items-center justify-between gap-4">
                      <dt className="text-stone-500">Access Duration</dt>
                      <dd className="font-medium text-stone-900 text-right tabular-nums">
                        {accessSummary}
                      </dd>
                    </div>
                    <div className="py-3 flex items-center justify-between gap-4">
                      <dt className="text-stone-500">Certificate</dt>
                      <dd className="font-medium text-stone-900 text-right">
                        {product.grantsCertificate ? 'Available' : 'Not issued'}
                      </dd>
                    </div>
                    {product.grantsCertificate && (
                      <div className="py-3 flex items-center justify-between gap-4">
                        <dt className="text-stone-500">Passing Score</dt>
                        <dd className="font-medium text-stone-900 text-right tabular-nums">
                          {product.passingPercentage}%
                        </dd>
                      </div>
                    )}
                  </dl>
                </div>
              </aside>
            </div>
          );
        })()}
      </Container>
    </div>
  );
}
