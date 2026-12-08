import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Eye,
  EyeOff,
  Hand,
  Layers,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Square,
  Trash2,
  Triangle,
  Undo2,
} from 'lucide-react';
import { createId, getTopic, updateTopicData } from '../lib/db';
import { normalizeTopicMasks } from '../lib/fsrs';
import type { OcclusionMask, Point2D, RectMask, TopicSlice, TriangleMask } from '../types/models';

type WorkspaceTab = 'edit' | 'preview';
type ToolMode = 'navigate' | 'rect' | 'triangle' | 'delete';

interface TopicWorkspaceViewProps {
  topicId: string;
  initialMode: WorkspaceTab;
  onBack: () => void;
  onTopicUpdated?: (topic: TopicSlice) => void;
}

const SVG_BASE_WIDTH = 1000;

function getTriangleCentroid(pts: [Point2D, Point2D, Point2D]): Point2D {
  return {
    x: (pts[0].x + pts[1].x + pts[2].x) / 3,
    y: (pts[0].y + pts[1].y + pts[2].y) / 3,
  };
}

export const TopicWorkspaceView: React.FC<TopicWorkspaceViewProps> = ({
  topicId,
  initialMode,
  onBack,
  onTopicUpdated,
}) => {
  const [topic, setTopic] = useState<TopicSlice | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Studio & Preview state
  const [tab, setTab] = useState<WorkspaceTab>(initialMode);
  const [toolMode, setToolMode] = useState<ToolMode>('navigate');
  const [title, setTitle] = useState('');
  const [masks, setMasks] = useState<OcclusionMask[]>([]);
  const [history, setHistory] = useState<OcclusionMask[][]>([]);
  const [selectedMaskId, setSelectedMaskId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [zoom, setZoom] = useState(1);

  // Active drawing state (Rectangle rubber-band & Triangle 3-point placement)
  const [draftRect, setDraftRect] = useState<{
    start: Point2D;
    current: Point2D;
    pointerId: number;
  } | null>(null);
  const [trianglePoints, setTrianglePoints] = useState<Point2D[]>([]);

  // Quest Preview reveal state
  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set());
  const [dissolvingIds, setDissolvingIds] = useState<Set<string>>(new Set());
  const tilePointerDownRef = useRef<{ x: number; y: number; maskId: string } | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [naturalDims, setNaturalDims] = useState<{ width: number; height: number } | null>(null);

  // Load topic from IndexedDB
  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;

    const load = async () => {
      setLoading(true);
      const record = await getTopic(topicId);
      if (!active) return;

      if (record) {
        setTopic(record);
        setTitle(record.title);
        setMasks(record.masks || []);
        setNaturalDims(
          record.imageWidth > 0 && record.imageHeight > 0
            ? { width: record.imageWidth, height: record.imageHeight }
            : null
        );
        setHistory([]);
        setDirty(false);
        setSelectedMaskId(null);
        setRevealedIds(new Set());
        setDissolvingIds(new Set());
        objectUrl = URL.createObjectURL(record.imageBlob);
        setImageUrl(objectUrl);
      }
      setLoading(false);
    };

    load();

    return () => {
      active = false;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [topicId]);

  const effectiveWidth = naturalDims?.width ?? topic?.imageWidth ?? 1000;
  const effectiveHeight = naturalDims?.height ?? topic?.imageHeight ?? 1000;

  const svgHeight = useMemo(() => {
    if (effectiveWidth <= 0) return 1000;
    return Math.max(100, Math.round((effectiveHeight / effectiveWidth) * SVG_BASE_WIDTH));
  }, [effectiveWidth, effectiveHeight]);

  // Helper to push current masks to undo stack before mutation
  const commitMasks = useCallback((updater: (prev: OcclusionMask[]) => OcclusionMask[]) => {
    setMasks((prev) => {
      const next = updater(prev);
      if (next !== prev) {
        setHistory((h) => [...h.slice(-39), prev]);
        setDirty(true);
      }
      return next;
    });
  }, []);

  const handleSave = useCallback(async () => {
    if (!topic || saving) return;
    setSaving(true);
    try {
      const cleanTitle = title.trim() || topic.title;
      const sanitizedMasks = normalizeTopicMasks(masks, effectiveWidth, effectiveHeight);
      const updated = await updateTopicData(topic.id, {
        masks: sanitizedMasks,
        title: cleanTitle,
      });
      if (updated) {
        setTopic(updated);
        setMasks(updated.masks);
        setTitle(updated.title);
        setDirty(false);
        setSavedNotice(true);
        onTopicUpdated?.(updated);
        window.setTimeout(() => setSavedNotice(false), 1800);
      }
    } finally {
      setSaving(false);
    }
  }, [topic, saving, title, masks, effectiveWidth, effectiveHeight, onTopicUpdated]);

  const handleUndo = useCallback(() => {
    // If mid-way through placing triangle vertices, undo last vertex first
    if (trianglePoints.length > 0) {
      setTrianglePoints((pts) => pts.slice(0, -1));
      return;
    }
    setHistory((h) => {
      if (h.length === 0) return h;
      const previous = h[h.length - 1];
      setMasks(previous);
      setDirty(true);
      setSelectedMaskId(null);
      return h.slice(0, -1);
    });
  }, [trianglePoints.length]);

  const handleDeleteMaskButton = useCallback(() => {
    if (selectedMaskId) {
      commitMasks((prev) => prev.filter((m) => m.id !== selectedMaskId));
      setSelectedMaskId(null);
      return;
    }
    // Toggle tap-to-delete mode when nothing is selected
    setTrianglePoints([]);
    setDraftRect(null);
    setToolMode((m) => (m === 'delete' ? 'navigate' : 'delete'));
  }, [selectedMaskId, commitMasks]);

  // Keyboard shortcuts (Ctrl/Cmd+Z for Undo, Delete/Backspace for selected mask, Ctrl/Cmd+S to save)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSave();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedMaskId && tab === 'edit') {
        e.preventDefault();
        commitMasks((prev) => prev.filter((m) => m.id !== selectedMaskId));
        setSelectedMaskId(null);
      } else if (e.key === 'Escape') {
        setTrianglePoints([]);
        setDraftRect(null);
        setSelectedMaskId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleSave, selectedMaskId, tab, commitMasks]);

  const switchTab = async (nextTab: WorkspaceTab) => {
    if (nextTab === tab) return;
    if (dirty && topic) {
      await handleSave();
    }
    setTrianglePoints([]);
    setDraftRect(null);
    setSelectedMaskId(null);
    if (nextTab === 'preview') {
      // Every mask starts completely opaque when entering Quest Preview
      setRevealedIds(new Set());
      setDissolvingIds(new Set());
    }
    setTab(nextTab);
  };

  const selectTool = (mode: ToolMode) => {
    setToolMode(mode);
    setDraftRect(null);
    if (mode !== 'triangle') {
      setTrianglePoints([]);
    }
    if (mode !== 'navigate') {
      setSelectedMaskId(null);
    }
  };

  // Convert client pointer position to normalized [0..1] coordinates relative to the exact <img> bounds
  const getNormalizedPoint = (clientX: number, clientY: number): Point2D | null => {
    const el = imgRef.current ?? stageRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: Number(Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)).toFixed(6)),
      y: Number(Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)).toFixed(6)),
    };
  };

  // Unified Touch, Stylus & Mouse pointer handlers for Drawing Overlay (Edit mode only)
  const handleDrawPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (tab !== 'edit') return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    if (toolMode === 'rect') {
      e.preventDefault();
      const pt = getNormalizedPoint(e.clientX, e.clientY);
      if (!pt) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      setDraftRect({ start: pt, current: pt, pointerId: e.pointerId });
      return;
    }

    if (toolMode === 'triangle') {
      e.preventDefault();
      const pt = getNormalizedPoint(e.clientX, e.clientY);
      if (!pt) return;

      setTrianglePoints((prev) => {
        const next = [...prev, pt];
        if (next.length === 3) {
          const newTri: TriangleMask = {
            id: createId(),
            type: 'triangle',
            points: [next[0], next[1], next[2]],
          };
          commitMasks((curr) => [...curr, newTri]);
          return [];
        }
        return next;
      });
    }
  };

  const handleDrawPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (tab !== 'edit' || toolMode !== 'rect' || !draftRect) return;
    if (e.pointerId !== draftRect.pointerId) return;
    e.preventDefault();
    const pt = getNormalizedPoint(e.clientX, e.clientY);
    if (!pt) return;
    setDraftRect((prev) => (prev ? { ...prev, current: pt } : null));
  };

  const finalizeDraftRect = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draftRect || e.pointerId !== draftRect.pointerId) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }

    const x = Math.min(draftRect.start.x, draftRect.current.x);
    const y = Math.min(draftRect.start.y, draftRect.current.y);
    const width = Math.abs(draftRect.current.x - draftRect.start.x);
    const height = Math.abs(draftRect.current.y - draftRect.start.y);

    setDraftRect(null);

    // Ignore accidental tiny taps
    if (width >= 0.012 && height >= 0.01) {
      const newRect: RectMask = {
        id: createId(),
        type: 'rect',
        x,
        y,
        width,
        height,
      };
      commitMasks((prev) => [...prev, newRect]);
    }
  };

  // Mask tap handlers in Edit (select / delete) and Preview (dissolve reveal / re-seal)
  const handleMaskPointerDown = (e: React.PointerEvent, maskId: string) => {
    if (tab === 'preview') {
      tilePointerDownRef.current = { x: e.clientX, y: e.clientY, maskId };
      return;
    }

    if (tab === 'edit' && (toolMode === 'navigate' || toolMode === 'delete')) {
      e.stopPropagation();
      if (toolMode === 'delete') {
        commitMasks((prev) => prev.filter((m) => m.id !== maskId));
        setSelectedMaskId(null);
      } else {
        setSelectedMaskId((prev) => (prev === maskId ? null : maskId));
      }
    }
  };

  const handleMaskPointerUp = (e: React.PointerEvent, maskId: string) => {
    if (tab !== 'preview' || !tilePointerDownRef.current) return;
    const down = tilePointerDownRef.current;
    tilePointerDownRef.current = null;
    if (down.maskId !== maskId) return;

    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    // Deliberate tap triggers reveal/re-seal; drags scroll smoothly without accidental reveals
    if (moved > 12) return;

    if (revealedIds.has(maskId)) {
      // Tap subtle outline to re-seal the mystery tile
      setRevealedIds((prev) => {
        const next = new Set(prev);
        next.delete(maskId);
        return next;
      });
      return;
    }

    if (dissolvingIds.has(maskId)) return;

    // Trigger crisp mystery-tile dissolve animation
    setDissolvingIds((prev) => {
      const next = new Set(prev);
      next.add(maskId);
      return next;
    });

    window.setTimeout(() => {
      setDissolvingIds((prev) => {
        const next = new Set(prev);
        next.delete(maskId);
        return next;
      });
      setRevealedIds((prev) => {
        const next = new Set(prev);
        next.add(maskId);
        return next;
      });
    }, 260);
  };

  const resetAllTiles = () => {
    setDissolvingIds(new Set());
    setRevealedIds(new Set());
  };

  const revealAllTiles = () => {
    setDissolvingIds(new Set());
    setRevealedIds(new Set(masks.map((m) => m.id)));
  };

  const adjustZoom = (delta: number) => {
    setZoom((prev) => Math.round(Math.max(0.55, Math.min(2.2, prev + delta)) * 100) / 100);
  };

  const isDrawingTool = tab === 'edit' && (toolMode === 'rect' || toolMode === 'triangle');
  const allRevealed = tab === 'preview' && masks.length > 0 && revealedIds.size === masks.length;

  const handleExit = async () => {
    if (dirty && topic) {
      await handleSave();
    }
    onBack();
  };

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#0f0a19] text-purple-200">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-pink-500" />
          <p className="text-sm font-medium">Loading Topic Slice...</p>
        </div>
      </div>
    );
  }

  if (!topic || !imageUrl) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#0f0a19] p-6">
        <div className="max-w-md rounded-2xl border border-purple-300/15 bg-[#191128] p-6 text-center">
          <p className="text-sm text-purple-200">This Topic Slice could not be found in IndexedDB.</p>
          <button
            type="button"
            onClick={onBack}
            className="mt-4 h-11 rounded-xl bg-gradient-to-r from-pink-600 to-rose-500 px-5 text-sm font-bold text-white"
          >
            Go Back
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#0f0a19] text-purple-50">
      {/* Top Bar: Back, Editable Title, Studio / Quest Preview Segmented Switch */}
      <header className="z-30 flex flex-wrap items-center justify-between gap-3 border-b border-purple-300/12 bg-[#140d21]/95 px-3 py-2.5 backdrop-blur-md sm:px-5">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <button
            type="button"
            onClick={handleExit}
            className="flex h-11 min-w-[44px] items-center justify-center gap-1.5 rounded-xl border border-purple-300/15 bg-[#1f1533] px-3 text-sm font-medium text-purple-100 transition-colors hover:bg-[#2c1e47] whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Back</span>
          </button>

          <div className="min-w-0 flex-1 max-w-md">
            {tab === 'edit' ? (
              <input
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setDirty(true);
                }}
                aria-label="Topic title"
                className="h-10 w-full truncate rounded-lg border border-transparent bg-transparent px-2 text-sm font-bold text-white transition-colors hover:border-purple-300/20 focus:border-pink-500 focus:bg-[#0f0a19] focus:outline-none sm:text-base"
              />
            ) : (
              <h1 className="truncate px-1 text-sm font-bold text-white sm:text-base">
                {title}
              </h1>
            )}
            <div className="flex items-center gap-1.5 px-2 text-xs text-purple-300/75">
              <span className="truncate max-w-[160px]">{topic.pdfName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums whitespace-nowrap">
                {topic.startPage === topic.endPage
                  ? `p.${topic.startPage}`
                  : `p.${topic.startPage}–${topic.endPage}`}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-pink-300 tabular-nums whitespace-nowrap">
                {masks.length} {masks.length === 1 ? 'mask' : 'masks'}
              </span>
            </div>
          </div>
        </div>

        {/* Workspace Mode Switcher: Mask Studio vs Quest Preview */}
        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-xl border border-purple-300/15 bg-[#0f0a19] p-1">
            <button
              type="button"
              onClick={() => switchTab('edit')}
              className={`flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                tab === 'edit'
                  ? 'bg-purple-600 text-white shadow-[0_0_14px_rgba(168,85,247,0.4)]'
                  : 'text-purple-200/80 hover:text-white'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              Mask Studio
            </button>
            <button
              type="button"
              onClick={() => switchTab('preview')}
              className={`flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                tab === 'preview'
                  ? 'bg-gradient-to-r from-pink-600 to-rose-500 text-white shadow-[0_0_14px_rgba(236,72,153,0.4)]'
                  : 'text-purple-200/80 hover:text-white'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              Quest Preview
            </button>
          </div>
        </div>
      </header>

      {/* Secondary Contextual Toolbar: Unified Touch/Stylus/Mouse Controls OR Quest Preview Controls */}
      {tab === 'edit' ? (
        <div className="z-20 flex flex-wrap items-center justify-between gap-2 border-b border-purple-300/12 bg-[#191128] px-3 py-2 sm:px-5">
          {/* Prominent Mode Buttons: [Scroll / Navigate], [Draw Rectangle], [Draw Triangle] */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => selectTool('navigate')}
              className={`flex h-11 items-center gap-2 rounded-xl px-4 text-xs font-bold transition-all whitespace-nowrap shrink-0 sm:text-sm ${
                toolMode === 'navigate'
                  ? 'bg-purple-500 text-white shadow-[0_0_18px_rgba(168,85,247,0.45)]'
                  : 'border border-purple-300/15 bg-[#231738] text-purple-100 hover:bg-[#31214f]'
              }`}
            >
              <Hand className="h-4 w-4" />
              Scroll / Navigate
            </button>

            <button
              type="button"
              onClick={() => selectTool('rect')}
              className={`flex h-11 items-center gap-2 rounded-xl px-4 text-xs font-bold transition-all whitespace-nowrap shrink-0 sm:text-sm ${
                toolMode === 'rect'
                  ? 'bg-gradient-to-r from-pink-600 to-rose-500 text-white shadow-[0_0_18px_rgba(236,72,153,0.45)]'
                  : 'border border-purple-300/15 bg-[#231738] text-purple-100 hover:bg-[#31214f]'
              }`}
            >
              <Square className="h-4 w-4" />
              Draw Rectangle
            </button>

            <button
              type="button"
              onClick={() => selectTool('triangle')}
              className={`flex h-11 items-center gap-2 rounded-xl px-4 text-xs font-bold transition-all whitespace-nowrap shrink-0 sm:text-sm ${
                toolMode === 'triangle'
                  ? 'bg-gradient-to-r from-pink-600 to-rose-500 text-white shadow-[0_0_18px_rgba(236,72,153,0.45)]'
                  : 'border border-purple-300/15 bg-[#231738] text-purple-100 hover:bg-[#31214f]'
              }`}
            >
              <Triangle className="h-4 w-4" />
              Draw Triangle
            </button>
          </div>

          {/* Action Buttons: Undo, Delete Mask, Zoom, Save Topic */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleUndo}
              disabled={history.length === 0 && trianglePoints.length === 0}
              className="flex h-11 items-center gap-1.5 rounded-xl border border-purple-300/15 bg-[#231738] px-3.5 text-xs font-semibold text-purple-100 transition-colors hover:bg-[#31214f] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0 sm:text-sm"
            >
              <Undo2 className="h-4 w-4" />
              Undo
            </button>

            <button
              type="button"
              onClick={handleDeleteMaskButton}
              disabled={masks.length === 0 && toolMode !== 'delete'}
              className={`flex h-11 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 sm:text-sm ${
                toolMode === 'delete'
                  ? 'bg-rose-600 text-white shadow-[0_0_16px_rgba(244,63,94,0.45)]'
                  : selectedMaskId
                  ? 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-400/50 hover:bg-rose-500/30'
                  : 'border border-purple-300/15 bg-[#231738] text-purple-100 hover:bg-[#31214f] disabled:opacity-40'
              }`}
            >
              <Trash2 className="h-4 w-4" />
              {toolMode === 'delete'
                ? 'Tap Mask to Delete'
                : selectedMaskId
                ? 'Delete Selected'
                : 'Delete Mask'}
            </button>

            <div className="hidden items-center rounded-xl border border-purple-300/15 bg-[#0f0a19] p-0.5 lg:flex">
              <button
                type="button"
                onClick={() => adjustZoom(-0.15)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-purple-200 hover:bg-purple-400/15 hover:text-white"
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
                className="flex h-9 w-9 items-center justify-center rounded-lg text-purple-200 hover:bg-purple-400/15 hover:text-white"
                aria-label="Zoom in"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className={`flex h-11 items-center gap-2 rounded-xl px-4 text-xs font-bold transition-all whitespace-nowrap shrink-0 sm:text-sm ${
                savedNotice
                  ? 'bg-purple-500 text-white shadow-[0_0_16px_rgba(168,85,247,0.45)]'
                  : dirty
                  ? 'bg-gradient-to-r from-pink-600 to-rose-500 text-white hover:from-pink-500 hover:to-rose-400 shadow-[0_0_18px_rgba(236,72,153,0.4)]'
                  : 'border border-purple-400/35 bg-purple-500/15 text-purple-200 hover:bg-purple-500/25'
              }`}
            >
              {savedNotice ? (
                <>
                  <Check className="h-4 w-4" />
                  Saved
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  {saving ? 'Saving...' : 'Save Topic'}
                </>
              )}
            </button>
          </div>
        </div>
      ) : (
        <div className="z-20 flex flex-wrap items-center justify-between gap-3 border-b border-pink-500/25 bg-[#191128] px-4 py-2.5 sm:px-5">
          <div className="flex items-center gap-3 text-sm">
            <span className="font-mono text-xs font-bold text-pink-400 tabular-nums">
              {revealedIds.size} / {masks.length} Revealed
            </span>
            <span aria-hidden="true" className="text-purple-400/40">
              ·
            </span>
            <span className="text-xs text-purple-200/85">
              {masks.length === 0
                ? 'No masks yet — switch to Mask Studio to draw mystery tiles.'
                : 'Tap any dark-violet mystery tile to dissolve and reveal. Tap an outline to re-hide.'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={resetAllTiles}
              disabled={revealedIds.size === 0}
              className="flex h-10 items-center gap-1.5 rounded-xl border border-purple-300/20 bg-purple-400/10 px-3.5 text-xs font-semibold text-purple-100 transition-colors hover:bg-purple-400/20 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Hide All
            </button>
            <button
              type="button"
              onClick={revealAllTiles}
              disabled={masks.length === 0 || revealedIds.size === masks.length}
              className="flex h-10 items-center gap-1.5 rounded-xl bg-gradient-to-r from-pink-600 to-rose-500 px-3.5 text-xs font-bold text-white transition-all hover:from-pink-500 hover:to-rose-400 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <EyeOff className="h-3.5 w-3.5" />
              Reveal All
            </button>
          </div>
        </div>
      )}

      {/* Subtle contextual instruction strip for active Edit tool */}
      {tab === 'edit' && toolMode !== 'navigate' && (
        <div className="z-10 flex items-center justify-between gap-2 border-b border-purple-300/10 bg-[#140d21] px-4 py-1.5 text-xs text-purple-200/85 sm:px-5">
          {toolMode === 'rect' && (
            <p>
              <span className="font-semibold text-pink-400">Draw Rectangle:</span> Drag anywhere
              with finger, stylus, or mouse to create a mystery-tile mask (scrolling locked).
            </p>
          )}
          {toolMode === 'triangle' && (
            <p>
              <span className="font-semibold text-pink-400">Draw Triangle:</span> Tap corner{' '}
              <span className="font-mono font-bold text-white">{trianglePoints.length + 1} of 3</span>{' '}
              on the topic image (scrolling locked).
            </p>
          )}
          {toolMode === 'delete' && (
            <p>
              <span className="font-semibold text-rose-400">Delete Mode:</span> Tap any mask to
              remove it immediately, or switch back to Scroll / Navigate.
            </p>
          )}
          {trianglePoints.length > 0 && (
            <button
              type="button"
              onClick={() => setTrianglePoints([])}
              className="font-semibold text-pink-400 hover:underline whitespace-nowrap"
            >
              Clear Corners
            </button>
          )}
        </div>
      )}

      {/* Quest Cleared Banner when all tiles are revealed in Quest Preview */}
      {allRevealed && (
        <div className="z-10 flex flex-wrap items-center justify-between gap-3 border-b border-pink-500/35 bg-gradient-to-r from-purple-600/20 via-pink-500/20 to-purple-600/20 px-4 py-2.5 sm:px-5">
          <div className="flex items-center gap-2 text-sm font-bold text-pink-200">
            <Sparkles className="h-4 w-4 text-pink-400" />
            <span>Second Quest Cleared — All {masks.length} mystery tiles revealed!</span>
          </div>
          <button
            type="button"
            onClick={resetAllTiles}
            className="h-9 rounded-lg bg-gradient-to-r from-pink-600 to-rose-500 px-3.5 text-xs font-bold text-white hover:from-pink-500 hover:to-rose-400 whitespace-nowrap"
          >
            Replay Quest
          </button>
        </div>
      )}

      {/* Main Scrollable Topic Canvas Stage */}
      <div
        className="flex-1 overflow-auto bg-[#0f0a19] p-4 sm:p-6"
        style={{
          WebkitOverflowScrolling: 'touch',
          touchAction: isDrawingTool ? 'none' : 'pan-x pan-y',
        }}
        onPointerDown={() => {
          if (tab === 'edit' && toolMode === 'navigate') {
            setSelectedMaskId(null);
          }
        }}
      >
        <div className="mx-auto flex justify-center pb-16">
          <div
            ref={stageRef}
            className="relative inline-block overflow-hidden rounded-xl bg-white shadow-[0_18px_52px_rgba(0,0,0,0.65)] ring-1 ring-purple-300/15 select-none"
            style={{
              width: `${Math.round(Math.min(920, effectiveWidth) * zoom)}px`,
              maxWidth: zoom <= 1 ? '100%' : 'none',
            }}
          >
            {/* High-Contrast Stitched Topic Image */}
            <img
              ref={imgRef}
              src={imageUrl}
              alt={title}
              draggable={false}
              onLoad={(e) => {
                const nw = e.currentTarget.naturalWidth;
                const nh = e.currentTarget.naturalHeight;
                if (nw > 0 && nh > 0) {
                  setNaturalDims({ width: nw, height: nh });
                }
              }}
              className="block h-auto w-full select-none pointer-events-none"
            />

            {/* Responsive Vector Occlusion Layer (1:1 locked to exact image bounds) */}
            <svg
              viewBox={`0 0 ${SVG_BASE_WIDTH} ${svgHeight}`}
              preserveAspectRatio="none"
              onPointerDown={handleDrawPointerDown}
              onPointerMove={handleDrawPointerMove}
              onPointerUp={finalizeDraftRect}
              onPointerCancel={finalizeDraftRect}
              className={`absolute inset-0 h-full w-full ${
                isDrawingTool
                  ? 'cursor-crosshair'
                  : toolMode === 'delete' && tab === 'edit'
                  ? 'cursor-pointer'
                  : 'cursor-default'
              }`}
              style={{
                touchAction: isDrawingTool ? 'none' : 'pan-x pan-y',
                pointerEvents: isDrawingTool ? 'auto' : 'none',
              }}
            >
              <defs>
                {/* Opaque Sleek Dark Violet Mystery Tile Surface */}
                <linearGradient id="mysteryTileFill" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#281647" />
                  <stop offset="50%" stopColor="#1b0f32" />
                  <stop offset="100%" stopColor="#110921" />
                </linearGradient>

                {/* Translucent Edit-Mode Dark Violet Surface so user can verify covered notes */}
                <linearGradient id="editTileFill" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="rgba(40, 22, 71, 0.88)" />
                  <stop offset="100%" stopColor="rgba(21, 11, 39, 0.92)" />
                </linearGradient>

                {/* Subtle Pink & Amethyst Diagonal Shimmer Pattern */}
                <pattern
                  id="mysteryPattern"
                  width="24"
                  height="24"
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(35)"
                >
                  <line
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="24"
                    stroke="rgba(236, 72, 153, 0.11)"
                    strokeWidth="6"
                  />
                  <line
                    x1="12"
                    y1="0"
                    x2="12"
                    y2="24"
                    stroke="rgba(168, 85, 247, 0.09)"
                    strokeWidth="3"
                  />
                </pattern>
              </defs>

              {/* Render Saved Masks */}
              {masks.map((mask, index) => {
                const isSelected = tab === 'edit' && selectedMaskId === mask.id;
                const isRevealed = tab === 'preview' && revealedIds.has(mask.id);
                const isDissolving = tab === 'preview' && dissolvingIds.has(mask.id);

                const commonPointerStyle: React.CSSProperties = {
                  pointerEvents: isDrawingTool ? 'none' : 'auto',
                  cursor:
                    tab === 'preview'
                      ? 'pointer'
                      : toolMode === 'delete'
                      ? 'pointer'
                      : toolMode === 'navigate'
                      ? 'pointer'
                      : 'crosshair',
                };

                if (mask.type === 'rect') {
                  const rx = mask.x * SVG_BASE_WIDTH;
                  const ry = mask.y * svgHeight;
                  const rw = mask.width * SVG_BASE_WIDTH;
                  const rh = mask.height * svgHeight;
                  const cx = rx + rw / 2;
                  const cy = ry + rh / 2;
                  const iconSize = Math.max(12, Math.min(26, Math.min(rw, rh) * 0.45));

                  return (
                    <g
                      key={mask.id}
                      onPointerDown={(e) => handleMaskPointerDown(e, mask.id)}
                      onPointerUp={(e) => handleMaskPointerUp(e, mask.id)}
                      style={{
                        ...commonPointerStyle,
                        transformBox: 'fill-box',
                        transformOrigin: 'center',
                      }}
                      className={
                        isDissolving
                          ? 'animate-tile-dissolve'
                          : tab === 'preview' && !isRevealed
                          ? 'animate-tile-seal'
                          : ''
                      }
                    >
                      {isRevealed ? (
                        <rect
                          x={rx}
                          y={ry}
                          width={rw}
                          height={rh}
                          rx={6}
                          fill="rgba(168, 85, 247, 0.05)"
                          stroke="rgba(168, 85, 247, 0.58)"
                          strokeWidth={2}
                          strokeDasharray="7 5"
                        />
                      ) : (
                        <>
                          <rect
                            x={rx}
                            y={ry}
                            width={rw}
                            height={rh}
                            rx={6}
                            fill={tab === 'preview' ? 'url(#mysteryTileFill)' : 'url(#editTileFill)'}
                          />
                          <rect
                            x={rx}
                            y={ry}
                            width={rw}
                            height={rh}
                            rx={6}
                            fill="url(#mysteryPattern)"
                            stroke={
                              isSelected
                                ? '#c084fc'
                                : toolMode === 'delete' && tab === 'edit'
                                ? '#f43f5e'
                                : '#ec4899'
                            }
                            strokeWidth={isSelected ? 4 : 2.5}
                          />
                          {rw > 26 && rh > 20 && (
                            <text
                              x={cx}
                              y={cy}
                              textAnchor="middle"
                              dominantBaseline="central"
                              fill={isSelected ? '#e9d5ff' : '#f9a8d4'}
                              fontSize={iconSize}
                              fontWeight={700}
                              fontFamily="JetBrains Mono, monospace"
                              className="select-none pointer-events-none"
                            >
                              {tab === 'preview' ? '?' : `${index + 1}`}
                            </text>
                          )}
                        </>
                      )}
                    </g>
                  );
                }

                // Triangle Mask
                const ptsStr = mask.points
                  .map((p) => `${(p.x * SVG_BASE_WIDTH).toFixed(1)},${(p.y * svgHeight).toFixed(1)}`)
                  .join(' ');
                const centroid = getTriangleCentroid(mask.points);
                const cx = centroid.x * SVG_BASE_WIDTH;
                const cy = centroid.y * svgHeight;

                return (
                  <g
                    key={mask.id}
                    onPointerDown={(e) => handleMaskPointerDown(e, mask.id)}
                    onPointerUp={(e) => handleMaskPointerUp(e, mask.id)}
                    style={{
                      ...commonPointerStyle,
                      transformBox: 'fill-box',
                      transformOrigin: 'center',
                    }}
                    className={
                      isDissolving
                        ? 'animate-tile-dissolve'
                        : tab === 'preview' && !isRevealed
                        ? 'animate-tile-seal'
                        : ''
                    }
                  >
                    {isRevealed ? (
                      <polygon
                        points={ptsStr}
                        fill="rgba(168, 85, 247, 0.05)"
                        stroke="rgba(168, 85, 247, 0.58)"
                        strokeWidth={2}
                        strokeDasharray="7 5"
                        strokeLinejoin="round"
                      />
                    ) : (
                      <>
                        <polygon
                          points={ptsStr}
                          fill={tab === 'preview' ? 'url(#mysteryTileFill)' : 'url(#editTileFill)'}
                          strokeLinejoin="round"
                        />
                        <polygon
                          points={ptsStr}
                          fill="url(#mysteryPattern)"
                          stroke={
                            isSelected
                              ? '#c084fc'
                              : toolMode === 'delete' && tab === 'edit'
                              ? '#f43f5e'
                              : '#ec4899'
                          }
                          strokeWidth={isSelected ? 4 : 2.5}
                          strokeLinejoin="round"
                        />
                        <text
                          x={cx}
                          y={cy}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill={isSelected ? '#e9d5ff' : '#f9a8d4'}
                          fontSize={18}
                          fontWeight={700}
                          fontFamily="JetBrains Mono, monospace"
                          className="select-none pointer-events-none"
                        >
                          {tab === 'preview' ? '?' : `${index + 1}`}
                        </text>
                      </>
                    )}
                  </g>
                );
              })}

              {/* Live Rubber-Band Rectangle Preview while dragging */}
              {draftRect && (
                <rect
                  x={Math.min(draftRect.start.x, draftRect.current.x) * SVG_BASE_WIDTH}
                  y={Math.min(draftRect.start.y, draftRect.current.y) * svgHeight}
                  width={Math.abs(draftRect.current.x - draftRect.start.x) * SVG_BASE_WIDTH}
                  height={Math.abs(draftRect.current.y - draftRect.start.y) * svgHeight}
                  rx={6}
                  fill="rgba(236, 72, 153, 0.22)"
                  stroke="#ec4899"
                  strokeWidth={3}
                  strokeDasharray="8 5"
                />
              )}

              {/* Live Triangle Corner Pins & Connecting Edge Preview */}
              {trianglePoints.length > 0 && (
                <g className="pointer-events-none">
                  {trianglePoints.length === 2 && (
                    <line
                      x1={trianglePoints[0].x * SVG_BASE_WIDTH}
                      y1={trianglePoints[0].y * svgHeight}
                      x2={trianglePoints[1].x * SVG_BASE_WIDTH}
                      y2={trianglePoints[1].y * svgHeight}
                      stroke="#ec4899"
                      strokeWidth={3}
                      strokeDasharray="8 5"
                    />
                  )}
                  {trianglePoints.map((pt, i) => (
                    <g key={i}>
                      <circle
                        cx={pt.x * SVG_BASE_WIDTH}
                        cy={pt.y * svgHeight}
                        r={12}
                        fill="#ec4899"
                        stroke="#0f0a19"
                        strokeWidth={3}
                      />
                      <text
                        x={pt.x * SVG_BASE_WIDTH}
                        y={pt.y * svgHeight}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill="#ffffff"
                        fontSize={12}
                        fontWeight={800}
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {i + 1}
                      </text>
                    </g>
                  ))}
                </g>
              )}
            </svg>
          </div>
        </div>
      </div>
    </div>
  );
};
