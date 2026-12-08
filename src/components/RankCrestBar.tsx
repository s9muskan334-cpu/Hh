import React from 'react';
import {
  type DailyRankProgress,
  type SeasonRankId,
} from '../lib/ranks';

interface RankCrestEmblemProps {
  rankId: SeasonRankId;
  size?: 'sm' | 'md' | 'lg';
}

/**
 * Distinct Free Fire-inspired glowing tactical SVG Rank Crest for each tier:
 * Bronze -> Silver -> Gold -> Platinum -> Diamond -> Heroic (with Heroic Crown Aura)
 */
export const RankCrestEmblem: React.FC<RankCrestEmblemProps> = ({
  rankId,
  size = 'md',
}) => {
  const dim =
    size === 'sm' ? 'h-6 w-6' : size === 'lg' ? 'h-10 w-10' : 'h-8 w-8';

  const heroicAuraClass = rankId === 'heroic' ? 'animate-heroic-aura' : '';

  return (
    <svg
      viewBox="0 0 40 40"
      className={`${dim} shrink-0 ${heroicAuraClass}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`crest-grad-${rankId}-${size}`} x1="0%" y1="0%" x2="100%" y2="100%">
          {rankId === 'bronze' && (
            <>
              <stop offset="0%" stopColor="#f59e0b" />
              <stop offset="55%" stopColor="#b45309" />
              <stop offset="100%" stopColor="#78350f" />
            </>
          )}
          {rankId === 'silver' && (
            <>
              <stop offset="0%" stopColor="#f1f5f9" />
              <stop offset="55%" stopColor="#94a3b8" />
              <stop offset="100%" stopColor="#38bdf8" />
            </>
          )}
          {rankId === 'gold' && (
            <>
              <stop offset="0%" stopColor="#fef08a" />
              <stop offset="50%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#d97706" />
            </>
          )}
          {rankId === 'platinum' && (
            <>
              <stop offset="0%" stopColor="#a5f3fc" />
              <stop offset="50%" stopColor="#22d3ee" />
              <stop offset="100%" stopColor="#a855f7" />
            </>
          )}
          {rankId === 'diamond' && (
            <>
              <stop offset="0%" stopColor="#f0abfc" />
              <stop offset="50%" stopColor="#a855f7" />
              <stop offset="100%" stopColor="#ec4899" />
            </>
          )}
          {rankId === 'heroic' && (
            <>
              <stop offset="0%" stopColor="#fde047" />
              <stop offset="48%" stopColor="#f43f5e" />
              <stop offset="100%" stopColor="#ec4899" />
            </>
          )}
        </linearGradient>
      </defs>

      {rankId === 'bronze' && (
        <g>
          <path
            d="M20 4 L33 9.5 V20.5 C33 28 27.5 33.8 20 36.5 C12.5 33.8 7 28 7 20.5 V9.5 Z"
            fill="#1f120b"
            stroke={`url(#crest-grad-${rankId}-${size})`}
            strokeWidth="2.4"
          />
          <path
            d="M14.5 18.5 L20 24 L25.5 18.5"
            fill="none"
            stroke="#fbbf24"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="20" cy="13.5" r="2.2" fill="#f59e0b" />
        </g>
      )}

      {rankId === 'silver' && (
        <g>
          <path
            d="M20 3.5 L34 10 V20.5 C34 28.5 28 34.2 20 37 C12 34.2 6 28.5 6 20.5 V10 Z"
            fill="#0d1a2e"
            stroke={`url(#crest-grad-${rankId}-${size})`}
            strokeWidth="2.4"
          />
          <path
            d="M13.5 16.5 L20 22 L26.5 16.5 M13.5 22 L20 27.5 L26.5 22"
            fill="none"
            stroke="#bae6fd"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      )}

      {rankId === 'gold' && (
        <g>
          <path
            d="M4 14 L10 11 L10 23 L4 20 Z M36 14 L30 11 L30 23 L36 20 Z"
            fill="#f59e0b"
            opacity="0.85"
          />
          <path
            d="M20 4 L31 10 V21 C31 28 26.2 33.5 20 36.5 C13.8 33.5 9 28 9 21 V10 Z"
            fill="#231607"
            stroke={`url(#crest-grad-${rankId}-${size})`}
            strokeWidth="2.4"
          />
          <polygon
            points="20,11 22.3,16.5 28,17 23.6,20.8 25,26.5 20,23.3 15,26.5 16.4,20.8 12,17 17.7,16.5"
            fill="#fde047"
          />
        </g>
      )}

      {rankId === 'platinum' && (
        <g>
          <polygon
            points="20,3 34,11 34,27 20,37 6,27 6,11"
            fill="#0c1b2a"
            stroke={`url(#crest-grad-${rankId}-${size})`}
            strokeWidth="2.4"
          />
          <polygon
            points="20,9 28,19 20,30 12,19"
            fill="#22d3ee"
            fillOpacity="0.24"
            stroke="#a5f3fc"
            strokeWidth="1.8"
          />
          <circle cx="20" cy="19" r="3" fill="#e0f2fe" />
        </g>
      )}

      {rankId === 'diamond' && (
        <g>
          <polygon
            points="20,3 35,15 20,37 5,15"
            fill="#1e0d33"
            stroke={`url(#crest-grad-${rankId}-${size})`}
            strokeWidth="2.4"
          />
          <polygon
            points="20,7 29,15 20,31 11,15"
            fill="#d946ef"
            fillOpacity="0.28"
            stroke="#f5d0fe"
            strokeWidth="1.5"
          />
          <line x1="11" y1="15" x2="29" y2="15" stroke="#f0abfc" strokeWidth="1.4" />
          <line x1="20" y1="7" x2="20" y2="31" stroke="#f0abfc" strokeWidth="1.2" opacity="0.7" />
        </g>
      )}

      {rankId === 'heroic' && (
        <g>
          {/* Radiant Heroic Wings */}
          <path
            d="M3 16 L10 12 L11 26 L4 22 Z M37 16 L30 12 L29 26 L36 22 Z"
            fill="#f43f5e"
            opacity="0.92"
          />
          {/* Heroic Crest Shield */}
          <path
            d="M20 7 L31 12.5 V22.5 C31 29.2 26 34.4 20 37.2 C14 34.4 9 29.2 9 22.5 V12.5 Z"
            fill="#280a1c"
            stroke={`url(#crest-grad-${rankId}-${size})`}
            strokeWidth="2.4"
          />
          {/* Heroic Crown atop crest */}
          <path
            d="M12.5 11.5 L14.8 4.5 L20 8.5 L25.2 4.5 L27.5 11.5 Z"
            fill="#fde047"
            stroke="#f59e0b"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          {/* Glowing Inner Core */}
          <polygon
            points="20,15 25,22 20,29 15,22"
            fill="#fb7185"
            stroke="#fde047"
            strokeWidth="1.4"
          />
        </g>
      )}
    </svg>
  );
};

