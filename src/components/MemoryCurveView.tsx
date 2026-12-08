import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Eye,
  Flame,
  Info,
  Layers,
  Lock,
  Play,
  Swords,
  Target,
} from 'lucide-react';
import {
  buildForgettingCurveAnalytics,
  computeDailyQuestSummary,
  computeRetrievability,
  computeWeakestMaskCards,
  getDeckFullPath,
  inspectForgettingCurveDay,
} from '../lib/fsrs';
import { isRankUnlocked } from '../lib/ranks';
import type { Deck, MaskCard, ReviewLog, TopicSlice } from '../types/models';

interface MemoryCurveViewProps {
  topics: TopicSlice[];
  maskCards: MaskCard[];
  decks: Deck[];
  reviewLogs: ReviewLog[];
  seasonXp: number;
  isHeroicToday?: boolean;
  heroicDaysCount?: number;
  onDrillWeakCards: (maskIds: string[]) => void;
  onStartBossRush: (maskIds: string[]) => void;
  onOpenLoadout: () => void;
  onEditMasks: (topicId: string) => void;
  onQuestPreview: (topicId: string) => void;
}

const CHART_W = 760;
const CHART_H = 310;
const PAD_L = 52;
const PAD_R = 24;
const PAD_T = 26;
const PAD_B = 42;
const PLOT_W = CHART_W - PAD_L - PAD_R;
const PLOT_H = CHART_H - PAD_T - PAD_B;

