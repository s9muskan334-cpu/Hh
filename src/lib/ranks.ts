import type { FsrsRating, RankThemeId, ThemeOverrideId } from '../types/models';

export type SeasonRankId = RankThemeId;

export interface SeasonRankTier {
  id: SeasonRankId;
  name: string;
  minXp: number;
  nextXp: number | null;
  accentText: string;
  barGradient: string;
  badgeRing: string;
  segmentActive: string;
}

export const SEASON_RANK_TIERS: readonly SeasonRankTier[] = [
  {
    id: 'bronze',
    name: 'Bronze',
    minXp: 0,
    nextXp: 250,
    accentText: 'text-amber-300',
    barGradient: 'from-amber-600 via-orange-400 to-pink-500',
    badgeRing: 'border-amber-400/40 bg-amber-500/15 text-amber-200',
    segmentActive: 'bg-gradient-to-t from-amber-600 to-amber-300 shadow-[0_0_8px_rgba(251,191,36,0.55)]',
  },
  {
    id: 'silver',
    name: 'Silver',
    minXp: 250,
    nextXp: 700,
    accentText: 'text-sky-200',
    barGradient: 'from-slate-300 via-cyan-300 to-indigo-400',
    badgeRing: 'border-sky-300/40 bg-sky-400/15 text-sky-100',
    segmentActive: 'bg-gradient-to-t from-sky-500 to-cyan-200 shadow-[0_0_8px_rgba(56,189,248,0.55)]',
  },
  {
    id: 'gold',
    name: 'Gold',
    minXp: 700,
    nextXp: 1500,
    accentText: 'text-yellow-300',
    barGradient: 'from-yellow-500 via-amber-300 to-pink-500',
    badgeRing: 'border-yellow-400/45 bg-yellow-500/15 text-yellow-200',
    segmentActive: 'bg-gradient-to-t from-yellow-500 to-amber-200 shadow-[0_0_9px_rgba(250,204,21,0.65)]',
  },
  {
    id: 'platinum',
    name: 'Platinum',
    minXp: 1500,
    nextXp: 3000,
    accentText: 'text-teal-200',
    barGradient: 'from-teal-300 via-cyan-300 to-purple-400',
    badgeRing: 'border-teal-300/45 bg-teal-400/15 text-teal-100',
    segmentActive: 'bg-gradient-to-t from-teal-400 to-cyan-200 shadow-[0_0_9px_rgba(45,212,191,0.65)]',
  },
  {
    id: 'diamond',
    name: 'Diamond',
    minXp: 3000,
    nextXp: 5500,
    accentText: 'text-fuchsia-300',
    barGradient: 'from-fuchsia-500 via-pink-400 to-rose-400',
    badgeRing: 'border-fuchsia-400/50 bg-fuchsia-500/20 text-fuchsia-200',
    segmentActive: 'bg-gradient-to-t from-fuchsia-500 to-pink-300 shadow-[0_0_10px_rgba(232,121,249,0.72)]',
  },
  {
    id: 'heroic',
    name: 'Heroic',
    minXp: 5500,
    nextXp: null,
    accentText: 'text-rose-300',
    barGradient: 'from-rose-600 via-pink-500 to-amber-300',
    badgeRing: 'border-rose-400/65 bg-rose-500/20 text-amber-200',
    segmentActive: 'bg-gradient-to-t from-rose-600 via-pink-500 to-amber-300 shadow-[0_0_12px_rgba(244,63,94,0.85)]',
  },
] as const;

export const DAILY_MISSION_BONUS_XP = 100;

export interface RankThemeDefinition {
  id: SeasonRankId;
  name: string;
  subtitle: string;
  description: string;
  swatchGradient: string;
  // Full-app CSS variables
  appBgColor: string;
  appBgGradient: string;
  surfaceBg: string;
  surfaceDeepBg: string;
  surfaceBorder: string;
  surfaceGlow: string;
  headerBg: string;
  // Mystery-tile SVG palette
  tileStops: [string, string, string];
  borderStops: [string, string, string];
  sheenPrimary: string;
  sheenSecondary: string;
  innerRim: string;
  glowColor: string;
  questionFill: string;
  selectedStroke: string;
  selectedFill: string;
  burstStroke: string;
  // Special effects
  hasGoldRevealSparks: boolean;
  hasStarlightParticles: boolean;
}

