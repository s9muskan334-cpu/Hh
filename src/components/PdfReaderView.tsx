import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Crosshair,
  Eye,
  Layers,
  Loader2,
  Minus,
  Plus,
  Scissors,
  X,
} from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  createId,
  getPdfBytes,
  getPdfMeta,
  listTopicsByPdf,
  saveTopic,
  updatePdfScrollState,
} from '../lib/db';
import { createInitialFsrsState, getDeckFullPath } from '../lib/fsrs';
import { loadPdfDocument, normalizeSliceRange, stitchPdfRegion } from '../lib/pdfEngine';
import type { Deck, PdfRecord, SliceMarker, TopicSlice } from '../types/models';
import { LazyPdfPage } from './LazyPdfPage';
import { XpCaptureToast, type CaptureToastPayload } from './XpCaptureToast';

interface PdfReaderViewProps {
  pdfId: string;
  defaultDeckId?: string | null;
  decks: Deck[];
  onCreateDeck: (name: string, parentId?: string | null) => Promise<Deck>;
  onDoneSlicing: (pdfId: string) => Promise<void>;
  onOpenTopic: (topicId: string, mode: 'edit' | 'preview') => void;
}

const PAGE_GAP = 20;
const BUFFER_PAGES = 2;
const NEW_DECK_SENTINEL = '__NEW_DECK__';

