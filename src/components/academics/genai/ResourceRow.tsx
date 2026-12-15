/**
 * Clean, accessible row/card for a course resource item.
 * Opens verified PDF-extracted hyperlinks in a new tab or explicitly renders
 * "Resource link pending" when no URL exists in the authoritative documents.
 */

import { ExternalLink, FileText, Presentation, BookMarked, Sheet, AlertCircle } from 'lucide-react';
import type { ResourceRegistryItem } from '../../../types/generativeAiCourse';

function ResourceIcon({ type }: { type: ResourceRegistryItem['type'] }) {
  if (type === 'ppt') return <Presentation className="w-4 h-4 text-stone-600" aria-hidden="true" />;
  if (type === 'question_bank' || type === 'quiz_bank' || type === 'quiz') {
    return <Sheet className="w-4 h-4 text-stone-600" aria-hidden="true" />;
  }
  if (type === 'reference_material' || type === 'external_reference') {
    return <BookMarked className="w-4 h-4 text-stone-600" aria-hidden="true" />;
  }
  return <FileText className="w-4 h-4 text-stone-600" aria-hidden="true" />;
}

export function ResourceRow({
  resource,
  compact = false,
}: {
  resource: ResourceRegistryItem;
  compact?: boolean;
}) {
  const hasUrl = Boolean(resource.url);

  return (
    <div
      className={`rounded-lg border border-stone-200/90 bg-white flex flex-col sm:flex-row sm:items-start justify-between gap-4 ${
        compact ? 'p-3.5' : 'p-4 sm:p-5'
      }`}
    >
      <div className="flex items-start gap-3 min-w-0">
        <div className="p-2 rounded-md bg-stone-100 shrink-0 mt-0.5">
          <ResourceIcon type={resource.type} />
        </div>
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono text-stone-500">
            {resource.shortCode && <span className="font-semibold text-stone-800">{resource.shortCode}</span>}
            {resource.shortCode && <span aria-hidden="true">&middot;</span>}
            <span>{resource.formatLabel}</span>
            {resource.pagesOrSlides && (
              <>
                <span aria-hidden="true">&middot;</span>
                <span>{resource.pagesOrSlides}</span>
              </>
            )}
          </div>
          <h4 className={`font-medium text-stone-950 leading-snug ${compact ? 'text-sm' : 'text-[15px]'}`}>
            {resource.title}
          </h4>
          {resource.authorOrPublisher && (
            <p className="text-xs text-stone-600">{resource.authorOrPublisher}</p>
          )}
          {!compact && resource.keyTopics && (
            <p className="text-xs text-stone-600 leading-relaxed pt-0.5">{resource.keyTopics}</p>
          )}
          {resource.notes && (
            <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200/80 rounded px-2 py-1 mt-1.5 inline-block">
              Note: {resource.notes}
            </p>
          )}
        </div>
      </div>

      <div className="shrink-0 sm:self-center">
        {hasUrl && resource.url ? (
          <a
            href={resource.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-stone-300 bg-stone-50 text-xs font-medium text-stone-900 hover:bg-stone-900 hover:text-white hover:border-stone-900 transition-colors whitespace-nowrap"
          >
            <span>Open Resource</span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          </a>
        ) : (
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-stone-200 bg-stone-50 text-xs text-stone-500 whitespace-nowrap">
            <AlertCircle className="w-3.5 h-3.5 text-stone-400 shrink-0" aria-hidden="true" />
            <span>Resource link pending</span>
          </span>
        )}
      </div>
    </div>
  );
}