export const RANK_THEMES: readonly RankThemeDefinition[] = [
  {
    id: 'bronze',
    name: 'Bronze · Obsidian Violet',
    subtitle: 'Deep Obsidian & Royal Violet with subtle bronze trim',
    description: 'Deep Obsidian & Royal Violet base with warm bronze trim and neon-rose tiles.',
    swatchGradient: 'from-[#120b1f] via-[#321854] to-[#d97706]',
    appBgColor: '#0f0a19',
    appBgGradient:
      'radial-gradient(ellipse 85% 55% at 50% -10%, rgba(168, 85, 247, 0.14), transparent 65%), radial-gradient(ellipse 55% 40% at 88% 12%, rgba(217, 119, 6, 0.08), transparent 60%), #0f0a19',
    surfaceBg: '#191128',
    surfaceDeepBg: '#130c21',
    surfaceBorder: 'rgba(217, 119, 6, 0.22)',
    surfaceGlow: '0 8px 28px rgba(15, 10, 25, 0.55), 0 0 1px rgba(245, 158, 11, 0.18)',
    headerBg: 'rgba(20, 13, 33, 0.92)',
    tileStops: ['#321854', '#1e0f36', '#120824'],
    borderStops: ['#f59e0b', '#ec4899', '#a855f7'],
    sheenPrimary: 'rgba(236, 72, 153, 0.14)',
    sheenSecondary: 'rgba(245, 158, 11, 0.11)',
    innerRim: 'rgba(253, 186, 116, 0.34)',
    glowColor: '#ec4899',
    questionFill: '#f9a8d4',
    selectedStroke: '#ec4899',
    selectedFill: 'rgba(236, 72, 153, 0.06)',
    burstStroke: '#ec4899',
    hasGoldRevealSparks: false,
    hasStarlightParticles: false,
  },
  {
    id: 'silver',
    name: 'Silver · Midnight Frost',
    subtitle: 'Midnight Indigo & Frosted Silver-Cyan accents',
    description: 'Midnight Indigo backdrop with frosted silver-cyan surface borders and icy tiles.',
    swatchGradient: 'from-[#0d1630] via-[#1e3a5f] to-[#38bdf8]',
    appBgColor: '#0b1022',
    appBgGradient:
      'radial-gradient(ellipse 85% 55% at 50% -10%, rgba(56, 189, 248, 0.15), transparent 65%), radial-gradient(ellipse 55% 45% at 15% 15%, rgba(129, 140, 248, 0.12), transparent 60%), #0b1022',
    surfaceBg: '#131b35',
    surfaceDeepBg: '#0e1429',
    surfaceBorder: 'rgba(148, 163, 184, 0.26)',
    surfaceGlow: '0 8px 28px rgba(7, 13, 28, 0.6), 0 0 22px rgba(56, 189, 248, 0.08)',
    headerBg: 'rgba(14, 20, 41, 0.92)',
    tileStops: ['#123859', '#0e2340', '#08142a'],
    borderStops: ['#e2e8f0', '#38bdf8', '#818cf8'],
    sheenPrimary: 'rgba(56, 189, 248, 0.17)',
    sheenSecondary: 'rgba(226, 232, 240, 0.11)',
    innerRim: 'rgba(186, 230, 253, 0.42)',
    glowColor: '#38bdf8',
    questionFill: '#bae6fd',
    selectedStroke: '#38bdf8',
    selectedFill: 'rgba(56, 189, 248, 0.07)',
    burstStroke: '#38bdf8',
    hasGoldRevealSparks: false,
    hasStarlightParticles: false,
  },
  {
    id: 'gold',
    name: 'Gold · Sovereign Imperial',
    subtitle: 'Imperial Purple & Warm Sovereign Gold + golden sparks',
    description: 'Imperial Purple & Sovereign Gold borders plus golden tile-reveal sparks.',
    swatchGradient: 'from-[#1e0d33] via-[#6d28d9] to-[#fbbf24]',
    appBgColor: '#120a1f',
    appBgGradient:
      'radial-gradient(ellipse 85% 55% at 50% -10%, rgba(251, 191, 36, 0.15), transparent 64%), radial-gradient(ellipse 60% 45% at 85% 18%, rgba(168, 85, 247, 0.16), transparent 60%), #120a1f',
    surfaceBg: '#1c1230',
    surfaceDeepBg: '#150d25',
    surfaceBorder: 'rgba(251, 191, 36, 0.3)',
    surfaceGlow: '0 10px 30px rgba(14, 8, 26, 0.6), 0 0 24px rgba(251, 191, 36, 0.11)',
    headerBg: 'rgba(22, 13, 38, 0.92)',
    tileStops: ['#422059', '#271238', '#150921'],
    borderStops: ['#fde047', '#f59e0b', '#c084fc'],
    sheenPrimary: 'rgba(251, 191, 36, 0.18)',
    sheenSecondary: 'rgba(192, 132, 252, 0.13)',
    innerRim: 'rgba(254, 240, 138, 0.44)',
    glowColor: '#fbbf24',
    questionFill: '#fef08a',
    selectedStroke: '#fbbf24',
    selectedFill: 'rgba(251, 191, 36, 0.08)',
    burstStroke: '#fbbf24',
    hasGoldRevealSparks: true,
    hasStarlightParticles: false,
  },
  {
    id: 'platinum',
    name: 'Platinum · Cosmic Teal',
    subtitle: 'Cosmic Violet & Electric Platinum-Teal aura',
    description: 'Cosmic Violet atmosphere energized with electric platinum-teal glow.',
    swatchGradient: 'from-[#120d29] via-[#0f766e] to-[#2dd4bf]',
    appBgColor: '#0c0d21',
    appBgGradient:
      'radial-gradient(ellipse 85% 55% at 50% -10%, rgba(45, 212, 191, 0.17), transparent 64%), radial-gradient(ellipse 60% 45% at 15% 20%, rgba(139, 92, 246, 0.17), transparent 60%), #0c0d21',
    surfaceBg: '#141733',
    surfaceDeepBg: '#0f1128',
    surfaceBorder: 'rgba(45, 212, 191, 0.32)',
    surfaceGlow: '0 10px 32px rgba(8, 10, 26, 0.62), 0 0 26px rgba(45, 212, 191, 0.13)',
    headerBg: 'rgba(16, 19, 42, 0.92)',
    tileStops: ['#12404f', '#122245', '#0b122b'],
    borderStops: ['#5eead4', '#2dd4bf', '#a78bfa'],
    sheenPrimary: 'rgba(45, 212, 191, 0.19)',
    sheenSecondary: 'rgba(167, 139, 250, 0.14)',
    innerRim: 'rgba(153, 246, 228, 0.45)',
    glowColor: '#2dd4bf',
    questionFill: '#99f6e4',
    selectedStroke: '#2dd4bf',
    selectedFill: 'rgba(45, 212, 191, 0.08)',
    burstStroke: '#2dd4bf',
    hasGoldRevealSparks: true,
    hasStarlightParticles: false,
  },
  {
    id: 'diamond',
    name: 'Diamond · Prismatic Nebula',
    subtitle: 'Nebula Magenta & Prismatic Diamond-Rose crystalline glow',
    description: 'Prismatic Nebula Magenta & Diamond-Rose glow plus 5x Combo Flame Border.',
    swatchGradient: 'from-[#1d0b2e] via-[#c026d3] to-[#f43f5e]',
    appBgColor: '#130820',
    appBgGradient:
      'radial-gradient(ellipse 85% 58% at 50% -10%, rgba(217, 70, 239, 0.2), transparent 65%), radial-gradient(ellipse 55% 45% at 88% 16%, rgba(244, 63, 94, 0.18), transparent 60%), #130820',
    surfaceBg: '#1e0f33',
    surfaceDeepBg: '#160a27',
    surfaceBorder: 'rgba(232, 121, 249, 0.36)',
    surfaceGlow: '0 10px 34px rgba(15, 6, 28, 0.65), 0 0 28px rgba(217, 70, 239, 0.16)',
    headerBg: 'rgba(24, 11, 41, 0.92)',
    tileStops: ['#4b145e', '#2e0d42', '#170726'],
    borderStops: ['#f5d0fe', '#e879f9', '#f43f5e'],
    sheenPrimary: 'rgba(232, 121, 249, 0.2)',
    sheenSecondary: 'rgba(244, 63, 94, 0.16)',
    innerRim: 'rgba(245, 208, 254, 0.48)',
    glowColor: '#e879f9',
    questionFill: '#f5d0fe',
    selectedStroke: '#e879f9',
    selectedFill: 'rgba(232, 121, 249, 0.08)',
    burstStroke: '#f472b6',
    hasGoldRevealSparks: true,
    hasStarlightParticles: false,
  },
  {
    id: 'heroic',
    name: 'Heroic · Grandmaster Aura',
    subtitle: 'Royal Crimson, Gold & Neon-Rose + ambient starlight',
    description: 'Royal Crimson, Gold & Neon-Rose Grandmaster aura with ambient starlight & Boss Rush.',
    swatchGradient: 'from-[#280716] via-[#f43f5e] to-[#fde047]',
    appBgColor: '#160714',
    appBgGradient:
      'radial-gradient(ellipse 85% 58% at 50% -10%, rgba(244, 63, 94, 0.24), transparent 65%), radial-gradient(ellipse 55% 45% at 18% 18%, rgba(251, 191, 36, 0.14), transparent 60%), radial-gradient(ellipse 50% 40% at 85% 85%, rgba(168, 85, 247, 0.14), transparent 60%), #160714',
    surfaceBg: '#220d22',
    surfaceDeepBg: '#19091a',
    surfaceBorder: 'rgba(251, 113, 133, 0.4)',
    surfaceGlow: '0 12px 36px rgba(18, 5, 16, 0.7), 0 0 30px rgba(244, 63, 94, 0.18)',
    headerBg: 'rgba(28, 10, 26, 0.92)',
    tileStops: ['#5a102b', '#33091d', '#190410'],
    borderStops: ['#fde047', '#f43f5e', '#ec4899'],
    sheenPrimary: 'rgba(244, 63, 94, 0.22)',
    sheenSecondary: 'rgba(251, 191, 36, 0.16)',
    innerRim: 'rgba(254, 240, 138, 0.5)',
    glowColor: '#f43f5e',
    questionFill: '#fde68a',
    selectedStroke: '#fb7185',
    selectedFill: 'rgba(244, 63, 94, 0.09)',
    burstStroke: '#fde047',
    hasGoldRevealSparks: true,
    hasStarlightParticles: true,
  },
] as const;

