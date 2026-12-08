import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, Flame, Snowflake, Sparkles, Sprout, Trees, Trophy } from 'lucide-react';
import {
  computeDailyTreeProgress,
  computeReviewHeatmapData,
  formatMinutesSeconds,
  formatOrchardShortDate,
  getOrchardFruitMeta,
  type HeatmapDayCell,
  type TreeGrowthStage,
} from '../lib/heatmap';
import type { MaskCard, OrchardFruitTier, ReviewLog } from '../types/models';

interface ReviewHeatmapOrchardProps {
  maskCards: MaskCard[];
  reviewLogs: ReviewLog[];
  orchardCompletedDates: string[];
  heroicDates: string[];
  orchardFruitByDate: Record<string, OrchardFruitTier>;
  freezeModeActive: boolean;
  freezeStartTimestamp: number | null;
  frozenDateKeys: string[];
}

const HEATMAP_CELL_STYLES: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-[#1c1230] border-purple-300/8',
  1: 'bg-[#4c1d57] border-purple-400/20',
  2: 'bg-[#8d246c] border-pink-400/30',
  3: 'bg-[#db2777] border-pink-300/45 shadow-[0_0_8px_rgba(236,72,153,0.35)]',
  4: 'bg-[#f43f5e] border-rose-200/60 shadow-[0_0_10px_rgba(244,63,94,0.6)]',
};

const FROZEN_CELL_STYLE =
  'bg-sky-500/25 border-sky-300/45 shadow-[0_0_7px_rgba(56,189,248,0.32)]';

const WEEKDAY_LABELS = ['', 'Mon', '', 'Wed', '', 'Fri', ''];

const TREE_ANIM_STORAGE_KEY = 'sq_daily_tree_anim_v1';

interface StoredTreeAnimState {
  dateKey: string;
  clearedCount: number;
  stage: TreeGrowthStage;
  celebratedHeroic: boolean;
}

const HEROIC_CANOPY_PETALS: ReadonlyArray<{
  cx: number;
  cy: number;
  dx: string;
  dy: string;
  rot: string;
  delay: string;
  color: string;
  kind: 'petal' | 'spark';
}> = [
  { cx: 112, cy: 56, dx: '-46px', dy: '-34px', rot: '-120deg', delay: '0ms', color: '#f472b6', kind: 'petal' },
  { cx: 128, cy: 42, dx: '-24px', dy: '-44px', rot: '-80deg', delay: '40ms', color: '#fde047', kind: 'spark' },
  { cx: 144, cy: 38, dx: '12px', dy: '-48px', rot: '75deg', delay: '20ms', color: '#fb7185', kind: 'petal' },
  { cx: 162, cy: 48, dx: '42px', dy: '-38px', rot: '130deg', delay: '60ms', color: '#fde047', kind: 'spark' },
  { cx: 178, cy: 64, dx: '52px', dy: '-14px', rot: '110deg', delay: '90ms', color: '#f472b6', kind: 'petal' },
  { cx: 100, cy: 74, dx: '-54px', dy: '-8px', rot: '-140deg', delay: '70ms', color: '#fb7185', kind: 'petal' },
  { cx: 108, cy: 90, dx: '-48px', dy: '22px', rot: '-95deg', delay: '120ms', color: '#fde047', kind: 'spark' },
  { cx: 174, cy: 88, dx: '46px', dy: '20px', rot: '95deg', delay: '110ms', color: '#f9a8d4', kind: 'petal' },
  { cx: 136, cy: 62, dx: '-18px', dy: '-32px', rot: '-60deg', delay: '150ms', color: '#f43f5e', kind: 'petal' },
  { cx: 152, cy: 64, dx: '26px', dy: '-26px', rot: '88deg', delay: '130ms', color: '#fbbf24', kind: 'spark' },
  { cx: 120, cy: 76, dx: '-34px', dy: '14px', rot: '-70deg', delay: '170ms', color: '#f472b6', kind: 'petal' },
  { cx: 160, cy: 78, dx: '34px', dy: '12px', rot: '105deg', delay: '160ms', color: '#fde68a', kind: 'spark' },
  { cx: 140, cy: 50, dx: '0px', dy: '-52px', rot: '160deg', delay: '80ms', color: '#fbcfe8', kind: 'petal' },
  { cx: 146, cy: 72, dx: '14px', dy: '26px', rot: '60deg', delay: '190ms', color: '#fde047', kind: 'spark' },
];

