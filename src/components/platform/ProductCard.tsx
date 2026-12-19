import { useState } from 'react';
import { ArrowRight, Award, BookOpen } from 'lucide-react';
import type { PlatformProductDto } from '../../types/platform';
import { Link } from '../../router/RouterContext';
import {
  formatPlatformPrice,
  getProductTypeLabel,
  isSafeImageUrl,
} from '../../services/platformClient';

interface ProductCardProps {
  product: PlatformProductDto;
}

export function ProductCard({ product }: ProductCardProps) {
  const [imageFailed, setImageFailed] = useState(false);

  const hasValidThumbnail = !imageFailed && isSafeImageUrl(product.thumbnailUrl);
  const categoryLabel = getProductTypeLabel(product.productType);
  const hasInr = !product.isFree && product.priceInrMinor > 0;
  const hasUsd = !product.isFree && product.priceUsdMinor > 0;
  const detailHref = `/paid-services/product/${encodeURIComponent(product.slug)}`;

  const accessSummary =
    product.accessDurationDays && product.accessDurationDays > 0
      ? `${product.accessDurationDays}-day access`
      : 'Lifetime access';

  return (
    <article className="group flex flex-col h-full rounded-xl border border-stone-200/90 bg-white overflow-hidden transition-transform duration-200 ease-out hover:-translate-y-0.5 hover:border-stone-400">
      {/* Visual / Typographic Header Surface (Zero-Broken-Image fallback) */}
      <div className="relative aspect-[4/3] w-full bg-stone-100 overflow-hidden border-b border-stone-200/80">
        {hasValidThumbnail ? (
          <img
            src={product.thumbnailUrl!}
            alt={product.title}
            referrerPolicy="no-referrer"
            onError={() => setImageFailed(true)}
            className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.02]"
          />
        ) : (
          <div className="flex h-full w-full flex-col justify-between bg-gradient-to-br from-stone-100 via-stone-50 to-stone-200/70 p-6">
            <div className="flex items-center justify-between text-xs text-stone-500">
              <span>{categoryLabel}</span>
              <BookOpen className="w-4 h-4 text-stone-400 shrink-0" aria-hidden="true" />
            </div>
            <p className="font-serif text-xl sm:text-2xl font-medium leading-snug text-stone-800 line-clamp-3">
              {product.title}
            </p>
            <div className="flex items-center gap-2 text-xs text-stone-500">
              <span>{accessSummary}</span>
              {product.grantsCertificate && (
                <>
                  <span aria-hidden="true">&middot;</span>
                  <span>Certificate included</span>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Card Content */}
      <div className="flex flex-1 flex-col p-6 space-y-4">
        <div className="space-y-2">
          {/* Unboxed static metadata line */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-stone-500">
            <span className="font-medium text-stone-700">{categoryLabel}</span>
            <span aria-hidden="true">&middot;</span>
            <span>{product.isFree ? 'Free' : 'Paid'}</span>
            <span aria-hidden="true">&middot;</span>
            <span>{accessSummary}</span>
          </div>

          <h2 className="font-serif text-xl font-medium leading-snug text-stone-950 group-hover:text-stone-700 transition-colors">
            <Link
              href={detailHref}
              className="focus-visible:outline-2 focus-visible:outline-stone-900 rounded-sm"
            >
              {product.title}
            </Link>
          </h2>

          <p className="text-sm text-stone-600 leading-relaxed line-clamp-3">
            {product.description || product.subtitle || 'Structured learning program and assessment.'}
          </p>
        </div>

        {/* Certificate availability */}
        <div className="flex items-center gap-2 text-xs text-stone-600 pt-1">
          {product.grantsCertificate ? (
            <>
              <Award className="w-4 h-4 text-stone-700 shrink-0" aria-hidden="true" />
              <span>Certificate available upon completion</span>
            </>
          ) : (
            <span className="text-stone-500">No certificate issued for this item</span>
          )}
        </div>

        {/* Footer: Pricing + Detail Link */}
        <div className="mt-auto pt-4 border-t border-stone-200/80 flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-0.5 tabular-nums">
            {product.isFree ? (
              <p className="text-base font-semibold text-stone-950">Free</p>
            ) : hasInr || hasUsd ? (
              <>
                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                  {hasInr && (
                    <span className="text-base font-semibold text-stone-950">
                      {formatPlatformPrice(product.priceInrMinor, 'INR')}
                    </span>
                  )}
                  {hasInr && hasUsd && (
                    <span className="text-stone-300" aria-hidden="true">
                      /
                    </span>
                  )}
                  {hasUsd && (
                    <span className="text-sm font-medium text-stone-700">
                      {formatPlatformPrice(product.priceUsdMinor, 'USD')}
                    </span>
                  )}
                </div>
                <p className="text-xs text-stone-500">
                  {[hasInr ? 'INR' : null, hasUsd ? 'USD' : null].filter(Boolean).join(' · ')}
                </p>
              </>
            ) : (
              <p className="text-sm font-medium text-stone-600">Pricing unavailable</p>
            )}
          </div>

          <Link
            href={detailHref}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-stone-900 text-stone-50 text-xs font-medium hover:bg-stone-800 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-stone-900"
          >
            <span>View Details</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </article>
  );
}
