import React, { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import type { SliceMarker } from '../types/models';

interface LazyPdfPageProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  width: number;
  height: number;
  isActive: boolean;
  markMode: boolean;
  startMarker: SliceMarker | null;
  endMarker: SliceMarker | null;
  onDimensionsResolved: (pageNumber: number, baseWidth: number, baseHeight: number) => void;
  onPageTap: (pageNumber: number, yRatio: number) => void;
}

export const LazyPdfPage: React.FC<LazyPdfPageProps> = React.memo(
  ({
    pdfDoc,
    pageNumber,
    width,
    height,
    isActive,
    markMode,
    startMarker,
    endMarker,
    onDimensionsResolved,
    onPageTap,
  }) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const containerRef = useRef<HTMLDivElement | null>(null);
    const renderTaskRef = useRef<RenderTask | null>(null);
    const pointerDownRef = useRef<{ x: number; y: number; time: number } | null>(null);
    const [rendered, setRendered] = useState(false);

    useEffect(() => {
      let cancelled = false;
      const canvas = canvasRef.current;

      // Release GPU memory immediately when page scrolls out of the active buffer window
      if (!isActive) {
        if (renderTaskRef.current) {
          try {
            renderTaskRef.current.cancel();
          } catch {
            // ignore cancel error
          }
          renderTaskRef.current = null;
        }
        if (canvas) {
          canvas.width = 0;
          canvas.height = 0;
        }
        setRendered(false);
        return;
      }

      if (!canvas || width <= 0) return;

      const renderPage = async () => {
        try {
          const page = await pdfDoc.getPage(pageNumber);
          if (cancelled) return;

          const baseViewport = page.getViewport({ scale: 1 });
          onDimensionsResolved(pageNumber, baseViewport.width, baseViewport.height);

          const cssScale = width / baseViewport.width;
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const renderViewport = page.getViewport({ scale: cssScale * dpr });

          // Cancel any previous in-flight render task on this canvas
          if (renderTaskRef.current) {
            try {
              renderTaskRef.current.cancel();
            } catch {
              // ignore
            }
            renderTaskRef.current = null;
          }

          canvas.width = Math.max(1, Math.floor(renderViewport.width));
          canvas.height = Math.max(1, Math.floor(renderViewport.height));

          const ctx = canvas.getContext('2d', { alpha: false });
          if (!ctx || cancelled) return;

          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          const task = page.render({
            canvasContext: ctx,
            canvas,
            viewport: renderViewport,
          });
          renderTaskRef.current = task;

          await task.promise;
          if (!cancelled) {
            renderTaskRef.current = null;
            setRendered(true);
          }
        } catch (err: unknown) {
          const name = err instanceof Error ? err.name : '';
          if (name !== 'RenderingCancelledException') {
            console.error(`Failed rendering PDF page ${pageNumber}:`, err);
          }
        }
      };

      renderPage();

      return () => {
        cancelled = true;
        if (renderTaskRef.current) {
          try {
            renderTaskRef.current.cancel();
          } catch {
            // ignore
          }
          renderTaskRef.current = null;
        }
      };
    }, [pdfDoc, pageNumber, width, isActive, onDimensionsResolved]);

    // Unified touch, stylus, and mouse tap detection (still allows dragging to scroll across pages!)
    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      if (!markMode) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      pointerDownRef.current = {
        x: e.clientX,
        y: e.clientY,
        time: Date.now(),
      };
    };

    const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
      if (!markMode || !pointerDownRef.current || !containerRef.current) return;
      const start = pointerDownRef.current;
      pointerDownRef.current = null;

      const dist = Math.hypot(e.clientX - start.x, e.clientY - start.y);
      const elapsed = Date.now() - start.time;

      // Only place marker on deliberate tap/click (movement < 12px), allowing scroll drags freely
      if (dist <= 12 && elapsed <= 500) {
        const rect = containerRef.current.getBoundingClientRect();
        const yRatio = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
        onPageTap(pageNumber, yRatio);
      }
    };

    // Determine whether this page falls within an active Start -> End selection band
    let highlightTopPct: number | null = null;
    let highlightBottomPct: number | null = null;

    if (startMarker && endMarker) {
      const aPos = startMarker.page + startMarker.yRatio;
      const bPos = endMarker.page + endMarker.yRatio;
      const s = aPos <= bPos ? startMarker : endMarker;
      const e = aPos <= bPos ? endMarker : startMarker;

      if (pageNumber >= s.page && pageNumber <= e.page) {
        highlightTopPct = pageNumber === s.page ? s.yRatio * 100 : 0;
        highlightBottomPct = pageNumber === e.page ? e.yRatio * 100 : 100;
      }
    }

    const hasStartLine = startMarker?.page === pageNumber;
    const hasEndLine = endMarker?.page === pageNumber;

    return (
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        style={{ width: `${width}px`, height: `${height}px` }}
        className={`relative mx-auto shrink-0 select-none overflow-hidden rounded-lg bg-white shadow-[0_12px_36px_rgba(0,0,0,0.48)] ring-1 ring-white/10 ${
          markMode ? 'cursor-crosshair' : 'cursor-default'
        }`}
        data-page-number={pageNumber}
      >
        {/* High-contrast PDF paper canvas */}
        <canvas
          ref={canvasRef}
          className={`block h-full w-full transition-opacity duration-150 ${
            rendered ? 'opacity-100' : 'opacity-0'
          }`}
        />

        {/* Lightweight placeholder while page is outside buffer or painting */}
        {!rendered && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#f4f6fb] text-slate-400">
            <span className="font-mono text-sm font-semibold text-slate-500 tabular-nums">
              Page {pageNumber}
            </span>
            <span className="mt-1 text-xs text-slate-400">
              {isActive ? 'Rendering crisp page...' : 'Queued in memory buffer'}
            </span>
          </div>
        )}

        {/* Subtle page number badge on bottom-right corner */}
        <div className="pointer-events-none absolute bottom-2 right-2.5 rounded-md bg-[#191128]/85 px-2 py-0.5 font-mono text-[11px] font-medium text-purple-100 tabular-nums">
          p.{pageNumber}
        </div>

        {/* Highlight band spanning from Topic Start to Topic End */}
        {highlightTopPct !== null && highlightBottomPct !== null && (
          <div
            className="pointer-events-none absolute left-0 right-0 bg-gradient-to-b from-emerald-400/18 via-purple-500/15 to-pink-500/20"
            style={{
              top: `${highlightTopPct}%`,
              height: `${Math.max(0.5, highlightBottomPct - highlightTopPct)}%`,
            }}
          />
        )}

        {/* Glowing Emerald Horizontal Topic Start Laser Line */}
        {hasStartLine && startMarker && (
          <div
            className="pointer-events-none absolute left-0 right-0 z-20"
            style={{ top: `${startMarker.yRatio * 100}%` }}
          >
            <div className="laser-start h-[3px] w-full bg-emerald-400" />
            <div className="absolute -top-6 left-2 flex items-center gap-1.5 rounded-md bg-emerald-500 px-2.5 py-0.5 text-[11px] font-bold text-[#071510] shadow-lg whitespace-nowrap">
              Topic Start · p.{pageNumber}
            </div>
          </div>
        )}

        {/* Glowing Crimson Horizontal Topic End Laser Line */}
        {hasEndLine && endMarker && (
          <div
            className="pointer-events-none absolute left-0 right-0 z-20"
            style={{ top: `${endMarker.yRatio * 100}%` }}
          >
            <div className="laser-end h-[3px] w-full bg-rose-500" />
            <div className="absolute top-1.5 right-2 flex items-center gap-1.5 rounded-md bg-rose-500 px-2.5 py-0.5 text-[11px] font-bold text-white shadow-lg whitespace-nowrap">
              Topic End · p.{pageNumber}
            </div>
          </div>
        )}
      </div>
    );
  }
);

LazyPdfPage.displayName = 'LazyPdfPage';
