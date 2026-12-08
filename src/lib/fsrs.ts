import type {
  AppSettings,
  Deck,
  DeckStudyOptions,
  FsrsCardState,
  FsrsRating,
  MaskCard,
  NewCardPosition,
  OcclusionMask,
  OrchardFruitTier,
  Point2D,
  ReviewCardOrder,
  ReviewLog,
  TopicSlice,
} from '../types/models';

export const MIN_TARGET_RETENTION = 0.8;
export const MAX_TARGET_RETENTION = 0.97;
export const DEFAULT_TARGET_RETENTION = 0.9;

export function clampTargetRetention(val: number): number {
  if (!Number.isFinite(val)) return DEFAULT_TARGET_RETENTION;
  const clamped = Math.max(MIN_TARGET_RETENTION, Math.min(MAX_TARGET_RETENTION, val));
  return Math.round(clamped * 100) / 100;
}

export function normalizeDeckStudyOptions(
  raw?: DeckStudyOptions | null
): DeckStudyOptions | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const normalized: DeckStudyOptions = {};
  if (typeof raw.targetRetention === 'number' && Number.isFinite(raw.targetRetention)) {
    normalized.targetRetention = clampTargetRetention(raw.targetRetention);
  }
  if (typeof raw.dailyNewLimit === 'number' && Number.isFinite(raw.dailyNewLimit)) {
    normalized.dailyNewLimit = Math.max(0, Math.min(500, Math.round(raw.dailyNewLimit)));
  }
  if (typeof raw.dailyReviewLimit === 'number' && Number.isFinite(raw.dailyReviewLimit)) {
    normalized.dailyReviewLimit = Math.max(0, Math.min(2000, Math.round(raw.dailyReviewLimit)));
  }
  return Object.keys(normalized).length > 0 ? normalized : undefined;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  key: 'global',
  targetRetention: DEFAULT_TARGET_RETENTION,
  globalPace: 1.0,
  dailyNewLimit: 20,
  dailyReviewLimit: 200,
  cardOrder: 'wrong-first',
  newCardPosition: 'after-reviews',
  pileUpAlertEnabled: false,
  pileUpThreshold: 20,
  seasonXp: 0,
  soundMuted: false,
  themeOverride: 'auto',
  orchardCompletedDates: [],
  heroicDates: [],
  orchardFruitByDate: {},
  freezeModeActive: false,
  freezeStartTimestamp: null,
  frozenDateKeys: [],
  personalPaceFactor: 1.0,
  lastCalibratedReviewCount: 0,
};

export function normalizeAppSettings(raw?: Partial<AppSettings> | null): AppSettings {
  const validOverrides = new Set(['auto', 'bronze', 'silver', 'gold', 'platinum', 'diamond', 'heroic']);
  const legacyGlobalPace =
    typeof raw?.globalPace === 'number' && Number.isFinite(raw.globalPace)
      ? Math.round(Math.max(0.5, Math.min(1.6, raw.globalPace)) * 100) / 100
      : DEFAULT_APP_SETTINGS.globalPace;

  const targetRetention =
    typeof raw?.targetRetention === 'number' && Number.isFinite(raw.targetRetention)
      ? clampTargetRetention(raw.targetRetention)
      : typeof raw?.globalPace === 'number' && Number.isFinite(raw.globalPace)
      ? clampTargetRetention(paceToRetention(legacyGlobalPace))
      : DEFAULT_APP_SETTINGS.targetRetention;

  const orchardCompletedDates = Array.isArray(raw?.orchardCompletedDates)
    ? Array.from(
        new Set(
          raw.orchardCompletedDates.filter(
            (d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)
          )
        )
      ).sort()
    : [];

  const heroicDatesRaw = Array.isArray(raw?.heroicDates)
    ? raw.heroicDates.filter(
        (d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)
      )
    : [];
  const heroicDates = Array.from(new Set([...orchardCompletedDates, ...heroicDatesRaw])).sort();

  const orchardFruitByDate: Record<string, OrchardFruitTier> = {};
  if (raw?.orchardFruitByDate && typeof raw.orchardFruitByDate === 'object') {
    for (const [dateKey, tier] of Object.entries(raw.orchardFruitByDate)) {
      if (
        /^\d{4}-\d{2}-\d{2}$/.test(dateKey) &&
        (tier === 'rose' || tier === 'gold' || tier === 'diamond')
      ) {
        orchardFruitByDate[dateKey] = tier;
      }
    }
  }

  return {
    key: 'global',
    targetRetention,
    globalPace: legacyGlobalPace,
    dailyNewLimit:
      typeof raw?.dailyNewLimit === 'number' && Number.isFinite(raw.dailyNewLimit)
        ? Math.max(0, Math.min(500, Math.round(raw.dailyNewLimit)))
        : DEFAULT_APP_SETTINGS.dailyNewLimit,
    dailyReviewLimit:
      typeof raw?.dailyReviewLimit === 'number' && Number.isFinite(raw.dailyReviewLimit)
        ? Math.max(0, Math.min(2000, Math.round(raw.dailyReviewLimit)))
        : DEFAULT_APP_SETTINGS.dailyReviewLimit,
    cardOrder:
      raw?.cardOrder === 'wrong-first' ||
      raw?.cardOrder === 'due-order' ||
      raw?.cardOrder === 'random'
        ? raw.cardOrder
        : DEFAULT_APP_SETTINGS.cardOrder,
    newCardPosition:
      raw?.newCardPosition === 'after-reviews' ||
      raw?.newCardPosition === 'before-reviews' ||
      raw?.newCardPosition === 'mix-with-reviews'
        ? raw.newCardPosition
        : DEFAULT_APP_SETTINGS.newCardPosition,
    pileUpAlertEnabled:
      typeof raw?.pileUpAlertEnabled === 'boolean'
        ? raw.pileUpAlertEnabled
        : DEFAULT_APP_SETTINGS.pileUpAlertEnabled,
    pileUpThreshold:
      typeof raw?.pileUpThreshold === 'number' && Number.isFinite(raw.pileUpThreshold)
        ? Math.max(1, Math.min(500, Math.round(raw.pileUpThreshold)))
        : DEFAULT_APP_SETTINGS.pileUpThreshold,
    lastPileUpNotifiedAt:
      typeof raw?.lastPileUpNotifiedAt === 'number' ? raw.lastPileUpNotifiedAt : undefined,
    seasonXp:
      typeof raw?.seasonXp === 'number' && Number.isFinite(raw.seasonXp)
        ? Math.max(0, Math.floor(raw.seasonXp))
        : DEFAULT_APP_SETTINGS.seasonXp,
    soundMuted:
      typeof raw?.soundMuted === 'boolean'
        ? raw.soundMuted
        : DEFAULT_APP_SETTINGS.soundMuted,
    themeOverride:
      typeof raw?.themeOverride === 'string' && validOverrides.has(raw.themeOverride)
        ? (raw.themeOverride as AppSettings['themeOverride'])
        : DEFAULT_APP_SETTINGS.themeOverride,
    lastDailyQuestClearedDate:
      typeof raw?.lastDailyQuestClearedDate === 'string' && raw.lastDailyQuestClearedDate.length > 0
        ? raw.lastDailyQuestClearedDate
        : undefined,
    orchardCompletedDates,
    heroicDates,
    orchardFruitByDate,
    freezeModeActive:
      typeof raw?.freezeModeActive === 'boolean'
        ? raw.freezeModeActive
        : DEFAULT_APP_SETTINGS.freezeModeActive,
    freezeStartTimestamp:
      typeof raw?.freezeStartTimestamp === 'number' && Number.isFinite(raw.freezeStartTimestamp)
        ? raw.freezeStartTimestamp
        : null,
    frozenDateKeys: Array.isArray(raw?.frozenDateKeys)
      ? Array.from(
          new Set(
            raw.frozenDateKeys.filter(
              (d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)
            )
          )
        ).sort()
      : [],
    personalPaceFactor:
      typeof raw?.personalPaceFactor === 'number' && Number.isFinite(raw.personalPaceFactor)
        ? Number(Math.max(0.75, Math.min(1.35, raw.personalPaceFactor)).toFixed(3))
        : DEFAULT_APP_SETTINGS.personalPaceFactor,
    lastCalibratedReviewCount:
      typeof raw?.lastCalibratedReviewCount === 'number' &&
      Number.isFinite(raw.lastCalibratedReviewCount)
        ? Math.max(0, Math.floor(raw.lastCalibratedReviewCount))
        : DEFAULT_APP_SETTINGS.lastCalibratedReviewCount,
    lastCalibratedActualRetention:
      typeof raw?.lastCalibratedActualRetention === 'number' &&
      Number.isFinite(raw.lastCalibratedActualRetention)
        ? Number(Math.max(0, Math.min(1, raw.lastCalibratedActualRetention)).toFixed(4))
        : undefined,
    perMaskCurveMigrationDone: raw?.perMaskCurveMigrationDone,
    perMaskCurveMigrationV3Done: raw?.perMaskCurveMigrationV3Done,
  };
}