export interface RankUnlockPerk {
  rankId: SeasonRankId;
  title: string;
  description: string;
}

export const RANK_UNLOCK_PERKS: readonly RankUnlockPerk[] = [
  {
    rankId: 'bronze',
    title: 'Obsidian Violet Theme',
    description: 'Deep Obsidian & Royal Violet base with warm bronze trim.',
  },
  {
    rankId: 'silver',
    title: 'Midnight Frost Evolution',
    description: 'Midnight Indigo & Frosted Silver-Cyan accents across the app.',
  },
  {
    rankId: 'gold',
    title: 'Sovereign Gold + Golden Sparks',
    description: 'Imperial Purple & Gold borders plus golden tile-reveal & critical sparks.',
  },
  {
    rankId: 'platinum',
    title: 'Cosmic Platinum-Teal Aura',
    description: 'Cosmic Violet & Electric Platinum-Teal surface glow and tiles.',
  },
  {
    rankId: 'diamond',
    title: 'Prismatic Nebula + 5x Flame Border',
    description: 'Diamond-Rose crystalline glow & animated flame border at 5x Combo.',
  },
  {
    rankId: 'heroic',
    title: 'Grandmaster Starlight + Boss Rush (2x XP)',
    description: 'Royal Crimson & Gold aura, ambient starlight particles & Boss Rush mode.',
  },
] as const;

