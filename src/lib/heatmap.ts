import type { MaskCard, OrchardFruitTier, ReviewLog } from '../types/models';
import { enumerateLocalDateKeys } from './fsrs';
import { getLocalDateKey } from './ranks';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const FALLBACK_CARD_DURATION_MS = 8000;

export interface HeatmapDayCell {
  dateKey: string; // YYYY-MM-DD
  dateLabel: string; // e.g. "Tue, Dec 8, 2026"
  count: number;
  intensity: 0 | 1 | 2 | 3 | 4;
  isToday: boolean;
  isFuture: boolean;
  isFrozen: boolean;
  isHeroic: boolean;
}

export interface HeatmapFreezeOptions {
  freezeModeActive?: boolean;
  freezeStartTimestamp?: number | null;
  frozenDateKeys?: string[];
  heroicDates?: string[];
}

export interface HeatmapWeekColumn {
  weekIndex: number;
  monthLabel: string | null;
  days: HeatmapDayCell[]; // Always 7 rows (Sun=0 .. Sat=6)
}

export interface ReviewHeatmapSummary {
  weeks: HeatmapWeekColumn[];
  todayDateKey: string;
  todayCards: number;
  todayDurationMs: number;
  todayAvgSec: number;
  dailyAverage: number;
  daysLearned: number;
  daysLearnedPct: number;
  longestStreak: number;
  currentStreak: number;
  heroicDaysCount: number;
}

function parseLocalDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