/**
 * Guarantees every occlusion mask coordinate is stored strictly as a normalized
 * 0..1 relative percentage of the Topic Slice's natural image dimensions so masks
 * never drift across zoom levels, DPR changes, or portrait/landscape rotation.
 */
function normalizeCoord(val: number, naturalSpan: number): number {
  if (!Number.isFinite(val)) return 0;
  // Auto-convert any legacy pixel coordinate (> 1) using natural image dimension
  const normalized = val > 1 && naturalSpan > 1 ? val / naturalSpan : val;
  return Number(Math.max(0, Math.min(1, normalized)).toFixed(6));
}

export function normalizeOcclusionMask(
  mask: OcclusionMask,
  naturalWidth = 1000,
  naturalHeight = 1000
): OcclusionMask {
  const safeW = naturalWidth > 1 ? naturalWidth : 1000;
  const safeH = naturalHeight > 1 ? naturalHeight : 1000;

  if (mask.type === 'rect') {
    const rawX = normalizeCoord(mask.x, safeW);
    const rawY = normalizeCoord(mask.y, safeH);
    const rawWidth = normalizeCoord(mask.width, safeW);
    const rawHeight = normalizeCoord(mask.height, safeH);
    const width = Number(Math.max(0.005, Math.min(1 - rawX, rawWidth)).toFixed(6));
    const height = Number(Math.max(0.005, Math.min(1 - rawY, rawHeight)).toFixed(6));
    return {
      ...mask,
      x: rawX,
      y: rawY,
      width,
      height,
    };
  }

  const normalizedPoints = mask.points.map((pt) => ({
    x: normalizeCoord(pt.x, safeW),
    y: normalizeCoord(pt.y, safeH),
  })) as [Point2D, Point2D, Point2D];

  return {
    ...mask,
    points: normalizedPoints,
  };
}

export function normalizeTopicMasks(
  masks: OcclusionMask[],
  naturalWidth = 1000,
  naturalHeight = 1000
): OcclusionMask[] {
  return masks.map((m) => normalizeOcclusionMask(m, naturalWidth, naturalHeight));
}

/**
 * Authentic Anki FSRS-5 (Free Spaced Repetition Scheduler v5) Engine
 * with Genuine Anki Learning & Relearning Steps (No 16-Day Initial Easy Jumps):
 *   - Retrievability: R(t, S) = (1 + (19/81) * (t / S)) ^ -0.5
 *   - Mean-reverting Difficulty with linear damping: D in [1, 10]
 *   - Exponential Stability growth on successful recall (stronger at lower R)
 *   - Dedicated post-lapse Stability recalculation on Again (rating = 1)
 *   - Dedicated FSRS-5 same-day / short-term Stability equation (w17, w18)
 *   - Genuine Anki Learning Steps before graduating to multi-day FSRS review:
 *       Step 0 (New/Learning): Again=1m (Step 0), Hard=6m (Step 0), Good=10m (Step 1), Easy=3d-4d (Graduate)
 *       Step 1 (Learning):     Again=1m (Step 0), Hard=10m (Step 1), Good=1d (Graduate), Easy=3d-4d (Graduate)
 */

export const FSRS5_WEIGHTS = [
  0.40255, // w0: initial stability for Again
  1.18385, // w1: initial stability for Hard
  1.25, // w2: calibrated initial stability for graduated Good (1d graduation -> ~3d next Good)
  3.0, // w3: calibrated initial stability for Easy (exact 3d graduation, overriding raw 15.69d)
  7.1949, // w4: initial difficulty base
  0.5345, // w5: initial difficulty grade slope
  1.4604, // w6: difficulty delta per rating step
  0.0046, // w7: mean reversion weight
  1.05, // w8: human-calibrated recall stability growth factor (1d -> 3d -> 7d -> 15d -> 30d)
  0.1192, // w9: stability decay exponent
  1.01925, // w10: retrievability gain factor
  1.9395, // w11: lapse stability multiplier
  0.11, // w12: lapse difficulty exponent
  0.29605, // w13: lapse previous-stability exponent
  2.2698, // w14: lapse retrievability exponent
  0.2315, // w15: Hard penalty
  1.65, // w16: Easy bonus
  0.51655, // w17: FSRS-5 short-term stability scale
  0.6621, // w18: FSRS-5 short-term rating offset
] as const;

const W = FSRS5_WEIGHTS;
export const FSRS_DECAY = -0.5;
export const FSRS_FACTOR = 19 / 81; // Guarantees R(S, S) = 0.90 exactly
const MS_PER_MINUTE = 60 * 1000;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MAX_INTERVAL_DAYS = 36500; // 100 years cap (Anki default)

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function createInitialFsrsState(now = Date.now()): FsrsCardState {
  return {
    state: 'new',
    stability: 0,
    difficulty: 0,
    retrievability: 1,
    elapsedDays: 0,
    scheduledDays: 0,
    reps: 0,
    lapses: 0,
    stepIndex: 0,
    lastReviewAt: null,
    dueAt: now,
  };
}

export function createInitialMaskCard(params: {
  id: string;
  topicId: string;
  deckId: string | null;
  maskIndex: number;
  now?: number;
}): MaskCard {
  const now = params.now ?? Date.now();
  return {
    id: params.id,
    topicId: params.topicId,
    deckId: params.deckId,
    maskIndex: params.maskIndex,
    state: 'new',
    stability: 0,
    difficulty: 0,
    retrievability: 1,
    lapses: 0,
    reps: 0,
    stepIndex: 0,
    elapsedDays: 0,
    scheduledDays: 0,
    lastReviewAt: null,
    dueTimestamp: now,
    createdAt: now,
    updatedAt: now,
  };
}

export function maskCardToFsrsState(card: MaskCard): FsrsCardState {
  return {
    state: card.state,
    stability: card.stability,
    difficulty: card.difficulty,
    retrievability: card.retrievability,
    elapsedDays: card.elapsedDays,
    scheduledDays: card.scheduledDays,
    reps: card.reps,
    lapses: card.lapses,
    stepIndex: card.stepIndex ?? 0,
    lastReviewAt: card.lastReviewAt,
    dueAt: card.dueTimestamp,
  };
}

export function applyFsrsStateToMaskCard(
  card: MaskCard,
  nextState: FsrsCardState,
  now = Date.now()
): MaskCard {
  return {
    ...card,
    state: nextState.state,
    stability: nextState.stability,
    difficulty: nextState.difficulty,
    retrievability: nextState.retrievability ?? 1,
    elapsedDays: nextState.elapsedDays,
    scheduledDays: nextState.scheduledDays,
    reps: nextState.reps,
    lapses: nextState.lapses,
    stepIndex: nextState.stepIndex,
    lastReviewAt: nextState.lastReviewAt,
    dueTimestamp: nextState.dueAt,
    updatedAt: now,
  };
}

/**
 * Legacy helper retained for migrating old Global Pace settings to Target Retention %.
 */
export function paceToRetention(globalPace: number): number {
  const p = clamp(globalPace, 0.5, 1.6);
  if (p <= 1.0) {
    return 0.9 + (1.0 - p) * 0.11;
  }
  return 0.9 - (p - 1.0) * (0.08 / 0.6);
}

export function describeTargetRetention(targetRetention: number): {
  label: string;
  retentionPct: number;
  hint: string;
} {
  const r = clampTargetRetention(targetRetention);
  const retentionPct = Math.round(r * 100);
  if (retentionPct >= 95) {
    return {
      label: 'Exam Mastery',
      retentionPct,
      hint: 'Tighter intervals for maximum recall accuracy',
    };
  }
  if (retentionPct >= 92) {
    return {
      label: 'High Retention',
      retentionPct,
      hint: 'Shorter intervals with a sharper safety margin',
    };
  }
  if (retentionPct >= 88) {
    return {
      label: 'Balanced FSRS-5',
      retentionPct,
      hint: 'Anki default sweet spot between recall and workload',
    };
  }
  if (retentionPct >= 84) {
    return {
      label: 'Spaced Workload',
      retentionPct,
      hint: 'Longer intervals for lighter daily reviews',
    };
  }
  return {
    label: 'Relaxed Retention',
    retentionPct,
    hint: 'Widest intervals with minimal daily review load',
  };
}

export interface DeckOptionSource {
  kind: 'custom' | 'inherited' | 'global';
  deckName?: string;
}

export interface EffectiveDeckOptions {
  targetRetention: number;
  dailyNewLimit: number;
  dailyReviewLimit: number;
  hasAnyCustomOverride: boolean;
  sources: {
    targetRetention: DeckOptionSource;
    dailyNewLimit: DeckOptionSource;
    dailyReviewLimit: DeckOptionSource;
  };
}

