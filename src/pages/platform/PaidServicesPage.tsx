import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, BookOpen, Clock, RefreshCw } from 'lucide-react';
import type { PlatformProductDto, PlatformProductType } from '../../types/platform';
import { Container } from '../../components/common/Container';
import { SectionHeader } from '../../components/common/SectionHeader';
import { ProductCard } from '../../components/platform/ProductCard';
import { PlatformAuthBar } from '../../components/platform/PlatformAuthBar';
import { usePageMetadata } from '../../hooks/usePageMetadata';
import {
  fetchPublishedProducts,
  isPlatformDbUnavailableError,
  PlatformApiError,
} from '../../services/platformClient';

type CatalogViewState =
  | { status: 'loading' }
  | { status: 'ready'; products: PlatformProductDto[] }
  | { status: 'setup_pending'; message: string }
  | { status: 'error'; message: string };

type TypeFilter = 'all' | PlatformProductType;
type PriceFilter = 'all' | 'free' | 'paid';

const TYPE_FILTER_OPTIONS: Array<{ value: TypeFilter; label: string }> = [
  { value: 'all', label: 'All Programs' },
  { value: 'test', label: 'Practice Tests' },
  { value: 'skill_assessment', label: 'Skill Assessments' },
  { value: 'certification_exam', label: 'Certification Exams' },
  { value: 'learning_bundle', label: 'Learning Bundles' },
];

const PRICE_FILTER_OPTIONS: Array<{ value: PriceFilter; label: string }> = [
  { value: 'all', label: 'All Pricing' },
  { value: 'free', label: 'Free' },
  { value: 'paid', label: 'Paid' },
];