export interface DailyRankThreshold {
  id: SeasonRankId;
  minPct: number;
  label: string;
}

export const DAILY_RANK_THRESHOLDS: readonly DailyRankThreshold[] = [
  { id: 'bronze', minPct: 0, label: '0%' },
  { id: 'silver', minPct: 20, label: '20%' },
  { id: 'gold', minPct: 40, label: '40%' },
  { id: 'platinum', minPct: 60, label: '60%' },
  { id: 'diamond', minPct: 80, label: '80%' },
  { id: 'heroic', minPct: 100, label: '100%' },
] as const;

export interface DailyRankProgress {
  tier: SeasonRankTier;
  tierIndex: number;
  nextTier: SeasonRankTier | null;
  progressPct: number; // 0..100 overall completion of today's due queue
  nextThresholdPct: number | null;
  clearedCount: number;
  remainingCount: number;
  totalTodayQueue: number;
  cardsNeededForNextTier: number | null;
  isHeroicToday: boolean;
}

/**
 * Daily Reset Rank Climb (Bronze -> Heroic Every Day):
 * Scales today's rank directly to completing today's scheduled due queue
 * (cards cleared to tomorrow or later >= 1d):
 *   0% Bronze · 20% Silver · 40% Gold · 60% Platinum · 80% Diamond · 100% Heroic
 */