/**
 * Resolves effective study options for a deck by walking up the parent deck chain
 * until a custom override is found, falling back to global AppSettings defaults.
 */
export function resolveEffectiveDeckOptions(
  deckId: string | null | undefined,
  decks: Deck[],
  settings: Pick<AppSettings, 'targetRetention' | 'dailyNewLimit' | 'dailyReviewLimit'>
): EffectiveDeckOptions {
  const byId = new Map(decks.map((d) => [d.id, d]));
  const chain: Deck[] = [];
  const visited = new Set<string>();
  let curr = deckId ? byId.get(deckId) : undefined;
  while (curr && !visited.has(curr.id)) {
    visited.add(curr.id);
    chain.push(curr);
    curr = curr.parentId ? byId.get(curr.parentId) : undefined;
  }

  let targetRetention = clampTargetRetention(settings.targetRetention);
  let targetRetentionSource: DeckOptionSource = { kind: 'global' };
  let dailyNewLimit = settings.dailyNewLimit;
  let dailyNewSource: DeckOptionSource = { kind: 'global' };
  let dailyReviewLimit = settings.dailyReviewLimit;
  let dailyReviewSource: DeckOptionSource = { kind: 'global' };

  for (let i = 0; i < chain.length; i++) {
    const d = chain[i];
    const opts = d.options;
    if (!opts) continue;
    if (
      targetRetentionSource.kind === 'global' &&
      typeof opts.targetRetention === 'number' &&
      Number.isFinite(opts.targetRetention)
    ) {
      targetRetention = clampTargetRetention(opts.targetRetention);
      targetRetentionSource =
        i === 0 ? { kind: 'custom' } : { kind: 'inherited', deckName: d.name };
    }
    if (
      dailyNewSource.kind === 'global' &&
      typeof opts.dailyNewLimit === 'number' &&
      Number.isFinite(opts.dailyNewLimit)
    ) {
      dailyNewLimit = Math.max(0, Math.min(500, Math.round(opts.dailyNewLimit)));
      dailyNewSource =
        i === 0 ? { kind: 'custom' } : { kind: 'inherited', deckName: d.name };
    }
    if (
      dailyReviewSource.kind === 'global' &&
      typeof opts.dailyReviewLimit === 'number' &&
      Number.isFinite(opts.dailyReviewLimit)
    ) {
      dailyReviewLimit = Math.max(0, Math.min(2000, Math.round(opts.dailyReviewLimit)));
      dailyReviewSource =
        i === 0 ? { kind: 'custom' } : { kind: 'inherited', deckName: d.name };
    }
  }

  return {
    targetRetention,
    dailyNewLimit,
    dailyReviewLimit,
    hasAnyCustomOverride:
      targetRetentionSource.kind === 'custom' ||
      dailyNewSource.kind === 'custom' ||
      dailyReviewSource.kind === 'custom',
    sources: {
      targetRetention: targetRetentionSource,
      dailyNewLimit: dailyNewSource,
      dailyReviewLimit: dailyReviewSource,
    },
  };
}

/**
 * Official FSRS-5 power-law forgetting curve:
 * R(t, S) = (1 + (19 / 81) * (t / S)) ^ -0.5
 */
export function computeRetrievability(elapsedDays: number, stability: number): number {
  if (stability <= 0) return 0;
  return Math.pow(1 + (FSRS_FACTOR * Math.max(0, elapsedDays)) / stability, FSRS_DECAY);
}

/**
 * Computes the live Retrievability R in [0, 1] for a card at timestamp `now`.
 */
export function getCurrentRetrievability(
  cardOrFsrs: FsrsCardState | MaskCard,
  now = Date.now()
): number {
  if (
    cardOrFsrs.state === 'new' ||
    cardOrFsrs.lastReviewAt === null ||
    cardOrFsrs.stability <= 0
  ) {
    return 1;
  }
  const elapsedDays = Math.max(0, (now - cardOrFsrs.lastReviewAt) / MS_PER_DAY);
  return computeRetrievability(elapsedDays, cardOrFsrs.stability);
}

/**
 * Computes the day t at which FSRS-5 Retrievability drops to a specific threshold
 * (e.g., 0.85 for the 85% retention warning callout on the Forgetting Curve).
 */
export function daysUntilRetentionThreshold(stability: number, targetRetention = 0.85): number {
  if (stability <= 0) return 0;
  const r = clamp(targetRetention, 0.05, 0.995);
  return (stability / FSRS_FACTOR) * (Math.pow(r, 1 / FSRS_DECAY) - 1);
}

function initStability(rating: FsrsRating): number {
  return Math.max(0.1, W[rating - 1]);
}

function initDifficulty(rating: FsrsRating): number {
  return clamp(W[4] - Math.exp(W[5] * (rating - 1)) + 1, 1, 10);
}

/**
 * Official FSRS-5 Difficulty update with linear damping and mean reversion toward D0(4).
 */
function nextDifficulty(d: number, rating: FsrsRating): number {
  const deltaD = -W[6] * (rating - 3);
  const linearDamped = d + deltaD * ((10 - d) / 9);
  const meanReverted = W[7] * initDifficulty(4) + (1 - W[7]) * linearDamped;
  return clamp(meanReverted, 1, 10);
}

/**
 * Official FSRS-5 exponential Stability growth on successful recall (Hard=2, Good=3, Easy=4).
 * Growth is stronger when Retrievability R is lower (desirable difficulty effect).
 */
function nextRecallStability(
  d: number,
  s: number,
  r: number,
  rating: FsrsRating
): number {
  const hardPenalty = rating === 2 ? W[15] : 1;
  const easyBonus = rating === 4 ? W[16] : 1;
  const growth =
    Math.exp(W[8]) *
    (11 - d) *
    Math.pow(Math.max(0.1, s), -W[9]) *
    (Math.exp(W[10] * (1 - r)) - 1) *
    hardPenalty *
    easyBonus;
  return Math.max(0.1, s * (1 + growth));
}

/**
 * Official FSRS-5 post-lapse Stability recalculation when rated Again (rating = 1).
 */
function nextForgetStability(d: number, s: number, r: number): number {
  const recalculated =
    W[11] *
    Math.pow(d, -W[12]) *
    (Math.pow(s + 1, W[13]) - 1) *
    Math.exp(W[14] * (1 - r));
  return Math.max(0.1, Math.min(s, recalculated));
}

/**
 * Official FSRS-5 same-day / short-term stability update.
 */
function nextShortTermStability(s: number, rating: FsrsRating): number {
  return Math.max(0.1, s * Math.exp(W[17] * (rating - 3 + W[18])));
}

export interface FsrsAdaptiveOptions {
  /** Time from prompt appearance until uncovering the mystery tile (ms) */
  responseTimeMs?: number;
  /** Personal self-tuning stability multiplier calibrated every 20 reviews (0.75..1.35) */
  personalPaceFactor?: number;
  /** Exact FSRS-5 desired target retention in [0.80, 0.97] */
  targetRetention?: number;
}

/**
 * Response-Time Micro-Adjustment for `Good` recalls:
 * - Instant effortless recall (<= 2.5s): subtle +10% Stability boost (fades smoothly to 1.0 at 4.5s)
 * - Normal recall (4.5s .. 9.0s): neutral 1.00
 * - Long hesitation (> 9.0s up to 25s+): subtly tempers Stability growth down to 0.88 (-12%)
 */
export function computeResponseTimeFactor(responseTimeMs?: number): number {
  if (typeof responseTimeMs !== 'number' || !Number.isFinite(responseTimeMs) || responseTimeMs <= 0) {
    return 1.0;
  }
  const ms = clamp(responseTimeMs, 200, 120_000);
  if (ms <= 2500) {
    return 1.1;
  }
  if (ms < 4500) {
    // Linearly interpolate 1.10 -> 1.00 between 2.5s and 4.5s
    const t = (ms - 2500) / 2000;
    return Number((1.1 - t * 0.1).toFixed(4));
  }
  if (ms <= 9000) {
    return 1.0;
  }
  // Linearly interpolate 1.00 -> 0.88 between 9s and 25s
  const slowT = clamp((ms - 9000) / 16_000, 0, 1);
  return Number((1.0 - slowT * 0.12).toFixed(4));
}

export const CALIBRATION_REVIEW_INTERVAL = 20;

export interface PersonalCalibrationResult {
  didCalibrate: boolean;
  personalPaceFactor: number;
  lastCalibratedReviewCount: number;
  actualRetention: number;
  targetRetention: number;
  sampleSize: number;
}

/**
 * Self-Tuning Personal Retention Auto-Calibration:
 * Every 20 logged reviews, compares actual empirical recall accuracy against target retention
 * (default 90%) and subtly adjusts `personalPaceFactor` in [0.75, 1.35] so
 * future multi-day intervals continuously adapt to the learner's real memory speed.
 */
