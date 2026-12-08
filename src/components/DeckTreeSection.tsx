import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  FilePlus2,
  FolderInput,
  FolderPlus,
  Gauge,
  Info,
  Layers,
  MoreVertical,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Scissors,
  ShieldCheck,
  ShieldOff,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  computeCountsForMaskCards,
  computeDeckTreeMaskCounts,
  formatDueDateLabel,
  formatStudyDuration,
  getCurrentRetrievability,
  getDeckFullPath,
  getDeckSubtreeIds,
  getDeckTreeStudyTimeMs,
  resolveEffectiveDeckOptions,
  type StudyTimeSummary,
} from '../lib/fsrs';
import type {
  AppSettings,
  Deck,
  DeckStudyOptions,
  MaskCard,
  ReviewLog,
  TopicSlice,
} from '../types/models';
import { DeckOptionsModal } from './DeckOptionsModal';

interface DeckTreeSectionProps {
  decks: Deck[];
  topics: TopicSlice[];
  maskCards: MaskCard[];
  reviewLogs: ReviewLog[];
  settings: AppSettings;
  studyTime: StudyTimeSummary;
  importing: boolean;
  onCreateDeck: (parentId: string | null) => void;
  onEditDeck: (deck: Deck) => void;
  onUpdateDeckOptions: (deckId: string, options: DeckStudyOptions | null) => Promise<void>;
  onToggleDeckLock: (deck: Deck) => void;
  onRequestDeleteDeck: (deck: Deck) => void;
  onStudyDeck: (deckId: string | null) => void;
  onStudyTopic: (topic: TopicSlice) => void;
  onEditMasks: (topicId: string) => void;
  onRenameTopic: (topicId: string, newTitle: string) => Promise<void>;
  onAssignTopicDeck: (topicId: string, deckId: string | null) => Promise<void>;
  onToggleTopicLock: (topic: TopicSlice) => Promise<void>;
  onRequestDeleteTopic: (topic: TopicSlice) => void;
  onRequestResetMaskCard: (card: MaskCard, topic: TopicSlice) => void;
  onRequestDeleteMaskCard: (card: MaskCard, topic: TopicSlice) => void;
  onSliceIntoDeck: (deckId: string) => void;
  onUploadDocument: () => void;
  onLoadSampleDocument: () => void;
}

type DetailsTarget =
  | { kind: 'deck'; deck: Deck }
  | { kind: 'topic'; topic: TopicSlice };

