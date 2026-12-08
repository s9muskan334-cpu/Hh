export interface PdfRecord {
  id: string;
  name: string;
  fileSize: number;
  pageCount: number;
  addedAt: number;
  lastOpenedAt: number;
  lastScrollTop: number;
  lastPage: number;
  lastPageOffsetRatio: number;
  lastZoom: number;
  deleteLocked: boolean;
}

export interface Point2D {
  x: number; // Normalized 0..1 relative to image width
  y: number; // Normalized 0..1 relative to image height
}

export interface RectMask {
  id: string;
  type: 'rect';
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TriangleMask {
  id: string;
  type: 'triangle';
  points: [Point2D, Point2D, Point2D];
}

export type OcclusionMask = RectMask | TriangleMask;

export type FsrsCardStatus = 'new' | 'learning' | 'review' | 'relearning';

export type FsrsRating = 1 | 2 | 3 | 4; // 1: Again, 2: Hard, 3: Good, 4: Easy

export interface FsrsCardState {
  state: FsrsCardStatus;
  stability: number; // Days for retrievability to drop from 100% to 90%
  difficulty: number; // 1.0 (easiest) to 10.0 (hardest)
  retrievability?: number; // Snapshot of R(t, S) in [0, 1] at last review
  elapsedDays: number;
  scheduledDays: number;
  reps: number;
  lapses: number;
  stepIndex: number; // Anki Learning/Relearning step index (0 = first step, 1 = second step)
  lastReviewAt: number | null;
  dueAt: number; // Epoch ms
}

/**
 * Individual Anki Image Occlusion Enhanced card — one per occlusion mask drawn inside a TopicSlice.
 * Stored in the IndexedDB `maskCards` store with its own independent FSRS-5 memory state.
 */
export interface MaskCard {
  id: string; // Matches parent OcclusionMask.id
  topicId: string;
  deckId: string | null;
  maskIndex: number; // 1-based display index inside parent TopicSlice
  state: FsrsCardStatus;
  stability: number;
  difficulty: number;
  retrievability: number;
  lapses: number;
  reps: number;
  stepIndex: number;
  elapsedDays: number;
  scheduledDays: number;
  lastReviewAt: number | null;
  dueTimestamp: number; // Epoch ms
  createdAt: number;
  updatedAt: number;
}

export interface ReviewLog {
  id: string;
  cardId: string; // Canonical MaskCard ID (matches maskId)
  topicId: string;
  maskId?: string;
  maskIndex?: number;
  deckId: string | null;
  rating: FsrsRating;
  stateBefore: FsrsCardStatus;
  previousStability: number; // Canonical pre-review stability (days)
  newStability: number; // Canonical post-review stability (days)
  previousDifficulty: number; // Canonical pre-review difficulty (1..10)
  newDifficulty: number; // Canonical post-review difficulty (1..10)
  stabilityBefore: number;
  difficultyBefore: number;
  stabilityAfter: number;
  difficultyAfter: number;
  elapsedDays: number;
  scheduledDays: number;
  predictedRetrievability: number; // R(elapsedDays, stabilityBefore) in [0, 1]
  recalled: boolean; // rating >= 2
  responseTimeMs: number; // Latency from board/card prompt until tile uncover (ms)
  durationMs?: number; // Active study time spent on this card until rating (ms)
  reviewedAt: number; // Epoch ms
}

export interface DeckStudyOptions {
  targetRetention?: number; // Exact FSRS-5 target retention in [0.80, 0.97]
  dailyNewLimit?: number;
  dailyReviewLimit?: number;
}

export interface Deck {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: number;
  updatedAt: number;
  deleteLocked: boolean;
  options?: DeckStudyOptions;
}

export type ReviewCardOrder = 'wrong-first' | 'due-order' | 'random';
export type NewCardPosition = 'after-reviews' | 'before-reviews' | 'mix-with-reviews';
export type RankThemeId = 'bronze' | 'silver' | 'gold' | 'platinum' | 'diamond' | 'heroic';
export type ThemeOverrideId = 'auto' | RankThemeId;
export type OrchardFruitTier = 'rose' | 'gold' | 'diamond';

export interface AppSettings {
  key: 'global';
  targetRetention: number; // Exact FSRS-5 desired recall probability (0.80 .. 0.97, default 0.90)
  globalPace: number; // Legacy synced pace (kept for backward compatibility)
  dailyNewLimit: number; // Default 20
  dailyReviewLimit: number; // Default 200
  cardOrder: ReviewCardOrder; // Default 'wrong-first'
  newCardPosition: NewCardPosition; // Default 'after-reviews'
  pileUpAlertEnabled: boolean; // Default false
  pileUpThreshold: number; // Default 20
  lastPileUpNotifiedAt?: number;
  seasonXp: number; // Tactical Season Rank XP (Bronze -> Heroic)
  soundMuted: boolean; // Web Audio SFX mute toggle
  themeOverride: ThemeOverrideId; // 'auto' (Auto-Evolve With Daily Rank) or explicit rank theme
  lastDailyQuestClearedDate?: string; // Local YYYY-MM-DD when +100 daily mission bonus was awarded
  orchardCompletedDates?: string[]; // Local YYYY-MM-DD dates when Daily Tree reached 100% Heroic bloom
  heroicDates?: string[]; // Local YYYY-MM-DD dates when the user completed 100% of today's due queue (Heroic)
  orchardFruitByDate?: Record<string, OrchardFruitTier>; // Persisted accuracy-based fruit tier per Heroic day
  freezeModeActive: boolean; // Rest Day / Freeze Mode toggle (zero card pile-up)
  freezeStartTimestamp: number | null; // Epoch ms when Freeze Mode was activated
  frozenDateKeys: string[]; // Local YYYY-MM-DD rest dates protected from breaking streaks
  personalPaceFactor: number; // Self-tuning FSRS stability multiplier (0.75 .. 1.35, default 1.0)
  lastCalibratedReviewCount: number; // Last 20-review milestone calibrated
  lastCalibratedActualRetention?: number; // Observed recall accuracy (0..1) from last calibration
  perMaskCurveMigrationDone?: boolean;
  perMaskCurveMigrationV3Done?: boolean;
}

export interface TopicSlice {
  id: string;
  pdfId: string;
  pdfName: string;
  deckId?: string | null;
  title: string;
  startPage: number;
  startYRatio: number;
  endPage: number;
  endYRatio: number;
  imageBlob: Blob;
  imageWidth: number;
  imageHeight: number;
  masks: OcclusionMask[];
  fsrs?: FsrsCardState; // Legacy fallback preserved for smooth v1 -> v2 migration
  createdAt: number;
  updatedAt: number;
  deleteLocked: boolean;
}

export interface SliceMarker {
  page: number; // 1-indexed PDF page number
  yRatio: number; // 0..1 vertical ratio within that page
}

export type HubTab = 'decks' | 'pdfs' | 'analytics' | 'settings';

export type AppView =
  | { kind: 'hub'; tab?: HubTab }
  | { kind: 'reader'; pdfId: string; defaultDeckId?: string | null }
  | { kind: 'topic'; topicId: string; initialMode: 'edit' | 'preview'; returnTo?: AppView }
  | {
      kind: 'study';
      deckId: string | null;
      topicId?: string;
      customMaskIds?: string[];
      customTitle?: string;
      isBossRush?: boolean;
      xpMultiplier?: number;
    };
