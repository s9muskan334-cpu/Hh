import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Eye,
  EyeOff,
  Flame,
  Layers,
  Minus,
  Plus,
  Snowflake,
  Sparkles,
  Swords,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  appendReviewLog,
  createId,
  deleteReviewLogById,
  updateMaskCard,
} from '../lib/db';
import {
  applyFsrsStateToMaskCard,
  buildDeckMaskQueue,
  computeCountsForMaskCards,
  getDeckFullPath,
  maskCardToFsrsState,
  previewAllRatings,
  resolveEffectiveDeckOptions,
  scheduleFsrsRating,
} from '../lib/fsrs';
import { computeDailyTreeProgress } from '../lib/heatmap';
import {
  computeCardXpGain,
  getComboMultiplier,
  getDailyRankProgress,
  isRankUnlocked,
  resolveActiveRankTheme,
} from '../lib/ranks';
import {
  playAgainThud,
  playGoodEasyChime,
  playHardTone,
  playRankUpFanfare,
  playTileRevealClick,
  playUndoChime,
} from '../lib/soundFx';
import type {
  AppSettings,
  Deck,
  FsrsRating,
  MaskCard,
  OcclusionMask,
  Point2D,
  ReviewLog,
  TopicSlice,
} from '../types/models';
import { RankHeaderWidget } from './RankCrestBar';

interface StudySessionViewProps {
  deckId: string | null;
  topicId?: string;
  customMaskIds?: string[];
  customTitle?: string;
  isBossRush?: boolean;
  xpMultiplier?: number;
  decks: Deck[];
  allTopics: TopicSlice[];
  allMaskCards: MaskCard[];
  reviewLogs: ReviewLog[];
  settings: AppSettings;
  onMaskCardReviewed: (updated: MaskCard, log: ReviewLog) => void;
  onMaskCardUndone: (restored: MaskCard, removedLogId: string) => void;
  onSeasonXpDelta: (delta: number) => void;
  onToggleSoundMuted: () => void;
  onEditMasks: (topicId: string) => void;
  onExit: () => void;
}

interface UndoEntry {
  previousCard: MaskCard;
  reviewLogId: string;
  previousQueue: MaskCard[];
  previousDeferred: MaskCard[];
  previousActiveTopicId: string | null;
  previousClearedRatings: Record<string, FsrsRating>;
  previousSessionStats: {
    reviewed: number;
    again: number;
    hard: number;
    good: number;
    easy: number;
  };
  previousComboStreak: number;
  xpEarnedDelta: number;
}

const SVG_BASE_WIDTH = 1000;
const SHORT_STEP_REQUEUE_MS = 20 * 60 * 1000; // Re-queue 1m / 6m / 10m learning cards for a follow-up pass after clearing the board

function getTriangleCentroid(pts: [Point2D, Point2D, Point2D]): Point2D {
  return {
    x: (pts[0].x + pts[1].x + pts[2].x) / 3,
    y: (pts[0].y + pts[1].y + pts[2].y) / 3,
  };
}

function getMaskCenter(mask: OcclusionMask, svgHeight: number): { cx: number; cy: number } {
  if (mask.type === 'rect') {
    return {
      cx: (mask.x + mask.width / 2) * SVG_BASE_WIDTH,
      cy: (mask.y + mask.height / 2) * svgHeight,
    };
  }
  const centroid = getTriangleCentroid(mask.points);
  return {
    cx: centroid.x * SVG_BASE_WIDTH,
    cy: centroid.y * svgHeight,
  };
}

const CRITICAL_SPARK_VECTORS: ReadonlyArray<{ dx: number; dy: number; r: number }> = [
  { dx: 0, dy: -56, r: 4.5 },
  { dx: 38, dy: -44, r: 4 },
  { dx: 58, dy: -10, r: 4.5 },
  { dx: 46, dy: 34, r: 3.8 },
  { dx: 14, dy: 56, r: 4.2 },
  { dx: -24, dy: 52, r: 3.8 },
  { dx: -52, dy: 26, r: 4.4 },
  { dx: -56, dy: -16, r: 4 },
  { dx: -36, dy: -48, r: 4.2 },
  { dx: 18, dy: -32, r: 3.2 },
];