export function computePersonalCalibrationUpdate(
  reviewLogs: ReviewLog[],
  settings: Pick<AppSettings, 'targetRetention' | 'personalPaceFactor' | 'lastCalibratedReviewCount'>
): PersonalCalibrationResult | null {
  const totalReviews = reviewLogs.length;
  const currentMilestone = Math.floor(totalReviews / CALIBRATION_REVIEW_INTERVAL) * CALIBRATION_REVIEW_INTERVAL;
  const lastMilestone = Math.floor((settings.lastCalibratedReviewCount ?? 0) / CALIBRATION_REVIEW_INTERVAL) * CALIBRATION_REVIEW_INTERVAL;

  if (currentMilestone < CALIBRATION_REVIEW_INTERVAL || currentMilestone <= lastMilestone) {
    return null;
  }

  // Prefer recent 40 reviews (minimum 20) so calibration tracks recent memory trajectory smoothly
  const recentWindow = reviewLogs.slice(-40);
  const recalledCount = recentWindow.filter((l) => l.recalled).length;
  const actualRetention = recalledCount / Math.max(1, recentWindow.length);
  const targetRetention = clampTargetRetention(settings.targetRetention);

  // Subtle proportional adjustment: e.g. +5% above target -> ~+2.5% stability pace; -8% below -> ~-4% pace
  const retentionDelta = actualRetention - targetRetention;
  const prevFactor = clamp(settings.personalPaceFactor || 1.0, 0.75, 1.35);
  const nudged = clamp(prevFactor * (1 + retentionDelta * 0.5), 0.75, 1.35);
  const nextFactor = Number(nudged.toFixed(3));

  return {
    didCalibrate: true,
    personalPaceFactor: nextFactor,
    lastCalibratedReviewCount: currentMilestone,
    actualRetention: Number(actualRetention.toFixed(4)),
    targetRetention: Number(targetRetention.toFixed(4)),
    sampleSize: recentWindow.length,
  };
}

/**
 * Enumerates all local YYYY-MM-DD date keys spanned by [startTs, endTs] inclusive.
 */
export function enumerateLocalDateKeys(startTs: number, endTs: number): string[] {
  if (!Number.isFinite(startTs) || !Number.isFinite(endTs)) return [];
  const start = new Date(Math.min(startTs, endTs));
  start.setHours(0, 0, 0, 0);
  const end = new Date(Math.max(startTs, endTs));
  end.setHours(0, 0, 0, 0);

  const keys: string[] = [];
  const cursor = new Date(start.getTime());
  let safety = 0;
  while (cursor.getTime() <= end.getTime() && safety < 3660) {
    const y = cursor.getFullYear();
    const m = String(cursor.getMonth() + 1).padStart(2, '0');
    const d = String(cursor.getDate()).padStart(2, '0');
    keys.push(`${y}-${m}-${d}`);
    cursor.setDate(cursor.getDate() + 1);
    safety += 1;
  }
  return keys;
}

/**
 * Formats a Freeze Mode paused duration cleanly (e.g. "2d 4h", "5h 12m", "18m", "<1m").
 */
export function formatPausedDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '<1m';
  const totalMinutes = Math.floor(ms / MS_PER_MINUTE);
  if (totalMinutes < 1) return '<1m';
  if (totalMinutes < 60) return `${totalMinutes}m`;
  const totalHours = Math.floor(totalMinutes / 60);
  const remMinutes = totalMinutes % 60;
  if (totalHours < 24) {
    return remMinutes > 0 ? `${totalHours}h ${remMinutes}m` : `${totalHours}h`;
  }
  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
}

/**
 * Exact FSRS-5 interval equation inverted from R(I, S) = targetRetention:
 *   I = (S / (19/81)) * (targetRetention^(-2) - 1) * personalPaceFactor
 * At targetRetention = 0.90 (default) and personalPaceFactor = 1.0, I = S identically.
 */
export function nextIntervalDays(
  stability: number,
  targetRetention = DEFAULT_TARGET_RETENTION,
  personalPaceFactor = 1.0
): number {
  const desiredR = clampTargetRetention(targetRetention);
  const paceMult = clamp(personalPaceFactor, 0.75, 1.35);
  const rawDays =
    (stability / FSRS_FACTOR) * (Math.pow(desiredR, 1 / FSRS_DECAY) - 1) * paceMult;
  return clamp(Math.round(rawDays), 1, MAX_INTERVAL_DAYS);
}

export interface RatingOutcome {
  rating: FsrsRating;
  nextState: FsrsCardState;
  predictedRetrievability: number;
  intervalMs: number;
  intervalLabel: string;
}

export function formatIntervalMs(ms: number): string {
  const minutes = Math.round(ms / MS_PER_MINUTE);
  if (minutes < 1) return '<1m';
  if (minutes < 60) return `${minutes}m`;
  const hours = ms / (60 * MS_PER_MINUTE);
  if (hours < 24) return `${Math.round(hours)}h`;
  const days = ms / MS_PER_DAY;
  if (days < 30) return `${Math.max(1, Math.round(days))}d`;
  if (days < 365) return `${(days / 30).toFixed(1).replace(/\.0$/, '')}mo`;
  return `${(days / 365).toFixed(1).replace(/\.0$/, '')}y`;
}

/**
 * Formats stability days compactly for badges (e.g. "1.8d", "14d", "2.1mo").
 */
export function formatStabilityShort(stabilityDays: number): string {
  if (stabilityDays <= 0) return '—';
  if (stabilityDays < 10) return `${stabilityDays.toFixed(1)}d`;
  if (stabilityDays < 60) return `${Math.round(stabilityDays)}d`;
  if (stabilityDays < 365) return `${(stabilityDays / 30).toFixed(1).replace(/\.0$/, '')}mo`;
  return `${(stabilityDays / 365).toFixed(1).replace(/\.0$/, '')}y`;
}

/**
 * Computes the next authentic Anki FSRS-5 card state and interval for a given rating (1..4).
 * Enforces genuine Anki Learning Steps (1m / 6m / 10m -> 1d graduation, Easy = 3d-4d)
 * before handing off to multi-day FSRS-5 exponential memory growth.
 */
