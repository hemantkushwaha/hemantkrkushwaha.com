/**
 * In-App Protected View-Only Document & Presentation Viewer
 *
 * Security & Academic Governance:
 * - Fetches sanitized view-only embed/preview URL (or short-lived Supabase Storage signed URL)
 *   strictly from `/api/lms/resources/:resourceId/access`.
 * - NEVER exposes raw Google Docs/Slides `/edit` URLs, share dialogs, or owner controls.
 * - Renders a student-specific translucent watermark (`Name · Roll Number · View Only`).
 * - Provides Zoom controls, Fullscreen mode, and best-effort right-click deterrence.
 * - Communicates browser view-only limitations transparently.
 */

import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ExternalLink,
  Eye,
  Lock,
  Maximize2,
  Minimize2,
  ShieldCheck,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useLmsAuth } from '../../../context/LmsAuthContext';
import { lmsApi, LmsApiError } from '../../../lib/lmsApi';
import type { ProtectedResourceAccessPayload } from '../../../types/lms';

interface ProtectedDocumentViewerProps {
  resourceId: string;
  lectureNumber?: number;
  fallbackTitle?: string;
  onClose: () => void;
}

export function ProtectedDocumentViewer({
  resourceId,
  lectureNumber,
  fallbackTitle,
  onClose,
}: ProtectedDocumentViewerProps) {
  const { token } = useLmsAuth();
  const [payload, setPayload] = useState<ProtectedResourceAccessPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(100);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    const loadAccess = async () => {
      if (!token) {
        setError('Authentication required to view course material.');
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const res = await lmsApi.getProtectedResourceAccess(token, resourceId, lectureNumber);
        if (active) {
          setPayload(res.access);
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof LmsApiError
              ? err.message
              : 'Unable to load view-only material. Please confirm the lecture is unlocked.'
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    loadAccess();
    return () => {
      active = false;
    };
  }, [token, resourceId, lectureNumber]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  }, [onClose]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && containerRef.current) {
        await containerRef.current.requestFullscreen();
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be restricted in nested iframes
    }
  };

  const canEmbedInIframe =
    payload &&
    (payload.viewerKind === 'google_slides_embed' ||
      payload.viewerKind === 'google_docs_preview' ||
      payload.viewerKind === 'google_drive_pdf_preview' ||
      payload.viewerKind === 'google_sheets_preview' ||
      payload.viewerKind === 'supabase_signed_pdf');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={payload?.resourceTitle || fallbackTitle || 'Protected Course Material Viewer'}
      className="fixed inset-0 z-50 bg-stone-950/80 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
    >
      <div
        ref={containerRef}
        onContextMenu={(e) => e.preventDefault()}
        className="w-full max-w-6xl h-[92vh] rounded-xl bg-white border border-stone-300 shadow-2xl flex flex-col overflow-hidden select-none"
      >
        {/* Viewer Top Control Bar */}
        <div className="bg-stone-950 text-stone-100 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-emerald-900/70 border border-emerald-700/80 text-emerald-200 text-[11px] font-mono shrink-0">
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
              <span>VIEW ONLY</span>
            </span>
            <h2 className="font-serif text-sm sm:text-base font-medium text-white truncate">
              {payload?.resourceTitle || fallbackTitle || 'Protected Study Material'}
            </h2>
          </div>

          <div className="flex items-center gap-1.5">
            {canEmbedInIframe && (
              <>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(75, z - 25))}
                  disabled={zoom <= 75}
                  aria-label="Zoom out"
                  className="p-1.5 rounded bg-stone-800 hover:bg-stone-700 disabled:opacity-40 text-stone-200 cursor-pointer"
                >
                  <ZoomOut className="w-4 h-4" aria-hidden="true" />
                </button>
                <span className="font-mono text-xs text-stone-300 w-12 text-center tabular-nums">
                  {zoom}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(175, z + 25))}
                  disabled={zoom >= 175}
                  aria-label="Zoom in"
                  className="p-1.5 rounded bg-stone-800 hover:bg-stone-700 disabled:opacity-40 text-stone-200 cursor-pointer"
                >
                  <ZoomIn className="w-4 h-4" aria-hidden="true" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              className="p-1.5 rounded bg-stone-800 hover:bg-stone-700 text-stone-200 cursor-pointer ml-1"
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Maximize2 className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close viewer"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-stone-800 hover:bg-rose-900 text-stone-100 text-xs font-medium cursor-pointer ml-1"
            >
              <X className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Close</span>
            </button>
          </div>
        </div>

        {/* Security & Watermark Banner */}
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-[11px] sm:text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
            <span>
              <strong>View-Only Protected Mode:</strong>{' '}
              {payload?.securityNotice ||
                'Editing, downloading, and raw owner controls are disabled in this viewer. Browser viewing is best-effort protected and cannot physically block screenshots or external photography.'}
            </span>
          </div>
          {payload?.watermarkText && (
            <span className="font-mono text-[11px] text-amber-900 bg-white border border-amber-200 rounded px-2 py-0.5">
              {payload.watermarkText}
            </span>
          )}
        </div>

        {/* Main Viewer Viewport */}
        <div className="relative flex-1 bg-stone-100 overflow-auto">
          {loading && (
            <div className="h-full flex flex-col items-center justify-center gap-3 p-8 text-stone-600">
              <Lock className="w-6 h-6 animate-pulse text-stone-500" aria-hidden="true" />
              <p className="text-sm">Verifying enrollment, IST lecture unlock, and view-only access...</p>
            </div>
          )}

          {!loading && error && (
            <div className="h-full flex flex-col items-center justify-center gap-4 p-8 text-center max-w-lg mx-auto">
              <div className="w-12 h-12 rounded-full bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-700">
                <AlertCircle className="w-6 h-6" aria-hidden="true" />
              </div>
              <h3 className="font-serif text-xl font-medium text-stone-950">Access Restricted</h3>
              <p className="text-sm text-stone-600 leading-relaxed">{error}</p>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-md bg-stone-900 text-white text-xs font-medium hover:bg-stone-800 cursor-pointer"
              >
                Return to Course
              </button>
            </div>
          )}

          {!loading && !error && payload && canEmbedInIframe && (
            <div className="relative w-full h-full min-h-[480px] overflow-auto">
              <div
                style={{
                  width: `${zoom}%`,
                  height: `${Math.max(100, zoom)}%`,
                  minWidth: '100%',
                  minHeight: '100%',
                }}
                className="relative"
              >
                <iframe
                  title={payload.resourceTitle}
                  src={payload.protectedViewUrl}
                  className="w-full h-full border-0 bg-white"
                  allow="fullscreen"
                  referrerPolicy="no-referrer"
                />
              </div>

              {/* Non-intrusive diagonal student-specific watermark overlay */}
              <div
                aria-hidden="true"
                className="pointer-events-none select-none fixed sm:absolute inset-0 overflow-hidden z-10 grid grid-cols-2 sm:grid-cols-3 gap-12 p-8 opacity-[0.14]"
              >
                {Array.from({ length: 9 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-center -rotate-24 text-center font-mono text-xs sm:text-sm font-semibold text-stone-900 tracking-wide"
                  >
                    {payload.watermarkText}
                  </div>
                ))}
              </div>
            </div>
          )}

          {!loading && !error && payload && !canEmbedInIframe && (
            <div className="h-full flex flex-col items-center justify-center gap-4 p-8 text-center max-w-xl mx-auto">
              <div className="w-12 h-12 rounded-full bg-stone-200 flex items-center justify-center text-stone-800">
                <ExternalLink className="w-6 h-6" aria-hidden="true" />
              </div>
              <h3 className="font-serif text-xl font-medium text-stone-950">
                Public Academic Reference
              </h3>
              <p className="text-sm text-stone-600 leading-relaxed">
                <strong>{payload.resourceTitle}</strong> is an external public textbook/course reference (MIT Press, Stanford, NPTEL, or similar) that restricts third-party embedding. It contains no editable faculty controls.
              </p>
              <a
                href={payload.protectedViewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-stone-900 text-white text-sm font-medium hover:bg-stone-800 transition-colors"
              >
                <span>Open Public Academic Reference</span>
                <ExternalLink className="w-4 h-4" aria-hidden="true" />
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