export const StudySessionView: React.FC<StudySessionViewProps> = ({
  deckId,
  topicId,
  customMaskIds,
  customTitle,
  isBossRush = false,
  xpMultiplier = 1,
  decks,
  allTopics,
  allMaskCards,
  reviewLogs,
  settings,
  onMaskCardReviewed,
  onMaskCardUndone,
  onSeasonXpDelta,
  onToggleSoundMuted,
  onEditMasks,
  onExit,
}) => {
  const isCustomDrill = Array.isArray(customMaskIds) && customMaskIds.length > 0;
  const soundMuted = settings.soundMuted;
  const effectiveXpMultiplier = isBossRush ? Math.max(2, xpMultiplier) : xpMultiplier;

  const sessionDeckOptions = useMemo(
    () => resolveEffectiveDeckOptions(deckId, decks, settings),
    [deckId, decks, settings]
  );

  const deckTitle = useMemo(() => {
    if (customTitle) return customTitle;
    if (isCustomDrill) return 'Weak Cards Drill';
    return deckId === null ? 'Unassigned Topics' : getDeckFullPath(deckId, decks);
  }, [customTitle, isCustomDrill, deckId, decks]);

  const topicsById = useMemo(
    () => new Map(allTopics.map((t) => [t.id, t])),
    [allTopics]
  );

  // Active per-mask queue of due cards in this session (Authentic Anki priority: Red Wrong/Learning -> Green Due -> Blue New)
  const [queue, setQueue] = useState<MaskCard[]>(() => {
    if (Array.isArray(customMaskIds) && customMaskIds.length > 0) {
      const byId = new Map(allMaskCards.map((c) => [c.id, c]));
      return customMaskIds
        .map((id) => byId.get(id))
        .filter((c): c is MaskCard => Boolean(c && topicsById.has(c.topicId)));
    }
    const effective = resolveEffectiveDeckOptions(deckId, decks, settings);
    return buildDeckMaskQueue(deckId, decks, allTopics, allMaskCards, Date.now(), {
      dailyNewLimit: effective.dailyNewLimit,
      dailyReviewLimit: effective.dailyReviewLimit,
      cardOrder: settings.cardOrder,
      newCardPosition: settings.newCardPosition,
      reviewLogs,
      topicId,
    });
  });

  // Short-step learning cards (1m / 6m / 10m) waiting for their follow-up pass
  // so already-rated tiles stay uncovered/cleared while you finish clearing the current board.
  const [deferredLearning, setDeferredLearning] = useState<MaskCard[]>([]);

  // Currently active topic board ID (stays stable until every due tile on this board is cleared)
  const [activeTopicId, setActiveTopicId] = useState<string | null>(() => queue[0]?.topicId ?? null);

  // Free-choice board state
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [dissolvingCardId, setDissolvingCardId] = useState<string | null>(null);
  const [clearedRatingsById, setClearedRatingsById] = useState<Record<string, FsrsRating>>({});
  const [peekAll, setPeekAll] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [ratingBusy, setRatingBusy] = useState(false);
  const [sessionStats, setSessionStats] = useState({
    reviewed: 0,
    again: 0,
    hard: 0,
    good: 0,
    easy: 0,
  });
  const [undoStack, setUndoStack] = useState<UndoEntry[]>([]);
  const [comboStreak, setComboStreak] = useState(0);
  const [lastXpToast, setLastXpToast] = useState<{
    key: number;
    xp: number;
    redBonus?: boolean;
    rankUpName?: string;
  } | null>(null);
  const [criticalSpark, setCriticalSpark] = useState<{
    key: number;
    topicId: string;
    cx: number;
    cy: number;
    isClutch?: boolean;
  } | null>(null);
  const [selectedResponseTimeMs, setSelectedResponseTimeMs] = useState<number | null>(null);
  const [naturalDims, setNaturalDims] = useState<{ width: number; height: number } | null>(null);

  const tilePointerDownRef = useRef<{ x: number; y: number; maskId: string } | null>(null);
  const dissolveTimerRef = useRef<number | null>(null);
  const xpToastTimerRef = useRef<number | null>(null);
  const sparkTimerRef = useRef<number | null>(null);
  const cardStudyStartRef = useRef<number>(Date.now());
  const promptReadyAtRef = useRef<number>(Date.now());

  const personalPaceFactor = settings.personalPaceFactor ?? 1.0;

  // Live Daily Reset Rank Climb (evolves Bronze -> Silver -> Gold -> Platinum -> Diamond -> Heroic during the session)
  const dailyTreeProgress = useMemo(
    () => computeDailyTreeProgress(allMaskCards, reviewLogs, Date.now()),
    [allMaskCards, reviewLogs]
  );
  const dailyRank = useMemo(
    () => getDailyRankProgress(dailyTreeProgress),
    [dailyTreeProgress]
  );

  const comboMultiplier = getComboMultiplier(comboStreak);
  const boardTheme = useMemo(
    () => resolveActiveRankTheme(settings.themeOverride, dailyRank.tier.id),
    [settings.themeOverride, dailyRank.tier.id]
  );
  const criticalSparksUnlocked =
    boardTheme.hasGoldRevealSparks || dailyRank.tierIndex >= 2;
  const flameBorderActive =
    (dailyRank.tierIndex >= 4 || isRankUnlocked(settings.seasonXp, 'diamond')) &&
    comboMultiplier === 5;

  // Determine the active Topic Slice board
  const currentTopic = activeTopicId ? topicsById.get(activeTopicId) ?? null : null;

  // All due MaskCards currently covered & playable on the active Topic Slice board
  const activeBoardCards = useMemo(() => {
    if (!activeTopicId) return [];
    return queue.filter((c) => c.topicId === activeTopicId);
  }, [queue, activeTopicId]);

  const activeBoardCardMap = useMemo(
    () => new Map(activeBoardCards.map((c) => [c.id, c])),
    [activeBoardCards]
  );

  const selectedCard = selectedCardId ? activeBoardCardMap.get(selectedCardId) ?? null : null;

  // Manage object URL keyed by activeTopicId so image never reloads while clearing tiles on the same board
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const loadedTopicIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!currentTopic) {
      loadedTopicIdRef.current = null;
      setImageUrl(null);
      setNaturalDims(null);
      return;
    }

    if (loadedTopicIdRef.current === currentTopic.id) {
      return;
    }

    loadedTopicIdRef.current = currentTopic.id;
    setNaturalDims(
      currentTopic.imageWidth > 0 && currentTopic.imageHeight > 0
        ? { width: currentTopic.imageWidth, height: currentTopic.imageHeight }
        : null
    );
    const url = URL.createObjectURL(currentTopic.imageBlob);
    setImageUrl(url);
    promptReadyAtRef.current = Date.now();
    cardStudyStartRef.current = Date.now();

    return () => {
      URL.revokeObjectURL(url);
      loadedTopicIdRef.current = null;
    };
  }, [currentTopic?.id, currentTopic?.imageBlob, currentTopic?.imageWidth, currentTopic?.imageHeight]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (dissolveTimerRef.current !== null) {
        window.clearTimeout(dissolveTimerRef.current);
      }
      if (xpToastTimerRef.current !== null) {
        window.clearTimeout(xpToastTimerRef.current);
      }
      if (sparkTimerRef.current !== null) {
        window.clearTimeout(sparkTimerRef.current);
      }
    };
  }, []);

  const effectiveWidth = naturalDims?.width ?? currentTopic?.imageWidth ?? 1000;
  const effectiveHeight = naturalDims?.height ?? currentTopic?.imageHeight ?? 1000;

  const svgHeight = useMemo(() => {
    if (effectiveWidth <= 0) return 1000;
    return Math.max(100, Math.round((effectiveHeight / effectiveWidth) * SVG_BASE_WIDTH));
  }, [effectiveWidth, effectiveHeight]);

  // Live Anki queue counters across both immediate queue & deferred short-step learning cards
  const queueCounts = useMemo(
    () => computeCountsForMaskCards([...queue, ...deferredLearning], Date.now()),
    [queue, deferredLearning]
  );

  // Resolve per-deck Target Retention % (inheriting from parent deck(s) -> global default)
  const selectedTargetRetention = useMemo(() => {
    if (!selectedCard) return sessionDeckOptions.targetRetention;
    return resolveEffectiveDeckOptions(selectedCard.deckId ?? deckId, decks, settings).targetRetention;
  }, [selectedCard, deckId, decks, settings, sessionDeckOptions.targetRetention]);

  // Live dynamic FSRS-5 previews for the 4 Anki rating buttons (includes per-deck retention, response-time & personalPaceFactor adaptation)
  const ratingPreviews = useMemo(() => {
    if (!selectedCard) return null;
    return previewAllRatings(
      maskCardToFsrsState(selectedCard),
      Date.now(),
      selectedTargetRetention,
      {
        responseTimeMs: selectedResponseTimeMs ?? undefined,
        personalPaceFactor,
      }
    );
  }, [selectedCard, selectedTargetRetention, selectedResponseTimeMs, personalPaceFactor]);

  // Reveal any chosen covered mystery tile with the crisp neon shatter dissolve animation + tactile synth click
  const handleSelectTile = useCallback(
    (maskId: string) => {
      if (!activeBoardCardMap.has(maskId) || ratingBusy) return;

      // Tapping the already-selected uncovered tile re-seals it and hides the rating bar
      if (selectedCardId === maskId) {
        setSelectedCardId(null);
        setSelectedResponseTimeMs(null);
        return;
      }

      const now = Date.now();
      const capturedResponseMs = Math.max(250, Math.min(120_000, now - promptReadyAtRef.current));
      setSelectedResponseTimeMs(capturedResponseMs);

      if (dissolveTimerRef.current !== null) {
        window.clearTimeout(dissolveTimerRef.current);
        dissolveTimerRef.current = null;
      }

      playTileRevealClick(soundMuted);

      // Gold+ Rank Evolution: Fire golden tile-reveal sparks around the tapped mystery tile
      if (criticalSparksUnlocked && currentTopic) {
        const tappedMask = currentTopic.masks.find((m) => m.id === maskId);
        if (tappedMask) {
          const center = getMaskCenter(tappedMask, svgHeight);
          if (sparkTimerRef.current !== null) {
            window.clearTimeout(sparkTimerRef.current);
          }
          setCriticalSpark({
            key: Date.now(),
            topicId: currentTopic.id,
            cx: center.cx,
            cy: center.cy,
          });
          sparkTimerRef.current = window.setTimeout(() => {
            setCriticalSpark(null);
            sparkTimerRef.current = null;
          }, 680);
        }
      }

      // Immediately start neon shatter dissolve on the tapped tile; if another tile was unrated & open, it re-seals cleanly
      setSelectedCardId(null);
      setDissolvingCardId(maskId);

      dissolveTimerRef.current = window.setTimeout(() => {
        dissolveTimerRef.current = null;
        setDissolvingCardId(null);
        setSelectedCardId(maskId);
      }, 250);
    },
    [
      activeBoardCardMap,
      ratingBusy,
      selectedCardId,
      soundMuted,
      criticalSparksUnlocked,
      currentTopic,
      svgHeight,
    ]
  );

  const handleRate = useCallback(
    async (rating: FsrsRating) => {
      if (!selectedCard || ratingBusy) return;
      setRatingBusy(true);
      try {
        const now = Date.now();
        const prevFsrs = maskCardToFsrsState(selectedCard);
        const responseTimeMs =
          selectedResponseTimeMs ??
          Math.max(250, Math.min(120_000, now - promptReadyAtRef.current));
        const outcome = scheduleFsrsRating(prevFsrs, rating, now, selectedTargetRetention, {
          responseTimeMs,
          personalPaceFactor,
        });
        const updatedCard = applyFsrsStateToMaskCard(selectedCard, outcome.nextState, now);

        await updateMaskCard(updatedCard);

        const elapsedStudyMs = Math.max(
          500,
          Math.min(180_000, now - cardStudyStartRef.current)
        );
        cardStudyStartRef.current = now;
        promptReadyAtRef.current = now;

        const reviewLog: ReviewLog = {
          id: createId(),
          cardId: selectedCard.id,
          topicId: selectedCard.topicId,
          maskId: selectedCard.id,
          maskIndex: selectedCard.maskIndex,
          deckId: selectedCard.deckId,
          rating,
          stateBefore: prevFsrs.state,
          previousStability: prevFsrs.stability,
          newStability: outcome.nextState.stability,
          previousDifficulty: prevFsrs.difficulty,
          newDifficulty: outcome.nextState.difficulty,
          stabilityBefore: prevFsrs.stability,
          difficultyBefore: prevFsrs.difficulty,
          stabilityAfter: outcome.nextState.stability,
          difficultyAfter: outcome.nextState.difficulty,
          elapsedDays: outcome.nextState.elapsedDays,
          scheduledDays: outcome.nextState.scheduledDays,
          predictedRetrievability: Number(outcome.predictedRetrievability.toFixed(4)),
          recalled: rating >= 2,
          responseTimeMs,
          durationMs: elapsedStudyMs,
          reviewedAt: now,
        };

        await appendReviewLog(reviewLog);
        onMaskCardReviewed(updatedCard, reviewLog);

        // Recall Combo Streak & Tactical Rank XP calculation
        const nextComboStreak =
          rating === 1 ? 0 : rating === 3 || rating === 4 ? comboStreak + 1 : comboStreak;
        const nextMultiplier = getComboMultiplier(nextComboStreak);
        const isRedLearningOrRelearning =
          selectedCard.state === 'learning' || selectedCard.state === 'relearning';
        const wasRedCard = isRedLearningOrRelearning || selectedCard.lapses > 0;
        const xpBreakdown = computeCardXpGain({
          rating,
          comboMultiplier: nextMultiplier,
          wasWeakOrRelearning: wasRedCard,
          sessionMultiplier: effectiveXpMultiplier,
        });
        const xpGain = xpBreakdown.totalXp;

        // Detect live Daily Rank Climb promotion (Bronze -> Silver -> Gold -> Platinum -> Diamond -> Heroic)
        const nextAllCards = allMaskCards.map((c) => (c.id === updatedCard.id ? updatedCard : c));
        const nextDailyTree = computeDailyTreeProgress(
          nextAllCards,
          [...reviewLogs, reviewLog],
          now
        );
        const nextDailyRank = getDailyRankProgress(nextDailyTree);
        const didRankUp = nextDailyRank.tierIndex > dailyRank.tierIndex;

        setComboStreak(nextComboStreak);
        onSeasonXpDelta(xpGain);

        // Background Micro-Reward — Clutch Recall Pulse:
        // Successfully rating a Red (learning / relearning) card Good or Easy triggers a crisp
        // golden spark burst AND a brief "CLUTCH" badge flash directly on that tile.
        const isClutchRecall = isRedLearningOrRelearning && rating >= 3;
        if (
          (isClutchRecall || (criticalSparksUnlocked && wasRedCard && rating >= 3)) &&
          currentTopic
        ) {
          const ratedMask = currentTopic.masks.find((m) => m.id === selectedCard.id);
          if (ratedMask) {
            const center = getMaskCenter(ratedMask, svgHeight);
            if (sparkTimerRef.current !== null) {
              window.clearTimeout(sparkTimerRef.current);
            }
            setCriticalSpark({
              key: now,
              topicId: currentTopic.id,
              cx: center.cx,
              cy: center.cy,
              isClutch: isClutchRecall,
            });
            sparkTimerRef.current = window.setTimeout(() => {
              setCriticalSpark(null);
              sparkTimerRef.current = null;
            }, isClutchRecall ? 920 : 680);
          }
        }

        if (xpToastTimerRef.current !== null) {
          window.clearTimeout(xpToastTimerRef.current);
        }
        setLastXpToast({
          key: now,
          xp: xpGain,
          redBonus: isClutchRecall || xpBreakdown.redBonusXp > 0,
          rankUpName: didRankUp ? nextDailyRank.tier.name : undefined,
        });
        xpToastTimerRef.current = window.setTimeout(() => {
          setLastXpToast(null);
          xpToastTimerRef.current = null;
        }, 1250);

        // Subtle tactical Web Audio SFX
        if (didRankUp) {
          playRankUpFanfare(soundMuted);
        } else if (rating === 1) {
          playAgainThud(soundMuted);
        } else if (rating === 2) {
          playHardTone(soundMuted);
        } else {
          playGoodEasyChime(soundMuted, rating === 4, nextMultiplier);
        }

        // Complete Snapshot Undo: deep clone the entire MaskCard object + session/combo/XP state
        const undoSnapshot: UndoEntry = {
          previousCard: {
            id: selectedCard.id,
            topicId: selectedCard.topicId,
            deckId: selectedCard.deckId,
            maskIndex: selectedCard.maskIndex,
            state: selectedCard.state,
            stability: selectedCard.stability,
            difficulty: selectedCard.difficulty,
            retrievability: selectedCard.retrievability,
            lapses: selectedCard.lapses,
            reps: selectedCard.reps,
            stepIndex: selectedCard.stepIndex,
            elapsedDays: selectedCard.elapsedDays,
            scheduledDays: selectedCard.scheduledDays,
            lastReviewAt: selectedCard.lastReviewAt,
            dueTimestamp: selectedCard.dueTimestamp,
            createdAt: selectedCard.createdAt,
            updatedAt: selectedCard.updatedAt,
          },
          reviewLogId: reviewLog.id,
          previousQueue: queue.map((c) => ({ ...c })),
          previousDeferred: deferredLearning.map((c) => ({ ...c })),
          previousActiveTopicId: activeTopicId,
          previousClearedRatings: { ...clearedRatingsById },
          previousSessionStats: { ...sessionStats },
          previousComboStreak: comboStreak,
          xpEarnedDelta: xpGain,
        };
        setUndoStack((prev) => [...prev.slice(-19), undoSnapshot]);

        setSessionStats((prev) => ({
          reviewed: prev.reviewed + 1,
          again: prev.again + (rating === 1 ? 1 : 0),
          hard: prev.hard + (rating === 2 ? 1 : 0),
          good: prev.good + (rating === 3 ? 1 : 0),
          easy: prev.easy + (rating === 4 ? 1 : 0),
        }));

        // Remove the rated card from the active playable queue
        const nextQueue = queue.filter((c) => c.id !== selectedCard.id);
        const shouldRequeue =
          outcome.intervalMs <= SHORT_STEP_REQUEUE_MS &&
          (outcome.nextState.state === 'learning' || outcome.nextState.state === 'relearning');

        const nextDeferred = shouldRequeue
          ? [...deferredLearning.filter((c) => c.id !== updatedCard.id), updatedCard]
          : deferredLearning.filter((c) => c.id !== updatedCard.id);

        // Hide the rating bar and mark this tile uncovered/cleared on the current board
        setSelectedCardId(null);
        setSelectedResponseTimeMs(null);
        setDissolvingCardId(null);

        const remainingOnCurrentBoard = nextQueue.filter((c) => c.topicId === activeTopicId);

        if (remainingOnCurrentBoard.length > 0) {
          // Stay on this Topic Slice board with the just-rated tile uncovered/cleared
          setQueue(nextQueue);
          setDeferredLearning(nextDeferred);
          setClearedRatingsById((prev) => ({ ...prev, [selectedCard.id]: rating }));
        } else if (nextQueue.length > 0) {
          // All due tiles on this board are cleared — advance smoothly to the next Topic Slice board
          setQueue(nextQueue);
          setDeferredLearning(nextDeferred);
          setActiveTopicId(nextQueue[0].topicId);
          setClearedRatingsById({});
          setPeekAll(false);
        } else if (nextDeferred.length > 0) {
          // Promote deferred short-step learning cards (1m / 6m / 10m) into the next puzzle pass
          const promoted = [...nextDeferred].sort((a, b) => a.dueTimestamp - b.dueTimestamp);
          setQueue(promoted);
          setDeferredLearning([]);
          setActiveTopicId(promoted[0].topicId);
          setClearedRatingsById({});
          setPeekAll(false);
        } else {
          // Every due and learning card is complete!
          setQueue([]);
          setDeferredLearning([]);
          setActiveTopicId(null);
          setClearedRatingsById({});
          setPeekAll(false);
        }
      } finally {
        setRatingBusy(false);
      }
    },
    [
      selectedCard,
      ratingBusy,
      selectedResponseTimeMs,
      selectedTargetRetention,
      personalPaceFactor,
      onMaskCardReviewed,
      comboStreak,
      effectiveXpMultiplier,
      allMaskCards,
      reviewLogs,
      dailyRank.tierIndex,
      criticalSparksUnlocked,
      currentTopic,
      svgHeight,
      onSeasonXpDelta,
      soundMuted,
      queue,
      deferredLearning,
      activeTopicId,
      clearedRatingsById,
      sessionStats,
    ]
  );

  // Complete Snapshot Undo: reverses the last rating, restores exact MaskCard + combo + XP, and re-covers the tile
  const handleUndo = useCallback(async () => {
    if (ratingBusy || undoStack.length === 0) return;
    const last = undoStack[undoStack.length - 1];
    setRatingBusy(true);
    try {
      await updateMaskCard(last.previousCard);
      await deleteReviewLogById(last.reviewLogId);
      onMaskCardUndone(last.previousCard, last.reviewLogId);
      if (last.xpEarnedDelta > 0) {
        onSeasonXpDelta(-last.xpEarnedDelta);
      }
      playUndoChime(soundMuted);

      if (dissolveTimerRef.current !== null) {
        window.clearTimeout(dissolveTimerRef.current);
        dissolveTimerRef.current = null;
      }

      setUndoStack((prev) => prev.slice(0, -1));
      setQueue(last.previousQueue);
      setDeferredLearning(last.previousDeferred);
      setActiveTopicId(last.previousActiveTopicId);
      setClearedRatingsById(last.previousClearedRatings);
      setSessionStats(last.previousSessionStats);
      setComboStreak(last.previousComboStreak);
      setSelectedCardId(null);
      setSelectedResponseTimeMs(null);
      setDissolvingCardId(null);
      setCriticalSpark(null);
      setPeekAll(false);
      setLastXpToast(null);
      cardStudyStartRef.current = Date.now();
      promptReadyAtRef.current = Date.now();
    } finally {
      setRatingBusy(false);
    }
  }, [ratingBusy, undoStack, onMaskCardUndone, onSeasonXpDelta, soundMuted]);

  // Keyboard shortcuts: 1 / 2 / 3 / 4 submit rating; Escape re-seals; Ctrl/Cmd+Z triggers Undo
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (ratingBusy) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && undoStack.length > 0) {
        e.preventDefault();
        handleUndo();
        return;
      }

      if (!selectedCard) return;

      if (e.key === '1') {
        e.preventDefault();
        handleRate(1);
      } else if (e.key === '2') {
        e.preventDefault();
        handleRate(2);
      } else if (e.key === '3') {
        e.preventDefault();
        handleRate(3);
      } else if (e.key === '4') {
        e.preventDefault();
        handleRate(4);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setSelectedCardId(null);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedCard, ratingBusy, handleRate, handleUndo, undoStack.length]);

  // Tap-vs-drag guard on any playable mystery tile (so scrolling/panning never triggers an accidental tap)
  const handleMaskPointerDown = (e: React.PointerEvent, maskId: string) => {
    if (!activeBoardCardMap.has(maskId)) return;
    tilePointerDownRef.current = { x: e.clientX, y: e.clientY, maskId };
  };

  const handleMaskPointerUp = (e: React.PointerEvent, maskId: string) => {
    if (!tilePointerDownRef.current) return;
    const down = tilePointerDownRef.current;
    tilePointerDownRef.current = null;
    if (down.maskId !== maskId) return;

    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    if (moved > 12) return;

    handleSelectTile(maskId);
  };

  const adjustZoom = (delta: number) => {
    setZoom((prev) => Math.round(Math.max(0.55, Math.min(2.2, prev + delta)) * 100) / 100);
  };

  // Paint non-selected tiles first, then currently selected tile LAST so its glowing border sits cleanly on top
  const orderedMasks = useMemo(() => {
    if (!currentTopic) return [];
    const others: OcclusionMask[] = [];
    let activeMask: OcclusionMask | null = null;
    for (const mask of currentTopic.masks) {
      if (mask.id === selectedCardId) {
        activeMask = mask;
      } else {
        others.push(mask);
      }
    }
    return activeMask ? [...others, activeMask] : others;
  }, [currentTopic, selectedCardId]);

  // --- Session Complete View ---
  if (!currentTopic || activeBoardCards.length === 0) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-transparent p-6 text-purple-50">
        <div className="sq-rank-surface w-full max-w-md rounded-2xl border p-8 text-center shadow-[0_24px_64px_rgba(0,0,0,0.65)]">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-pink-500/30 to-purple-500/30 text-pink-300 ring-1 ring-pink-400/45">
            <Award className="h-7 w-7" />
          </div>
          <p className="mt-4 font-mono text-xs font-semibold text-pink-400">
            Second Quest · Board Cleared
          </p>
          <h1 className="mt-1.5 text-2xl font-extrabold text-white">
            {sessionStats.reviewed > 0 ? 'Deck Cleared for Now!' : 'All Mystery Tiles Caught Up!'}
          </h1>
          <p className="mt-2 text-sm text-purple-200/80">
            {sessionStats.reviewed > 0
              ? `FSRS-5 has adapted every rated tile in ${deckTitle} individually based on your recall.`
              : `No tiles are currently due in ${deckTitle}. Draw occlusion masks in Mask Studio to generate new cards.`}
          </p>

          {sessionStats.reviewed > 0 && (
            <div className="mt-6 grid grid-cols-4 gap-2 rounded-xl border border-purple-300/12 bg-[#0f0a19] p-3 text-center">
              <div>
                <div className="font-mono text-base font-bold text-rose-400 tabular-nums">
                  {sessionStats.again}
                </div>
                <div className="text-[11px] text-purple-300/75">Again</div>
              </div>
              <div>
                <div className="font-mono text-base font-bold text-amber-300 tabular-nums">
                  {sessionStats.hard}
                </div>
                <div className="text-[11px] text-purple-300/75">Hard</div>
              </div>
              <div>
                <div className="font-mono text-base font-bold text-pink-400 tabular-nums">
                  {sessionStats.good}
                </div>
                <div className="text-[11px] text-purple-300/75">Good</div>
              </div>
              <div>
                <div className="font-mono text-base font-bold text-emerald-400 tabular-nums">
                  {sessionStats.easy}
                </div>
                <div className="text-[11px] text-purple-300/75">Easy</div>
              </div>
            </div>
          )}

          <div className="mt-6 flex flex-col gap-2.5">
            {undoStack.length > 0 && (
              <button
                type="button"
                disabled={ratingBusy}
                onClick={handleUndo}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-purple-400/30 bg-[#231738] px-4 text-sm font-semibold text-purple-100 transition-colors hover:border-pink-400/50 hover:bg-[#31214f] disabled:opacity-45"
              >
                <Undo2 className="h-4 w-4 text-pink-400" />
                Undo Last Rating
              </button>
            )}

            <button
              type="button"
              onClick={onExit}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-pink-600 to-rose-500 px-5 text-sm font-bold text-white shadow-[0_0_20px_rgba(236,72,153,0.3)] transition-all hover:from-pink-500 hover:to-rose-400"
            >
              <ArrowLeft className="h-4 w-4" />
              {isCustomDrill ? 'Back to Memory Curve' : 'Back to Decks'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden text-purple-50">
      {/* Clean Tactical Game-Board Header Bar */}
      <header className="sq-header-bar z-30 border-b backdrop-blur-md">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={onExit}
              className="flex h-11 min-w-[44px] items-center justify-center gap-1.5 rounded-xl border border-purple-300/15 bg-[#1f1533] px-3 text-sm font-medium text-purple-100 transition-colors hover:bg-[#2c1e47] whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">{isCustomDrill ? 'Curve' : 'Decks'}</span>
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-sm font-bold text-white sm:text-base max-w-[180px] md:max-w-[300px]">
                  {currentTopic.title}
                </h1>
                {isBossRush && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-amber-400/50 bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-amber-200 whitespace-nowrap shrink-0">
                    <Swords className="h-3 w-3 text-amber-300" />
                    BOSS RUSH · 2x XP
                  </span>
                )}
                {settings.freezeModeActive && (
                  <span
                    title="Freeze / Rest Mode is active — streak & schedule paused"
                    className="inline-flex items-center gap-1 rounded-md border border-sky-400/45 bg-sky-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-sky-200 whitespace-nowrap shrink-0"
                  >
                    <Snowflake className="h-3 w-3 text-sky-300" />
                    Rest Mode
                  </span>
                )}
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 text-xs text-purple-300/75">
                <span className="truncate max-w-[200px]">{deckTitle}</span>
              </div>
            </div>
          </div>

          {/* Center: Live Classic Anki Counters + Glowing Recall Combo Badge */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-3 font-mono text-sm font-extrabold tabular-nums">
              <span
                className="flex items-baseline gap-1 text-[#38bdf8]"
                title="New tiles remaining"
              >
                <span>{queueCounts.newCount}</span>
                <span className="font-sans text-[11px] font-medium text-[#38bdf8]/75">New</span>
              </span>
              <span
                className="flex items-baseline gap-1 text-[#f43f5e]"
                title="Wrong / Learning tiles remaining (prioritized first)"
              >
                <span>{queueCounts.learningCount}</span>
                <span className="font-sans text-[11px] font-medium text-[#f43f5e]/75">Learn</span>
              </span>
              <span
                className="flex items-baseline gap-1 text-[#10b981]"
                title="Due review tiles remaining"
              >
                <span>{queueCounts.dueCount}</span>
                <span className="font-sans text-[11px] font-medium text-[#10b981]/75">Due</span>
              </span>
            </div>

            {/* Neon Recall Combo Multiplier Badge (appears on 2x / 3x / 5x streak) */}
            {comboMultiplier >= 2 && (
              <div
                key={`combo-${comboStreak}`}
                className={`animate-combo-pop inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-mono text-xs font-extrabold tracking-wide whitespace-nowrap ${
                  comboMultiplier === 5
                    ? 'border-pink-400/80 bg-gradient-to-r from-pink-600/35 to-rose-500/35 text-pink-200 shadow-[0_0_18px_rgba(236,72,153,0.55)]'
                    : comboMultiplier === 3
                    ? 'border-fuchsia-400/70 bg-fuchsia-500/25 text-fuchsia-200 shadow-[0_0_14px_rgba(217,70,239,0.45)]'
                    : 'border-purple-400/65 bg-purple-500/25 text-purple-100 shadow-[0_0_12px_rgba(168,85,247,0.4)]'
                }`}
                title={`${comboStreak} consecutive Good/Easy recalls`}
              >
                <Flame className="h-3.5 w-3.5 text-pink-400" />
                <span>{comboMultiplier}x COMBO</span>
              </div>
            )}
          </div>

          {/* Right: 1-Tap Undo, Mute/Unmute SFX, Zoom, Secondary Peek All & Edit Masks */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              disabled={undoStack.length === 0 || ratingBusy}
              onClick={handleUndo}
              title={
                undoStack.length > 0
                  ? 'Undo last card rating and re-cover mystery tile (Ctrl+Z)'
                  : 'No recent rating to undo'
              }
              aria-label="Undo last rating"
              className="flex h-10 items-center gap-1.5 rounded-xl border border-purple-300/15 bg-[#1f1533] px-3 text-xs font-semibold text-purple-100 transition-colors hover:border-pink-400/50 hover:bg-[#2c1e47] hover:text-white disabled:cursor-not-allowed disabled:opacity-35 whitespace-nowrap shrink-0"
            >
              <Undo2 className="h-3.5 w-3.5 text-pink-400" />
              <span>Undo</span>
            </button>

            <button
              type="button"
              onClick={onToggleSoundMuted}
              title={soundMuted ? 'Unmute study sound effects' : 'Mute study sound effects'}
              aria-label={soundMuted ? 'Unmute sound effects' : 'Mute sound effects'}
              aria-pressed={soundMuted}
              className={`flex h-10 w-10 items-center justify-center rounded-xl border transition-colors shrink-0 ${
                soundMuted
                  ? 'border-purple-300/12 bg-[#1a112a] text-purple-400/60 hover:text-purple-200'
                  : 'border-purple-300/15 bg-[#1f1533] text-pink-300 hover:border-pink-400/45 hover:bg-[#2c1e47]'
              }`}
            >
              {soundMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>

            <div className="hidden items-center rounded-xl border border-purple-300/15 bg-[#191128] p-0.5 lg:flex">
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
              onClick={() => setPeekAll((prev) => !prev)}
              aria-pressed={peekAll}
              title={peekAll ? 'Hide Peek All overlay' : 'Temporarily peek underneath all mystery tiles'}
              className={`flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                peekAll
                  ? 'border-pink-400/60 bg-pink-500/20 text-pink-200 hover:bg-pink-500/30'
                  : 'border-purple-300/15 bg-[#1f1533] text-purple-200/90 hover:bg-[#2c1e47] hover:text-white'
              }`}
            >
              {peekAll ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{peekAll ? 'Hide Peek' : 'Peek All'}</span>
            </button>

            <button
              type="button"
              onClick={() => onEditMasks(currentTopic.id)}
              className="flex h-10 items-center gap-1.5 rounded-xl border border-purple-300/15 bg-[#1f1533] px-3 text-xs font-semibold text-purple-100 hover:bg-[#2c1e47] whitespace-nowrap shrink-0"
            >
              <Layers className="h-3.5 w-3.5 text-purple-300" />
              <span className="hidden sm:inline">Edit Masks</span>
            </button>
          </div>
        </div>

        {/* Glowing SVG Daily Reset Rank Climb Crest & Segmented Progress Bar */}
        <div className="border-t border-purple-300/8 bg-[#100a1b]/90">
          <RankHeaderWidget
            dailyRank={dailyRank}
            seasonXp={settings.seasonXp}
            freezeModeActive={settings.freezeModeActive}
            compact
            xpToast={lastXpToast}
          />
        </div>
      </header>

      {/* Main Scrollable Neon RPG Puzzle Board */}
      <div
        className="flex-1 overflow-auto p-4 sm:p-6"
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
        <div className="mx-auto flex flex-col items-center pb-8">
          <div
            className={`relative inline-block overflow-hidden rounded-xl bg-white select-none transition-shadow duration-300 ${
              flameBorderActive
                ? 'animate-flame-border ring-2 ring-rose-400/90'
                : 'shadow-[0_18px_52px_rgba(0,0,0,0.65)] ring-1 ring-purple-300/15'
            }`}
            style={{
              width: `${Math.round(Math.min(920, effectiveWidth) * zoom)}px`,
              maxWidth: zoom <= 1 ? '100%' : 'none',
            }}
          >
            {imageUrl && (
              <img
                src={imageUrl}
                alt={currentTopic.title}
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
            )}

            {/* Interactive Neon RPG Mystery-Tile Layer */}
            <svg
              viewBox={`0 0 ${SVG_BASE_WIDTH} ${svgHeight}`}
              preserveAspectRatio="none"
              className="absolute inset-0 h-full w-full"
              style={{ pointerEvents: 'none' }}
            >
              <defs>
                {/* Dynamic Unlocked Tactical Board Theme Mystery Tile Fill */}
                <linearGradient id="rpgMysteryTileFill" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor={boardTheme.tileStops[0]} />
                  <stop offset="55%" stopColor={boardTheme.tileStops[1]} />
                  <stop offset="100%" stopColor={boardTheme.tileStops[2]} />
                </linearGradient>

                {/* Glowing Theme Border Gradient */}
                <linearGradient id="rpgMysteryBorder" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor={boardTheme.borderStops[0]} />
                  <stop offset="50%" stopColor={boardTheme.borderStops[1]} />
                  <stop offset="100%" stopColor={boardTheme.borderStops[2]} />
                </linearGradient>

                {/* Subtle Diagonal RPG Quest Sheen */}
                <pattern
                  id="rpgMysterySheen"
                  width="22"
                  height="22"
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(35)"
                >
                  <line
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="22"
                    stroke={boardTheme.sheenPrimary}
                    strokeWidth="4.5"
                  />
                  <line
                    x1="11"
                    y1="0"
                    x2="11"
                    y2="22"
                    stroke={boardTheme.sheenSecondary}
                    strokeWidth="2.5"
                  />
                </pattern>

                {/* Soft Neon Glow Filter for Covered Mystery Tiles */}
                <filter id="rpgTileGlow" x="-15%" y="-15%" width="130%" height="130%">
                  <feDropShadow
                    dx="0"
                    dy="0"
                    stdDeviation="3.5"
                    floodColor={boardTheme.glowColor}
                    floodOpacity="0.48"
                  />
                </filter>
              </defs>

              {orderedMasks.map((mask) => {
                const isDueOnBoard = activeBoardCardMap.has(mask.id);
                const isSelected = selectedCardId === mask.id;
                const isDissolving = dissolvingCardId === mask.id;
                const clearedRating = clearedRatingsById[mask.id];
                const isUncovered = !isDueOnBoard || isSelected || peekAll;
                const center = getMaskCenter(mask, svgHeight);

                // Subtle outline color for already-cleared tiles on this board
                const clearedStroke =
                  clearedRating === 1
                    ? 'rgba(244, 63, 94, 0.45)'
                    : clearedRating === 2
                    ? 'rgba(167, 139, 250, 0.45)'
                    : clearedRating === 4
                    ? 'rgba(16, 185, 129, 0.5)'
                    : 'rgba(168, 85, 247, 0.35)';

                if (mask.type === 'rect') {
                  const rx = mask.x * SVG_BASE_WIDTH;
                  const ry = mask.y * svgHeight;
                  const rw = mask.width * SVG_BASE_WIDTH;
                  const rh = mask.height * svgHeight;
                  const qSize = Math.max(13, Math.min(26, Math.min(rw, rh) * 0.48));

                  return (
                    <g
                      key={mask.id}
                      onPointerDown={
                        isDueOnBoard ? (e) => handleMaskPointerDown(e, mask.id) : undefined
                      }
                      onPointerUp={
                        isDueOnBoard ? (e) => handleMaskPointerUp(e, mask.id) : undefined
                      }
                      style={{
                        pointerEvents: isDueOnBoard ? 'auto' : 'none',
                        cursor: isDueOnBoard ? 'pointer' : 'default',
                        transformBox: 'fill-box',
                        transformOrigin: 'center',
                      }}
                      className={
                        isDissolving
                          ? 'animate-tile-shatter'
                          : isSelected
                          ? 'animate-target-pulse'
                          : ''
                      }
                    >
                      {isUncovered ? (
                        <rect
                          x={rx}
                          y={ry}
                          width={rw}
                          height={rh}
                          rx={6}
                          fill={isSelected ? boardTheme.selectedFill : 'rgba(168, 85, 247, 0.02)'}
                          stroke={isSelected ? boardTheme.selectedStroke : clearedStroke}
                          strokeWidth={isSelected ? 3.5 : 1.5}
                          strokeDasharray={isSelected ? 'none' : '6 5'}
                        />
                      ) : (
                        <>
                          <rect
                            x={rx}
                            y={ry}
                            width={rw}
                            height={rh}
                            rx={7}
                            fill="url(#rpgMysteryTileFill)"
                            filter="url(#rpgTileGlow)"
                          />
                          <rect
                            x={rx}
                            y={ry}
                            width={rw}
                            height={rh}
                            rx={7}
                            fill="url(#rpgMysterySheen)"
                            stroke="url(#rpgMysteryBorder)"
                            strokeWidth={3}
                          />
                          <rect
                            x={rx + 2}
                            y={ry + 2}
                            width={Math.max(1, rw - 4)}
                            height={Math.max(1, rh - 4)}
                            rx={5}
                            fill="none"
                            stroke={boardTheme.innerRim}
                            strokeWidth={1}
                          />
                          {rw > 20 && rh > 16 && (
                            <text
                              x={center.cx}
                              y={center.cy}
                              textAnchor="middle"
                              dominantBaseline="central"
                              fill={boardTheme.questionFill}
                              fontSize={qSize}
                              fontWeight={800}
                              fontFamily="Plus Jakarta Sans, sans-serif"
                              opacity={0.92}
                              className="select-none pointer-events-none"
                            >
                              ?
                            </text>
                          )}
                        </>
                      )}
                    </g>
                  );
                }

                // Triangle Mystery Tile
                const ptsStr = mask.points
                  .map((p) => `${(p.x * SVG_BASE_WIDTH).toFixed(1)},${(p.y * svgHeight).toFixed(1)}`)
                  .join(' ');

                return (
                  <g
                    key={mask.id}
                    onPointerDown={
                      isDueOnBoard ? (e) => handleMaskPointerDown(e, mask.id) : undefined
                    }
                    onPointerUp={
                      isDueOnBoard ? (e) => handleMaskPointerUp(e, mask.id) : undefined
                    }
                    style={{
                      pointerEvents: isDueOnBoard ? 'auto' : 'none',
                      cursor: isDueOnBoard ? 'pointer' : 'default',
                      transformBox: 'fill-box',
                      transformOrigin: 'center',
                    }}
                    className={
                      isDissolving
                        ? 'animate-tile-shatter'
                        : isSelected
                        ? 'animate-target-pulse'
                        : ''
                    }
                  >
                    {isUncovered ? (
                      <polygon
                        points={ptsStr}
                        fill={isSelected ? boardTheme.selectedFill : 'rgba(168, 85, 247, 0.02)'}
                        stroke={isSelected ? boardTheme.selectedStroke : clearedStroke}
                        strokeWidth={isSelected ? 3.5 : 1.5}
                        strokeDasharray={isSelected ? 'none' : '6 5'}
                        strokeLinejoin="round"
                      />
                    ) : (
                      <>
                        <polygon
                          points={ptsStr}
                          fill="url(#rpgMysteryTileFill)"
                          filter="url(#rpgTileGlow)"
                          strokeLinejoin="round"
                        />
                        <polygon
                          points={ptsStr}
                          fill="url(#rpgMysterySheen)"
                          stroke="url(#rpgMysteryBorder)"
                          strokeWidth={3}
                          strokeLinejoin="round"
                        />
                        <text
                          x={center.cx}
                          y={center.cy}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill={boardTheme.questionFill}
                          fontSize={18}
                          fontWeight={800}
                          fontFamily="Plus Jakarta Sans, sans-serif"
                          opacity={0.92}
                          className="select-none pointer-events-none"
                        >
                          ?
                        </text>
                      </>
                    )}
                  </g>
                );
              })}

              {/* Theme-Colored Energy Ring Shockwave Burst on Tile Reveal */}
              {dissolvingCardId &&
                (() => {
                  const target = currentTopic.masks.find((m) => m.id === dissolvingCardId);
                  if (!target) return null;
                  const c = getMaskCenter(target, svgHeight);
                  const radius =
                    target.type === 'rect'
                      ? Math.max(
                          22,
                          Math.min(
                            90,
                            Math.hypot(target.width * SVG_BASE_WIDTH, target.height * svgHeight) *
                              0.35
                          )
                        )
                      : 44;
                  return (
                    <circle
                      key={`burst-${dissolvingCardId}`}
                      cx={c.cx}
                      cy={c.cy}
                      r={radius}
                      fill="none"
                      stroke={boardTheme.burstStroke}
                      style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
                      className="animate-neon-ring-burst pointer-events-none"
                    />
                  );
                })()}

              {/* Clutch Recall Pulse (Golden Spark Burst + "CLUTCH" Badge Flash) & Gold Tile Sparks */}
              {criticalSpark && criticalSpark.topicId === currentTopic.id && (
                <g key={`crit-spark-${criticalSpark.key}`} className="pointer-events-none">
                  {CRITICAL_SPARK_VECTORS.map((vec, idx) => (
                    <circle
                      key={idx}
                      cx={criticalSpark.cx}
                      cy={criticalSpark.cy}
                      r={criticalSpark.isClutch ? vec.r * 1.15 : vec.r}
                      fill={idx % 2 === 0 ? '#fde047' : '#f59e0b'}
                      className="animate-gold-spark"
                      style={
                        {
                          '--spark-dx': `${vec.dx}px`,
                          '--spark-dy': `${vec.dy}px`,
                          filter: 'drop-shadow(0 0 7px rgba(250, 204, 21, 0.98))',
                        } as React.CSSProperties
                      }
                    />
                  ))}
                  {criticalSpark.isClutch && (
                    <g
                      className="animate-clutch-badge"
                      style={{
                        transformBox: 'fill-box',
                        transformOrigin: 'center',
                      }}
                    >
                      <rect
                        x={criticalSpark.cx - 46}
                        y={criticalSpark.cy - 18}
                        width={92}
                        height={28}
                        rx={8}
                        fill="rgba(20, 11, 34, 0.92)"
                        stroke="#fde047"
                        strokeWidth={2.2}
                        style={{ filter: 'drop-shadow(0 0 12px rgba(251, 191, 36, 0.85))' }}
                      />
                      <text
                        x={criticalSpark.cx}
                        y={criticalSpark.cy - 3.5}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill="#fef08a"
                        fontSize={13.5}
                        fontWeight={900}
                        letterSpacing="1.6"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        CLUTCH
                      </text>
                    </g>
                  )}
                </g>
              )}
            </svg>
          </div>
        </div>
      </div>

      {/* Bottom FSRS-5 Rating Bar — Appears ONLY When a Mystery Tile Is Tapped & Selected */}
      {selectedCard && ratingPreviews && (
        <footer className="z-30 border-t border-pink-500/25 bg-[#140d21]/96 px-3 py-3 shadow-[0_-12px_36px_rgba(0,0,0,0.55)] backdrop-blur-md sm:px-6">
          <div className="mx-auto max-w-3xl space-y-2">
            <div className="flex items-center justify-between text-[11px] text-purple-300/80">
              <span className="flex items-center gap-1.5 font-medium">
                <Sparkles className="h-3.5 w-3.5 text-pink-400" />
                Rate this tile to clear it and adapt its FSRS schedule
              </span>
              <span className="hidden font-mono sm:inline">Keys 1 · 2 · 3 · 4</span>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {/* [1] Again — Neon Crimson */}
              <button
                type="button"
                disabled={ratingBusy}
                onClick={() => handleRate(1)}
                className="flex flex-col items-center justify-center rounded-xl border border-rose-500/65 bg-rose-600/20 px-3 py-2.5 transition-all hover:bg-rose-600/35 active:scale-[0.98] disabled:opacity-50"
              >
                <span className="font-mono text-xs font-bold text-rose-300 tabular-nums">
                  {ratingPreviews[1].intervalLabel}
                </span>
                <span className="mt-0.5 text-sm font-extrabold text-white whitespace-nowrap">
                  [1] Again
                </span>
              </button>

              {/* [2] Hard — Amber / Violet */}
              <button
                type="button"
                disabled={ratingBusy}
                onClick={() => handleRate(2)}
                className="flex flex-col items-center justify-center rounded-xl border border-violet-400/60 bg-violet-600/25 px-3 py-2.5 transition-all hover:bg-violet-600/40 active:scale-[0.98] disabled:opacity-50"
              >
                <span className="font-mono text-xs font-bold text-amber-300 tabular-nums">
                  {ratingPreviews[2].intervalLabel}
                </span>
                <span className="mt-0.5 text-sm font-extrabold text-white whitespace-nowrap">
                  [2] Hard
                </span>
              </button>

              {/* [3] Good — Magenta-Pink */}
              <button
                type="button"
                disabled={ratingBusy}
                onClick={() => handleRate(3)}
                className="flex flex-col items-center justify-center rounded-xl border border-pink-500/75 bg-pink-600/28 px-3 py-2.5 shadow-[0_0_16px_rgba(236,72,153,0.22)] transition-all hover:bg-pink-600/42 active:scale-[0.98] disabled:opacity-50"
              >
                <span className="font-mono text-xs font-bold text-pink-200 tabular-nums">
                  {ratingPreviews[3].intervalLabel}
                </span>
                <span className="mt-0.5 text-sm font-extrabold text-white whitespace-nowrap">
                  [3] Good
                </span>
              </button>

              {/* [4] Easy — Emerald */}
              <button
                type="button"
                disabled={ratingBusy}
                onClick={() => handleRate(4)}
                className="flex flex-col items-center justify-center rounded-xl border border-emerald-400/65 bg-emerald-500/20 px-3 py-2.5 transition-all hover:bg-emerald-500/35 active:scale-[0.98] disabled:opacity-50"
              >
                <span className="font-mono text-xs font-bold text-emerald-300 tabular-nums">
                  {ratingPreviews[4].intervalLabel}
                </span>
                <span className="mt-0.5 text-sm font-extrabold text-white whitespace-nowrap">
                  [4] Easy
                </span>
              </button>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
};