export const MemoryCurveView: React.FC<MemoryCurveViewProps> = ({
  topics,
  maskCards,
  decks,
  reviewLogs,
  seasonXp,
  isHeroicToday = false,
  heroicDaysCount = 0,
  onDrillWeakCards,
  onStartBossRush,
  onOpenLoadout,
  onEditMasks,
  onQuestPreview,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const draggingRef = useRef(false);
  const [selectedDay, setSelectedDay] = useState<number | null>(null);

  const now = Date.now();
  const bossRushUnlocked =
    isHeroicToday || heroicDaysCount > 0 || isRankUnlocked(seasonXp, 'heroic');

  const summary = useMemo(
    () => computeDailyQuestSummary(maskCards, reviewLogs, now),
    [maskCards, reviewLogs, now]
  );

  const curve = useMemo(
    () => buildForgettingCurveAnalytics(maskCards, reviewLogs),
    [maskCards, reviewLogs]
  );

  const weakestCards = useMemo(
    () => computeWeakestMaskCards(maskCards, topics, reviewLogs, 10, now),
    [maskCards, topics, reviewLogs, now]
  );

  const bossRushMaskIds = useMemo(
    () => weakestCards.slice(0, 10).map((w) => w.card.id),
    [weakestCards]
  );

  // Coordinate helpers for SVG chart
  const xForDay = (day: number) =>
    PAD_L + (Math.min(curve.maxDaysAxis, Math.max(0, day)) / curve.maxDaysAxis) * PLOT_W;
  const yForPct = (pct: number) =>
    PAD_T + ((100 - Math.min(100, Math.max(0, pct))) / 100) * PLOT_H;

  // Build smooth predicted FSRS-5 decay curve points
  const predictedPath = useMemo(() => {
    const steps = 64;
    const pts: string[] = [];
    for (let i = 0; i <= steps; i++) {
      const day = (i / steps) * curve.maxDaysAxis;
      const rPct = computeRetrievability(day, curve.meanStability) * 100;
      const x = xForDay(day);
      const y = yForPct(rPct);
      pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return pts.join(' ');
  }, [curve.maxDaysAxis, curve.meanStability]);

  const predictedAreaPath = useMemo(() => {
    const endX = xForDay(curve.maxDaysAxis).toFixed(1);
    const startX = xForDay(0).toFixed(1);
    const bottomY = yForPct(0).toFixed(1);
    return `${predictedPath} L${endX},${bottomY} L${startX},${bottomY} Z`;
  }, [predictedPath, curve.maxDaysAxis]);

  // Build empirical Actual Recall Rate % polyline
  const actualLinePath = useMemo(() => {
    if (curve.actualBuckets.length < 2) return '';
    return curve.actualBuckets
      .map((b, idx) => {
        const x = xForDay(b.dayCenter);
        const y = yForPct(b.actualRecallPct);
        return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [curve.actualBuckets, curve.maxDaysAxis]);

  const xTicks = useMemo(() => {
    const max = curve.maxDaysAxis;
    const count = 6;
    const step = Math.max(1, Math.round(max / count));
    const ticks: number[] = [];
    for (let d = 0; d <= max; d += step) {
      ticks.push(d);
    }
    if (ticks[ticks.length - 1] !== max) ticks.push(max);
    return ticks;
  }, [curve.maxDaysAxis]);

  // Interactive scrubbing: convert client pointer X to exact Day on the curve
  const updateDayFromPointer = (clientX: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return;

    const svgX = ((clientX - rect.left) / rect.width) * CHART_W;
    const ratio = Math.max(0, Math.min(1, (svgX - PAD_L) / PLOT_W));
    const rawDay = ratio * curve.maxDaysAxis;
    // Snap cleanly to 0.5-day increments (or exact empirical bucket if very close)
    const snapped = Math.round(rawDay * 2) / 2;
    setSelectedDay(snapped);
  };

  const handlePlotPointerDown = (e: React.PointerEvent<SVGRectElement>) => {
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateDayFromPointer(e.clientX);
  };

  const handlePlotPointerMove = (e: React.PointerEvent<SVGRectElement>) => {
    if (draggingRef.current || e.pointerType === 'mouse') {
      updateDayFromPointer(e.clientX);
    }
  };

  const handlePlotPointerUp = (e: React.PointerEvent<SVGRectElement>) => {
    draggingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const inspectedDay = selectedDay ?? Number(Math.min(curve.maxDaysAxis, curve.dipBelow85Day).toFixed(1));
  const snapshot = useMemo(
    () =>
      inspectForgettingCurveDay(
        inspectedDay,
        curve.meanStability,
        curve.maxDaysAxis,
        maskCards,
        reviewLogs,
        now
      ),
    [inspectedDay, curve.meanStability, curve.maxDaysAxis, maskCards, reviewLogs, now]
  );

  const y85 = yForPct(85);
  const dipDayClamped = Math.min(curve.maxDaysAxis, curve.dipBelow85Day);
  const dipX = xForDay(dipDayClamped);

  const activeX = xForDay(snapshot.day);
  const activeY = yForPct(snapshot.predictedPct);

  // Dynamic tooltip positioning inside SVG so it never clips left/right edges
  const tooltipW = 216;
  const tooltipH = 84;
  const tooltipX =
    activeX + 14 + tooltipW > CHART_W - PAD_R
      ? Math.max(PAD_L + 6, activeX - tooltipW - 14)
      : activeX + 14;
  const tooltipY = Math.max(
    PAD_T + 4,
    Math.min(CHART_H - PAD_B - tooltipH - 6, activeY - tooltipH / 2)
  );

  const todayAccuracyPct =
    summary.reviewedToday > 0
      ? Math.round((summary.recalledToday / summary.reviewedToday) * 100)
      : null;

  return (
    <section aria-labelledby="memory-curve-heading" className="space-y-6 pb-10">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h2 id="memory-curve-heading" className="text-xl font-bold text-white">
            Memory Curve
          </h2>
          <p className="mt-0.5 text-xs text-purple-300/75">
            Tap or drag anywhere along your FSRS-5 forgetting curve to inspect retention and
            pinpoint weak cards.
          </p>
        </div>
        <span className="font-mono text-xs text-purple-300/80 tabular-nums whitespace-nowrap">
          {reviewLogs.length} {reviewLogs.length === 1 ? 'review logged' : 'reviews logged'}
        </span>
      </div>

      {/* 1. Daily Quest Summary */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-purple-300/12 bg-[#191128] p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-purple-300/80">Reviewed Today</span>
            <CheckCircle2 className="h-4 w-4 text-pink-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2.5">
            <span className="font-mono text-3xl font-extrabold text-white tabular-nums">
              {summary.reviewedToday}
            </span>
            <span className="font-mono text-xs text-pink-300/90 tabular-nums">
              {todayAccuracyPct !== null ? `${todayAccuracyPct}% recalled` : 'Start a session'}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-purple-300/12 bg-[#191128] p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-purple-300/80">Upcoming Due Tomorrow</span>
            <CalendarClock className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2.5">
            <span className="font-mono text-3xl font-extrabold text-white tabular-nums">
              {summary.dueTomorrow}
            </span>
            <span className="font-mono text-xs text-emerald-300/90 tabular-nums">
              {summary.dueTodayOrOverdue > 0
                ? `${summary.dueTodayOrOverdue} due today`
                : 'Today clear'}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-purple-300/12 bg-[#191128] p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-purple-300/80">Current Study Streak</span>
            <Flame className="h-4 w-4 text-rose-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2.5">
            <span className="font-mono text-3xl font-extrabold text-white tabular-nums">
              {summary.currentStreakDays}
            </span>
            <span className="text-xs font-medium text-purple-300/80">
              {summary.currentStreakDays === 1 ? 'day' : 'days'}
            </span>
          </div>
        </div>
      </div>

      {/* 2. Interactive Personal Forgetting Curve Chart */}
      <div className="rounded-2xl border border-purple-300/12 bg-[#191128] p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-pink-400" />
              <h3 className="text-base font-bold text-white">Interactive Forgetting Curve</h3>
            </div>
            <p className="mt-1 text-xs text-purple-300/75">
              Tap or drag your finger across any day below to inspect predicted vs. actual recall
              and card density. Retention dips below <strong className="text-rose-300">85%</strong>{' '}
              near{' '}
              <span className="font-mono font-semibold text-rose-300 tabular-nums">
                Day {curve.dipBelow85Day.toFixed(1)}
              </span>
              .
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs">
            <span className="flex items-center gap-1.5 text-purple-200">
              <span className="h-2.5 w-2.5 rounded-full bg-purple-400" />
              Predicted FSRS-5
            </span>
            <span className="flex items-center gap-1.5 text-pink-300">
              <span className="h-2.5 w-2.5 rounded-full bg-pink-500" />
              Actual Recall %
            </span>
            <span className="flex items-center gap-1.5 text-rose-300">
              <span className="inline-block h-0.5 w-3.5 border-t-2 border-dashed border-rose-400" />
              85% Alert Line
            </span>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${CHART_W} ${CHART_H}`}
            className="h-auto w-full min-w-[520px] select-none"
            role="img"
            aria-label="Interactive Personal Forgetting Curve plotting Days Since Review against predicted FSRS-5 decay and actual recall percentage"
          >
            <defs>
              <linearGradient id="fsrsCurveFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#a855f7" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#a855f7" stopOpacity="0.02" />
              </linearGradient>
              <linearGradient id="dangerZoneFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#f43f5e" stopOpacity="0.14" />
                <stop offset="100%" stopColor="#f43f5e" stopOpacity="0.03" />
              </linearGradient>
            </defs>

            {/* Sub-85% retention warning zone */}
            <rect
              x={PAD_L}
              y={y85}
              width={PLOT_W}
              height={yForPct(0) - y85}
              fill="url(#dangerZoneFill)"
            />

            {/* Horizontal grid lines (0, 25, 50, 75, 100%) */}
            {[0, 25, 50, 75, 100].map((pct) => {
              const y = yForPct(pct);
              return (
                <g key={pct}>
                  <line
                    x1={PAD_L}
                    y1={y}
                    x2={CHART_W - PAD_R}
                    y2={y}
                    stroke="rgba(216, 180, 254, 0.12)"
                    strokeWidth={1}
                  />
                  <text
                    x={PAD_L - 10}
                    y={y}
                    textAnchor="end"
                    dominantBaseline="central"
                    fill="#c4b5fd"
                    fontSize={11}
                    fontFamily="JetBrains Mono, monospace"
                    opacity={0.75}
                  >
                    {pct}%
                  </text>
                </g>
              );
            })}

            {/* Vertical X-axis ticks */}
            {xTicks.map((day) => {
              const x = xForDay(day);
              return (
                <g key={day}>
                  <line
                    x1={x}
                    y1={PAD_T}
                    x2={x}
                    y2={CHART_H - PAD_B}
                    stroke="rgba(216, 180, 254, 0.08)"
                    strokeWidth={1}
                  />
                  <text
                    x={x}
                    y={CHART_H - PAD_B + 16}
                    textAnchor="middle"
                    fill="#c4b5fd"
                    fontSize={11}
                    fontFamily="JetBrains Mono, monospace"
                    opacity={0.75}
                  >
                    {day}d
                  </text>
                </g>
              );
            })}

            {/* Axis Title */}
            <text
              x={PAD_L + PLOT_W / 2}
              y={CHART_H - 6}
              textAnchor="middle"
              fill="#d8b4fe"
              fontSize={11}
              fontWeight={600}
              opacity={0.85}
            >
              Days Since Review (Tap or Drag Curve to Inspect)
            </text>

            {/* 85% Retention Alert Threshold Line */}
            <line
              x1={PAD_L}
              y1={y85}
              x2={CHART_W - PAD_R}
              y2={y85}
              stroke="#fb7185"
              strokeWidth={1.75}
              strokeDasharray="6 5"
            />
            <text
              x={CHART_W - PAD_R - 4}
              y={y85 - 6}
              textAnchor="end"
              fill="#fda4af"
              fontSize={10.5}
              fontWeight={700}
              fontFamily="JetBrains Mono, monospace"
            >
              85% threshold
            </text>

            {/* Predicted FSRS-5 Decay Curve & Soft Fill */}
            <path d={predictedAreaPath} fill="url(#fsrsCurveFill)" />
            <path
              d={predictedPath}
              fill="none"
              stroke="#a855f7"
              strokeWidth={2.75}
              strokeLinecap="round"
            />

            {/* 85% Crossing Reference Dot */}
            {curve.dipBelow85Day <= curve.maxDaysAxis && (
              <circle
                cx={dipX}
                cy={y85}
                r={4}
                fill="#0f0a19"
                stroke="#f43f5e"
                strokeWidth={2}
                opacity={0.85}
              />
            )}

            {/* Empirical Actual Recall Rate % Line & Nodes */}
            {actualLinePath && (
              <path
                d={actualLinePath}
                fill="none"
                stroke="#ec4899"
                strokeWidth={3}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {curve.actualBuckets.map((bucket) => {
              const cx = xForDay(bucket.dayCenter);
              const cy = yForPct(bucket.actualRecallPct);
              const belowThreshold = bucket.actualRecallPct < 85;
              return (
                <g key={bucket.label}>
                  <circle
                    cx={cx}
                    cy={cy}
                    r={8}
                    fill={belowThreshold ? 'rgba(244, 63, 94, 0.22)' : 'rgba(236, 72, 153, 0.22)'}
                  />
                  <circle
                    cx={cx}
                    cy={cy}
                    r={4.5}
                    fill={belowThreshold ? '#f43f5e' : '#ec4899'}
                    stroke="#fdf2f8"
                    strokeWidth={1.75}
                  />
                </g>
              );
            })}

            {/* Interactive Crosshair + Highlighted Point + Floating Tooltip */}
            <g className="pointer-events-none">
              <line
                x1={activeX}
                y1={PAD_T}
                x2={activeX}
                y2={CHART_H - PAD_B}
                stroke="#ec4899"
                strokeWidth={1.5}
                strokeDasharray="4 3"
                opacity={0.85}
              />
              <circle
                cx={activeX}
                cy={activeY}
                r={10}
                fill="rgba(236, 72, 153, 0.25)"
              />
              <circle
                cx={activeX}
                cy={activeY}
                r={5.5}
                fill="#ec4899"
                stroke="#ffffff"
                strokeWidth={2}
              />

              {/* Dynamic Floating Tooltip Box */}
              <rect
                x={tooltipX}
                y={tooltipY}
                width={tooltipW}
                height={tooltipH}
                rx={10}
                fill="#140b24"
                stroke="#ec4899"
                strokeWidth={1.4}
                opacity={0.96}
              />
              <text
                x={tooltipX + 12}
                y={tooltipY + 19}
                fill="#f9a8d4"
                fontSize={11.5}
                fontWeight={800}
                fontFamily="JetBrains Mono, monospace"
              >
                Day {snapshot.day.toFixed(1)} · {snapshot.cardsInZone}{' '}
                {snapshot.cardsInZone === 1 ? 'card' : 'cards'} in zone
              </text>
              <text
                x={tooltipX + 12}
                y={tooltipY + 39}
                fill="#e9d5ff"
                fontSize={11}
                fontFamily="JetBrains Mono, monospace"
              >
                Predicted: {snapshot.predictedPct}%
              </text>
              <text
                x={tooltipX + 12}
                y={tooltipY + 56}
                fill={
                  snapshot.actualRecallPct !== null && snapshot.actualRecallPct < 85
                    ? '#fda4af'
                    : '#6ee7b7'
                }
                fontSize={11}
                fontFamily="JetBrains Mono, monospace"
              >
                Actual:{' '}
                {snapshot.actualRecallPct !== null
                  ? `${snapshot.actualRecallPct}% (${snapshot.sampleCount} logs)`
                  : 'No logs near this day'}
              </text>
              <text
                x={tooltipX + 12}
                y={tooltipY + 73}
                fill="#c4b5fd"
                fontSize={10}
                opacity={0.85}
              >
                {snapshot.zoneLabel}
              </text>
            </g>

            {/* Full-plot Touch & Pointer Scrubbing Hit Area */}
            <rect
              x={PAD_L}
              y={PAD_T}
              width={PLOT_W}
              height={PLOT_H}
              fill="transparent"
              style={{ cursor: 'crosshair', touchAction: 'none' }}
              onPointerDown={handlePlotPointerDown}
              onPointerMove={handlePlotPointerMove}
              onPointerUp={handlePlotPointerUp}
              onPointerCancel={handlePlotPointerUp}
            />
          </svg>
        </div>

        {/* Live Mobile-Friendly Readout Strip */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-purple-300/12 pt-3 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-purple-100">
            <span className="font-mono font-bold text-pink-300 tabular-nums">
              Day {snapshot.day.toFixed(1)}
            </span>
            <span className="font-mono tabular-nums">
              Predicted: <strong className="text-purple-200">{snapshot.predictedPct}%</strong>
            </span>
            <span className="font-mono tabular-nums">
              Actual:{' '}
              <strong
                className={
                  snapshot.actualRecallPct === null
                    ? 'text-purple-300/70'
                    : snapshot.actualRecallPct < 85
                    ? 'text-rose-400'
                    : 'text-emerald-300'
                }
              >
                {snapshot.actualRecallPct !== null
                  ? `${snapshot.actualRecallPct}%`
                  : 'No logs yet'}
              </strong>
            </span>
            <span className="font-mono text-purple-200 tabular-nums">
              {snapshot.cardsInZone} {snapshot.cardsInZone === 1 ? 'card' : 'cards'} in this memory
              zone
            </span>
          </div>
          <span className="text-[11px] font-medium text-purple-300/75">{snapshot.zoneLabel}</span>
        </div>

        {/* Plain-English Explanation Box */}
        <div className="mt-4 flex items-start gap-3 rounded-xl border border-purple-300/12 bg-[#0f0a19] p-4">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-purple-300" />
          <div className="space-y-1 text-xs leading-relaxed text-purple-200/85">
            <p className="font-bold text-white">How to read your Forgetting Curve</p>
            <p>
              The <strong>purple curve</strong> estimates how likely you are to remember a card as
              days pass without reviewing it. Every time you study, Second Quest plots your real
              recall accuracy as <strong>pink dots</strong>. When memory strength approaches the{' '}
              <strong className="text-rose-300">85% alert line</strong>, FSRS-5 automatically
              brings those cards back into your Due queue right before you forget them—stretching
              intervals longer each time you succeed.
            </p>
          </div>
        </div>
      </div>

      {/* 3. Weakest Cards Radar + Heroic Boss Rush Mode */}
      <div className="rounded-2xl border border-purple-300/12 bg-[#191128] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Target className="h-4 w-4 text-rose-400" />
              <h3 className="text-base font-bold text-white">Weakest Cards Radar</h3>
            </div>
            <p className="mt-1 text-xs text-purple-300/75">
              Your toughest cards ranked automatically so you can reinforce them before memory
              fades.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Heroic Unlock: Boss Rush 10-Card 2x XP Mode */}
            {bossRushUnlocked ? (
              <button
                type="button"
                disabled={bossRushMaskIds.length === 0}
                onClick={() => onStartBossRush(bossRushMaskIds)}
                className="flex h-11 items-center gap-2 rounded-xl border border-amber-400/60 bg-gradient-to-r from-amber-500/25 via-rose-600/35 to-pink-600/35 px-4 text-xs font-extrabold text-amber-200 shadow-[0_0_18px_rgba(244,63,94,0.32)] transition-all hover:border-amber-300 hover:from-amber-500/35 hover:to-pink-500/45 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0 sm:text-sm"
              >
                <Swords className="h-4 w-4 text-amber-300" />
                Boss Rush ({bossRushMaskIds.length}) · 2x XP
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenLoadout}
                title="Reach Heroic rank to unlock Boss Rush (10 hardest cards for 2x XP)"
                className="flex h-11 items-center gap-2 rounded-xl border border-purple-400/25 bg-[#120b1f] px-3.5 text-xs font-semibold text-purple-300/80 transition-colors hover:border-amber-400/45 hover:text-amber-200 whitespace-nowrap shrink-0"
              >
                <Lock className="h-3.5 w-3.5 text-amber-400/80" />
                <span>Boss Rush · Heroic Unlock</span>
              </button>
            )}

            <button
              type="button"
              disabled={weakestCards.length === 0}
              onClick={() => onDrillWeakCards(weakestCards.map((w) => w.card.id))}
              className="flex h-11 items-center gap-2 rounded-xl bg-gradient-to-r from-pink-600 to-rose-500 px-4 text-xs font-extrabold text-white shadow-[0_0_18px_rgba(236,72,153,0.3)] transition-all hover:from-pink-500 hover:to-rose-400 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0 sm:text-sm"
            >
              <Play className="h-4 w-4 fill-current" />
              Drill Weak Topics ({weakestCards.length})
            </button>
          </div>
        </div>

        {weakestCards.length === 0 ? (
          <div className="mt-5 rounded-xl border border-purple-300/10 bg-[#0f0a19] p-8 text-center">
            <AlertTriangle className="mx-auto h-7 w-7 text-purple-400/55" />
            <p className="mt-2.5 text-sm font-semibold text-purple-100">
              No cards to rank yet
            </p>
            <p className="mt-1 text-xs text-purple-300/75">
              Slice topics from any document, draw occlusion masks, and review them to populate
              your Weakest Cards Radar.
            </p>
          </div>
        ) : (
          <div className="mt-5 divide-y divide-purple-300/10 overflow-hidden rounded-xl border border-purple-300/12 bg-[#0f0a19]">
            {weakestCards.slice(0, 8).map((entry) => {
              const deckPath = getDeckFullPath(entry.topic.deckId, decks);
              const recallPct = entry.recallRatePct;
              const barPct = recallPct !== null ? recallPct : 100;
              const barColor =
                recallPct === null
                  ? 'bg-[#38bdf8]'
                  : recallPct < 70
                  ? 'bg-gradient-to-r from-rose-500 to-pink-500'
                  : recallPct < 88
                  ? 'bg-gradient-to-r from-amber-400 to-pink-400'
                  : 'bg-gradient-to-r from-emerald-400 to-teal-400';

              return (
                <div
                  key={entry.card.id}
                  className="flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-purple-500/8 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-white" title={entry.topic.title}>
                      {entry.topic.title}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-purple-300/75" title={deckPath}>
                      {deckPath}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-4 sm:justify-end">
                    {/* Clean Recall Strength Meter (No raw S/D/R math labels) */}
                    <div className="flex w-32 flex-col gap-1">
                      <div className="flex items-center justify-between text-[11px] font-semibold">
                        <span className="text-purple-300/75">Recall</span>
                        <span
                          className={`font-mono tabular-nums ${
                            recallPct === null
                              ? 'text-[#38bdf8]'
                              : recallPct < 85
                              ? 'text-rose-300'
                              : 'text-emerald-300'
                          }`}
                        >
                          {recallPct !== null ? `${recallPct}%` : 'New'}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#24163d]">
                        <div
                          className={`h-full rounded-full ${barColor}`}
                          style={{ width: `${barPct}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onEditMasks(entry.topic.id)}
                        title="Edit Masks"
                        aria-label={`Edit masks for ${entry.topic.title}`}
                        className="flex h-9 w-9 items-center justify-center rounded-xl border border-purple-400/20 bg-[#191128] text-purple-200 hover:border-purple-400/45 hover:bg-[#2a1b47]"
                      >
                        <Layers className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onQuestPreview(entry.topic.id)}
                        title="Quest Preview"
                        aria-label={`Preview ${entry.topic.title}`}
                        className="flex h-9 w-9 items-center justify-center rounded-xl border border-purple-400/20 bg-[#191128] text-pink-300 hover:border-pink-400/45 hover:bg-pink-500/15"
                      >
                        <Eye className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