export function scheduleFsrsRating(
  current: FsrsCardState,
  rating: FsrsRating,
  now = Date.now(),
  targetRetention = DEFAULT_TARGET_RETENTION,
  adaptive: FsrsAdaptiveOptions = {}
): RatingOutcome {
  const desiredRetention = clampTargetRetention(adaptive.targetRetention ?? targetRetention);
  const personalPace = clamp(adaptive.personalPaceFactor ?? 1.0, 0.75, 1.35);
  const goodResponseFactor = computeResponseTimeFactor(adaptive.responseTimeMs);
  const elapsedDays =
    current.lastReviewAt !== null
      ? Math.max(0, (now - current.lastReviewAt) / MS_PER_DAY)
      : 0;

  const predictedRetrievability =
    current.state === 'new' || current.lastReviewAt === null || current.stability <= 0
      ? 1
      : computeRetrievability(elapsedDays, current.stability);

  const currentStep = current.stepIndex ?? 0;

  let nextStability = current.stability;
  let nextDiff = current.difficulty;
  let nextStatus = current.state;
  let nextLapses = current.lapses;
  let nextStepIndex = currentStep;
  let intervalMs = MS_PER_MINUTE;
  let scheduledDays = 0;

  // Explicit FSRS State Machine — strictly switches on `current.state` + `stepIndex`
  // (no `reps === 0` or `reps >= 1` shortcuts). Multi-day FSRS-5 dynamics only activate
  // once a card graduates out of Learning / Relearning into the explicit `'review'` state.
  switch (current.state) {
    case 'new': {
      // Initial New card steps:
      //   [1] Again = 1m (Learning Step 0)
      //   [2] Hard  = 6m (Learning Step 0)
      //   [3] Good  = 10m (Learning Step 1 -> 1d graduation)
      //   [4] Easy  = 3d (Graduate directly to Review)
      nextDiff = initDifficulty(rating);

      if (rating === 1) {
        nextStatus = 'learning';
        nextStepIndex = 0;
        nextStability = initStability(1);
        intervalMs = 1 * MS_PER_MINUTE;
        scheduledDays = 0;
      } else if (rating === 2) {
        nextStatus = 'learning';
        nextStepIndex = 0;
        nextStability = initStability(2);
        intervalMs = 6 * MS_PER_MINUTE;
        scheduledDays = 0;
      } else if (rating === 3) {
        nextStatus = 'learning';
        nextStepIndex = 1;
        nextStability = clamp(initStability(3) * 0.8, 0.9, 1.35);
        intervalMs = 10 * MS_PER_MINUTE;
        scheduledDays = 0;
      } else {
        nextStatus = 'review';
        nextStepIndex = 0;
        nextStability = 3.0;
        scheduledDays = 3;
        intervalMs = 3 * MS_PER_DAY;
      }
      break;
    }

    case 'learning': {
      const prevD = current.difficulty > 0 ? current.difficulty : initDifficulty(3);
      const prevS = Math.max(0.4, current.stability || initStability(3));
      nextDiff = nextDifficulty(prevD, rating);

      if (currentStep === 0) {
        // Learning Step 0: Again=1m (Step 0), Hard=6m (Step 0), Good=10m (Step 1), Easy=3d (Review)
        if (rating === 1) {
          nextStatus = 'learning';
          nextStepIndex = 0;
          nextStability = clamp(nextShortTermStability(prevS, 1), 0.35, 1.0);
          intervalMs = 1 * MS_PER_MINUTE;
          scheduledDays = 0;
        } else if (rating === 2) {
          nextStatus = 'learning';
          nextStepIndex = 0;
          nextStability = clamp(nextShortTermStability(prevS, 2), 0.5, 1.25);
          intervalMs = 6 * MS_PER_MINUTE;
          scheduledDays = 0;
        } else if (rating === 3) {
          nextStatus = 'learning';
          nextStepIndex = 1;
          nextStability = clamp(nextShortTermStability(prevS, 3), 0.9, 1.4);
          intervalMs = 10 * MS_PER_MINUTE;
          scheduledDays = 0;
        } else {
          nextStatus = 'review';
          nextStepIndex = 0;
          nextStability = 3.0;
          scheduledDays = 3;
          intervalMs = 3 * MS_PER_DAY;
        }
      } else {
        // Learning Step 1: Again=1m (Step 0), Hard=10m (Step 1), Good=1d (Review), Easy=3d (Review)
        if (rating === 1) {
          nextStatus = 'learning';
          nextStepIndex = 0;
          nextStability = clamp(nextShortTermStability(prevS, 1), 0.35, 1.0);
          intervalMs = 1 * MS_PER_MINUTE;
          scheduledDays = 0;
        } else if (rating === 2) {
          nextStatus = 'learning';
          nextStepIndex = 1;
          nextStability = clamp(nextShortTermStability(prevS, 2), 0.7, 1.35);
          intervalMs = 10 * MS_PER_MINUTE;
          scheduledDays = 0;
        } else if (rating === 3) {
          nextStatus = 'review';
          nextStepIndex = 0;
          const graduatedS =
            clamp(nextShortTermStability(prevS, 3) * 0.72, 1.05, 1.55) * goodResponseFactor;
          nextStability = clamp(graduatedS, 0.95, 1.85);
          scheduledDays = 1;
          intervalMs = 1 * MS_PER_DAY;
        } else {
          nextStatus = 'review';
          nextStepIndex = 0;
          nextStability = 3.0;
          scheduledDays = 3;
          intervalMs = 3 * MS_PER_DAY;
        }
      }
      break;
    }

    case 'relearning': {
      const prevD = current.difficulty > 0 ? current.difficulty : initDifficulty(2);
      const prevS = Math.max(0.25, current.stability || initStability(1));
      nextDiff = nextDifficulty(prevD, rating);

      if (currentStep === 0) {
        // Relearning Step 0: Again=1m (Step 0), Hard=6m (Step 0), Good=10m (Step 1), Easy=Graduate to Review
        if (rating === 1) {
          nextStatus = 'relearning';
          nextStepIndex = 0;
          nextStability = Math.max(0.2, nextShortTermStability(prevS, 1));
          intervalMs = 1 * MS_PER_MINUTE;
          scheduledDays = 0;
        } else if (rating === 2) {
          nextStatus = 'relearning';
          nextStepIndex = 0;
          nextStability = Math.max(0.35, nextShortTermStability(prevS, 2));
          intervalMs = 6 * MS_PER_MINUTE;
          scheduledDays = 0;
        } else if (rating === 3) {
          nextStatus = 'relearning';
          nextStepIndex = 1;
          nextStability = Math.max(0.55, nextShortTermStability(prevS, 3));
          intervalMs = 10 * MS_PER_MINUTE;
          scheduledDays = 0;
        } else {
          nextStatus = 'review';
          nextStepIndex = 0;
          const goodS = Math.max(0.6, nextShortTermStability(prevS, 3) * goodResponseFactor);
          const goodDays = Math.max(1, nextIntervalDays(goodS, desiredRetention, personalPace));
          nextStability = Math.max(goodS + 0.8, nextShortTermStability(prevS, 4));
          scheduledDays = Math.max(goodDays + 1, nextIntervalDays(nextStability, desiredRetention, personalPace));
          intervalMs = scheduledDays * MS_PER_DAY;
        }
      } else {
        // Relearning Step 1: Again=1m (Step 0), Hard=10m (Step 1), Good=Graduate to Review, Easy=Graduate to Review
        if (rating === 1) {
          nextStatus = 'relearning';
          nextStepIndex = 0;
          nextStability = Math.max(0.2, nextShortTermStability(prevS, 1));
          intervalMs = 1 * MS_PER_MINUTE;
          scheduledDays = 0;
        } else if (rating === 2) {
          nextStatus = 'relearning';
          nextStepIndex = 1;
          nextStability = Math.max(0.45, nextShortTermStability(prevS, 2));
          intervalMs = 10 * MS_PER_MINUTE;
          scheduledDays = 0;
        } else if (rating === 3) {
          nextStatus = 'review';
          nextStepIndex = 0;
          nextStability = Math.max(0.75, nextShortTermStability(prevS, 3) * goodResponseFactor);
          scheduledDays = Math.max(1, nextIntervalDays(nextStability, desiredRetention, personalPace));
          intervalMs = scheduledDays * MS_PER_DAY;
        } else {
          nextStatus = 'review';
          nextStepIndex = 0;
          const goodS = Math.max(0.75, nextShortTermStability(prevS, 3) * goodResponseFactor);
          const goodDays = Math.max(1, nextIntervalDays(goodS, desiredRetention, personalPace));
          nextStability = Math.max(goodS + 0.8, nextShortTermStability(prevS, 4));
          scheduledDays = Math.max(goodDays + 1, nextIntervalDays(nextStability, desiredRetention, personalPace));
          intervalMs = scheduledDays * MS_PER_DAY;
        }
      }
      break;
    }

    case 'review': {
      // Full authentic FSRS-5 multi-day dynamics
      const prevS = Math.max(0.25, current.stability);
      const prevD = current.difficulty > 0 ? current.difficulty : initDifficulty(3);
      const r = predictedRetrievability;
      nextDiff = nextDifficulty(prevD, rating);

      if (rating === 1) {
        // Lapse: dedicated FSRS-5 post-lapse Stability recalculation -> Relearning Step 0 (1m)
        nextLapses += 1;
        nextStatus = 'relearning';
        nextStepIndex = 0;
        nextStability =
          elapsedDays < 1
            ? nextShortTermStability(prevS, 1)
            : nextForgetStability(nextDiff, prevS, r);
        intervalMs = 1 * MS_PER_MINUTE;
        scheduledDays = 0;
      } else {
        nextStatus = 'review';
        nextStepIndex = 0;
        const isSameDay = elapsedDays < 1;
        const sHard = isSameDay
          ? nextShortTermStability(prevS, 2)
          : nextRecallStability(nextDiff, prevS, r, 2);
        const rawSGood = isSameDay
          ? nextShortTermStability(prevS, 3)
          : nextRecallStability(nextDiff, prevS, r, 3);
        // Apply response-time micro-adjustment to Good stability growth (fast effortless recall boosts, long hesitation tempers)
        const sGood = Math.max(0.1, rawSGood * goodResponseFactor);
        const sEasy = isSameDay
          ? nextShortTermStability(prevS, 4)
          : nextRecallStability(nextDiff, prevS, r, 4);

        let dHard = nextIntervalDays(sHard, desiredRetention, personalPace);
        let dGood = nextIntervalDays(sGood, desiredRetention, personalPace);
        let dEasy = nextIntervalDays(sEasy, desiredRetention, personalPace);

        // Anki FSRS-5 monotonic interval guards
        dHard = Math.min(dHard, dGood);
        dGood = Math.max(dGood, dHard + 1);
        dEasy = Math.max(dEasy, dGood + 1);

        if (rating === 2) {
          nextStability = sHard;
          scheduledDays = dHard;
        } else if (rating === 3) {
          nextStability = sGood;
          scheduledDays = dGood;
        } else {
          nextStability = sEasy;
          scheduledDays = dEasy;
        }
        intervalMs = scheduledDays * MS_PER_DAY;
      }
      break;
    }
  }

  const nextState: FsrsCardState = {
    state: nextStatus,
    stability: Number(nextStability.toFixed(3)),
    difficulty: Number(nextDiff.toFixed(3)),
    retrievability: Number(predictedRetrievability.toFixed(4)),
    elapsedDays: Number(elapsedDays.toFixed(3)),
    scheduledDays,
    reps: current.reps + 1,
    lapses: nextLapses,
    stepIndex: nextStepIndex,
    lastReviewAt: now,
    dueAt: now + intervalMs,
  };

  return {
    rating,
    nextState,
    predictedRetrievability,
    intervalMs,
    intervalLabel: formatIntervalMs(intervalMs),
  };
}