function readTreeAnimState(): StoredTreeAnimState | null {
  try {
    const raw = sessionStorage.getItem(TREE_ANIM_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredTreeAnimState;
    if (!parsed || typeof parsed.dateKey !== 'string') return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeTreeAnimState(state: StoredTreeAnimState): void {
  try {
    sessionStorage.setItem(TREE_ANIM_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

/** Renders an accuracy-based Orchard fruit glyph (Neon Rose, Golden, or Prismatic Diamond) */
const FruitGlyph: React.FC<{
  tier: OrchardFruitTier;
  cx: number;
  cy: number;
  r: number;
  idPrefix: string;
}> = ({ tier, cx, cy, r, idPrefix }) => {
  if (tier === 'diamond') {
    const top = `${cx},${cy - r * 1.18}`;
    const right = `${cx + r * 1.05},${cy}`;
    const bottom = `${cx},${cy + r * 1.18}`;
    const left = `${cx - r * 1.05},${cy}`;
    return (
      <g>
        <polygon
          points={`${top} ${right} ${bottom} ${left}`}
          fill={`url(#${idPrefix}-fruitDiamond)`}
          stroke="#e0f2fe"
          strokeWidth={Math.max(0.7, r * 0.16)}
        />
        <polygon
          points={`${top} ${cx + r * 0.36},${cy - r * 0.12} ${cx},${cy + r * 0.28} ${cx - r * 0.36},${cy - r * 0.12}`}
          fill="#ffffff"
          opacity="0.58"
        />
      </g>
    );
  }
  const fillUrl = tier === 'gold' ? `url(#${idPrefix}-fruitGold)` : `url(#${idPrefix}-fruitRose)`;
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill={fillUrl} />
      <circle cx={cx - r * 0.32} cy={cy - r * 0.32} r={Math.max(0.9, r * 0.24)} fill="#ffffff" opacity="0.72" />
    </g>
  );
};

const MiniOrchardTreeIcon: React.FC<{
  active?: boolean;
  fruitTier?: OrchardFruitTier;
  uid: string;
}> = ({ active = true, fruitTier = 'rose', uid }) => (
  <svg viewBox="0 0 36 36" className="h-7 w-7 shrink-0" aria-hidden="true">
    <defs>
      <radialGradient id={`${uid}-fruitRose`} cx="35%" cy="35%" r="65%">
        <stop offset="0%" stopColor="#fbcfe8" />
        <stop offset="50%" stopColor="#f43f5e" />
        <stop offset="100%" stopColor="#9f1239" />
      </radialGradient>
      <radialGradient id={`${uid}-fruitGold`} cx="35%" cy="35%" r="65%">
        <stop offset="0%" stopColor="#fef9c3" />
        <stop offset="50%" stopColor="#fbbf24" />
        <stop offset="100%" stopColor="#b45309" />
      </radialGradient>
      <linearGradient id={`${uid}-fruitDiamond`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#e0f2fe" />
        <stop offset="45%" stopColor="#e879f9" />
        <stop offset="100%" stopColor="#38bdf8" />
      </linearGradient>
    </defs>
    {active ? (
      <g>
        <ellipse cx="18" cy="31" rx="11" ry="2.6" fill="#2e184f" />
        <rect x="16.2" y="21" width="3.6" height="10" rx="1.4" fill="#8b5a3c" />
        <circle cx="18" cy="14" r="8.2" fill="#10b981" opacity="0.92" />
        <circle cx="12.5" cy="17.2" r="5.5" fill="#059669" />
        <circle cx="23.5" cy="17.2" r="5.5" fill="#059669" />
        {/* Blossoms */}
        <circle cx="15" cy="11.5" r="1.7" fill="#f472b6" />
        <circle cx="21.5" cy="13.2" r="1.6" fill="#fb7185" />
        <circle cx="18.2" cy="16.4" r="1.5" fill="#fde047" />
        {/* Accuracy-Based Harvested Fruits */}
        <FruitGlyph tier={fruitTier} cx={11.8} cy={29.8} r={2.2} idPrefix={uid} />
        <FruitGlyph tier={fruitTier} cx={24.2} cy={29.8} r={2.2} idPrefix={uid} />
      </g>
    ) : (
      <g opacity="0.45">
        <ellipse cx="18" cy="30.5" rx="10" ry="2.3" fill="#261642" />
        <circle
          cx="18"
          cy="25"
          r="3.2"
          fill="#2d184d"
          stroke="#a855f7"
          strokeWidth="1.2"
          strokeDasharray="2 2"
        />
      </g>
    )}
  </svg>
);

const DailyTreeIllustration: React.FC<{
  stage: TreeGrowthStage;
  fruitTier: OrchardFruitTier;
  growthPulseKey: number;
  heroicBloomKey: number;
  freezeModeActive: boolean;
}> = ({ stage, fruitTier, growthPulseKey, heroicBloomKey, freezeModeActive }) => {
  const showGrowthFx = growthPulseKey > 0 && !freezeModeActive;
  const showHeroicFx = heroicBloomKey > 0 && stage === 5 && !freezeModeActive;

  return (
    <svg
      viewBox="0 0 280 184"
      className="h-44 w-full select-none"
      role="img"
      aria-label={`Daily growing tree at stage ${stage} of 5`}
    >
      <defs>
        <radialGradient id="treeSkyGlow" cx="50%" cy="68%" r="58%">
          <stop
            offset="0%"
            stopColor={
              stage === 5
                ? fruitTier === 'diamond'
                  ? '#e879f9'
                  : fruitTier === 'gold'
                  ? '#fbbf24'
                  : '#f43f5e'
                : stage >= 3
                ? '#10b981'
                : '#a855f7'
            }
            stopOpacity={stage === 5 ? '0.28' : '0.18'}
          />
          <stop offset="65%" stopColor="#1c1130" stopOpacity="0.06" />
          <stop offset="100%" stopColor="#0f0a19" stopOpacity="0" />
        </radialGradient>

        <linearGradient id="soilGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#3b205e" />
          <stop offset="100%" stopColor="#1b0f30" />
        </linearGradient>

        <linearGradient id="soilRimGlow" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#a855f7" stopOpacity="0.2" />
          <stop offset="50%" stopColor={stage === 5 ? '#fbbf24' : '#ec4899'} stopOpacity="0.88" />
          <stop offset="100%" stopColor="#a855f7" stopOpacity="0.2" />
        </linearGradient>

        <linearGradient id="trunkGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#6d4330" />
          <stop offset="50%" stopColor="#9a6448" />
          <stop offset="100%" stopColor="#583426" />
        </linearGradient>

        <linearGradient id="canopyEmerald" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#34d399" />
          <stop offset="55%" stopColor="#10b981" />
          <stop offset="100%" stopColor="#047857" />
        </linearGradient>

        <linearGradient id="canopyDeep" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#059669" />
          <stop offset="100%" stopColor="#064e3b" />
        </linearGradient>

        <radialGradient id="main-fruitRose" cx="35%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#fbcfe8" />
          <stop offset="45%" stopColor="#f43f5e" />
          <stop offset="100%" stopColor="#9f1239" />
        </radialGradient>

        <radialGradient id="main-fruitGold" cx="35%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#fef9c3" />
          <stop offset="50%" stopColor="#fbbf24" />
          <stop offset="100%" stopColor="#b45309" />
        </radialGradient>

        <linearGradient id="main-fruitDiamond" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#e0f2fe" />
          <stop offset="42%" stopColor="#e879f9" />
          <stop offset="72%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#fde047" />
        </linearGradient>

        <radialGradient id="rootOrbGrad" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fdf2f8" />
          <stop offset="45%" stopColor="#f43f5e" />
          <stop offset="100%" stopColor="#ec4899" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Soft ambient aura behind the tree */}
      <rect x="0" y="0" width="280" height="184" rx="14" fill="url(#treeSkyGlow)" />

      {/* Subtle twinkling starlight motes */}
      <circle cx="42" cy="30" r="1.4" fill="#e9d5ff" opacity="0.45" />
      <circle cx="236" cy="28" r="1.5" fill="#fbcfe8" opacity="0.5" />
      <circle cx="72" cy="54" r="1.1" fill="#c4b5fd" opacity="0.35" />
      <circle cx="218" cy="60" r="1.2" fill="#fde68a" opacity="0.4" />

      {/* Glowing Soil Mound */}
      <ellipse cx="140" cy="156" rx="92" ry="18" fill="url(#soilGrad)" />
      <path
        d="M66 151 Q140 135 214 151"
        fill="none"
        stroke="url(#soilRimGlow)"
        strokeWidth="2.2"
        strokeLinecap="round"
      />

      {/* Glowing Neon-Rose Energy Orb flowing from Study Counter into Tree Roots on Card Clear */}
      {showGrowthFx && (
        <g key={`orb-${growthPulseKey}`} className="animate-root-orb">
          <circle cx="140" cy="148" r="13" fill="url(#rootOrbGrad)" />
          <circle cx="140" cy="148" r="4.5" fill="#fdf2f8" />
        </g>
      )}

      {/* Spring-Eased Growth & Leaf-Unfurl Wrapper Anchored at Trunk Base */}
      <g
        key={`stage-spring-${stage}-${growthPulseKey}`}
        className={showGrowthFx ? 'animate-tree-grow-spring' : ''}
      >
        {/* STAGE 1 (0%): Planted Seed in Glowing Soil */}
        {stage === 1 && (
          <g>
            <ellipse cx="140" cy="147" rx="22" ry="6" fill="#ec4899" opacity="0.22" />
            <path
              d="M140 132 C146 136 147 144 140 148 C133 144 134 136 140 132 Z"
              fill="#f472b6"
              stroke="#fde047"
              strokeWidth="1.2"
              className="animate-bloom-glow"
            />
            <circle cx="140" cy="141" r="2" fill="#fdf2f8" opacity="0.85" />
          </g>
        )}

        {/* STAGE 2 (1-30%): Small Green & Neon-Rose Sprout */}
        {stage === 2 && (
          <g className={freezeModeActive ? '' : 'animate-tree-sway'}>
            <path
              d="M140 150 Q141 130 140 112"
              fill="none"
              stroke="#34d399"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <path
              d="M140 124 C124 122 117 110 124 104 C132 103 139 113 140 124 Z"
              fill="url(#canopyEmerald)"
            />
            <path
              d="M140 118 C156 114 164 102 156 96 C148 95 141 107 140 118 Z"
              fill="url(#canopyEmerald)"
            />
            <circle cx="140" cy="110" r="3.4" fill="#f472b6" className="animate-bloom-glow" />
          </g>
        )}

        {/* STAGE 3 (31-65%): Young Leafy Sapling */}
        {stage === 3 && (
          <g className={freezeModeActive ? '' : 'animate-tree-sway'}>
            <path
              d="M135 152 Q137 124 138 92 L143 92 Q144 124 146 152 Z"
              fill="url(#trunkGrad)"
            />
            <path
              d="M139 116 L120 100 M142 110 L161 95"
              stroke="#8b5a3c"
              strokeWidth="3.8"
              strokeLinecap="round"
            />
            <circle cx="119" cy="96" r="19" fill="url(#canopyDeep)" />
            <circle cx="161" cy="92" r="18" fill="url(#canopyDeep)" />
            <circle cx="140" cy="78" r="24" fill="url(#canopyEmerald)" />
            <circle cx="127" cy="86" r="16" fill="#10b981" />
            <circle cx="154" cy="85" r="15" fill="#10b981" />
            <circle cx="131" cy="72" r="2.6" fill="#f472b6" />
            <circle cx="151" cy="78" r="2.4" fill="#fb7185" />
          </g>
        )}

        {/* STAGE 4 (66-99%): Full Lush Canopy Tree */}
        {stage === 4 && (
          <g className={freezeModeActive ? '' : 'animate-tree-sway'}>
            <path
              d="M126 154 Q134 146 134 128 L135 84 L146 84 L147 128 Q147 146 155 154 Z"
              fill="url(#trunkGrad)"
            />
            <path
              d="M136 106 L112 88 M144 102 L169 84"
              stroke="#7c4d36"
              strokeWidth="5"
              strokeLinecap="round"
            />
            <circle cx="102" cy="84" r="26" fill="url(#canopyDeep)" />
            <circle cx="178" cy="84" r="26" fill="url(#canopyDeep)" />
            <circle cx="140" cy="60" r="34" fill="url(#canopyEmerald)" />
            <circle cx="115" cy="74" r="25" fill="url(#canopyEmerald)" />
            <circle cx="165" cy="74" r="25" fill="url(#canopyEmerald)" />
            <circle cx="140" cy="78" r="28" fill="#10b981" />
            <circle cx="114" cy="64" r="3" fill="#f472b6" />
            <circle cx="143" cy="46" r="3.2" fill="#f472b6" />
            <circle cx="167" cy="66" r="2.8" fill="#fb7185" />
            <circle cx="128" cy="82" r="2.6" fill="#fde047" opacity="0.85" />
          </g>
        )}

        {/* STAGE 5 (100%): Heroic Full Bloom Tree + Accuracy-Based Fruits */}
        {stage === 5 && (
          <g>
            {/* Radiant Halo behind Full-Bloom Canopy */}
            <circle
              cx="140"
              cy="66"
              r="58"
              fill={
                fruitTier === 'diamond'
                  ? '#e879f9'
                  : fruitTier === 'gold'
                  ? '#fbbf24'
                  : '#ec4899'
              }
              opacity="0.16"
              className="animate-bloom-glow"
            />

            <g className={freezeModeActive ? '' : 'animate-tree-sway'}>
              <path
                d="M124 155 Q133 145 133 126 L134 80 L147 80 L148 126 Q148 145 157 155 Z"
                fill="url(#trunkGrad)"
              />
              <path
                d="M136 104 L108 84 M145 100 L173 82"
                stroke="#7c4d36"
                strokeWidth="5.5"
                strokeLinecap="round"
              />
              <circle cx="98" cy="82" r="28" fill="url(#canopyDeep)" />
              <circle cx="182" cy="82" r="28" fill="url(#canopyDeep)" />
              <circle cx="140" cy="56" r="36" fill="url(#canopyEmerald)" />
              <circle cx="112" cy="70" r="27" fill="url(#canopyEmerald)" />
              <circle cx="168" cy="70" r="27" fill="url(#canopyEmerald)" />
              <circle cx="140" cy="76" r="30" fill="#10b981" />

              {/* Neon-Rose & Golden Blossoms across the Canopy */}
              <g className="animate-bloom-glow">
                <circle cx="110" cy="60" r="4.5" fill="#f472b6" />
                <circle cx="136" cy="39" r="5" fill="#fb7185" />
                <circle cx="164" cy="54" r="4.6" fill="#f472b6" />
                <circle cx="182" cy="76" r="4" fill="#fb7185" />
                <circle cx="98" cy="78" r="4" fill="#f472b6" />
                <circle cx="124" cy="76" r="4.2" fill="#fde047" />
                <circle cx="155" cy="74" r="4.4" fill="#fde047" />
                <circle cx="142" cy="60" r="3.6" fill="#fbcfe8" />
              </g>

              {/* Hanging Ripe Fruit on Branch */}
              <FruitGlyph tier={fruitTier} cx={116} cy={88} r={4.4} idPrefix="main" />
              <FruitGlyph tier={fruitTier} cx={166} cy={86} r={4.4} idPrefix="main" />
            </g>

            {/* Dropped Accuracy-Based Fruits Resting Around the Soil */}
            <g className="animate-fruit-drop">
              <FruitGlyph tier={fruitTier} cx={96} cy={151} r={6} idPrefix="main" />
              <FruitGlyph tier={fruitTier} cx={115} cy={158} r={5.4} idPrefix="main" />
              <FruitGlyph tier={fruitTier} cx={168} cy={157} r={6} idPrefix="main" />
              <FruitGlyph tier={fruitTier} cx={186} cy={150} r={5.4} idPrefix="main" />
            </g>

            {/* Heroic Bloom Burst: 14 Neon-Rose Petals & Golden Sparkles + Detaching/Bouncing Ripe Fruit */}
            {showHeroicFx && (
              <g key={`heroic-fx-${heroicBloomKey}`}>
                {HEROIC_CANOPY_PETALS.map((p, idx) =>
                  p.kind === 'petal' ? (
                    <ellipse
                      key={idx}
                      cx={p.cx}
                      cy={p.cy}
                      rx={4.2}
                      ry={2.2}
                      fill={p.color}
                      className="animate-canopy-petal"
                      style={
                        {
                          '--petal-dx': p.dx,
                          '--petal-dy': p.dy,
                          '--petal-rot': p.rot,
                          '--petal-delay': p.delay,
                        } as React.CSSProperties
                      }
                    />
                  ) : (
                    <circle
                      key={idx}
                      cx={p.cx}
                      cy={p.cy}
                      r={2.5}
                      fill={p.color}
                      className="animate-canopy-petal"
                      style={
                        {
                          '--petal-dx': p.dx,
                          '--petal-dy': p.dy,
                          '--petal-rot': p.rot,
                          '--petal-delay': p.delay,
                        } as React.CSSProperties
                      }
                    />
                  )
                )}

                {/* Featured Ripe Fruit Detaching from Branch & Falling with Soft Soil Bounce */}
                <g className="animate-ripe-fruit-fall">
                  <FruitGlyph tier={fruitTier} cx={140} cy={159} r={7.2} idPrefix="main" />
                </g>
              </g>
            )}

            {!showHeroicFx && (
              <FruitGlyph tier={fruitTier} cx={142} cy={160} r={5.5} idPrefix="main" />
            )}
          </g>
        )}
      </g>
    </svg>
  );
};

export const ReviewHeatmapOrchard: React.FC<ReviewHeatmapOrchardProps> = ({
  maskCards,
  reviewLogs,
  orchardCompletedDates,
  heroicDates,
  orchardFruitByDate,
  freezeModeActive,
  freezeStartTimestamp,
  frozenDateKeys,
}) => {
  const now = Date.now();

  const treeProgress = useMemo(
    () => computeDailyTreeProgress(maskCards, reviewLogs, now),
    [maskCards, reviewLogs, now]
  );

  const effectiveHeroicDates = useMemo(() => {
    const merged = new Set<string>([...heroicDates, ...orchardCompletedDates]);
    if (treeProgress.isCompletedToday && !freezeModeActive) {
      merged.add(treeProgress.todayDateKey);
    }
    return Array.from(merged);
  }, [
    heroicDates,
    orchardCompletedDates,
    treeProgress.isCompletedToday,
    treeProgress.todayDateKey,
    freezeModeActive,
  ]);

  const heatmap = useMemo(
    () =>
      computeReviewHeatmapData(reviewLogs, now, 26, {
        freezeModeActive,
        freezeStartTimestamp,
        frozenDateKeys,
        heroicDates: effectiveHeroicDates,
      }),
    [reviewLogs, now, freezeModeActive, freezeStartTimestamp, frozenDateKeys, effectiveHeroicDates]
  );

  const orchardSet = useMemo(() => {
    const s = new Set(orchardCompletedDates);
    if (treeProgress.isCompletedToday && !freezeModeActive) {
      s.add(treeProgress.todayDateKey);
    }
    return s;
  }, [
    orchardCompletedDates,
    treeProgress.isCompletedToday,
    treeProgress.todayDateKey,
    freezeModeActive,
  ]);

  const sortedOrchardDates = useMemo(() => Array.from(orchardSet).sort(), [orchardSet]);

  const [selectedCell, setSelectedCell] = useState<HeatmapDayCell | null>(null);

  // Living Energy Orb, Spring Growth & Heroic Bloom Fruit-Drop Animation Triggers
  const [growthPulseKey, setGrowthPulseKey] = useState(0);
  const [heroicBloomKey, setHeroicBloomKey] = useState(0);
  const lastTrackedRef = useRef<StoredTreeAnimState | null>(null);

  useEffect(() => {
    if (freezeModeActive) return;
    const prev = lastTrackedRef.current ?? readTreeAnimState();
    const todayKey = treeProgress.todayDateKey;
    const currentCleared = treeProgress.clearedToTomorrowCount;
    const currentStage = treeProgress.stage;

    if (!prev || prev.dateKey !== todayKey) {
      const nextState: StoredTreeAnimState = {
        dateKey: todayKey,
        clearedCount: currentCleared,
        stage: currentStage,
        celebratedHeroic: currentStage === 5,
      };
      lastTrackedRef.current = nextState;
      writeTreeAnimState(nextState);
      // If arriving fresh on Stage 5 with cleared cards today, play a subtle bloom entrance
      if (currentStage === 5 && currentCleared > 0) {
        setHeroicBloomKey((k) => k + 1);
      }
      return;
    }

    const clearedIncreased = currentCleared > prev.clearedCount;
    const stageIncreased = currentStage > prev.stage;
    const newlyHeroic = currentStage === 5 && !prev.celebratedHeroic;

    if (clearedIncreased || stageIncreased) {
      setGrowthPulseKey((k) => k + 1);
    }
    if (newlyHeroic) {
      setHeroicBloomKey((k) => k + 1);
    }

    const nextState: StoredTreeAnimState = {
      dateKey: todayKey,
      clearedCount: currentCleared,
      stage: currentStage,
      celebratedHeroic: prev.celebratedHeroic || currentStage === 5,
    };
    lastTrackedRef.current = nextState;
    writeTreeAnimState(nextState);
  }, [
    freezeModeActive,
    treeProgress.todayDateKey,
    treeProgress.clearedToTomorrowCount,
    treeProgress.stage,
  ]);

  const activeCell = useMemo(() => {
    if (selectedCell) return selectedCell;
    for (let w = heatmap.weeks.length - 1; w >= 0; w--) {
      const todayCell = heatmap.weeks[w].days.find((d) => d.isToday);
      if (todayCell) return todayCell;
    }
    return null;
  }, [selectedCell, heatmap.weeks]);

  const todayTimeFormatted = formatMinutesSeconds(heatmap.todayDurationMs);
  const todayAvgFormatted =
    heatmap.todayCards > 0 ? heatmap.todayAvgSec.toFixed(1) : '0.0';

  const todayFruitTier: OrchardFruitTier =
    treeProgress.todayReviewedCount > 0
      ? treeProgress.todayFruitTier
      : orchardFruitByDate[treeProgress.todayDateKey] ?? treeProgress.todayFruitTier;
  const todayFruitMeta = getOrchardFruitMeta(todayFruitTier);

  return (
    <section
      aria-label="Anki Review Heatmap and Daily Growing Tree"
      className="grid gap-4 pt-2 lg:grid-cols-12"
    >
      {/* Left: Classic Anki Review Heatmap (7 cols on desktop) */}
      <div className="sq-rank-surface flex flex-col justify-between rounded-2xl border p-4 sm:p-5 lg:col-span-7">
        <div>
          {/* Clean Anki Header + Single Classic Summary Line */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-pink-400" />
              <h3 className="text-sm font-bold text-white sm:text-base">Review Heatmap</h3>
            </div>

            {/* Interactive Tap/Hover Tooltip Readout */}
            {activeCell && (
              <div
                role="status"
                className="inline-flex items-center gap-2 rounded-lg border border-pink-400/25 bg-[#120b20] px-2.5 py-1 text-[11px] text-purple-100"
              >
                <span className="font-semibold text-purple-200">{activeCell.dateLabel}</span>
                <span aria-hidden="true" className="text-purple-400/40">
                  ·
                </span>
                <span className="font-mono font-bold text-pink-300 tabular-nums">
                  {activeCell.count} {activeCell.count === 1 ? 'card' : 'cards'}
                </span>
                {activeCell.isFrozen && (
                  <span
                    className="inline-flex items-center gap-1 text-sky-300"
                    title="Rest Day (Freeze Mode) — streak protected"
                  >
                    <Snowflake className="h-3 w-3" />
                    <span className="font-semibold">Rest</span>
                  </span>
                )}
                {activeCell.isHeroic && (
                  <span
                    className="inline-flex items-center gap-1 text-amber-300"
                    title="Heroic Day — 100% of daily due queue cleared to tomorrow+"
                  >
                    <Trophy className="h-3 w-3" />
                    <span className="font-semibold">Heroic</span>
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Single Clean Anki Summary Line */}
          <p className="mt-2 font-mono text-xs text-purple-200/90 tabular-nums">
            Studied <strong className="text-white">{heatmap.todayCards}</strong>{' '}
            {heatmap.todayCards === 1 ? 'card' : 'cards'} in{' '}
            <strong className="text-pink-300">{todayTimeFormatted}</strong> today (
            <strong className="text-purple-100">{todayAvgFormatted}s</strong>/card)
          </p>

          {/* Rounded-Square Heatmap Grid (Dark Violet -> Soft Pink -> Bright Neon Rose, Golden Trophy Border for Heroic Days) */}
          <div className="mt-4 overflow-x-auto pb-1">
            <div className="inline-flex flex-col gap-1.5">
              {/* Month Labels Row */}
              <div className="flex items-center gap-[4px] pl-7">
                {heatmap.weeks.map((week) => (
                  <div
                    key={week.weekIndex}
                    className="w-[13px] shrink-0 text-[10px] font-medium text-purple-300/65"
                  >
                    {week.monthLabel ?? ''}
                  </div>
                ))}
              </div>

              {/* Weekday Column + 26 Week Columns */}
              <div className="flex items-start gap-1.5">
                <div className="flex w-5 flex-col gap-[4px] pt-[1px] text-[9px] font-medium text-purple-300/60">
                  {WEEKDAY_LABELS.map((lbl, i) => (
                    <span key={i} className="flex h-[13px] items-center leading-none">
                      {lbl}
                    </span>
                  ))}
                </div>

                <div className="flex gap-[4px]" role="grid" aria-label="Daily review calendar">
                  {heatmap.weeks.map((week) => (
                    <div key={week.weekIndex} className="flex flex-col gap-[4px]" role="row">
                      {week.days.map((cell) => {
                        const isSelected = activeCell?.dateKey === cell.dateKey;
                        if (cell.isFuture) {
                          return (
                            <div
                              key={cell.dateKey}
                              className="h-[13px] w-[13px] rounded-[3px] bg-transparent"
                              aria-hidden="true"
                            />
                          );
                        }
                        const cellClass =
                          cell.isFrozen && cell.count === 0
                            ? FROZEN_CELL_STYLE
                            : HEATMAP_CELL_STYLES[cell.intensity];
                        const heroicBorderClass = cell.isHeroic
                          ? 'border-amber-300/95 ring-1 ring-amber-300/85 shadow-[0_0_8px_rgba(251,191,36,0.65)]'
                          : '';
                        return (
                          <button
                            key={cell.dateKey}
                            type="button"
                            onClick={() => setSelectedCell(cell)}
                            onMouseEnter={() => setSelectedCell(cell)}
                            title={`${cell.dateLabel}: ${cell.count} ${
                              cell.count === 1 ? 'card' : 'cards'
                            } studied${cell.isHeroic ? ' · Heroic Day (100% cleared)' : ''}${
                              cell.isFrozen ? ' · Frozen rest day (streak protected)' : ''
                            }`}
                            aria-label={`${cell.dateLabel}: ${cell.count} ${
                              cell.count === 1 ? 'card' : 'cards'
                            } studied${cell.isHeroic ? ', Heroic Day' : ''}${
                              cell.isFrozen ? ', frozen rest day' : ''
                            }`}
                            className={`h-[13px] w-[13px] rounded-[3px] border transition-transform hover:scale-125 focus:outline-none ${cellClass} ${heroicBorderClass} ${
                              isSelected
                                ? 'ring-2 ring-white/90 scale-110'
                                : cell.isToday && !cell.isHeroic
                                ? 'ring-1 ring-pink-300/80'
                                : ''
                            }`}
                          />
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Subtle Intensity + Heroic Trophy Legend */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-purple-300/65">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-[2px] border border-amber-300 bg-[#f43f5e] ring-1 ring-amber-300/80" />
              <span>Golden border = Heroic Day (100% clear)</span>
            </span>
            <div className="flex items-center gap-1">
              <span>Less</span>
              {([0, 1, 2, 3, 4] as const).map((lvl) => (
                <span
                  key={lvl}
                  className={`inline-block h-2.5 w-2.5 rounded-[2px] border ${HEATMAP_CELL_STYLES[lvl]}`}
                />
              ))}
              <span>More</span>
            </div>
          </div>
        </div>

        {/* Classic Anki Counters + Heroic Days Counter */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-purple-300/10 pt-4 sm:grid-cols-5">
          <div className="rounded-xl border border-purple-300/10 bg-[#120b20] px-3 py-2.5">
            <p className="text-[11px] font-medium text-purple-300/75">Daily Average</p>
            <p className="mt-1 font-mono text-sm font-extrabold text-white tabular-nums">
              {heatmap.dailyAverage}{' '}
              <span className="font-sans text-[11px] font-medium text-purple-300/70">cards</span>
            </p>
          </div>

          <div className="rounded-xl border border-purple-300/10 bg-[#120b20] px-3 py-2.5">
            <p className="text-[11px] font-medium text-purple-300/75">Days Learned</p>
            <p className="mt-1 font-mono text-sm font-extrabold text-pink-300 tabular-nums">
              {heatmap.daysLearnedPct}%{' '}
              <span className="font-sans text-[11px] font-medium text-purple-300/70">
                ({heatmap.daysLearned}d)
              </span>
            </p>
          </div>

          <div className="rounded-xl border border-purple-300/10 bg-[#120b20] px-3 py-2.5">
            <p className="text-[11px] font-medium text-purple-300/75">Longest Streak</p>
            <p className="mt-1 font-mono text-sm font-extrabold text-amber-300 tabular-nums">
              {heatmap.longestStreak}{' '}
              <span className="font-sans text-[11px] font-medium text-purple-300/70">
                {heatmap.longestStreak === 1 ? 'day' : 'days'}
              </span>
            </p>
          </div>

          <div className="rounded-xl border border-purple-300/10 bg-[#120b20] px-3 py-2.5">
            <p className="flex items-center gap-1 text-[11px] font-medium text-purple-300/75">
              <Flame className="h-3 w-3 text-rose-400" />
              Current Streak
            </p>
            <p className="mt-1 font-mono text-sm font-extrabold text-emerald-300 tabular-nums">
              {heatmap.currentStreak}{' '}
              <span className="font-sans text-[11px] font-medium text-purple-300/70">
                {heatmap.currentStreak === 1 ? 'day' : 'days'}
              </span>
            </p>
          </div>

          <div
            className="col-span-2 rounded-xl border border-amber-400/25 bg-[#120b20] px-3 py-2.5 sm:col-span-1"
            title="Total days reaching Heroic (100% daily due queue cleared to tomorrow+)"
          >
            <p className="flex items-center gap-1 text-[11px] font-medium text-amber-200/85">
              <Trophy className="h-3 w-3 text-amber-300" />
              Heroic Days
            </p>
            <p className="mt-1 font-mono text-sm font-extrabold text-amber-300 tabular-nums">
              {heatmap.heroicDaysCount}{' '}
              <span className="font-sans text-[11px] font-medium text-purple-300/70">
                {heatmap.heroicDaysCount === 1 ? 'day' : 'days'}
              </span>
            </p>
          </div>
        </div>
      </div>

      {/* Right: Living Daily Growing Tree & Accuracy-Based My Orchard Strip (5 cols on desktop) */}
      <div className="sq-rank-surface flex flex-col justify-between rounded-2xl border p-4 sm:p-5 lg:col-span-5">
        <div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {freezeModeActive ? (
                <Snowflake className="h-4 w-4 text-sky-300" />
              ) : treeProgress.stage === 5 ? (
                <Trees className="h-4 w-4 text-emerald-400" />
              ) : (
                <Sprout className="h-4 w-4 text-emerald-400" />
              )}
              <h3 className="text-sm font-bold text-white sm:text-base">Daily Tree</h3>
            </div>
            {freezeModeActive ? (
              <span className="inline-flex items-center gap-1 font-mono text-xs font-extrabold text-sky-300">
                <Snowflake className="h-3.5 w-3.5" />
                Frozen · Rest Day
              </span>
            ) : (
              <div className="flex items-center gap-1.5">
                <span
                  className={`font-mono text-xs font-extrabold tabular-nums ${
                    treeProgress.stage === 5
                      ? 'text-amber-300'
                      : treeProgress.progressPct > 0
                      ? 'text-emerald-300'
                      : 'text-purple-300/75'
                  }`}
                >
                  {treeProgress.stageName} · {treeProgress.progressPct}%
                </span>
                {treeProgress.stage === 5 && (
                  <button
                    type="button"
                    onClick={() => setHeroicBloomKey((k) => k + 1)}
                    title="Replay Heroic Bloom & Fruit Drop"
                    aria-label="Replay Heroic Bloom animation"
                    className="flex h-6 w-6 items-center justify-center rounded-lg text-amber-300/80 transition-colors hover:bg-amber-400/15 hover:text-amber-200"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Animated 5-Stage Living SVG Tree Scene (Frosted & Paused when Freeze Mode is ON) */}
          <div
            className={`relative mt-3 overflow-hidden rounded-xl border bg-[#110a1e] transition-all ${
              freezeModeActive
                ? 'border-sky-400/40 shadow-[0_0_24px_rgba(56,189,248,0.18)]'
                : treeProgress.stage === 5
                ? 'border-amber-400/35 shadow-[0_0_24px_rgba(251,191,36,0.14)]'
                : 'border-purple-300/10'
            }`}
          >
            <div className={freezeModeActive ? 'opacity-65 saturate-50' : ''}>
              <DailyTreeIllustration
                stage={treeProgress.stage}
                fruitTier={todayFruitTier}
                growthPulseKey={growthPulseKey}
                heroicBloomKey={heroicBloomKey}
                freezeModeActive={freezeModeActive}
              />
            </div>

            {freezeModeActive && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-b from-sky-950/35 via-sky-900/20 to-[#0f0a19]/55 px-4 text-center backdrop-blur-[1px]">
                <div className="inline-flex items-center gap-1.5 rounded-xl border border-sky-300/45 bg-[#0c1a2e]/85 px-3 py-1.5 text-xs font-bold text-sky-100 shadow-[0_0_18px_rgba(56,189,248,0.3)]">
                  <Snowflake className="h-3.5 w-3.5 text-sky-300" />
                  Tree Paused in Rest Mode
                </div>
                <p className="mt-1.5 max-w-[230px] text-[11px] font-medium text-sky-100/85">
                  Rest days never count as missed days. Your streak &amp; schedule stay frozen safely.
                </p>
              </div>
            )}
          </div>

          {/* Growth Progress Bar & Strict Completion Rule Readout */}
          <div className="mt-3 space-y-1.5">
            <div className="relative h-2 w-full overflow-hidden rounded-full bg-[#24173c]">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  freezeModeActive
                    ? 'bg-gradient-to-r from-sky-400 via-cyan-300 to-indigo-400'
                    : treeProgress.stage === 5
                    ? 'bg-gradient-to-r from-emerald-400 via-pink-500 to-amber-300'
                    : 'bg-gradient-to-r from-emerald-500 via-teal-400 to-pink-400'
                }`}
                style={{ width: `${treeProgress.progressPct}%` }}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] text-purple-300/80">
              {freezeModeActive ? (
                <span className="font-medium text-sky-200/90">
                  Turn off Freeze Mode in Settings when ready to resume with zero pile-up.
                </span>
              ) : (
                <>
                  <span className="font-mono tabular-nums">
                    {treeProgress.stage === 5 ? (
                      <span className="font-bold text-amber-200">
                        Heroic Bloom · {treeProgress.todayAccuracyPct}% ·{' '}
                        <span className={todayFruitMeta.accentClass}>
                          {todayFruitMeta.shortLabel}
                        </span>
                      </span>
                    ) : (
                      <>
                        <strong className="text-white">
                          {treeProgress.clearedToTomorrowCount}
                        </strong>{' '}
                        / {treeProgress.totalTodayQueue} scheduled for tomorrow+
                      </>
                    )}
                  </span>

                  {treeProgress.inIntraDayStepsCount > 0 ? (
                    <span className="font-mono text-rose-300/90 tabular-nums">
                      {treeProgress.inIntraDayStepsCount} still in 1m–10m steps
                    </span>
                  ) : (
                    <span className="text-purple-300/60">Counts once cleared for today</span>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        {/* My Orchard Strip: Accuracy-Based Harvested Trees & Fruit-Glide Arrival */}
        <div className="relative mt-4 border-t border-purple-300/10 pt-3.5">
          {/* Gliding Ripe Fruit Token Entering Today's Orchard Slot on Heroic Bloom */}
          {heroicBloomKey > 0 && treeProgress.stage === 5 && !freezeModeActive && (
            <div
              key={`glide-${heroicBloomKey}`}
              aria-hidden="true"
              className="animate-orchard-glide pointer-events-none absolute -top-2 right-6 z-20 flex items-center gap-1 rounded-full border border-amber-300/60 bg-[#1a0f2e]/95 px-2 py-0.5 text-[10px] font-bold text-amber-200 shadow-[0_0_16px_rgba(244,63,94,0.55)]"
            >
              <Sparkles className="h-3 w-3 text-amber-300" />
              <span>{todayFruitMeta.shortLabel}</span>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-purple-100">My Orchard</span>
            <span className="font-mono text-[11px] text-purple-300/75 tabular-nums">
              {sortedOrchardDates.length}{' '}
              {sortedOrchardDates.length === 1 ? 'tree grown' : 'trees grown'}
            </span>
          </div>

          <div className="mt-2 flex items-center gap-2 overflow-x-auto pb-1">
            {sortedOrchardDates.slice(-10).map((dateKey) => {
              const isTodaySlot = dateKey === treeProgress.todayDateKey;
              const slotFruitTier: OrchardFruitTier = isTodaySlot
                ? todayFruitTier
                : orchardFruitByDate[dateKey] ?? 'rose';
              const slotFruitMeta = getOrchardFruitMeta(slotFruitTier);
              const slotBorderClass =
                slotFruitTier === 'diamond'
                  ? 'border-fuchsia-300/50 bg-[#170d2c]'
                  : slotFruitTier === 'gold'
                  ? 'border-amber-400/45 bg-[#160f24]'
                  : 'border-emerald-400/25 bg-[#120b20]';

              return (
                <div
                  key={`${dateKey}-${isTodaySlot ? heroicBloomKey : 0}`}
                  title={`${formatOrchardShortDate(dateKey)} · ${slotFruitMeta.label}`}
                  className={`flex shrink-0 flex-col items-center rounded-xl border px-2.5 py-1.5 ${slotBorderClass} ${
                    isTodaySlot && heroicBloomKey > 0 && !freezeModeActive
                      ? 'animate-orchard-slot-arrive'
                      : ''
                  }`}
                >
                  <MiniOrchardTreeIcon
                    active
                    fruitTier={slotFruitTier}
                    uid={`orchard-${dateKey}`}
                  />
                  <span
                    className={`mt-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                      slotFruitTier === 'diamond'
                        ? 'text-fuchsia-200'
                        : slotFruitTier === 'gold'
                        ? 'text-amber-200'
                        : 'text-emerald-200/90'
                    }`}
                  >
                    {formatOrchardShortDate(dateKey)}
                  </span>
                </div>
              );
            })}

            {!treeProgress.isCompletedToday && (
              <div
                title="Clear all today's due cards to tomorrow+ to plant today's blooming tree (Rose <90%, Gold 90-94%, Diamond 95%+)"
                className="flex shrink-0 flex-col items-center rounded-xl border border-dashed border-purple-400/25 bg-[#120b20]/70 px-2.5 py-1.5"
              >
                <MiniOrchardTreeIcon active={false} uid="orchard-today-pending" />
                <span className="mt-0.5 font-mono text-[10px] text-purple-300/65">Today</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