export function getDailyRankProgress(daily: {
  progressPct: number;
  clearedToTomorrowCount: number;
  remainingDueTodayCount: number;
  totalTodayQueue: number;
  isCompletedToday: boolean;
}): DailyRankProgress {
  const pct = Math.max(0, Math.min(100, Math.round(daily.progressPct || 0)));
  let tierIndex = 0;
  if (daily.isCompletedToday && pct >= 100) {
    tierIndex = 5;
  } else if (pct >= 80) {
    tierIndex = 4;
  } else if (pct >= 60) {
    tierIndex = 3;
  } else if (pct >= 40) {
    tierIndex = 2;
  } else if (pct >= 20) {
    tierIndex = 1;
  } else {
    tierIndex = 0;
  }

  const tier = SEASON_RANK_TIERS[tierIndex];
  const nextTier =
    tierIndex + 1 < SEASON_RANK_TIERS.length ? SEASON_RANK_TIERS[tierIndex + 1] : null;
  const nextThresholdPct = nextTier ? DAILY_RANK_THRESHOLDS[tierIndex + 1].minPct : null;

  let cardsNeededForNextTier: number | null = null;
  if (nextTier && nextThresholdPct !== null && daily.totalTodayQueue > 0) {
    if (nextThresholdPct >= 100) {
      cardsNeededForNextTier = Math.max(1, daily.remainingDueTodayCount);
    } else {
      const targetCleared = Math.ceil((nextThresholdPct / 100) * daily.totalTodayQueue);
      cardsNeededForNextTier = Math.max(1, targetCleared - daily.clearedToTomorrowCount);
    }
  }

  return {
    tier,
    tierIndex,
    nextTier,
    progressPct: pct,
    nextThresholdPct,
    clearedCount: daily.clearedToTomorrowCount,
    remainingCount: daily.remainingDueTodayCount,
    totalTodayQueue: daily.totalTodayQueue,
    cardsNeededForNextTier,
    isHeroicToday: tierIndex === 5,
  };
}

export interface SeasonRankProgress {
  tier: SeasonRankTier;
  tierIndex: number;
  nextTier: SeasonRankTier | null;
  totalXp: number;
  xpIntoTier: number;
  xpNeededForNext: number | null;
  cardsEstimateToNext: number | null;
  progressPct: number;
}

export function getRankIndex(rankId: SeasonRankId): number {
  const idx = SEASON_RANK_TIERS.findIndex((t) => t.id === rankId);
  return idx >= 0 ? idx : 0;
}

export function getRankMinXp(rankId: SeasonRankId): number {
  return SEASON_RANK_TIERS[getRankIndex(rankId)].minXp;
}

export function isRankUnlocked(rawXp: number, requiredRank: SeasonRankId): boolean {
  const totalXp = Math.max(0, Math.floor(rawXp || 0));
  return totalXp >= getRankMinXp(requiredRank);
}

export function getRankThemeDefinition(rankId: SeasonRankId): RankThemeDefinition {
  return RANK_THEMES.find((t) => t.id === rankId) ?? RANK_THEMES[0];
}