export function PaidServicesPage() {
  usePageMetadata({
    title: 'Paid Services | Hemant Kumar Kushwaha',
    description:
      'Explore structured practice tests, skill assessments, certification exams, and learning bundles with INR and USD options.',
  });

  const [state, setState] = useState<CatalogViewState>({ status: 'loading' });
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [priceFilter, setPriceFilter] = useState<PriceFilter>('all');

  const loadCatalog = useCallback(async (signal?: AbortSignal) => {
    setState({ status: 'loading' });
    try {
      const response = await fetchPublishedProducts({ signal });
      setState({ status: 'ready', products: response.products });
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
      const message =
        err instanceof PlatformApiError
          ? err.message
          : 'Something went wrong while loading the catalog. Please try again.';
      setState({ status: 'error', message });
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadCatalog(controller.signal);
    return () => controller.abort();
  }, [loadCatalog]);

  const filteredProducts = useMemo(() => {
    if (state.status !== 'ready') return [];
    return state.products.filter((item) => {
      if (typeFilter !== 'all' && item.productType !== typeFilter) return false;
      if (priceFilter === 'free' && !item.isFree) return false;
      if (priceFilter === 'paid' && item.isFree) return false;
      return true;
    });
  }, [state, typeFilter, priceFilter]);

  const hasActiveFilters = typeFilter !== 'all' || priceFilter !== 'all';

  return (
    <div className="space-y-12 sm:space-y-16 pb-20">
      <div>
        <PlatformAuthBar />
        <SectionHeader
          sectionTitle="Paid Services"
          subtitle="Global Learning & Certification"
          tagline="Structured mastery, assessed rigorously."
          introDescription="Independent practice tests, skill assessments, certification exams, and learning bundles offered separately from university coursework. Transparent INR and USD pricing is shown where available."
        />
      </div>

      <Container size="xl">
        <div className="space-y-8">
          {/* Interactive Filter Toolbar */}
          {state.status === 'ready' && state.products.length > 0 && (
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-stone-200">
              <div
                role="group"
                aria-label="Filter by program category"
                className="flex flex-wrap items-center gap-1 p-1 bg-stone-100 rounded-lg"
              >
                {TYPE_FILTER_OPTIONS.map((opt) => {
                  const active = typeFilter === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setTypeFilter(opt.value)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-stone-900 ${
                        active
                          ? 'bg-white text-stone-950 shadow-xs'
                          : 'text-stone-600 hover:text-stone-950'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div
                  role="group"
                  aria-label="Filter by pricing"
                  className="inline-flex items-center gap-1 p-1 bg-stone-100 rounded-lg"
                >
                  {PRICE_FILTER_OPTIONS.map((opt) => {
                    const active = priceFilter === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setPriceFilter(opt.value)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-stone-900 ${
                          active
                            ? 'bg-white text-stone-950 shadow-xs'
                            : 'text-stone-600 hover:text-stone-950'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                <span className="text-xs text-stone-500 tabular-nums whitespace-nowrap">
                  {filteredProducts.length}{' '}
                  {filteredProducts.length === 1 ? 'program' : 'programs'}
                </span>
              </div>
            </div>
          )}

          {/* Loading State */}
          {state.status === 'loading' && (
            <div
              role="status"
              aria-live="polite"
              aria-label="Loading paid services catalog"
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8"
            >
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-stone-200/90 bg-white overflow-hidden animate-pulse"
                >
                  <div className="aspect-[4/3] w-full bg-stone-200/70" />
                  <div className="p-6 space-y-3">
                    <div className="h-3 w-1/2 rounded bg-stone-200/80" />
                    <div className="h-6 w-4/5 rounded bg-stone-200" />
                    <div className="h-4 w-full rounded bg-stone-200/70" />
                    <div className="h-4 w-3/4 rounded bg-stone-200/70" />
                    <div className="pt-4 mt-4 border-t border-stone-100 flex items-center justify-between">
                      <div className="h-5 w-20 rounded bg-stone-200" />
                      <div className="h-8 w-24 rounded-lg bg-stone-200" />
                    </div>
                  </div>
                </div>
              ))}
              <span className="sr-only">Loading paid services catalog...</span>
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
              <h2 className="font-serif text-2xl sm:text-3xl font-medium text-stone-950">
                Catalog setup pending
              </h2>
              <p className="text-sm sm:text-base text-stone-600 leading-relaxed">
                {state.message}
              </p>
              <p className="text-xs text-stone-500">
                Existing university courses, research, philosophy, and writings remain available without interruption.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => void loadCatalog()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-stone-300 bg-white text-stone-800 text-sm font-medium hover:bg-stone-50 hover:border-stone-400 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-stone-900"
                >
                  <RefreshCw className="w-4 h-4" aria-hidden="true" />
                  <span>Check Again</span>
                </button>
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
              <h2 className="font-serif text-2xl font-medium text-stone-950">
                Unable to load catalog
              </h2>
              <p className="text-sm text-stone-600 leading-relaxed">{state.message}</p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => void loadCatalog()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-stone-900 text-stone-50 text-sm font-medium hover:bg-stone-800 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-stone-900"
                >
                  <RefreshCw className="w-4 h-4" aria-hidden="true" />
                  <span>Try Again</span>
                </button>
              </div>
            </section>
          )}

          {/* Empty State (no published products or no matches for filters) */}
          {state.status === 'ready' && filteredProducts.length === 0 && (
            <section className="rounded-xl border border-stone-200 bg-white p-8 sm:p-12 text-center max-w-2xl mx-auto space-y-4">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-stone-100 text-stone-600">
                <BookOpen className="w-6 h-6" aria-hidden="true" />
              </div>
              <h2 className="font-serif text-2xl font-medium text-stone-950">
                {hasActiveFilters
                  ? 'No matching programs found'
                  : 'No published programs yet'}
              </h2>
              <p className="text-sm text-stone-600 leading-relaxed">
                {hasActiveFilters
                  ? 'Try adjusting or clearing your filters to view all available programs.'
                  : 'New practice tests, skill assessments, certification exams, and learning bundles will appear here once published.'}
              </p>
              {hasActiveFilters && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setTypeFilter('all');
                      setPriceFilter('all');
                    }}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-stone-300 bg-white text-stone-800 text-sm font-medium hover:bg-stone-50 hover:border-stone-400 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-stone-900"
                  >
                    Clear Filters
                  </button>
                </div>
              )}
            </section>
          )}

          {/* Product Grid */}
          {state.status === 'ready' && filteredProducts.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8">
              {filteredProducts.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          )}
        </div>
      </Container>
    </div>
  );
}