export function previewAllRatings(
  current: FsrsCardState,
  now = Date.now(),
  targetRetention = DEFAULT_TARGET_RETENTION,
  adaptive: FsrsAdaptiveOptions = {}
): Record<FsrsRating, RatingOutcome> {
  return {
    1: scheduleFsrsRating(current, 1, now, targetRetention, adaptive),
    2: scheduleFsrsRating(current, 2, now, targetRetention, adaptive),
    3: scheduleFsrsRating(current, 3, now, targetRetention, adaptive),
    4: scheduleFsrsRating(current, 4, now, targetRetention, adaptive),
  };
}

// --- Deck Hierarchy & Live Per-Mask Anki Counters ---

export interface DeckCounts {
  newCount: number;
  learningCount: number;
  dueCount: number;
  totalCount: number;
}

export function getDeckSubtreeIds(deckId: string, decks: Deck[]): Set<string> {
  const result = new Set<string>([deckId]);
  let expanded = true;
  while (expanded) {
    expanded = false;
    for (const d of decks) {
      if (d.parentId && result.has(d.parentId) && !result.has(d.id)) {
        result.add(d.id);
        expanded = true;
      }
    }
  }
  return result;
}

export function getDeckFullPath(deckId: string | null | undefined, decks: Deck[]): string {
  if (!deckId) return 'Unassigned';
  const byId = new Map(decks.map((d) => [d.id, d]));
  const parts: string[] = [];
  let curr = byId.get(deckId);
  const visited = new Set<string>();
  while (curr && !visited.has(curr.id)) {
    visited.add(curr.id);
    parts.unshift(curr.name);
    curr = curr.parentId ? byId.get(curr.parentId) : undefined;
  }
  return parts.length > 0 ? parts.join(' › ') : 'Unassigned';
}

export function computeCountsForMaskCards(cards: MaskCard[], now = Date.now()): DeckCounts {
  let newCount = 0;
  let learningCount = 0;
  let dueCount = 0;

  for (const card of cards) {
    if (card.state === 'new') {
      newCount += 1;
    } else if (card.state === 'learning' || card.state === 'relearning') {
      learningCount += 1;
    } else if (card.dueTimestamp <= now) {
      dueCount += 1;
    }
  }

  return {
    newCount,
    learningCount,
    dueCount,
    totalCount: cards.length,
  };
}

export function computeDeckTreeMaskCounts(
  deckId: string,
  decks: Deck[],
  maskCards: MaskCard[],
  now = Date.now()
): DeckCounts {
  const subtree = getDeckSubtreeIds(deckId, decks);
  const matching = maskCards.filter((c) => c.deckId && subtree.has(c.deckId));
  return computeCountsForMaskCards(matching, now);
}

export interface TodayDailyUsage {
  newStudiedToday: number;
  reviewsStudiedToday: number;
  totalStudiedToday: number;
}

export function computeTodayDailyUsage(logs: ReviewLog[], now = Date.now()): TodayDailyUsage {
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const todayMs = startOfToday.getTime();

  let newStudiedToday = 0;
  let reviewsStudiedToday = 0;
  let totalStudiedToday = 0;

  for (const log of logs) {
    if (log.reviewedAt < todayMs) continue;
    totalStudiedToday += 1;
    if (log.stateBefore === 'new') {
      newStudiedToday += 1;
    } else if (log.stateBefore === 'review') {
      reviewsStudiedToday += 1;
    }
  }

  return { newStudiedToday, reviewsStudiedToday, totalStudiedToday };
}

export interface StudyTimeSummary {
  todayTotalMs: number;
  todayCardCount: number;
  avgMsPerCard: number;
  totalMsByTopic: Map<string, number>;
  totalMsByDeck: Map<string, number>;
}

const FALLBACK_CARD_DURATION_MS = 8000; // Legacy logs without durationMs count conservatively as 8s

export function computeStudyTimeSummary(
  logs: ReviewLog[],
  topics: TopicSlice[],
  now = Date.now()
): StudyTimeSummary {
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const todayMs = startOfToday.getTime();

  const topicDeckMap = new Map(topics.map((t) => [t.id, t.deckId ?? null]));
  const totalMsByTopic = new Map<string, number>();
  const totalMsByDeck = new Map<string, number>();

  let todayTotalMs = 0;
  let todayCardCount = 0;
  let allTotalMs = 0;
  let allCardCount = 0;

  for (const log of logs) {
    const dur =
      typeof log.durationMs === 'number' && Number.isFinite(log.durationMs) && log.durationMs > 0
        ? Math.min(300_000, log.durationMs)
        : FALLBACK_CARD_DURATION_MS;

    allTotalMs += dur;
    allCardCount += 1;

    if (log.reviewedAt >= todayMs) {
      todayTotalMs += dur;
      todayCardCount += 1;
    }

    totalMsByTopic.set(log.topicId, (totalMsByTopic.get(log.topicId) ?? 0) + dur);
    const resolvedDeckId = log.deckId ?? topicDeckMap.get(log.topicId) ?? null;
    if (resolvedDeckId) {
      totalMsByDeck.set(resolvedDeckId, (totalMsByDeck.get(resolvedDeckId) ?? 0) + dur);
    }
  }

  const avgMsPerCard =
    todayCardCount > 0
      ? Math.round(todayTotalMs / todayCardCount)
      : allCardCount > 0
      ? Math.round(allTotalMs / allCardCount)
      : 0;

  return {
    todayTotalMs,
    todayCardCount,
    avgMsPerCard,
    totalMsByTopic,
    totalMsByDeck,
  };
}

export function getDeckTreeStudyTimeMs(
  deckId: string,
  decks: Deck[],
  summary: StudyTimeSummary
): number {
  const subtree = getDeckSubtreeIds(deckId, decks);
  let sum = 0;
  for (const id of subtree) {
    sum += summary.totalMsByDeck.get(id) ?? 0;
  }
  return sum;
}

