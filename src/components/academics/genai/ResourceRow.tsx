/**
 * Protected View-Only Resource Row Component
 *
 * SECURITY RULE:
 * NEVER renders raw Google Docs / Slides / Drive `/edit` anchor URLs.
 * Every course resource opens exclusively via the in-app ProtectedDocumentViewer
 * backed by `/api/lms/resources/:resourceId/access`.
 */

import { useState } from 'react';
import {
  AlertCircle,
  BookMarked,
  Eye,
  FileText,
  Lock,
  Presentation,
  Sheet,
} from 'lucide-react';
import type { ResourceRegistryItem } from '../../../types/generativeAiCourse';
import { ProtectedDocumentViewer } from './ProtectedDocumentViewer';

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
  lectureNumber,
  scopeBadge,
  locked = false,
}: {
  resource: ResourceRegistryItem;
  compact?: boolean;
  lectureNumber?: number;
  scopeBadge?: 'Lecture Resource' | 'Unit Resource' | 'Course Resource';
  locked?: boolean;
}) {
  const [viewerOpen, setViewerOpen] = useState(false);
  const hasUrl = Boolean(resource.url);
  const inferredScope =
    scopeBadge ??
    (resource.lectureNumbers.length > 1
      ? 'Unit Resource'
      : resource.lectureNumbers.length === 1
        ? 'Lecture Resource'
        : 'Course Resource');

  return (
    <>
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
              {resource.shortCode && (
                <span className="font-semibold text-stone-800">{resource.shortCode}</span>
              )}
              {resource.shortCode && <span aria-hidden="true">&middot;</span>}
              <span className="px-1.5 py-0.5 rounded bg-stone-100 border border-stone-200 text-stone-700">
                {inferredScope}
              </span>
              <span aria-hidden="true">&middot;</span>
              <span>{resource.formatLabel}</span>
              {resource.pagesOrSlides && (
                <>
                  <span aria-hidden="true">&middot;</span>
                  <span>{resource.pagesOrSlides}</span>
                </>
              )}
            </div>
            <h4
              className={`font-medium text-stone-950 leading-snug ${
                compact ? 'text-sm' : 'text-[15px]'
              }`}
            >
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
          {locked ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-stone-200 bg-stone-50 text-xs text-stone-500 whitespace-nowrap">
              <Lock className="w-3.5 h-3.5 text-stone-400 shrink-0" aria-hidden="true" />
              <span>Locked (Upcoming)</span>
            </span>
          ) : hasUrl ? (
            <button
              type="button"
              onClick={() => setViewerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-stone-300 bg-stone-50 text-xs font-medium text-stone-900 hover:bg-stone-900 hover:text-white hover:border-stone-900 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Open View-Only</span>
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-stone-200 bg-stone-50 text-xs text-stone-500 whitespace-nowrap">
              <AlertCircle className="w-3.5 h-3.5 text-stone-400 shrink-0" aria-hidden="true" />
              <span>Resource link pending</span>
            </span>
          )}
        </div>
      </div>

      {viewerOpen && (
        <ProtectedDocumentViewer
          resourceId={resource.id}
          lectureNumber={lectureNumber}
          fallbackTitle={resource.title}
          onClose={() => setViewerOpen(false)}
        />
      )}
    </>
  );
}