export const PdfReaderView: React.FC<PdfReaderViewProps> = ({
  pdfId,
  defaultDeckId = null,
  decks,
  onCreateDeck,
  onDoneSlicing,
  onOpenTopic,
}) => {
  const [meta, setMeta] = useState<PdfRecord | null>(null);
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Per-page base dimensions (at scale 1.0)
  const [pageDims, setPageDims] = useState<Array<{ width: number; height: number }>>([]);
  const [containerWidth, setContainerWidth] = useState(900);
  const [zoom, setZoom] = useState(1);

  // Virtual window & scroll tracking
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [visibleRange, setVisibleRange] = useState<{ start: number; end: number }>({
    start: 1,
    end: 3,
  });
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [resumeBanner, setResumeBanner] = useState<string | null>(null);

  // Latest scroll snapshot for instant unmount/blur flush
  const latestScrollRef = useRef({
    scrollTop: 0,
    page: 1,
    pageOffsetRatio: 0,
    zoom: 1,
  });
  const restoredScrollRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);

  // Topic Slicing Mode (Mark Quest / Topic)
  const [markMode, setMarkMode] = useState(false);
  const [startMarker, setStartMarker] = useState<SliceMarker | null>(null);
  const [endMarker, setEndMarker] = useState<SliceMarker | null>(null);
  const [showCaptureModal, setShowCaptureModal] = useState(false);
  const [topicTitle, setTopicTitle] = useState('');
  const [selectedDeckOption, setSelectedDeckOption] = useState<string>(defaultDeckId ?? '');
  const [newDeckName, setNewDeckName] = useState('');
  const [newDeckParentId, setNewDeckParentId] = useState<string>(defaultDeckId ?? '');
  const [stitching, setStitching] = useState(false);
  const [stitchError, setStitchError] = useState<string | null>(null);

  useEffect(() => {
    if (defaultDeckId && decks.some((d) => d.id === defaultDeckId)) {
      setSelectedDeckOption(defaultDeckId);
      setNewDeckParentId(defaultDeckId);
    }
  }, [defaultDeckId, decks]);

  // Sorted list of existing decks with nested paths for the slicer picker
  const deckOptions = useMemo(
    () =>
      decks
        .map((d) => ({ id: d.id, path: getDeckFullPath(d.id, decks) }))
        .sort((a, b) => a.path.localeCompare(b.path)),
    [decks]
  );

  // Topics captured from this PDF + Drawer + XP Toast
  const [pdfTopics, setPdfTopics] = useState<TopicSlice[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [xpToast, setXpToast] = useState<CaptureToastPayload | null>(null);

  // Load PDF metadata, binary bytes, and PDF.js document
  useEffect(() => {
    let active = true;
    let destroyPdf: (() => Promise<void>) | null = null;
    restoredScrollRef.current = false;

    const init = async () => {
      setLoading(true);
      setError(null);
      try {
        const [record, bytes, existingTopics] = await Promise.all([
          getPdfMeta(pdfId),
          getPdfBytes(pdfId),
          listTopicsByPdf(pdfId),
        ]);

        if (!active) return;
        if (!record || !bytes) {
          setError('Could not find this PDF in local IndexedDB storage.');
          setLoading(false);
          return;
        }

        setMeta(record);
        setPdfTopics(existingTopics);
        setZoom(record.lastZoom > 0 ? record.lastZoom : 1);

        const handle = await loadPdfDocument(bytes);
        if (!active) {
          handle.destroy().catch(() => {});
          return;
        }
        destroyPdf = handle.destroy;
        const doc = handle.doc;

        // Seed all page slots from Page 1's aspect ratio for instant 100+ page opening
        const firstPage = await doc.getPage(1);
        const vp1 = firstPage.getViewport({ scale: 1 });
        const initialDims = Array.from({ length: doc.numPages }, () => ({
          width: vp1.width,
          height: vp1.height,
        }));

        if (!active) {
          handle.destroy().catch(() => {});
          return;
        }

        setPageDims(initialDims);
        setPdfDoc(doc);
        setCurrentPage(record.lastPage || 1);
        setPageInput(String(record.lastPage || 1));
        setLoading(false);
      } catch (err) {
        console.error(err);
        if (active) {
          setError('Unable to parse this PDF file. Please try opening another PDF.');
          setLoading(false);
        }
      }
    };

    init();

    return () => {
      active = false;
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
      if (destroyPdf) {
        destroyPdf().catch(() => {});
      }
    };
  }, [pdfId]);

  // Measure scroll container width responsively
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    const updateWidth = () => {
      setContainerWidth(Math.max(320, el.clientWidth));
    };
    updateWidth();

    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, [loading]);

  // Compute exact display pixel dimensions and cumulative vertical offsets for every page
  const pageLayout = useMemo(() => {
    const baseFitWidth = Math.min(Math.max(280, containerWidth - 32), 860);
    const items: Array<{ width: number; height: number; top: number; bottom: number }> = [];
    let cursorY = 24; // top padding

    for (let i = 0; i < pageDims.length; i++) {
      const dim = pageDims[i];
      const w = Math.round(baseFitWidth * zoom);
      const h = Math.round((dim.height / dim.width) * w);
      items.push({
        width: w,
        height: h,
        top: cursorY,
        bottom: cursorY + h,
      });
      cursorY += h + PAGE_GAP;
    }

    return { items, totalHeight: cursorY + 48 };
  }, [pageDims, containerWidth, zoom]);

  const handleDimensionsResolved = useCallback(
    (pageNumber: number, baseWidth: number, baseHeight: number) => {
      setPageDims((prev) => {
        const idx = pageNumber - 1;
        const curr = prev[idx];
        if (
          !curr ||
          (Math.abs(curr.width - baseWidth) < 0.5 && Math.abs(curr.height - baseHeight) < 0.5)
        ) {
          return prev;
        }
        const next = prev.slice();
        next[idx] = { width: baseWidth, height: baseHeight };
        return next;
      });
    },
    []
  );

  // Recalculate visible page window + schedule exact scroll save
  const syncVisibleWindow = useCallback(
    (scrollTop: number, clientHeight: number, persist: boolean) => {
      const items = pageLayout.items;
      if (items.length === 0) return;

      const viewTop = scrollTop;
      const viewBottom = scrollTop + clientHeight;

      let firstVis = 1;
      let lastVis = items.length;

      // Binary search for first visible page
      let lo = 0;
      let hi = items.length - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (items[mid].bottom < viewTop) {
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }
      firstVis = Math.min(items.length, Math.max(1, lo + 1));

      // Scan forward for last visible page
      lastVis = firstVis;
      for (let i = firstVis - 1; i < items.length; i++) {
        if (items[i].top <= viewBottom) {
          lastVis = i + 1;
        } else {
          break;
        }
      }

      setVisibleRange((prev) =>
        prev.start === firstVis && prev.end === lastVis
          ? prev
          : { start: firstVis, end: lastVis }
      );

      // Anchor page near top quarter of viewport for natural page counter
      const anchorY = scrollTop + Math.min(120, clientHeight * 0.2);
      let activeIdx = firstVis - 1;
      for (let i = firstVis - 1; i < lastVis; i++) {
        if (items[i].bottom >= anchorY) {
          activeIdx = i;
          break;
        }
      }
      const activePage = activeIdx + 1;
      const activeItem = items[activeIdx];
      const offsetRatio = activeItem
        ? Math.max(0, Math.min(1, (scrollTop - activeItem.top) / Math.max(1, activeItem.height)))
        : 0;

      setCurrentPage(activePage);
      setPageInput(String(activePage));

      latestScrollRef.current = {
        scrollTop,
        page: activePage,
        pageOffsetRatio: offsetRatio,
        zoom,
      };

      if (persist && restoredScrollRef.current) {
        if (saveTimerRef.current) {
          window.clearTimeout(saveTimerRef.current);
        }
        saveTimerRef.current = window.setTimeout(() => {
          const snap = latestScrollRef.current;
          updatePdfScrollState(pdfId, {
            lastScrollTop: snap.scrollTop,
            lastPage: snap.page,
            lastPageOffsetRatio: snap.pageOffsetRatio,
            lastZoom: snap.zoom,
          }).catch(() => {});
        }, 260);
      }
    },
    [pageLayout.items, pdfId, zoom]
  );

  // Restore exact last-read scroll position once layout is ready
  useEffect(() => {
    if (loading || !meta || !scrollRef.current || pageLayout.items.length === 0) return;
    if (restoredScrollRef.current) return;

    const el = scrollRef.current;
    const savedPageIdx = Math.max(
      0,
      Math.min(pageLayout.items.length - 1, (meta.lastPage || 1) - 1)
    );
    const savedPageItem = pageLayout.items[savedPageIdx];

    let targetTop = 0;
    if (meta.lastPage > 1 || meta.lastPageOffsetRatio > 0.01) {
      targetTop = Math.max(
        0,
        savedPageItem.top + (meta.lastPageOffsetRatio || 0) * savedPageItem.height
      );
    } else if (meta.lastScrollTop > 0) {
      targetTop = meta.lastScrollTop;
    }

    requestAnimationFrame(() => {
      if (!scrollRef.current) return;
      scrollRef.current.scrollTop = targetTop;
      restoredScrollRef.current = true;
      syncVisibleWindow(targetTop, el.clientHeight, false);

      if (targetTop > 40) {
        setResumeBanner(`Resumed at Page ${meta.lastPage || 1}`);
        window.setTimeout(() => setResumeBanner(null), 2600);
      }
    });
  }, [loading, meta, pageLayout.items, syncVisibleWindow]);

  // Also persist scroll on page visibility change (tablet sleep / tab switch)
  useEffect(() => {
    const onVisChange = () => {
      if (document.visibilityState === 'hidden' && restoredScrollRef.current) {
        const snap = latestScrollRef.current;
        updatePdfScrollState(pdfId, {
          lastScrollTop: snap.scrollTop,
          lastPage: snap.page,
          lastPageOffsetRatio: snap.pageOffsetRatio,
          lastZoom: snap.zoom,
        }).catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', onVisChange);
    return () => document.removeEventListener('visibilitychange', onVisChange);
  }, [pdfId]);

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    syncVisibleWindow(el.scrollTop, el.clientHeight, true);
  };

  const jumpToPage = (targetPage: number) => {
    if (!scrollRef.current || pageLayout.items.length === 0) return;
    const clamped = Math.max(1, Math.min(pageLayout.items.length, targetPage));
    const item = pageLayout.items[clamped - 1];
    scrollRef.current.scrollTo({ top: Math.max(0, item.top - 12), behavior: 'smooth' });
    setCurrentPage(clamped);
    setPageInput(String(clamped));
  };

  const handlePageSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseInt(pageInput, 10);
    if (!Number.isNaN(parsed)) {
      jumpToPage(parsed);
    } else {
      setPageInput(String(currentPage));
    }
  };

  const adjustZoom = (delta: number) => {
    setZoom((prev) => {
      const next = Math.round(Math.max(0.65, Math.min(2.2, prev + delta)) * 100) / 100;
      return next;
    });
  };

  // Mark Quest / Topic tap handler
  const handlePageTap = useCallback(
    (pageNumber: number, yRatio: number) => {
      if (!markMode) return;

      if (!startMarker) {
        setStartMarker({ page: pageNumber, yRatio });
        setEndMarker(null);
        return;
      }

      const rawEnd: SliceMarker = { page: pageNumber, yRatio };
      const normalized = normalizeSliceRange(startMarker, rawEnd);
      setStartMarker(normalized.start);
      setEndMarker(normalized.end);

      // Leave empty so the user enters a custom Topic Name cleanly (falls back to page range only if left blank)
      setTopicTitle('');
      setNewDeckName('');
      // Pre-select target deck if launched from a deck/sub-deck; otherwise pick first existing or create new
      if (decks.length === 0) {
        setSelectedDeckOption(NEW_DECK_SENTINEL);
        setNewDeckParentId('');
      } else if (defaultDeckId && decks.some((d) => d.id === defaultDeckId) && !selectedDeckOption) {
        setSelectedDeckOption(defaultDeckId);
        setNewDeckParentId(defaultDeckId);
      } else if (
        selectedDeckOption !== NEW_DECK_SENTINEL &&
        selectedDeckOption !== '' &&
        !decks.some((d) => d.id === selectedDeckOption)
      ) {
        setSelectedDeckOption(decks[0].id);
      }
      setStitchError(null);
      setShowCaptureModal(true);
    },
    [markMode, startMarker, decks, defaultDeckId, selectedDeckOption]
  );

  const toggleMarkMode = () => {
    setMarkMode((prev) => {
      const next = !prev;
      if (!next) {
        setStartMarker(null);
        setEndMarker(null);
        setShowCaptureModal(false);
      }
      return next;
    });
  };

  const cancelSliceSelection = () => {
    setStartMarker(null);
    setEndMarker(null);
    setShowCaptureModal(false);
    setStitchError(null);
  };

  const handleCaptureTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pdfDoc || !meta || !startMarker || !endMarker || stitching) return;

    const fallbackTitle =
      startMarker.page === endMarker.page
        ? `Page ${startMarker.page}`
        : `Pages ${startMarker.page}–${endMarker.page}`;
    const cleanTitle = topicTitle.trim() || fallbackTitle;
    setStitching(true);
    setStitchError(null);

    try {
      // Resolve deck assignment (existing deck or create a brand-new deck on the spot)
      let resolvedDeckId: string | null = null;
      let resolvedDeckLabel = '';

      if (selectedDeckOption === NEW_DECK_SENTINEL) {
        const cleanDeckName = newDeckName.trim();
        if (cleanDeckName) {
          const parentId = newDeckParentId || null;
          const created = await onCreateDeck(cleanDeckName, parentId);
          resolvedDeckId = created.id;
          resolvedDeckLabel = parentId
            ? `${getDeckFullPath(parentId, decks)} › ${created.name}`
            : created.name;
          // Remember newly created deck/sub-deck for subsequent slices in this document
          setSelectedDeckOption(created.id);
        }
      } else if (selectedDeckOption) {
        resolvedDeckId = selectedDeckOption;
        resolvedDeckLabel = getDeckFullPath(selectedDeckOption, decks);
      }

      const stitched = await stitchPdfRegion(pdfDoc, startMarker, endMarker);
      const now = Date.now();
      const newTopic: TopicSlice = {
        id: createId(),
        pdfId: meta.id,
        pdfName: meta.name,
        deckId: resolvedDeckId,
        title: cleanTitle,
        startPage: stitched.start.page,
        startYRatio: stitched.start.yRatio,
        endPage: stitched.end.page,
        endYRatio: stitched.end.yRatio,
        imageBlob: stitched.blob,
        imageWidth: stitched.width,
        imageHeight: stitched.height,
        masks: [],
        fsrs: createInitialFsrsState(now),
        createdAt: now,
        updatedAt: now,
        deleteLocked: true, // Protected by Delete-Lock safety shield by default
      };

      await saveTopic(newTopic);
      setPdfTopics((prev) => [newTopic, ...prev]);

      const pageSpanBase =
        stitched.start.page === stitched.end.page
          ? `Page ${stitched.start.page}`
          : `Pages ${stitched.start.page}–${stitched.end.page} stitched`;
      const pageSpanLabel = resolvedDeckLabel
        ? `${pageSpanBase} · ${resolvedDeckLabel}`
        : pageSpanBase;

      setShowCaptureModal(false);
      setStartMarker(null);
      setEndMarker(null);
      setMarkMode(false);
      setXpToast({
        topicId: newTopic.id,
        title: newTopic.title,
        pageSpanLabel,
      });
    } catch (err) {
      console.error(err);
      setStitchError('Could not stitch this region. Try a slightly shorter span or reload.');
    } finally {
      setStitching(false);
    }
  };

  const renderMinPage = Math.max(1, visibleRange.start - BUFFER_PAGES);
  const renderMaxPage = Math.min(pageDims.length, visibleRange.end + BUFFER_PAGES);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#0f0a19] text-purple-50">
      {/* Compact Top Reader Toolbar (tablet-ergonomic >= 44px controls) */}
      <header className="z-30 flex flex-wrap items-center justify-between gap-2 border-b border-purple-300/12 bg-[#140d21]/95 px-3 py-2 backdrop-blur-md sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => onDoneSlicing(pdfId)}
            title="Finish slicing and discard temporary source PDF (all saved Topic Slices stay intact)"
            className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3.5 text-sm font-bold text-emerald-200 transition-colors hover:border-emerald-400/70 hover:bg-emerald-500/25 hover:text-white whitespace-nowrap shrink-0"
          >
            <Check className="h-4 w-4" />
            <span>Done Slicing</span>
          </button>

          <div className="min-w-0">
            <h1 className="truncate text-sm font-bold text-white sm:text-base max-w-[180px] md:max-w-[300px]">
              {meta?.name ?? 'Loading PDF...'}
            </h1>
            {pdfDoc && (
              <div className="flex items-center gap-1.5 text-xs text-purple-300/75">
                <span className="font-mono tabular-nums">
                  {pdfDoc.numPages} {pdfDoc.numPages === 1 ? 'page' : 'pages'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-pink-300 tabular-nums">
                  {pdfTopics.length} {pdfTopics.length === 1 ? 'topic' : 'topics'}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Center Page Jump & Zoom Controls */}
        {pdfDoc && (
          <div className="flex items-center gap-2">
            <form onSubmit={handlePageSubmit} className="flex items-center gap-1.5">
              <label htmlFor="page-jump-input" className="sr-only">
                Jump to page
              </label>
              <input
                id="page-jump-input"
                type="text"
                inputMode="numeric"
                value={pageInput}
                onChange={(e) => setPageInput(e.target.value)}
                onBlur={() => setPageInput(String(currentPage))}
                className="h-10 w-12 rounded-lg border border-purple-300/20 bg-[#0f0a19] text-center font-mono text-xs font-semibold text-white tabular-nums outline-none focus:border-pink-500"
              />
              <span className="font-mono text-xs text-purple-300/75 tabular-nums whitespace-nowrap">
                / {pdfDoc.numPages}
              </span>
            </form>

            <div className="hidden items-center rounded-xl border border-purple-300/15 bg-[#191128] p-0.5 md:flex">
              <button
                type="button"
                onClick={() => adjustZoom(-0.15)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-purple-200 transition-colors hover:bg-purple-400/15 hover:text-white"
                aria-label="Zoom out"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="w-12 text-center font-mono text-xs font-semibold text-purple-100 tabular-nums">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => adjustZoom(0.15)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-purple-200 transition-colors hover:bg-purple-400/15 hover:text-white"
                aria-label="Zoom in"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* Right Primary Actions: Mark Quest / Topic + Topics Drawer */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleMarkMode}
            disabled={!pdfDoc}
            className={`flex h-11 items-center gap-2 rounded-xl px-4 text-sm font-bold transition-all whitespace-nowrap shrink-0 ${
              markMode
                ? 'bg-purple-500 text-white shadow-[0_0_22px_rgba(168,85,247,0.55)] ring-1 ring-purple-300/60'
                : 'bg-gradient-to-r from-pink-600 to-rose-500 text-white shadow-[0_0_18px_rgba(236,72,153,0.3)] hover:from-pink-500 hover:to-rose-400'
            } disabled:opacity-40`}
          >
            <Scissors className="h-4 w-4" />
            <span>{markMode ? 'Slicing Active' : 'Mark Quest / Topic'}</span>
          </button>

          <button
            type="button"
            onClick={() => setDrawerOpen((v) => !v)}
            className="flex h-11 items-center gap-2 rounded-xl border border-purple-300/15 bg-[#1f1533] px-3.5 text-sm font-semibold text-purple-100 transition-colors hover:bg-[#2c1e47] whitespace-nowrap shrink-0"
          >
            <Layers className="h-4 w-4 text-pink-400" />
            <span className="hidden sm:inline">Topics</span>
            <span className="font-mono text-xs text-pink-300 tabular-nums">
              {pdfTopics.length}
            </span>
          </button>
        </div>
      </header>

      {/* Mark Quest / Topic Interactive Guidance Strip */}
      {markMode && (
        <div className="z-20 flex flex-wrap items-center justify-between gap-2 border-b border-purple-400/35 bg-[#1d1233] px-4 py-2.5 text-sm">
          <div className="flex items-center gap-2.5">
            <Crosshair
              className={`h-4 w-4 shrink-0 ${
                startMarker ? 'text-pink-400' : 'text-emerald-400'
              }`}
            />
            {!startMarker ? (
              <p className="text-purple-50">
                <span className="font-semibold text-emerald-300">Step 1:</span> Tap anywhere on a
                page to place the emerald <span className="font-semibold">Topic Start</span> line.
                Drag to scroll freely.
              </p>
            ) : (
              <p className="text-purple-50">
                <span className="font-semibold text-pink-400">Step 2:</span> Start placed on Page{' '}
                <span className="font-mono font-bold text-white">{startMarker.page}</span>. Scroll if needed,
                then tap where the topic ends to place the crimson{' '}
                <span className="font-semibold">Topic End</span> line.
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            {startMarker && (
              <button
                type="button"
                onClick={cancelSliceSelection}
                className="h-9 rounded-lg border border-purple-300/20 bg-purple-400/10 px-3 text-xs font-semibold text-purple-100 transition-colors hover:bg-purple-400/20 whitespace-nowrap shrink-0"
              >
                Reset Start Line
              </button>
            )}
            <button
              type="button"
              onClick={toggleMarkMode}
              className="h-9 rounded-lg border border-purple-300/20 px-3 text-xs font-semibold text-purple-200 transition-colors hover:bg-purple-400/10 whitespace-nowrap shrink-0"
            >
              Exit Slicer
            </button>
          </div>
        </div>
      )}

      {/* Main Continuous Vertical Scroll Viewport */}
      <div className="relative flex flex-1 overflow-hidden">
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className="relative flex-1 overflow-y-auto overflow-x-auto bg-[#0f0a19] px-3 sm:px-6"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {loading && (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-purple-200">
              <Loader2 className="h-8 w-8 animate-spin text-pink-500" />
              <p className="text-sm font-medium">Streaming PDF into lazy page canvas...</p>
            </div>
          )}

          {error && (
            <div className="mx-auto mt-16 max-w-md rounded-2xl border border-rose-500/35 bg-[#191128] p-6 text-center">
              <p className="text-sm font-medium text-rose-300">{error}</p>
              <button
                type="button"
                onClick={() => onDoneSlicing(pdfId)}
                className="mt-4 h-11 rounded-xl bg-gradient-to-r from-pink-600 to-rose-500 px-5 text-sm font-bold text-white"
              >
                Back to Decks
              </button>
            </div>
          )}

          {!loading && !error && pdfDoc && (
            <div
              className="relative mx-auto"
              style={{ height: `${pageLayout.totalHeight}px` }}
            >
              {pageLayout.items.map((item, idx) => {
                const pageNum = idx + 1;
                const isActive = pageNum >= renderMinPage && pageNum <= renderMaxPage;
                return (
                  <div
                    key={pageNum}
                    className="absolute left-0 right-0 flex justify-center"
                    style={{ top: `${item.top}px` }}
                  >
                    <LazyPdfPage
                      pdfDoc={pdfDoc}
                      pageNumber={pageNum}
                      width={item.width}
                      height={item.height}
                      isActive={isActive}
                      markMode={markMode}
                      startMarker={startMarker}
                      endMarker={endMarker}
                      onDimensionsResolved={handleDimensionsResolved}
                      onPageTap={handlePageTap}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Brief Resume Position Indicator */}
        {resumeBanner && (
          <div className="pointer-events-none fixed bottom-6 left-1/2 z-30 -translate-x-1/2 rounded-xl border border-purple-400/40 bg-[#191128]/95 px-4 py-2 text-xs font-semibold text-pink-200 shadow-xl backdrop-blur-md">
            {resumeBanner}
          </div>
        )}

        {/* Slide-over Captured Topics Drawer for this PDF */}
        {drawerOpen && (
          <aside className="z-30 flex w-full max-w-sm flex-col border-l border-purple-300/12 bg-[#140d21] shadow-2xl">
            <div className="flex items-center justify-between border-b border-purple-300/12 px-4 py-3.5">
              <div>
                <h2 className="text-sm font-bold text-white">Captured Topics</h2>
                <p className="text-xs text-purple-300/75">
                  Sliced from this PDF · {pdfTopics.length} total
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-purple-300/75 hover:bg-purple-400/15 hover:text-white"
                aria-label="Close topics drawer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {pdfTopics.length === 0 ? (
                <div className="rounded-2xl border border-purple-300/12 bg-[#191128] p-5 text-center">
                  <BookOpen className="mx-auto h-7 w-7 text-purple-400/60" />
                  <p className="mt-2.5 text-sm font-semibold text-purple-100">No topics sliced yet</p>
                  <p className="mt-1 text-xs text-purple-300/75">
                    Tap <span className="font-semibold text-pink-400">Mark Quest / Topic</span>{' '}
                    above, place a Start line and an End line across one or more pages to capture a
                    unified topic card.
                  </p>
                </div>
              ) : (
                pdfTopics.map((topic) => (
                  <div
                    key={topic.id}
                    className="rounded-xl border border-purple-300/12 bg-[#191128] p-3.5 transition-colors hover:border-pink-500/40"
                  >
                    <h3 className="text-sm font-bold text-white">{topic.title}</h3>
                    <div className="mt-1 flex items-center gap-2 text-xs text-purple-300/75 font-mono tabular-nums">
                      <span>
                        {topic.startPage === topic.endPage
                          ? `Page ${topic.startPage}`
                          : `Pages ${topic.startPage}–${topic.endPage}`}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-pink-300">
                        {topic.masks.length} {topic.masks.length === 1 ? 'mask' : 'masks'}
                      </span>
                    </div>
                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenTopic(topic.id, 'edit')}
                        className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg border border-purple-400/20 bg-[#25183d] px-3 text-xs font-semibold text-purple-50 transition-colors hover:bg-[#322152] whitespace-nowrap"
                      >
                        <Layers className="h-3.5 w-3.5 text-purple-300" />
                        Mask Studio
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenTopic(topic.id, 'preview')}
                        className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-pink-500/20 px-3 text-xs font-semibold text-pink-300 transition-colors hover:bg-pink-500/30 whitespace-nowrap"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Quest Preview
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Topic Title Prompt Modal after placing Start & End Laser Lines */}
      {showCaptureModal && startMarker && endMarker && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#07040d]/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="capture-topic-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-pink-500/40 bg-[#191128] p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="capture-topic-title" className="text-lg font-bold text-white">
                  Capture Topic Slice
                </h2>
                <p className="mt-0.5 font-mono text-xs text-pink-300 tabular-nums">
                  {startMarker.page === endMarker.page
                    ? `Page ${startMarker.page} (${Math.round(startMarker.yRatio * 100)}% → ${Math.round(
                        endMarker.yRatio * 100
                      )}%)`
                    : `Pages ${startMarker.page} → ${endMarker.page} (${
                        endMarker.page - startMarker.page + 1
                      } pages stitched)`}
                </p>
              </div>
              <button
                type="button"
                onClick={cancelSliceSelection}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-purple-300/75 hover:bg-purple-400/15 hover:text-white"
                aria-label="Cancel slice"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCaptureTopic} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="topic-title-input"
                  className="block text-sm font-medium text-purple-100"
                >
                  Custom Topic Name
                </label>
                <input
                  id="topic-title-input"
                  type="text"
                  autoFocus
                  value={topicTitle}
                  onChange={(e) => setTopicTitle(e.target.value)}
                  placeholder={
                    startMarker.page === endMarker.page
                      ? `e.g., Revolt of 1857 (optional — defaults to Page ${startMarker.page})`
                      : `e.g., Revolt of 1857 (optional — defaults to Pages ${startMarker.page}–${endMarker.page})`
                  }
                  className="mt-2 h-12 w-full rounded-xl border border-purple-400/25 bg-[#0f0a19] px-4 text-sm text-white placeholder-purple-300/40 outline-none focus:border-pink-500 focus:ring-2 focus:ring-pink-500/30"
                />
              </div>

              {/* Deck Assignment Picker (Existing Deck or Type New Deck on the Spot) */}
              <div className="space-y-2.5">
                <label
                  htmlFor="topic-deck-select"
                  className="block text-sm font-medium text-purple-100"
                >
                  Save to Deck
                </label>
                <select
                  id="topic-deck-select"
                  value={selectedDeckOption}
                  onChange={(e) => setSelectedDeckOption(e.target.value)}
                  className="h-12 w-full rounded-xl border border-purple-400/25 bg-[#0f0a19] px-4 text-sm text-white outline-none focus:border-pink-500 focus:ring-2 focus:ring-pink-500/30"
                >
                  <option value={NEW_DECK_SENTINEL}>+ Create New Deck on the Spot...</option>
                  {deckOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.path}
                    </option>
                  ))}
                  <option value="">Leave Unassigned</option>
                </select>

                {selectedDeckOption === NEW_DECK_SENTINEL && (
                  <div className="space-y-2.5 rounded-xl border border-pink-500/30 bg-[#130c22] p-3">
                    <input
                      type="text"
                      value={newDeckName}
                      onChange={(e) => setNewDeckName(e.target.value)}
                      placeholder="New deck or sub-deck name (e.g., Unit 2 — Cell Division)"
                      aria-label="New deck or sub-deck name"
                      className="h-11 w-full rounded-xl border border-pink-500/40 bg-[#0f0a19] px-3.5 text-sm text-white placeholder-purple-300/45 outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-500/30"
                    />
                    {deckOptions.length > 0 && (
                      <div>
                        <label
                          htmlFor="new-deck-parent-select"
                          className="mb-1 block text-xs font-medium text-purple-300/80"
                        >
                          Nest inside Parent Deck (optional)
                        </label>
                        <select
                          id="new-deck-parent-select"
                          value={newDeckParentId}
                          onChange={(e) => setNewDeckParentId(e.target.value)}
                          className="h-10 w-full rounded-xl border border-purple-400/25 bg-[#0f0a19] px-3 text-xs text-purple-100 outline-none focus:border-pink-500"
                        >
                          <option value="">None (Top-Level Book Deck)</option>
                          {deckOptions.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.path}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {stitchError && (
                <p className="text-xs font-medium text-rose-400">{stitchError}</p>
              )}

              <div className="flex items-center justify-end gap-3 pt-1">
                <button
                  type="button"
                  onClick={cancelSliceSelection}
                  disabled={stitching}
                  className="h-11 rounded-xl border border-purple-300/15 px-4 text-sm font-medium text-purple-100 hover:bg-purple-400/10 whitespace-nowrap shrink-0"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={stitching}
                  className="flex h-11 items-center gap-2 rounded-xl bg-gradient-to-r from-pink-600 to-rose-500 px-5 text-sm font-bold text-white shadow-[0_0_18px_rgba(236,72,153,0.3)] transition-all hover:from-pink-500 hover:to-rose-400 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {stitching ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Stitching Pages...
                    </>
                  ) : (
                    <>
                      <Scissors className="h-4 w-4" />
                      Capture & Save Topic
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Celebratory +1 Topic Captured XP Toast */}
      <XpCaptureToast
        toast={xpToast}
        onDismiss={() => setXpToast(null)}
        onOpenMaskStudio={(topicId) => {
          setXpToast(null);
          onOpenTopic(topicId, 'edit');
        }}
      />
    </div>
  );
};