interface RankHeaderWidgetProps {
  dailyRank: DailyRankProgress;
  seasonXp: number;
  freezeModeActive?: boolean;
  compact?: boolean;
  xpToast?: { key: number; xp: number; redBonus?: boolean; rankUpName?: string } | null;
  onClick?: () => void;
}

const SEGMENT_COUNT = 10;

/**
 * Daily Reset Rank Climb Crest + Tier Name + Sleek 10-Segment Tactical Progress Bar
 * scaling directly to completing today's scheduled due queue (0% Bronze -> 100% Heroic).
 */
export const RankHeaderWidget: React.FC<RankHeaderWidgetProps> = ({
  dailyRank,
  seasonXp,
  freezeModeActive = false,
  compact = false,
  xpToast = null,
  onClick,
}) => {
  const filledSegments =
    dailyRank.isHeroicToday
      ? SEGMENT_COUNT
      : Math.min(SEGMENT_COUNT, Math.floor((dailyRank.progressPct / 100) * SEGMENT_COUNT));
  const partialSegmentPct =
    dailyRank.isHeroicToday
      ? 0
      : Math.round(((dailyRank.progressPct / 100) * SEGMENT_COUNT - filledSegments) * 100);

  const inner = (
    <div
      className={`flex items-center gap-3 ${
        compact ? 'px-3 py-1.5 sm:px-5' : 'px-4 py-2.5 sm:px-5'
      }`}
    >
      {/* Glowing SVG Rank Crest + Daily Tier Name */}
      <div className="flex items-center gap-2 shrink-0">
        <RankCrestEmblem rankId={dailyRank.tier.id} size={compact ? 'sm' : 'md'} />
        <div className="leading-tight">
          <div className="flex items-center gap-1.5">
            <span
              className={`${compact ? 'text-xs' : 'text-sm'} font-extrabold tracking-tight ${
                dailyRank.tier.accentText
              }`}
            >
              {dailyRank.tier.name}
            </span>
            {dailyRank.isHeroicToday && (
              <span className="font-mono text-[10px] font-bold text-amber-300/95">
                HEROIC CLEAR
              </span>
            )}
            {freezeModeActive && (
              <span className="font-mono text-[10px] font-bold text-sky-300/95">
                PAUSED
              </span>
            )}
          </div>
          {!compact && (
            <span className="font-mono text-[11px] text-purple-300/75 tabular-nums">
              Today {dailyRank.progressPct}% · {Math.max(0, Math.floor(seasonXp || 0))} XP
            </span>
          )}
        </div>
      </div>

      {/* Sleek Segmented Daily Progress Bar (0% Bronze -> 100% Heroic) */}
      <div
        className="flex flex-1 items-center gap-1"
        role="progressbar"
        aria-valuenow={dailyRank.progressPct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`Daily ${dailyRank.tier.name} rank climb progress`}
      >
        {Array.from({ length: SEGMENT_COUNT }).map((_, idx) => {
          const isFull = idx < filledSegments;
          const isPartial = idx === filledSegments && partialSegmentPct > 0;
          return (
            <div
              key={idx}
              className={`relative ${
                compact ? 'h-1.5' : 'h-2'
              } flex-1 overflow-hidden rounded-sm bg-[#24173c]`}
            >
              {isFull ? (
                <div className={`h-full w-full ${dailyRank.tier.segmentActive}`} />
              ) : isPartial ? (
                <div
                  className={`h-full ${dailyRank.tier.segmentActive}`}
                  style={{ width: `${partialSegmentPct}%` }}
                />
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Daily Queue Progress Readout + Optional Live XP / Rank-Up Toast */}
      <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums whitespace-nowrap shrink-0">
        {xpToast && (
          <span
            key={xpToast.key}
            className={`animate-xp-float font-extrabold ${
              xpToast.rankUpName
                ? 'text-amber-300'
                : xpToast.redBonus
                ? 'text-yellow-300'
                : 'text-pink-300'
            }`}
          >
            {xpToast.rankUpName
              ? `DAILY RANK UP · ${xpToast.rankUpName}!`
              : xpToast.redBonus
              ? `+${xpToast.xp} XP CLUTCH`
              : `+${xpToast.xp} XP`}
          </span>
        )}
        <span className="text-purple-200/85">
          {dailyRank.isHeroicToday ? (
            <span className="font-bold text-amber-300">
              100% CLEARED · {dailyRank.clearedCount}/{dailyRank.totalTodayQueue}
            </span>
          ) : dailyRank.totalTodayQueue === 0 ? (
            <span className="text-purple-300/75">0 due today</span>
          ) : dailyRank.nextTier && dailyRank.cardsNeededForNextTier !== null ? (
            <>
              <strong className="text-white">{dailyRank.cardsNeededForNextTier}</strong>{' '}
              {dailyRank.cardsNeededForNextTier === 1 ? 'card' : 'cards'}{' '}
              <span className="hidden sm:inline text-purple-300/80">
                to {dailyRank.nextTier.name}
              </span>
              <span className="text-purple-400/60">
                {' '}
                ({dailyRank.progressPct}%)
              </span>
            </>
          ) : (
            <span className="text-purple-300/80">{dailyRank.progressPct}% today</span>
          )}
        </span>
      </div>
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title="View Daily Rank Climb & Theme Evolution in Settings"
        className="w-full text-left transition-colors hover:bg-purple-500/8"
      >
        {inner}
      </button>
    );
  }

  return inner;
};