export function formatStudyDuration(ms: number): string {
  if (!ms || ms <= 0) return '0m';
  const totalSeconds = Math.round(ms / 1000);
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const remSeconds = totalSeconds % 60;
  if (totalMinutes < 60) {
    return remSeconds > 0 && totalMinutes < 10 ? `${totalMinutes}m ${remSeconds}s` : `${totalMinutes}m`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const remMinutes = totalMinutes % 60;
  return remMinutes > 0 ? `${hours}h ${remMinutes}m` : `${hours}h`;
}

export function formatAvgTimePerCard(ms: number): string {
  if (!ms || ms <= 0) return '0.0s';
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const mins = Math.floor(seconds / 60);
  const remSec = Math.round(seconds % 60);
  return `${mins}m ${remSec}s`;
}

export interface QueueBuildOptions {
  dailyNewLimit?: number;
  dailyReviewLimit?: number;
  cardOrder?: ReviewCardOrder;
  newCardPosition?: NewCardPosition;
  reviewLogs?: ReviewLog[];
  topicId?: string;
}

function shuffleInPlace<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function interleaveArrays<T>(primary: T[], secondary: T[]): T[] {
  if (primary.length === 0) return secondary;
  if (secondary.length === 0) return primary;
  const result: T[] = [];
  const step = Math.max(1, Math.floor(primary.length / secondary.length));
  let sIdx = 0;
  for (let pIdx = 0; pIdx < primary.length; pIdx++) {
    result.push(primary[pIdx]);
    if ((pIdx + 1) % step === 0 && sIdx < secondary.length) {
      result.push(secondary[sIdx++]);
    }
  }
  while (sIdx < secondary.length) {
    result.push(secondary[sIdx++]);
  }
  return result;
}

/**
 * Builds the authentic Anki per-mask study queue for a deck (including nested sub-decks),
 * a single topic (when `options.topicId` is provided), or unassigned cards (`deckId === null`).
 *
 * Authentic Anki priority:
 *   1. Red (Learning & Relearning / Wrong cards) ALWAYS appear first (lapsed/wrong first).
 *   2. Green (Due Review cards) appear next (respecting Daily Review Limit).
 *   3. Blue (New cards) appear last — or before/mixed with reviews per Settings (respecting Daily New Limit).
 */
export function buildDeckMaskQueue(
  deckId: string | null,
  decks: Deck[],
  topics: TopicSlice[],
  maskCards: MaskCard[],
  now = Date.now(),
  options: QueueBuildOptions = {}
): MaskCard[] {
  const validDeckIds = new Set(decks.map((d) => d.id));
  const topicCreatedById = new Map(topics.map((t) => [t.id, t.createdAt]));

  const cardOrder: ReviewCardOrder = options.cardOrder ?? 'wrong-first';
  const newCardPosition: NewCardPosition = options.newCardPosition ?? 'after-reviews';
  const dailyNewLimit = options.dailyNewLimit ?? DEFAULT_APP_SETTINGS.dailyNewLimit;
  const dailyReviewLimit = options.dailyReviewLimit ?? DEFAULT_APP_SETTINGS.dailyReviewLimit;

  const subtree =
    !options.topicId && deckId !== null ? getDeckSubtreeIds(deckId, decks) : null;

  const pool = options.topicId
    ? maskCards.filter((c) => c.topicId === options.topicId)
    : deckId === null
    ? maskCards.filter((c) => !c.deckId || !validDeckIds.has(c.deckId))
    : maskCards.filter((c) => c.deckId && subtree!.has(c.deckId));

  const topicDeckById = new Map(topics.map((t) => [t.id, t.deckId ?? null]));
  const scopedLogs = options.reviewLogs
    ? options.reviewLogs.filter((log) => {
        if (options.topicId) return log.topicId === options.topicId;
        const resolvedDeckId = log.deckId ?? topicDeckById.get(log.topicId) ?? null;
        if (deckId === null) {
          return !resolvedDeckId || !validDeckIds.has(resolvedDeckId);
        }
        return Boolean(resolvedDeckId && subtree!.has(resolvedDeckId));
      })
    : undefined;

  const usage = scopedLogs
    ? computeTodayDailyUsage(scopedLogs, now)
    : { newStudiedToday: 0, reviewsStudiedToday: 0, totalStudiedToday: 0 };

  const remainingNewQuota = Math.max(0, dailyNewLimit - usage.newStudiedToday);
  const remainingReviewQuota = Math.max(0, dailyReviewLimit - usage.reviewsStudiedToday);

  const wrongOrLearning: MaskCard[] = [];
  const dueReviews: MaskCard[] = [];
  const freshNew: MaskCard[] = [];

  for (const c of pool) {
    if (!topicCreatedById.has(c.topicId)) continue;
    if (c.state === 'relearning' || c.state === 'learning') {
      wrongOrLearning.push(c);
    } else if (c.state === 'review' && c.dueTimestamp <= now) {
      dueReviews.push(c);
    } else if (c.state === 'new') {
      freshNew.push(c);
    }
  }

  const groupByTopic = (
    list: MaskCard[],
    mode: 'wrong-first' | 'due-order' | 'created' | 'random'
  ): MaskCard[] => {
    const groups = new Map<string, MaskCard[]>();
    for (const c of list) {
      const arr = groups.get(c.topicId);
      if (arr) arr.push(c);
      else groups.set(c.topicId, [c]);
    }

    const orderedGroups = Array.from(groups.entries()).map(([topicId, cards]) => {
      cards.sort((a, b) => {
        if (mode === 'wrong-first') {
          const aWrong = a.state === 'relearning' || a.lapses > 0 ? 0 : 1;
          const bWrong = b.state === 'relearning' || b.lapses > 0 ? 0 : 1;
          if (aWrong !== bWrong) return aWrong - bWrong;
        }
        return a.maskIndex - b.maskIndex;
      });
      const hasRelearning = cards.some((c) => c.state === 'relearning' || c.lapses > 0);
      const earliestDue = Math.min(...cards.map((c) => c.dueTimestamp));
      const topicCreated = topicCreatedById.get(topicId) ?? 0;
      return { cards, hasRelearning, earliestDue, topicCreated };
    });

    if (mode === 'random') {
      return shuffleInPlace(orderedGroups).flatMap((g) => g.cards);
    }

    orderedGroups.sort((a, b) => {
      if (mode === 'wrong-first') {
        if (a.hasRelearning !== b.hasRelearning) return a.hasRelearning ? -1 : 1;
        return a.earliestDue - b.earliestDue;
      }
      if (mode === 'due-order') {
        return a.earliestDue - b.earliestDue;
      }
      return a.topicCreated - b.topicCreated;
    });

    return orderedGroups.flatMap((g) => g.cards);
  };

  // Respect daily limits on Green Reviews and Blue New cards (Red Learning/Wrong cards are never blocked)
  const orderedDue = groupByTopic(
    dueReviews,
    cardOrder === 'random' ? 'random' : 'due-order'
  ).slice(0, remainingReviewQuota);

  const orderedNew = groupByTopic(
    freshNew,
    cardOrder === 'random' ? 'random' : 'created'
  ).slice(0, remainingNewQuota);

  const orderedRed = groupByTopic(
    wrongOrLearning,
    cardOrder === 'random' ? 'wrong-first' : cardOrder
  );

  // Combine Green Due & Blue New according to Settings
  let reviewsAndNew: MaskCard[];
  if (newCardPosition === 'before-reviews') {
    reviewsAndNew = [...orderedNew, ...orderedDue];
  } else if (newCardPosition === 'mix-with-reviews') {
    reviewsAndNew = interleaveArrays(orderedDue, orderedNew);
  } else {
    reviewsAndNew = [...orderedDue, ...orderedNew];
  }

  // Authentic Anki priority: Red (Learning / Relearning / Wrong) ALWAYS comes first
  if (cardOrder === 'due-order') {
    const mergedDue = groupByTopic([...wrongOrLearning, ...orderedDue], 'due-order');
    if (newCardPosition === 'before-reviews') return [...orderedNew, ...mergedDue];
    if (newCardPosition === 'mix-with-reviews') return interleaveArrays(mergedDue, orderedNew);
    return [...mergedDue, ...orderedNew];
  }

  return [...orderedRed, ...reviewsAndNew];
}

export function formatDueDateLabel(
  cardOrFsrs: FsrsCardState | MaskCard,
  now = Date.now()
): string {
  if (cardOrFsrs.state === 'new') return 'Ready (New)';
  const dueAt = 'dueTimestamp' in cardOrFsrs ? cardOrFsrs.dueTimestamp : cardOrFsrs.dueAt;
  const diff = dueAt - now;
  if (diff <= 0) return 'Due now';
  if (diff < 60 * MS_PER_MINUTE) {
    const mins = Math.max(1, Math.round(diff / MS_PER_MINUTE));
    return `In ${mins}m`;
  }
  if (diff < 24 * MS_PER_MINUTE * 60) {
    const hrs = Math.max(1, Math.round(diff / (60 * MS_PER_MINUTE)));
    return `In ${hrs}h`;
  }
  const days = Math.round(diff / MS_PER_DAY);
  if (days === 1) return 'Tomorrow';
  if (days < 14) return `In ${days} days`;
  return new Date(dueAt).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: days > 300 ? 'numeric' : undefined,
  });
}

// --- Memory Curve Analytics Helpers (Per-Mask Card) ---

export interface ForgettingCurveBucket {
  dayCenter: number;
  label: string;
  actualRecallPct: number;
  predictedPct: number;
  sampleCount: number;
}

export interface WeakMaskCardEntry {
  card: MaskCard;
  topic: TopicSlice;
  difficulty: number;
  stability: number;
  currentRetrievability: number;
  recallRatePct: number | null; // null if never reviewed
  reviewCount: number;
  lapseCount: number;
  weaknessScore: number;
}

export interface DailyQuestSummary {
  reviewedToday: number;
  recalledToday: number;
  dueTomorrow: number;
  dueTodayOrOverdue: number;
  currentStreakDays: number;
}