/**
 * Resolves the active full-app Rank Theme:
 * - When `themeOverride` is `'auto'` (default), automatically evolves with today's Daily Rank Climb (Bronze -> Heroic).
 * - When `themeOverride` is a specific rank ID, pins that theme.
 */
export function resolveActiveRankTheme(
  themeOverride: ThemeOverrideId | undefined,
  dailyRankId: SeasonRankId
): RankThemeDefinition {
  if (!themeOverride || themeOverride === 'auto') {
    return getRankThemeDefinition(dailyRankId);
  }
  return getRankThemeDefinition(themeOverride);
}

export function getSeasonRankProgress(rawXp: number): SeasonRankProgress {
  const totalXp = Math.max(0, Math.floor(rawXp || 0));
  let tierIndex = 0;
  for (let i = SEASON_RANK_TIERS.length - 1; i >= 0; i--) {
    if (totalXp >= SEASON_RANK_TIERS[i].minXp) {
      tierIndex = i;
      break;
    }
  }

  const tier = SEASON_RANK_TIERS[tierIndex];
  const nextTier =
    tierIndex + 1 < SEASON_RANK_TIERS.length ? SEASON_RANK_TIERS[tierIndex + 1] : null;

  if (!nextTier || tier.nextXp === null) {
    return {
      tier,
      tierIndex,
      nextTier: null,
      totalXp,
      xpIntoTier: totalXp - tier.minXp,
      xpNeededForNext: null,
      cardsEstimateToNext: null,
      progressPct: 100,
    };
  }

  const span = Math.max(1, tier.nextXp - tier.minXp);
  const xpIntoTier = totalXp - tier.minXp;
  const xpNeededForNext = Math.max(0, tier.nextXp - totalXp);
  const progressPct = Math.max(0, Math.min(100, Math.round((xpIntoTier / span) * 100)));
  const cardsEstimateToNext = Math.max(1, Math.ceil(xpNeededForNext / 15));

  return {
    tier,
    tierIndex,
    nextTier,
    totalXp,
    xpIntoTier,
    xpNeededForNext,
    cardsEstimateToNext,
    progressPct,
  };
}

/**
 * Consecutive Good/Easy recall streak -> Combo multiplier (1x -> 2x -> 3x -> 5x).
 * Resets to 1x immediately on Again.
 */
export function getComboMultiplier(consecutiveGoodOrEasy: number): 1 | 2 | 3 | 5 {
  if (consecutiveGoodOrEasy >= 7) return 5;
  if (consecutiveGoodOrEasy >= 4) return 3;
  if (consecutiveGoodOrEasy >= 2) return 2;
  return 1;
}

export interface CardXpBreakdown {
  totalXp: number;
  baseXp: number;
  redBonusXp: number;
}

/**
 * Tactical XP formula:
 * - Good = 15 XP, Easy = 20 XP, Hard = 10 XP, Again = 5 XP
 * - Multiplied by active recall combo (1x, 2x, 3x, 5x) on Good/Easy
 * - +15 Bonus XP when clearing a Red (learning / relearning / missed) card with Good or Easy
 * - Multiplied by sessionMultiplier (2x in Boss Rush)
 */
export function computeCardXpGain(params: {
  rating: FsrsRating;
  comboMultiplier: 1 | 2 | 3 | 5;
  wasWeakOrRelearning: boolean;
  sessionMultiplier?: number;
}): CardXpBreakdown {
  const sessionMult =
    params.sessionMultiplier && params.sessionMultiplier > 0 ? params.sessionMultiplier : 1;
  const rawBase =
    params.rating === 4 ? 20 : params.rating === 3 ? 15 : params.rating === 2 ? 10 : 5;
  const baseXp = params.rating >= 3 ? rawBase * params.comboMultiplier : rawBase;
  const redBonusXp = params.wasWeakOrRelearning && params.rating >= 3 ? 15 : 0;
  const totalXp = Math.round((baseXp + redBonusXp) * sessionMult);
  return {
    totalXp,
    baseXp: Math.round(baseXp * sessionMult),
    redBonusXp: Math.round(redBonusXp * sessionMult),
  };
}

export function getLocalDateKey(ts = Date.now()): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