export const DeckTreeSection: React.FC<DeckTreeSectionProps> = ({
  decks,
  topics,
  maskCards,
  reviewLogs,
  settings,
  studyTime,
  importing,
  onCreateDeck,
  onEditDeck,
  onUpdateDeckOptions,
  onToggleDeckLock,
  onRequestDeleteDeck,
  onStudyDeck,
  onStudyTopic,
  onEditMasks,
  onRenameTopic,
  onAssignTopicDeck,
  onToggleTopicLock,
  onRequestDeleteTopic,
  onRequestResetMaskCard,
  onRequestDeleteMaskCard,
  onSliceIntoDeck,
  onUploadDocument,
  onLoadSampleDocument,
}) => {
  // Deck collapse state (default expanded so Subject -> Chapter -> Topics are immediately scannable)
  const [collapsedDeckIds, setCollapsedDeckIds] = useState<Set<string>>(new Set());
  // Topic card-list expand state (default collapsed; tap arrow to inspect individual occlusion cards)
  const [expandedTopicIds, setExpandedTopicIds] = useState<Set<string>>(new Set());
  const [unassignedCollapsed, setUnassignedCollapsed] = useState(false);

  // Single active three-dots dropdown menu key (`deck:<id>` or `topic:<id>`)
  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  // Clean Details popup target (opened from ⋮ menu -> Details)
  const [detailsTarget, setDetailsTarget] = useState<DetailsTarget | null>(null);

  // Per-Deck Options modal target (opened from ⋮ menu -> Deck Options)
  const [optionsModalDeck, setOptionsModalDeck] = useState<Deck | null>(null);

  // Inline Quick-Rename state for sliced Topics
  const [renamingTopicId, setRenamingTopicId] = useState<string | null>(null);
  const [renamingTopicValue, setRenamingTopicValue] = useState('');
  const [renamingBusy, setRenamingBusy] = useState(false);

  // Close open three-dots menu, Details modal, or Deck Options modal on outside click or Escape
  useEffect(() => {
    if (!openMenuKey && !detailsTarget && !optionsModalDeck) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (
        openMenuKey &&
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        setOpenMenuKey(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (openMenuKey) setOpenMenuKey(null);
        else if (optionsModalDeck) setOptionsModalDeck(null);
        else if (detailsTarget) setDetailsTarget(null);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenuKey, detailsTarget, optionsModalDeck]);

  const startTopicRename = (topic: TopicSlice) => {
    setOpenMenuKey(null);
    setRenamingTopicId(topic.id);
    setRenamingTopicValue(topic.title);
  };

  const cancelTopicRename = () => {
    setRenamingTopicId(null);
    setRenamingTopicValue('');
  };

  const commitTopicRename = async (topic: TopicSlice) => {
    const trimmed = renamingTopicValue.trim();
    if (!trimmed || trimmed === topic.title) {
      cancelTopicRename();
      return;
    }
    setRenamingBusy(true);
    try {
      await onRenameTopic(topic.id, trimmed);
      cancelTopicRename();
    } finally {
      setRenamingBusy(false);
    }
  };

  const now = Date.now();
  const validDeckIds = useMemo(() => new Set(decks.map((d) => d.id)), [decks]);

  const deckOptions = useMemo(
    () =>
      decks
        .map((d) => ({ id: d.id, path: getDeckFullPath(d.id, decks) }))
        .sort((a, b) => a.path.localeCompare(b.path)),
    [decks]
  );

  const childrenByParent = useMemo(() => {
    const map = new Map<string | null, Deck[]>();
    for (const d of decks) {
      const key = d.parentId && validDeckIds.has(d.parentId) ? d.parentId : null;
      const list = map.get(key) ?? [];
      list.push(d);
      map.set(key, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.name.localeCompare(b.name));
    }
    return map;
  }, [decks, validDeckIds]);

  const topicsByDeckId = useMemo(() => {
    const map = new Map<string, TopicSlice[]>();
    for (const t of topics) {
      if (t.deckId && validDeckIds.has(t.deckId)) {
        const list = map.get(t.deckId) ?? [];
        list.push(t);
        map.set(t.deckId, list);
      }
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.createdAt - b.createdAt);
    }
    return map;
  }, [topics, validDeckIds]);

  const cardsByTopicId = useMemo(() => {
    const map = new Map<string, MaskCard[]>();
    for (const c of maskCards) {
      const list = map.get(c.topicId) ?? [];
      list.push(c);
      map.set(c.topicId, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.maskIndex - b.maskIndex);
    }
    return map;
  }, [maskCards]);

  const unassignedTopics = useMemo(
    () =>
      topics
        .filter((t) => !t.deckId || !validDeckIds.has(t.deckId))
        .sort((a, b) => a.createdAt - b.createdAt),
    [topics, validDeckIds]
  );

  const unassignedMaskCards = useMemo(
    () => maskCards.filter((c) => !c.deckId || !validDeckIds.has(c.deckId)),
    [maskCards, validDeckIds]
  );

  const unassignedCounts = useMemo(
    () => computeCountsForMaskCards(unassignedMaskCards, now),
    [unassignedMaskCards, now]
  );

  // Compute rich stats when user opens "Details" from any ⋮ menu
  const detailsMetrics = useMemo(() => {
    if (!detailsTarget) return null;

    let title = '';
    let pathLabel = '';
    let topicCount = 0;
    let relevantCards: MaskCard[] = [];
    let relevantLogs: ReviewLog[] = [];
    let timeMs = 0;

    if (detailsTarget.kind === 'deck') {
      const deck = detailsTarget.deck;
      title = deck.name;
      pathLabel = getDeckFullPath(deck.id, decks);
      const subtree = getDeckSubtreeIds(deck.id, decks);
      const matchingTopics = topics.filter((t) => t.deckId && subtree.has(t.deckId));
      const matchingTopicIds = new Set(matchingTopics.map((t) => t.id));
      topicCount = matchingTopics.length;
      relevantCards = maskCards.filter((c) => c.deckId && subtree.has(c.deckId));
      relevantLogs = reviewLogs.filter(
        (l) => (l.deckId && subtree.has(l.deckId)) || matchingTopicIds.has(l.topicId)
      );
      timeMs = getDeckTreeStudyTimeMs(deck.id, decks, studyTime);
    } else {
      const topic = detailsTarget.topic;
      title = topic.title;
      pathLabel = getDeckFullPath(topic.deckId, decks);
      topicCount = 1;
      relevantCards = cardsByTopicId.get(topic.id) ?? [];
      relevantLogs = reviewLogs.filter((l) => l.topicId === topic.id);
      timeMs = studyTime.totalMsByTopic.get(topic.id) ?? 0;
    }

    const counts = computeCountsForMaskCards(relevantCards, now);
    const reviewedCards = relevantCards.filter((c) => c.reps > 0 || c.stability > 0);

    // Average Retention: empirical recall % from logs if available, else live average retrievability
    let avgRetentionPct: number | null = null;
    if (relevantLogs.length > 0) {
      const recalled = relevantLogs.filter((l) => l.recalled).length;
      avgRetentionPct = Math.round((recalled / relevantLogs.length) * 100);
    } else if (reviewedCards.length > 0) {
      const meanR =
        reviewedCards.reduce((sum, c) => sum + getCurrentRetrievability(c, now), 0) /
        reviewedCards.length;
      avgRetentionPct = Math.round(meanR * 100);
    }

    // Average Difficulty across cards with calibrated FSRS-5 difficulty
    const diffCards = relevantCards.filter((c) => c.difficulty > 0);
    const avgDifficulty =
      diffCards.length > 0
        ? diffCards.reduce((sum, c) => sum + c.difficulty, 0) / diffCards.length
        : null;

    return {
      title,
      pathLabel,
      topicCount,
      counts,
      timeMs,
      avgRetentionPct,
      avgDifficulty,
      reviewCount: relevantLogs.length,
      readyCount: counts.newCount + counts.learningCount + counts.dueCount,
    };
  }, [detailsTarget, decks, topics, maskCards, reviewLogs, studyTime, cardsByTopicId, now]);

  const toggleDeckCollapse = (id: string) => {
    setCollapsedDeckIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleTopicExpand = (id: string) => {
    setExpandedTopicIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Classic Anki inline counters: Blue (#38bdf8) New | Red (#f43f5e) Learn | Green (#10b981) Due
  const renderAnkiCounters = (counts: {
    newCount: number;
    learningCount: number;
    dueCount: number;
  }) => (
    <div className="flex items-center gap-3.5 font-mono text-sm font-extrabold tabular-nums">
      <span
        className="flex items-baseline gap-1 text-[#38bdf8]"
        title="New cards never studied yet"
      >
        <span>{counts.newCount}</span>
        <span className="font-sans text-[11px] font-medium text-[#38bdf8]/75">New</span>
      </span>
      <span
        className="flex items-baseline gap-1 text-[#f43f5e]"
        title="Wrong / Learning cards (shown first in study sessions)"
      >
        <span>{counts.learningCount}</span>
        <span className="font-sans text-[11px] font-medium text-[#f43f5e]/75">Learn</span>
      </span>
      <span
        className="flex items-baseline gap-1 text-[#10b981]"
        title="Review cards due now"
      >
        <span>{counts.dueCount}</span>
        <span className="font-sans text-[11px] font-medium text-[#10b981]/75">Due</span>
      </span>
    </div>
  );

  const renderTopicRow = (topic: TopicSlice, indentPx: number) => {
    const topicCards = cardsByTopicId.get(topic.id) ?? [];
    const counts = computeCountsForMaskCards(topicCards, now);
    const isExpanded = expandedTopicIds.has(topic.id);
    const readyCount = counts.newCount + counts.learningCount + counts.dueCount;
    const menuKey = `topic:${topic.id}`;
    const isMenuOpen = openMenuKey === menuKey;

    return (
      <div
        key={topic.id}
        style={{ marginLeft: `${indentPx}px` }}
        className={`sq-rank-surface-deep relative rounded-xl border border-purple-300/10 transition-colors hover:border-purple-400/35 ${
          isMenuOpen ? 'z-30' : 'z-0'
        }`}
      >
        {/* Ultra-Minimalist Topic Row: Arrow, Title, Blue/Red/Green Counters, Study, ⋮ Menu */}
        <div className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <button
              type="button"
              onClick={() => toggleTopicExpand(topic.id)}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm text-purple-300/85 transition-colors hover:bg-purple-400/15 hover:text-white"
              aria-label={isExpanded ? `Collapse ${topic.title}` : `Expand ${topic.title}`}
            >
              <span aria-hidden="true" className="font-mono leading-none">
                {isExpanded ? '▾' : '▸'}
              </span>
            </button>

            <div className="min-w-0 flex-1">
              {renamingTopicId === topic.id ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    commitTopicRename(topic);
                  }}
                  className="flex items-center gap-1.5"
                >
                  <input
                    type="text"
                    autoFocus
                    value={renamingTopicValue}
                    disabled={renamingBusy}
                    onChange={(e) => setRenamingTopicValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        cancelTopicRename();
                      }
                    }}
                    aria-label="Rename topic"
                    className="h-8 min-w-0 flex-1 rounded-lg border border-pink-500/60 bg-[#0f0a19] px-2.5 text-sm font-bold text-white outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-500/30"
                  />
                  <button
                    type="submit"
                    disabled={renamingBusy || !renamingTopicValue.trim()}
                    title="Save topic name"
                    aria-label="Save topic name"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-r from-pink-600 to-rose-500 text-white hover:from-pink-500 hover:to-rose-400 disabled:opacity-45"
                  >
                    <Check className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={renamingBusy}
                    onClick={cancelTopicRename}
                    title="Cancel rename"
                    aria-label="Cancel rename"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-purple-300/15 bg-[#1f1533] text-purple-200 hover:bg-[#2c1e47] hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </form>
              ) : (
                <h4 className="truncate text-sm font-bold text-purple-50" title={topic.title}>
                  {topic.title}
                </h4>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
            {renderAnkiCounters(counts)}

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={readyCount === 0}
                onClick={() => onStudyTopic(topic)}
                className="flex h-8 items-center gap-1.5 rounded-lg bg-gradient-to-r from-pink-600 to-rose-500 px-3 text-xs font-bold text-white transition-all hover:from-pink-500 hover:to-rose-400 disabled:cursor-not-allowed disabled:opacity-35 whitespace-nowrap shrink-0"
              >
                <Play className="h-3 w-3 fill-current" />
                {readyCount > 0 ? 'Study' : 'Done'}
              </button>

              <div className="relative" ref={isMenuOpen ? menuContainerRef : undefined}>
                <button
                  type="button"
                  onClick={() => setOpenMenuKey(isMenuOpen ? null : menuKey)}
                  aria-label={`More actions for ${topic.title}`}
                  aria-expanded={isMenuOpen}
                  aria-haspopup="menu"
                  className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors shrink-0 ${
                    isMenuOpen
                      ? 'border-pink-400/60 bg-pink-500/20 text-pink-200'
                      : 'border-purple-300/12 bg-[#1f1533] text-purple-200 hover:border-purple-400/40 hover:text-white'
                  }`}
                >
                  <MoreVertical className="h-4 w-4" />
                </button>

                {isMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 top-9 z-50 w-60 rounded-xl border border-pink-500/30 bg-[#1a112b] p-1.5 shadow-[0_18px_42px_rgba(0,0,0,0.72)]"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpenMenuKey(null);
                        setDetailsTarget({ kind: 'topic', topic });
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-purple-100 transition-colors hover:bg-purple-500/20 hover:text-white"
                    >
                      <Info className="h-3.5 w-3.5 text-sky-300" />
                      Details
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpenMenuKey(null);
                        onEditMasks(topic.id);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-purple-100 transition-colors hover:bg-purple-500/20 hover:text-white"
                    >
                      <Layers className="h-3.5 w-3.5 text-pink-400" />
                      Edit Masks
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => startTopicRename(topic)}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-purple-100 transition-colors hover:bg-purple-500/20 hover:text-white"
                    >
                      <Pencil className="h-3.5 w-3.5 text-purple-300" />
                      Rename
                    </button>

                    {decks.length > 0 && (
                      <div className="my-1 border-y border-purple-300/10 px-2.5 py-2">
                        <label
                          htmlFor={`move-topic-${topic.id}`}
                          className="flex items-center gap-1.5 text-[11px] font-medium text-purple-300/80"
                        >
                          <FolderInput className="h-3.5 w-3.5 text-purple-300" />
                          Move to Subject / Chapter
                        </label>
                        <select
                          id={`move-topic-${topic.id}`}
                          value={topic.deckId ?? ''}
                          onChange={(e) => {
                            onAssignTopicDeck(topic.id, e.target.value || null);
                            setOpenMenuKey(null);
                          }}
                          className="mt-1.5 h-8 w-full truncate rounded-lg border border-purple-300/15 bg-[#0f0a19] px-2 text-xs text-purple-100 outline-none focus:border-pink-500"
                        >
                          <option value="">Unassigned</option>
                          {deckOptions.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.path}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => onToggleTopicLock(topic)}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-purple-100 transition-colors hover:bg-purple-500/20 hover:text-white"
                    >
                      <span className="flex items-center gap-2.5">
                        {topic.deleteLocked ? (
                          <ShieldCheck className="h-3.5 w-3.5 text-purple-300" />
                        ) : (
                          <ShieldOff className="h-3.5 w-3.5 text-pink-400" />
                        )}
                        Delete-Lock
                      </span>
                      <span
                        className={`font-mono text-[10px] font-bold ${
                          topic.deleteLocked ? 'text-purple-300' : 'text-pink-300'
                        }`}
                      >
                        {topic.deleteLocked ? 'ON' : 'OFF'}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      disabled={topic.deleteLocked}
                      onClick={() => {
                        setOpenMenuKey(null);
                        onRequestDeleteTopic(topic);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-rose-300 transition-colors hover:bg-rose-500/15 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>{topic.deleteLocked ? 'Delete (Unlock first)' : 'Delete'}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Expanded Individual Mask Cards inside this Topic — Clean Names Only */}
        {isExpanded && (
          <div className="rounded-b-xl border-t border-purple-300/10 bg-[#100a1c]/90 px-4 py-2.5">
            {topicCards.length === 0 ? (
              <div className="flex items-center justify-between gap-2 py-2 text-xs text-purple-300/70">
                <span>No occlusion masks drawn yet on this topic.</span>
                <button
                  type="button"
                  onClick={() => onEditMasks(topic.id)}
                  className="font-semibold text-pink-400 hover:underline whitespace-nowrap"
                >
                  Open Mask Studio
                </button>
              </div>
            ) : (
              <div className="divide-y divide-purple-300/8">
                {topicCards.map((card, idx) => {
                  const isNew = card.state === 'new';
                  const isRed = card.state === 'learning' || card.state === 'relearning';
                  const isDue = card.state === 'review' && card.dueTimestamp <= now;
                  const statusLabel = isNew
                    ? 'New'
                    : isRed
                    ? card.state === 'relearning'
                      ? 'Relearning'
                      : 'Learning'
                    : isDue
                    ? 'Due Now'
                    : 'Scheduled';
                  const statusColor = isNew
                    ? 'text-[#38bdf8]'
                    : isRed
                    ? 'text-[#f43f5e]'
                    : isDue
                    ? 'text-[#10b981]'
                    : 'text-purple-300/75';
                  const cleanCardLabel =
                    topicCards.length === 1
                      ? topic.title
                      : `${topic.title} — Part ${idx + 1}`;

                  return (
                    <div
                      key={card.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                    >
                      <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-0.5">
                        <span className="truncate font-semibold text-purple-100 max-w-[260px] sm:max-w-[380px]">
                          {cleanCardLabel}
                        </span>
                        <span className={`font-semibold ${statusColor}`}>{statusLabel}</span>
                        <span aria-hidden="true" className="text-purple-400/35">
                          ·
                        </span>
                        <span className="font-mono text-purple-300/75 tabular-nums">
                          {formatDueDateLabel(card, now)}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={topic.deleteLocked || card.reps === 0}
                          onClick={() => onRequestResetMaskCard(card, topic)}
                          title={
                            topic.deleteLocked
                              ? 'Unlock topic Delete-Lock to reset card'
                              : 'Reset this card back to New'
                          }
                          aria-label={`Reset ${cleanCardLabel}`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-purple-300/12 text-purple-200 hover:border-purple-400/40 hover:bg-purple-500/15 disabled:cursor-not-allowed disabled:opacity-30"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={topic.deleteLocked}
                          onClick={() => onRequestDeleteMaskCard(card, topic)}
                          title={
                            topic.deleteLocked
                              ? 'Unlock topic Delete-Lock to delete card'
                              : 'Delete this occlusion mask card'
                          }
                          aria-label={`Delete ${cleanCardLabel}`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-purple-300/12 text-rose-300 hover:border-rose-400/45 hover:bg-rose-500/15 disabled:cursor-not-allowed disabled:opacity-30"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderDeckNodes = (parentId: string | null, depth: number): React.ReactNode => {
    const children = childrenByParent.get(parentId) ?? [];
    return children.map((deck) => {
      const subDecks = childrenByParent.get(deck.id) ?? [];
      const directTopics = topicsByDeckId.get(deck.id) ?? [];
      const hasExpandable = subDecks.length > 0 || directTopics.length > 0;
      const isCollapsed = collapsedDeckIds.has(deck.id);

      const counts = computeDeckTreeMaskCounts(deck.id, decks, maskCards, now);
      const readyCount = counts.newCount + counts.learningCount + counts.dueCount;
      // Unlimited recursive nesting (Subject -> Chapter -> Sub-Chapter -> Topic -> Masks)
      const indentPx = Math.min(depth, 8) * 18;
      const menuKey = `deck:${deck.id}`;
      const isMenuOpen = openMenuKey === menuKey;

      return (
        <div key={deck.id} className="space-y-1.5">
          {/* Ultra-Minimalist Deck / Chapter Row: Arrow, Title, Blue/Red/Green Counters, Study, ⋮ Menu */}
          <div
            style={{ marginLeft: indentPx > 0 ? `${indentPx}px` : undefined }}
            className={`relative flex flex-col gap-2.5 rounded-xl border px-3.5 py-3 transition-colors sm:flex-row sm:items-center sm:justify-between ${
              depth === 0
                ? 'sq-rank-surface hover:border-pink-400/50'
                : 'sq-rank-surface-deep border-l-2 border-purple-300/12 border-l-purple-400/50 hover:border-purple-400/45'
            } ${isMenuOpen ? 'z-30' : 'z-0'}`}
          >
            <div className="flex min-w-0 flex-1 items-center gap-2">
              {hasExpandable ? (
                <button
                  type="button"
                  onClick={() => toggleDeckCollapse(deck.id)}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm text-purple-300/90 transition-colors hover:bg-purple-400/15 hover:text-white"
                  aria-label={isCollapsed ? `Expand ${deck.name}` : `Collapse ${deck.name}`}
                >
                  <span aria-hidden="true" className="font-mono leading-none">
                    {isCollapsed ? '▸' : '▾'}
                  </span>
                </button>
              ) : (
                <span
                  aria-hidden="true"
                  className="flex h-8 w-8 shrink-0 items-center justify-center font-mono text-sm leading-none text-purple-400/35"
                >
                  ▸
                </span>
              )}

              <h3 className="truncate text-sm font-bold text-white sm:text-base" title={deck.name}>
                {deck.name}
              </h3>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 sm:justify-end">
              {renderAnkiCounters(counts)}

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={readyCount === 0}
                  onClick={() => onStudyDeck(deck.id)}
                  className="flex h-9 items-center gap-1.5 rounded-lg bg-gradient-to-r from-pink-600 to-rose-500 px-3.5 text-xs font-bold text-white shadow-[0_0_14px_rgba(236,72,153,0.26)] transition-all hover:from-pink-500 hover:to-rose-400 disabled:cursor-not-allowed disabled:opacity-35 whitespace-nowrap shrink-0"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  {readyCount > 0 ? 'Study' : 'Caught Up'}
                </button>

                <div className="relative" ref={isMenuOpen ? menuContainerRef : undefined}>
                  <button
                    type="button"
                    onClick={() => setOpenMenuKey(isMenuOpen ? null : menuKey)}
                    aria-label={`More actions for ${deck.name}`}
                    aria-expanded={isMenuOpen}
                    aria-haspopup="menu"
                    className={`flex h-9 w-9 items-center justify-center rounded-lg border transition-colors shrink-0 ${
                      isMenuOpen
                        ? 'border-pink-400/60 bg-pink-500/20 text-pink-200'
                        : 'border-purple-300/15 bg-[#231738] text-purple-200 hover:border-purple-400/40 hover:bg-[#31214f] hover:text-white'
                    }`}
                  >
                    <MoreVertical className="h-4 w-4" />
                  </button>

                  {isMenuOpen && (
                    <div
                      role="menu"
                      className="absolute right-0 top-10 z-50 w-56 rounded-xl border border-pink-500/30 bg-[#1a112b] p-1.5 shadow-[0_18px_42px_rgba(0,0,0,0.72)]"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setOpenMenuKey(null);
                          setDetailsTarget({ kind: 'deck', deck });
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-purple-100 transition-colors hover:bg-purple-500/20 hover:text-white"
                      >
                        <Info className="h-3.5 w-3.5 text-sky-300" />
                        Details
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setOpenMenuKey(null);
                          setOptionsModalDeck(deck);
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-purple-100 transition-colors hover:bg-purple-500/20 hover:text-white"
                      >
                        <span className="flex items-center gap-2.5">
                          <SlidersHorizontal className="h-3.5 w-3.5 text-pink-400" />
                          Deck Options
                        </span>
                        {resolveEffectiveDeckOptions(deck.id, decks, settings)
                          .hasAnyCustomOverride && (
                          <span className="font-mono text-[10px] font-bold text-pink-300">
                            CUSTOM
                          </span>
                        )}
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setOpenMenuKey(null);
                          onCreateDeck(deck.id);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-purple-100 transition-colors hover:bg-purple-500/20 hover:text-white"
                      >
                        <FolderPlus className="h-3.5 w-3.5 text-purple-300" />
                        + Add Sub-Deck / Chapter
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setOpenMenuKey(null);
                          onSliceIntoDeck(deck.id);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-pink-200 transition-colors hover:bg-pink-500/15 hover:text-white"
                      >
                        <Scissors className="h-3.5 w-3.5 text-pink-400" />
                        Slice Document Here
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setOpenMenuKey(null);
                          onEditDeck(deck);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-purple-100 transition-colors hover:bg-purple-500/20 hover:text-white"
                      >
                        <Pencil className="h-3.5 w-3.5 text-purple-300" />
                        Rename
                      </button>

                      <div className="my-1 border-t border-purple-300/10" />

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => onToggleDeckLock(deck)}
                        className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-purple-100 transition-colors hover:bg-purple-500/20 hover:text-white"
                      >
                        <span className="flex items-center gap-2.5">
                          {deck.deleteLocked ? (
                            <ShieldCheck className="h-3.5 w-3.5 text-purple-300" />
                          ) : (
                            <ShieldOff className="h-3.5 w-3.5 text-pink-400" />
                          )}
                          Delete-Lock
                        </span>
                        <span
                          className={`font-mono text-[10px] font-bold ${
                            deck.deleteLocked ? 'text-purple-300' : 'text-pink-300'
                          }`}
                        >
                          {deck.deleteLocked ? 'ON' : 'OFF'}
                        </span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        disabled={deck.deleteLocked}
                        onClick={() => {
                          setOpenMenuKey(null);
                          onRequestDeleteDeck(deck);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-rose-300 transition-colors hover:bg-rose-500/15 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{deck.deleteLocked ? 'Delete (Unlock first)' : 'Delete'}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Expanded Unlimited Nested Sub-Decks / Chapters + Direct Topic Rows */}
          {hasExpandable && !isCollapsed && (
            <div className="space-y-1.5">
              {subDecks.length > 0 && renderDeckNodes(deck.id, depth + 1)}
              {directTopics.map((topic) => renderTopicRow(topic, Math.min(depth + 1, 9) * 18))}
            </div>
          )}
        </div>
      );
    });
  };

  const unassignedReady =
    unassignedCounts.newCount + unassignedCounts.learningCount + unassignedCounts.dueCount;

  return (
    <section aria-labelledby="decks-heading" className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="decks-heading" className="text-lg font-bold text-white sm:text-xl">
          Decks
        </h2>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onUploadDocument}
            disabled={importing}
            className="flex h-9 items-center gap-1.5 rounded-xl border border-purple-400/25 bg-[#1f1533] px-3 text-xs font-semibold text-purple-100 transition-colors hover:border-pink-400/45 hover:bg-[#2c1e47] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <FilePlus2 className="h-3.5 w-3.5 text-pink-400" />
            Upload &amp; Slice
          </button>

          <button
            type="button"
            onClick={() => onCreateDeck(null)}
            className="flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-pink-600 to-rose-500 px-3.5 text-xs font-bold text-white shadow-[0_0_16px_rgba(236,72,153,0.28)] transition-all hover:from-pink-500 hover:to-rose-400 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Create Subject
          </button>
        </div>
      </div>

      {decks.length === 0 ? (
        <div className="sq-rank-surface rounded-2xl border p-8 text-center">
          <BookOpen className="mx-auto h-9 w-9 text-pink-400/80" />
          <h3 className="mt-3 text-base font-bold text-white">Create your first Subject Deck</h3>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-purple-300/80">
            Build clean Subject → Chapter → Topic hierarchies, or upload a document to slice
            topics directly into any level.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => onCreateDeck(null)}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-gradient-to-r from-pink-600 to-rose-500 px-5 text-sm font-bold text-white shadow-[0_0_18px_rgba(236,72,153,0.3)] transition-all hover:from-pink-500 hover:to-rose-400"
            >
              <Plus className="h-4 w-4" />
              Create Subject
            </button>
            <button
              type="button"
              onClick={onUploadDocument}
              disabled={importing}
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-purple-400/30 bg-[#231738] px-4 text-sm font-semibold text-purple-100 hover:bg-[#31214f] disabled:opacity-50"
            >
              <FilePlus2 className="h-4 w-4 text-pink-400" />
              Upload Document
            </button>
            <button
              type="button"
              onClick={onLoadSampleDocument}
              disabled={importing}
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-purple-400/20 px-4 text-xs font-semibold text-purple-200 hover:bg-purple-500/15 disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4 text-purple-300" />
              Try Sample Study Guide
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">{renderDeckNodes(null, 0)}</div>
      )}

      {/* Unassigned Topics Collapsible Group */}
      {unassignedTopics.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <div className="sq-rank-surface-deep flex flex-col gap-2.5 rounded-xl border border-dashed border-purple-400/25 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setUnassignedCollapsed((prev) => !prev)}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-purple-300/80 hover:bg-purple-400/15 hover:text-white"
                aria-label={unassignedCollapsed ? 'Expand Unassigned Topics' : 'Collapse Unassigned Topics'}
              >
                {unassignedCollapsed ? (
                  <ChevronRight className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </button>
              <h3 className="truncate text-sm font-bold text-purple-100">Unassigned Topics</h3>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 sm:justify-end">
              {renderAnkiCounters(unassignedCounts)}

              <button
                type="button"
                disabled={unassignedReady === 0}
                onClick={() => onStudyDeck(null)}
                className="flex h-9 items-center gap-1.5 rounded-lg border border-pink-400/40 bg-pink-500/15 px-3.5 text-xs font-bold text-pink-200 transition-colors hover:bg-pink-500/25 disabled:opacity-40 whitespace-nowrap"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                {unassignedReady > 0 ? 'Study' : 'Caught Up'}
              </button>
            </div>
          </div>

          {!unassignedCollapsed && (
            <div className="space-y-1.5">
              {unassignedTopics.map((topic) => renderTopicRow(topic, 18))}
            </div>
          )}
        </div>
      )}

      {/* Clean Deck / Topic Details Popup Modal (opened from ⋮ -> Details) */}
      {detailsTarget && detailsMetrics && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#07040d]/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="item-details-title"
          onClick={() => setDetailsTarget(null)}
        >
          <div
            className="sq-rank-surface w-full max-w-md rounded-2xl border p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-pink-300/90">
                  {detailsTarget.kind === 'deck' ? 'Deck Details' : 'Topic Details'}
                </p>
                <h3
                  id="item-details-title"
                  className="mt-0.5 truncate text-lg font-extrabold text-white"
                  title={detailsMetrics.title}
                >
                  {detailsMetrics.title}
                </h3>
                <p className="mt-0.5 truncate text-xs text-purple-300/75">
                  {detailsMetrics.pathLabel}
                  {detailsTarget.kind === 'deck'
                    ? ` · ${detailsMetrics.topicCount} ${
                        detailsMetrics.topicCount === 1 ? 'topic' : 'topics'
                      }`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailsTarget(null)}
                aria-label="Close details"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-purple-300/80 hover:bg-purple-400/15 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* 4 Clean Detail Metrics */}
            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-purple-300/12 bg-[#0f0a19]/85 p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-purple-300/75">
                  <Layers className="h-3.5 w-3.5 text-pink-400" />
                  Total Cards
                </div>
                <p className="mt-1.5 font-mono text-xl font-extrabold text-white tabular-nums">
                  {detailsMetrics.counts.totalCount}
                </p>
              </div>

              <div className="rounded-xl border border-purple-300/12 bg-[#0f0a19]/85 p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-purple-300/75">
                  <Clock className="h-3.5 w-3.5 text-purple-300" />
                  Time Spent
                </div>
                <p className="mt-1.5 font-mono text-xl font-extrabold text-white tabular-nums">
                  {formatStudyDuration(detailsMetrics.timeMs)}
                </p>
              </div>

              <div className="rounded-xl border border-purple-300/12 bg-[#0f0a19]/85 p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-purple-300/75">
                  <Activity className="h-3.5 w-3.5 text-emerald-400" />
                  Average Recall %
                </div>
                <p
                  className={`mt-1.5 font-mono text-xl font-extrabold tabular-nums ${
                    detailsMetrics.avgRetentionPct === null
                      ? 'text-purple-200'
                      : detailsMetrics.avgRetentionPct < 85
                      ? 'text-rose-300'
                      : 'text-emerald-300'
                  }`}
                >
                  {detailsMetrics.avgRetentionPct !== null
                    ? `${detailsMetrics.avgRetentionPct}%`
                    : '—'}
                </p>
              </div>

              <div className="rounded-xl border border-purple-300/12 bg-[#0f0a19]/85 p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-purple-300/75">
                  <Gauge className="h-3.5 w-3.5 text-amber-300" />
                  Difficulty
                </div>
                <p className="mt-1.5 font-mono text-xl font-extrabold text-amber-200 tabular-nums">
                  {detailsMetrics.avgDifficulty !== null
                    ? `${detailsMetrics.avgDifficulty.toFixed(1)}/10`
                    : '—'}
                </p>
              </div>
            </div>

            {/* Classic Anki Queue Breakdown Strip */}
            <div className="mt-3 flex items-center justify-between rounded-xl border border-purple-300/10 bg-[#0f0a19]/70 px-3.5 py-2.5 text-xs">
              <span className="text-purple-300/75">Queue Breakdown</span>
              {renderAnkiCounters(detailsMetrics.counts)}
            </div>

            {/* Tucked Management Actions Inside ⋮ -> Details */}
            <div className="mt-4 grid grid-cols-2 gap-2 border-t border-purple-300/10 pt-4">
              {detailsTarget.kind === 'deck' ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const d = detailsTarget.deck;
                      setDetailsTarget(null);
                      onCreateDeck(d.id);
                    }}
                    className="flex h-9 items-center justify-center gap-1.5 rounded-xl border border-purple-300/15 bg-[#120b20] px-3 text-xs font-semibold text-purple-100 transition-colors hover:border-purple-400/45 hover:bg-[#231738]"
                  >
                    <FolderPlus className="h-3.5 w-3.5 text-purple-300" />
                    Add Sub-Deck
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const d = detailsTarget.deck;
                      setDetailsTarget(null);
                      onSliceIntoDeck(d.id);
                    }}
                    className="flex h-9 items-center justify-center gap-1.5 rounded-xl border border-pink-400/30 bg-pink-500/12 px-3 text-xs font-semibold text-pink-200 transition-colors hover:bg-pink-500/22"
                  >
                    <Scissors className="h-3.5 w-3.5 text-pink-400" />
                    Slice Here
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const d = detailsTarget.deck;
                      setDetailsTarget(null);
                      setOptionsModalDeck(d);
                    }}
                    className="col-span-2 flex h-9 items-center justify-center gap-1.5 rounded-xl border border-pink-400/35 bg-pink-500/12 px-3 text-xs font-semibold text-pink-200 transition-colors hover:bg-pink-500/22"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5 text-pink-400" />
                    Deck Options (Retention &amp; Daily Limits)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const d = detailsTarget.deck;
                      setDetailsTarget(null);
                      onEditDeck(d);
                    }}
                    className="flex h-9 items-center justify-center gap-1.5 rounded-xl border border-purple-300/15 bg-[#120b20] px-3 text-xs font-semibold text-purple-100 transition-colors hover:border-purple-400/45 hover:bg-[#231738]"
                  >
                    <Pencil className="h-3.5 w-3.5 text-purple-300" />
                    Rename
                  </button>
                  <button
                    type="button"
                    disabled={detailsTarget.deck.deleteLocked}
                    onClick={() => {
                      const d = detailsTarget.deck;
                      setDetailsTarget(null);
                      onRequestDeleteDeck(d);
                    }}
                    className="flex h-9 items-center justify-center gap-1.5 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 text-xs font-semibold text-rose-300 transition-colors hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {detailsTarget.deck.deleteLocked ? 'Locked' : 'Delete'}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const t = detailsTarget.topic;
                      setDetailsTarget(null);
                      onEditMasks(t.id);
                    }}
                    className="flex h-9 items-center justify-center gap-1.5 rounded-xl border border-pink-400/30 bg-pink-500/12 px-3 text-xs font-semibold text-pink-200 transition-colors hover:bg-pink-500/22"
                  >
                    <Layers className="h-3.5 w-3.5 text-pink-400" />
                    Edit Masks
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const t = detailsTarget.topic;
                      setDetailsTarget(null);
                      startTopicRename(t);
                    }}
                    className="flex h-9 items-center justify-center gap-1.5 rounded-xl border border-purple-300/15 bg-[#120b20] px-3 text-xs font-semibold text-purple-100 transition-colors hover:border-purple-400/45 hover:bg-[#231738]"
                  >
                    <Pencil className="h-3.5 w-3.5 text-purple-300" />
                    Rename
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleTopicLock(detailsTarget.topic)}
                    className="flex h-9 items-center justify-center gap-1.5 rounded-xl border border-purple-300/15 bg-[#120b20] px-3 text-xs font-semibold text-purple-100 transition-colors hover:border-purple-400/45 hover:bg-[#231738]"
                  >
                    {detailsTarget.topic.deleteLocked ? (
                      <ShieldCheck className="h-3.5 w-3.5 text-purple-300" />
                    ) : (
                      <ShieldOff className="h-3.5 w-3.5 text-pink-400" />
                    )}
                    Lock: {detailsTarget.topic.deleteLocked ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    disabled={detailsTarget.topic.deleteLocked}
                    onClick={() => {
                      const t = detailsTarget.topic;
                      setDetailsTarget(null);
                      onRequestDeleteTopic(t);
                    }}
                    className="flex h-9 items-center justify-center gap-1.5 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 text-xs font-semibold text-rose-300 transition-colors hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {detailsTarget.topic.deleteLocked ? 'Locked' : 'Delete'}
                  </button>
                </>
              )}
            </div>

            <div className="mt-4 flex items-center justify-end gap-2">
              {detailsMetrics.readyCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const target = detailsTarget;
                    setDetailsTarget(null);
                    if (target.kind === 'deck') onStudyDeck(target.deck.id);
                    else onStudyTopic(target.topic);
                  }}
                  className="flex h-10 items-center gap-1.5 rounded-xl bg-gradient-to-r from-pink-600 to-rose-500 px-4 text-xs font-bold text-white shadow-[0_0_16px_rgba(236,72,153,0.28)] hover:from-pink-500 hover:to-rose-400"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  Study Now
                </button>
              )}
              <button
                type="button"
                onClick={() => setDetailsTarget(null)}
                className="h-10 rounded-xl border border-purple-300/15 px-4 text-xs font-semibold text-purple-100 hover:bg-purple-400/10"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Per-Deck Study Options Modal (Target Retention %, Daily New & Review Limits) */}
      {optionsModalDeck && (
        <DeckOptionsModal
          deck={optionsModalDeck}
          decks={decks}
          settings={settings}
          onSave={onUpdateDeckOptions}
          onClose={() => setOptionsModalDeck(null)}
        />
      )}
    </section>
  );
};