function localDateKey(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function computeDailyQuestSummary(
  maskCards: MaskCard[],
  logs: ReviewLog[],
  now = Date.now()
): DailyQuestSummary {
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const todayMs = startOfToday.getTime();
  const tomorrowStartMs = todayMs + MS_PER_DAY;
  const tomorrowEndMs = tomorrowStartMs + MS_PER_DAY;

  let reviewedToday = 0;
  let recalledToday = 0;
  const activeDayKeys = new Set<string>();

  for (const log of logs) {
    activeDayKeys.add(localDateKey(log.reviewedAt));
    if (log.reviewedAt >= todayMs) {
      reviewedToday += 1;
      if (log.recalled) recalledToday += 1;
    }
  }

  let dueTomorrow = 0;
  let dueTodayOrOverdue = 0;
  for (const card of maskCards) {
    if (card.state === 'new') continue;
    if (card.dueTimestamp <= tomorrowStartMs) {
      dueTodayOrOverdue += 1;
    } else if (card.dueTimestamp > tomorrowStartMs && card.dueTimestamp <= tomorrowEndMs) {
      dueTomorrow += 1;
    }
  }

  // Consecutive study days streak (ending today, or ending yesterday if user hasn't reviewed yet today)
  let currentStreakDays = 0;
  const cursor = new Date(todayMs);
  if (!activeDayKeys.has(localDateKey(cursor.getTime()))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (activeDayKeys.has(localDateKey(cursor.getTime()))) {
    currentStreakDays += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  return {
    reviewedToday,
    recalledToday,
    dueTomorrow,
    dueTodayOrOverdue,
    currentStreakDays,
  };
}

/**
 * Ranks the 5–10 weakest individual Mask Cards by highest FSRS-5 Difficulty (D),
 * lowest empirical recall rate, lapses, and lowest current Retrievability (R).
 */
export function computeWeakestMaskCards(
  maskCards: MaskCard[],
  topics: TopicSlice[],
  logs: ReviewLog[],
  maxItems = 8,
  now = Date.now()
): WeakMaskCardEntry[] {
  const topicById = new Map(topics.map((t) => [t.id, t]));
  const logsByMask = new Map<string, ReviewLog[]>();
  for (const log of logs) {
    if (!log.maskId) continue;
    const arr = logsByMask.get(log.maskId);
    if (arr) arr.push(log);
    else logsByMask.set(log.maskId, [log]);
  }

  const entries: WeakMaskCardEntry[] = [];
  for (const card of maskCards) {
    const topic = topicById.get(card.topicId);
    if (!topic) continue;

    const cLogs = logsByMask.get(card.id) ?? [];
    const reviewCount = Math.max(cLogs.length, card.reps);
    const recalledCount = cLogs.filter((l) => l.recalled).length;
    const recallRatePct =
      cLogs.length > 0
        ? Math.round((recalledCount / cLogs.length) * 100)
        : card.reps > 0
        ? Math.round((Math.max(0, card.reps - card.lapses) / card.reps) * 100)
        : null;

    const currentR = getCurrentRetrievability(card, now);
    const effectiveDifficulty = card.difficulty > 0 ? card.difficulty : 0;

    let weaknessScore = 0;
    if (reviewCount > 0) {
      const recallPenalty = recallRatePct !== null ? (100 - recallRatePct) * 0.12 : 0;
      const retrievabilityPenalty = (1 - currentR) * 8;
      weaknessScore =
        10 +
        effectiveDifficulty * 2.2 +
        recallPenalty +
        card.lapses * 3.5 +
        retrievabilityPenalty;
    } else {
      weaknessScore = 1;
    }

    entries.push({
      card,
      topic,
      difficulty: effectiveDifficulty,
      stability: card.stability,
      currentRetrievability: currentR,
      recallRatePct,
      reviewCount,
      lapseCount: card.lapses,
      weaknessScore,
    });
  }

  const reviewed = entries.filter((e) => e.reviewCount > 0);
  const source = reviewed.length > 0 ? reviewed : entries;

  return source
    .sort((a, b) => {
      if (Math.abs(b.weaknessScore - a.weaknessScore) > 0.01) {
        return b.weaknessScore - a.weaknessScore;
      }
      return b.difficulty - a.difficulty;
    })
    .slice(0, maxItems);
}

/**
 * Buckets review logs by Days Since Review to plot empirical Actual Recall Rate %
 * alongside the predicted FSRS-5 decay curve.
 */
export function buildForgettingCurveAnalytics(
  maskCards: MaskCard[],
  logs: ReviewLog[]
): {
  meanStability: number;
  dipBelow85Day: number;
  maxDaysAxis: number;
  actualBuckets: ForgettingCurveBucket[];
  hasEmpiricalData: boolean;
} {
  const reviewedCards = maskCards.filter((c) => c.stability > 0);
  const meanStability =
    reviewedCards.length > 0
      ? reviewedCards.reduce((sum, c) => sum + c.stability, 0) / reviewedCards.length
      : W[2]; // Calibrated baseline stability (2.15d) when vault has no reviews yet

  const dipBelow85Day = daysUntilRetentionThreshold(meanStability, 0.85);

  const BUCKET_DEFS = [
    { min: 0, max: 0.5, center: 0.25, label: '<1d' },
    { min: 0.5, max: 1.5, center: 1, label: '1d' },
    { min: 1.5, max: 3.5, center: 2.5, label: '2–3d' },
    { min: 3.5, max: 7.5, center: 5.5, label: '4–7d' },
    { min: 7.5, max: 14.5, center: 11, label: '8–14d' },
    { min: 14.5, max: 25.5, center: 20, label: '15–25d' },
    { min: 25.5, max: Infinity, center: 30, label: '26d+' },
  ];

  const followUpLogs = logs.filter((l) => l.stateBefore !== 'new');
  const effectiveLogs = followUpLogs.length > 0 ? followUpLogs : logs;

  const actualBuckets: ForgettingCurveBucket[] = [];
  for (const def of BUCKET_DEFS) {
    const matched = effectiveLogs.filter(
      (l) => l.elapsedDays >= def.min && l.elapsedDays < def.max
    );
    if (matched.length === 0) continue;
    const recalled = matched.filter((l) => l.recalled).length;
    const avgElapsed =
      matched.reduce((acc, l) => acc + l.elapsedDays, 0) / matched.length;
    const dayCenter = Math.min(30, Number(avgElapsed.toFixed(1)));
    const predictedPct = Math.round(computeRetrievability(dayCenter, meanStability) * 100);
    actualBuckets.push({
      dayCenter,
      label: def.label,
      actualRecallPct: Math.round((recalled / matched.length) * 100),
      predictedPct,
      sampleCount: matched.length,
    });
  }

  const maxObservedDay = actualBuckets.reduce((m, b) => Math.max(m, b.dayCenter), 0);
  const maxDaysAxis = Math.max(
    14,
    Math.min(60, Math.ceil(Math.max(dipBelow85Day * 2.2, maxObservedDay + 2, 14)))
  );

  return {
    meanStability,
    dipBelow85Day,
    maxDaysAxis,
    actualBuckets,
    hasEmpiricalData: actualBuckets.length > 0,
  };
}

export interface InteractiveCurveDaySnapshot {
  day: number;
  predictedPct: number;
  actualRecallPct: number | null;
  sampleCount: number;
  cardsInZone: number;
  zoneLabel: string;
}

/**
 * Inspects any tapped/dragged day on the Forgetting Curve to show:
 * - Predicted FSRS-5 recall %
 * - Empirical actual recall % in the surrounding day window (if logs exist)
 * - How many Mask Cards currently sit in that memory zone (by stability / scheduled horizon)
 */
export function inspectForgettingCurveDay(
  day: number,
  meanStability: number,
  maxDaysAxis: number,
  maskCards: MaskCard[],
  logs: ReviewLog[],
  now = Date.now()
): InteractiveCurveDaySnapshot {
  const clampedDay = Math.max(0, Math.min(maxDaysAxis, day));
  const predictedPct = Math.round(computeRetrievability(clampedDay, meanStability) * 100);

  // Adaptive inspection window scaled to axis width
  const windowHalf = Math.max(0.75, maxDaysAxis * 0.08);
  const low = Math.max(0, clampedDay - windowHalf);
  const high = clampedDay + windowHalf;

  const followUpLogs = logs.filter((l) => l.stateBefore !== 'new');
  const effectiveLogs = followUpLogs.length > 0 ? followUpLogs : logs;
  const matchingLogs = effectiveLogs.filter(
    (l) => l.elapsedDays >= low && l.elapsedDays <= high
  );

  const actualRecallPct =
    matchingLogs.length > 0
      ? Math.round(
          (matchingLogs.filter((l) => l.recalled).length / matchingLogs.length) * 100
        )
      : null;

  // Count how many cards sit in this memory zone (elapsed days since last review or stability horizon)
  let cardsInZone = 0;
  for (const card of maskCards) {
    if (card.state === 'new') {
      if (clampedDay <= windowHalf) cardsInZone += 1;
      continue;
    }
    const elapsedDays =
      card.lastReviewAt !== null
        ? Math.max(0, (now - card.lastReviewAt) / MS_PER_DAY)
        : 0;
    const horizonDays = card.scheduledDays > 0 ? card.scheduledDays : card.stability;
    const inElapsedZone = elapsedDays >= low && elapsedDays <= high;
    const inHorizonZone = horizonDays >= low && horizonDays <= high;
    if (inElapsedZone || inHorizonZone) {
      cardsInZone += 1;
    }
  }

  const zoneLabel =
    predictedPct >= 90
      ? 'Strong Recall Zone'
      : predictedPct >= 85
      ? 'Optimal Review Zone'
      : 'Forgetting Risk Zone (<85%)';

  return {
    day: Number(clampedDay.toFixed(1)),
    predictedPct,
    actualRecallPct,
    sampleCount: matchingLogs.length,
    cardsInZone,
    zoneLabel,
  };
}