function formatReadableDate(date: Date): string {
  return date.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatMonthShort(date: Date): string {
  return date.toLocaleDateString(undefined, { month: 'short' });
}

export function formatMinutesSeconds(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}m ${secs}s`;
}

export function computeReviewHeatmapData(
  reviewLogs: ReviewLog[],
  now = Date.now(),
  numWeeks = 26,
  freezeOptions: HeatmapFreezeOptions = {}
): ReviewHeatmapSummary {
  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  const todayStartMs = todayStart.getTime();
  const todayDateKey = getLocalDateKey(todayStartMs);

  // Combine saved historical frozen rest days + active freeze window up to today
  const frozenSet = new Set<string>(freezeOptions.frozenDateKeys ?? []);
  if (freezeOptions.freezeModeActive && typeof freezeOptions.freezeStartTimestamp === 'number') {
    for (const k of enumerateLocalDateKeys(freezeOptions.freezeStartTimestamp, now)) {
      frozenSet.add(k);
    }
  }
  const heroicSet = new Set<string>(freezeOptions.heroicDates ?? []);

  const countByDay = new Map<string, number>();
  let todayCards = 0;
  let todayDurationMs = 0;
  let earliestLogMs = Infinity;

  for (const log of reviewLogs) {
    const key = getLocalDateKey(log.reviewedAt);
    countByDay.set(key, (countByDay.get(key) ?? 0) + 1);
    if (log.reviewedAt < earliestLogMs) {
      earliestLogMs = log.reviewedAt;
    }
    if (log.reviewedAt >= todayStartMs) {
      todayCards += 1;
      const dur =
        typeof log.durationMs === 'number' && Number.isFinite(log.durationMs) && log.durationMs > 0
          ? Math.min(300_000, log.durationMs)
          : FALLBACK_CARD_DURATION_MS;
      todayDurationMs += dur;
    }
  }

  const todayAvgSec = todayCards > 0 ? todayDurationMs / todayCards / 1000 : 0;

  // Compute streaks across all recorded history — Frozen rest days bridge streaks without counting as missed
  const activeDayKeys = Array.from(countByDay.keys()).sort();
  const daysLearned = activeDayKeys.length;

  let longestStreak = 0;
  if (activeDayKeys.length > 0) {
    const firstMs = parseLocalDateKey(activeDayKeys[0]).getTime();
    let running = 0;
    const scanCursor = new Date(firstMs);
    let safety = 0;
    while (scanCursor.getTime() <= todayStartMs && safety < 4000) {
      const key = getLocalDateKey(scanCursor.getTime());
      if (countByDay.has(key)) {
        running += 1;
        if (running > longestStreak) longestStreak = running;
      } else if (!frozenSet.has(key)) {
        running = 0;
      }
      scanCursor.setDate(scanCursor.getDate() + 1);
      safety += 1;
    }
  }

  // Current streak (ending today, or stepping smoothly across today / yesterday / any frozen rest days)
  let currentStreak = 0;
  const streakCursor = new Date(todayStartMs);
  const todayKey = getLocalDateKey(streakCursor.getTime());
  if (!countByDay.has(todayKey) && !frozenSet.has(todayKey)) {
    streakCursor.setDate(streakCursor.getDate() - 1);
  }
  let guard = 0;
  while (guard < 4000) {
    const key = getLocalDateKey(streakCursor.getTime());
    if (countByDay.has(key)) {
      currentStreak += 1;
    } else if (!frozenSet.has(key)) {
      break;
    }
    streakCursor.setDate(streakCursor.getDate() - 1);
    guard += 1;
  }

  // Classic Anki Daily Average & Days Learned % (rest-only frozen days never penalize Days Learned %)
  const totalReviews = reviewLogs.length;
  let spanDays = 0;
  if (earliestLogMs < Infinity) {
    const firstLogDayMs = parseLocalDateKey(getLocalDateKey(earliestLogMs)).getTime();
    const rawSpan = Math.floor((todayStartMs - firstLogDayMs) / MS_PER_DAY) + 1;
    let frozenNonStudyDays = 0;
    for (const fKey of frozenSet) {
      const fMs = parseLocalDateKey(fKey).getTime();
      if (fMs >= firstLogDayMs && fMs <= todayStartMs && !countByDay.has(fKey)) {
        frozenNonStudyDays += 1;
      }
    }
    spanDays = Math.max(daysLearned, rawSpan - frozenNonStudyDays);
  }
  const dailyAverage = daysLearned > 0 ? Math.round(totalReviews / daysLearned) : 0;
  const daysLearnedPct = spanDays > 0 ? Math.min(100, Math.round((daysLearned / spanDays) * 100)) : 0;

  // Adaptive color thresholds (classic Anki relative shading with sensible defaults)
  const nonZeroCounts = Array.from(countByDay.values()).sort((a, b) => a - b);
  const p25 = nonZeroCounts.length > 0 ? nonZeroCounts[Math.floor(nonZeroCounts.length * 0.25)] : 3;
  const p50 = nonZeroCounts.length > 0 ? nonZeroCounts[Math.floor(nonZeroCounts.length * 0.5)] : 8;
  const p80 = nonZeroCounts.length > 0 ? nonZeroCounts[Math.floor(nonZeroCounts.length * 0.8)] : 18;
  const t1 = Math.max(1, p25);
  const t2 = Math.max(t1 + 2, p50);
  const t3 = Math.max(t2 + 4, p80);

  const toIntensity = (count: number): 0 | 1 | 2 | 3 | 4 => {
    if (count <= 0) return 0;
    if (count <= t1) return 1;
    if (count <= t2) return 2;
    if (count <= t3) return 3;
    return 4;
  };

  // Build calendar grid aligned Sunday -> Saturday, ending with the week containing today
  const endOfWeek = new Date(todayStartMs);
  endOfWeek.setDate(endOfWeek.getDate() + (6 - endOfWeek.getDay()));

  const startOfGrid = new Date(endOfWeek.getTime());
  startOfGrid.setDate(startOfGrid.getDate() - (numWeeks * 7 - 1));

  const weeks: HeatmapWeekColumn[] = [];
  let lastLabeledMonth = -1;

  for (let w = 0; w < numWeeks; w++) {
    const days: HeatmapDayCell[] = [];
    let monthLabel: string | null = null;

    for (let d = 0; d < 7; d++) {
      const cellDate = new Date(startOfGrid.getTime());
      cellDate.setDate(startOfGrid.getDate() + w * 7 + d);
      const cellMs = cellDate.getTime();
      const dateKey = getLocalDateKey(cellMs);
      const isFuture = cellMs > todayStartMs;
      const count = isFuture ? 0 : countByDay.get(dateKey) ?? 0;

      if (d === 0 || cellDate.getDate() === 1) {
        const m = cellDate.getMonth();
        if (m !== lastLabeledMonth && !isFuture) {
          monthLabel = formatMonthShort(cellDate);
          lastLabeledMonth = m;
        }
      }

      days.push({
        dateKey,
        dateLabel: formatReadableDate(cellDate),
        count,
        intensity: isFuture ? 0 : toIntensity(count),
        isToday: dateKey === todayDateKey,
        isFuture,
        isFrozen: !isFuture && frozenSet.has(dateKey),
        isHeroic: !isFuture && heroicSet.has(dateKey),
      });
    }

    weeks.push({
      weekIndex: w,
      monthLabel,
      days,
    });
  }

  return {
    weeks,
    todayDateKey,
    todayCards,
    todayDurationMs,
    todayAvgSec,
    dailyAverage,
    daysLearned,
    daysLearnedPct,
    longestStreak,
    currentStreak,
    heroicDaysCount: heroicSet.size,
  };
}

export type TreeGrowthStage = 1 | 2 | 3 | 4 | 5;

export interface DailyTreeProgress {
  stage: TreeGrowthStage;
  stageName: string;
  progressPct: number;
  clearedToTomorrowCount: number;
  remainingDueTodayCount: number;
  inIntraDayStepsCount: number;
  totalTodayQueue: number;
  isCompletedToday: boolean;
  todayDateKey: string;
  todayAccuracyPct: number;
  todayReviewedCount: number;
  todayFruitTier: OrchardFruitTier;
}

/**
 * Determines today's accuracy-based Orchard fruit reward tier:
 *   - 95%+ recall accuracy -> Prismatic Diamond fruit
 *   - 90–94% recall accuracy -> Golden fruit
 *   - <90% recall accuracy -> Neon Rose fruit
 */
export function resolveOrchardFruitTier(accuracyPct: number): OrchardFruitTier {
  if (accuracyPct >= 95) return 'diamond';
  if (accuracyPct >= 90) return 'gold';
  return 'rose';
}

export function getOrchardFruitMeta(tier: OrchardFruitTier): {
  label: string;
  shortLabel: string;
  accentClass: string;
} {
  if (tier === 'diamond') {
    return {
      label: 'Prismatic Diamond Fruit',
      shortLabel: 'Prismatic Diamond',
      accentClass: 'text-fuchsia-200',
    };
  }
  if (tier === 'gold') {
    return {
      label: 'Golden Fruit',
      shortLabel: 'Golden',
      accentClass: 'text-amber-300',
    };
  }
  return {
    label: 'Neon Rose Fruit',
    shortLabel: 'Neon Rose',
    accentClass: 'text-pink-300',
  };
}

/**
 * Strict Completion Rule for the Daily Growing Tree:
 * - A card ONLY counts toward growing today's tree once its next review is scheduled
 *   for tomorrow or later (`state === 'review' && dueTimestamp >= startOfTomorrowMs`),
 *   meaning it has cleared all intra-day 1m / 6m / 10m learning/relearning steps.
 * - Any card still in learning/relearning or due before midnight tonight remains in the
 *   pending queue and does NOT advance the tree until finished for the day.
 */
export function computeDailyTreeProgress(
  maskCards: MaskCard[],
  reviewLogs: ReviewLog[],
  now = Date.now()
): DailyTreeProgress {
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const startOfTodayMs = startOfToday.getTime();
  const startOfTomorrowMs = startOfTodayMs + MS_PER_DAY;
  const todayDateKey = getLocalDateKey(startOfTodayMs);

  // Distinct card IDs reviewed at least once today + daily recall accuracy
  const reviewedTodayIds = new Set<string>();
  let todayReviewedCount = 0;
  let todayRecalledCount = 0;
  for (const log of reviewLogs) {
    if (log.reviewedAt >= startOfTodayMs) {
      todayReviewedCount += 1;
      if (log.recalled) {
        todayRecalledCount += 1;
      }
      const cid = log.cardId || log.maskId;
      if (cid) {
        reviewedTodayIds.add(cid);
      }
    }
  }

  const todayAccuracyPct =
    todayReviewedCount > 0 ? Math.round((todayRecalledCount / todayReviewedCount) * 100) : 100;
  const todayFruitTier = resolveOrchardFruitTier(todayAccuracyPct);

  let clearedToTomorrowCount = 0;
  let remainingDueTodayCount = 0;
  let inIntraDayStepsCount = 0;

  for (const card of maskCards) {
    const isIntraDayLearning = card.state === 'learning' || card.state === 'relearning';
    const isDueBeforeTomorrow = card.state === 'review' && card.dueTimestamp < startOfTomorrowMs;

    if (isIntraDayLearning) {
      remainingDueTodayCount += 1;
      if (reviewedTodayIds.has(card.id)) {
        inIntraDayStepsCount += 1;
      }
    } else if (isDueBeforeTomorrow) {
      remainingDueTodayCount += 1;
    } else if (
      reviewedTodayIds.has(card.id) &&
      card.state === 'review' &&
      card.scheduledDays >= 1 &&
      card.dueTimestamp >= startOfTomorrowMs
    ) {
      clearedToTomorrowCount += 1;
    }
  }

  const totalTodayQueue = clearedToTomorrowCount + remainingDueTodayCount;

  let progressPct = 0;
  if (clearedToTomorrowCount > 0) {
    if (remainingDueTodayCount === 0) {
      progressPct = 100;
    } else {
      progressPct = Math.max(
        1,
        Math.min(99, Math.round((clearedToTomorrowCount / Math.max(1, totalTodayQueue)) * 100))
      );
    }
  }

  let stage: TreeGrowthStage = 1;
  let stageName = 'Planted Seed';
  if (progressPct >= 100) {
    stage = 5;
    stageName = 'Full Bloom & Harvest';
  } else if (progressPct >= 66) {
    stage = 4;
    stageName = 'Lush Canopy Tree';
  } else if (progressPct >= 31) {
    stage = 3;
    stageName = 'Young Sapling';
  } else if (progressPct >= 1) {
    stage = 2;
    stageName = 'Neon Sprout';
  }

  return {
    stage,
    stageName,
    progressPct,
    clearedToTomorrowCount,
    remainingDueTodayCount,
    inIntraDayStepsCount,
    totalTodayQueue,
    isCompletedToday: stage === 5,
    todayDateKey,
    todayAccuracyPct,
    todayReviewedCount,
    todayFruitTier,
  };
}

export function formatOrchardShortDate(dateKey: string): string {
  const dt = parseLocalDateKey(dateKey);
  return dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
