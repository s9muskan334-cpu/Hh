import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bell,
  BellRing,
  Check,
  CheckCircle2,
  Download,
  Gauge,
  ListOrdered,
  Loader2,
  Palette,
  RotateCcw,
  SlidersHorizontal,
  Snowflake,
  Sparkles,
  Upload,
} from 'lucide-react';
import { exportSecondQuestBackup, importSecondQuestBackup } from '../lib/backup';
import {
  CALIBRATION_REVIEW_INTERVAL,
  clampTargetRetention,
  computeCountsForMaskCards,
  computeTodayDailyUsage,
  createInitialFsrsState,
  DEFAULT_APP_SETTINGS,
  describeTargetRetention,
  formatPausedDuration,
  scheduleFsrsRating,
} from '../lib/fsrs';
import { computeDailyTreeProgress } from '../lib/heatmap';
import {
  checkAndTriggerPileUpNotification,
  getNotificationPermission,
  requestNotificationPermission,
  type NotificationPermissionStatus,
} from '../lib/notifications';
import {
  DAILY_RANK_THRESHOLDS,
  getDailyRankProgress,
  RANK_THEMES,
  RANK_UNLOCK_PERKS,
  resolveActiveRankTheme,
  SEASON_RANK_TIERS,
} from '../lib/ranks';
import type {
  AppSettings,
  MaskCard,
  NewCardPosition,
  ReviewCardOrder,
  ReviewLog,
  ThemeOverrideId,
} from '../types/models';
import { PWAInstallButton } from './PWAInstallButton';
import { RankCrestEmblem, RankHeaderWidget } from './RankCrestBar';

interface SettingsViewProps {
  settings: AppSettings;
  maskCards: MaskCard[];
  reviewLogs: ReviewLog[];
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onToggleFreezeMode: (enable: boolean) => Promise<{ pausedMs: number; shiftedCount: number }>;
  onBackupRestored: () => Promise<void>;
}

const CARD_ORDER_OPTIONS: Array<{
  value: ReviewCardOrder;
  label: string;
  desc: string;
}> = [
  {
    value: 'wrong-first',
    label: 'Wrong / Learning First (Default)',
    desc: 'Missed and relearning cards always appear first in Red for immediate reinforcement.',
  },
  {
    value: 'due-order',
    label: 'Due Order',
    desc: 'Show overdue and due cards strictly by earliest scheduled timestamp.',
  },
  {
    value: 'random',
    label: 'Random',
    desc: 'Shuffle due review topics randomly while keeping missed Red cards prioritized.',
  },
];

const NEW_CARD_POSITIONS: Array<{
  value: NewCardPosition;
  label: string;
}> = [
  { value: 'after-reviews', label: 'After reviews' },
  { value: 'before-reviews', label: 'Before reviews' },
  { value: 'mix-with-reviews', label: 'Mix with reviews' },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  maskCards,
  reviewLogs,
  onUpdateSettings,
  onToggleFreezeMode,
  onBackupRestored,
}) => {
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [backupBusy, setBackupBusy] = useState<'export' | 'import' | null>(null);
  const [backupMessage, setBackupMessage] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const [freezeBusy, setFreezeBusy] = useState(false);
  const [freezeFeedback, setFreezeFeedback] = useState<{
    kind: 'frozen' | 'resumed';
    text: string;
  } | null>(null);

  const [notifPermission, setNotifPermission] = useState<NotificationPermissionStatus>(() =>
    getNotificationPermission()
  );
  const [notifFeedback, setNotifFeedback] = useState<{
    kind: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);

  const now = Date.now();
  const retentionInfo = useMemo(
    () => describeTargetRetention(settings.targetRetention),
    [settings.targetRetention]
  );
  const dailyUsage = useMemo(() => computeTodayDailyUsage(reviewLogs, now), [reviewLogs, now]);
  const counts = useMemo(() => computeCountsForMaskCards(maskCards, now), [maskCards, now]);
  const currentPendingCount = counts.learningCount + counts.dueCount + counts.newCount;
  const dailyTree = useMemo(
    () => computeDailyTreeProgress(maskCards, reviewLogs, now),
    [maskCards, reviewLogs, now]
  );
  const dailyRank = useMemo(() => getDailyRankProgress(dailyTree), [dailyTree]);
  const activeRankTheme = useMemo(
    () => resolveActiveRankTheme(settings.themeOverride, dailyRank.tier.id),
    [settings.themeOverride, dailyRank.tier.id]
  );

  // Live 4-step FSRS-5 Good recall preview (incorporates exact targetRetention + personalPaceFactor calibration)
  const sampleProgression = useMemo(() => {
    let ts = Date.now();
    let card = createInitialFsrsState(ts);
    const steps: string[] = [];
    for (let i = 0; i < 4; i++) {
      const outcome = scheduleFsrsRating(card, 3, ts, settings.targetRetention, {
        personalPaceFactor: settings.personalPaceFactor,
      });
      steps.push(outcome.intervalLabel);
      card = outcome.nextState;
      ts = card.dueAt;
    }
    return steps;
  }, [settings.targetRetention, settings.personalPaceFactor]);

  const reviewsUntilNextCalibration =
    CALIBRATION_REVIEW_INTERVAL - (reviewLogs.length % CALIBRATION_REVIEW_INTERVAL);

  const handleFreezeSwitch = async () => {
    if (freezeBusy) return;
    setFreezeBusy(true);
    setFreezeFeedback(null);
    try {
      const nextEnable = !settings.freezeModeActive;
      const result = await onToggleFreezeMode(nextEnable);
      if (nextEnable) {
        setFreezeFeedback({
          kind: 'frozen',
          text: 'Freeze / Rest Mode is ON. Your daily streak, Daily Growing Tree, and pile-up notifications are safely paused.',
        });
      } else {
        setFreezeFeedback({
          kind: 'resumed',
          text:
            result.shiftedCount > 0
              ? `Welcome back! Shifted all ${result.shiftedCount} cards forward by ${formatPausedDuration(
                  result.pausedMs
                )} — zero card pile-up.`
              : `Freeze Mode turned OFF after ${formatPausedDuration(result.pausedMs)}.`,
        });
      }
    } finally {
      setFreezeBusy(false);
    }
  };

  const handleTogglePileUpAlert = async (enable: boolean) => {
    setNotifFeedback(null);
    if (!enable) {
      onUpdateSettings({ pileUpAlertEnabled: false });
      return;
    }

    const perm = await requestNotificationPermission();
    setNotifPermission(perm);

    if (perm === 'unsupported') {
      onUpdateSettings({ pileUpAlertEnabled: true });
      setNotifFeedback({
        kind: 'info',
        text: 'Saved your threshold. Install Second Quest as a PWA on Android Chrome to receive native system notifications.',
      });
      return;
    }

    if (perm === 'denied') {
      onUpdateSettings({ pileUpAlertEnabled: false });
      setNotifFeedback({
        kind: 'error',
        text: 'Notification permission is blocked in browser settings. Allow notifications for this site to enable Android pile-up alerts.',
      });
      return;
    }

    onUpdateSettings({ pileUpAlertEnabled: true });
    if (perm === 'granted') {
      setNotifFeedback({
        kind: 'success',
        text: `Pile-up reminders enabled! You will be alerted whenever pending cards exceed ${settings.pileUpThreshold}.`,
      });
    }
  };

  const handleSendTestAlert = async () => {
    setNotifFeedback(null);
    let perm = getNotificationPermission();
    if (perm === 'default') {
      perm = await requestNotificationPermission();
      setNotifPermission(perm);
    }

    if (perm !== 'granted') {
      setNotifFeedback({
        kind: 'error',
        text:
          perm === 'unsupported'
            ? 'This browser preview does not expose system Notifications. Install the PWA on Android to test alerts.'
            : 'Please allow notification permission first to test reminders.',
      });
      return;
    }

    const res = await checkAndTriggerPileUpNotification(maskCards, settings, { force: true });
    if (res.sent) {
      setNotifFeedback({
        kind: 'success',
        text: `Test reminder dispatched via Service Worker (${res.pendingCount} cards currently pending).`,
      });
    } else {
      setNotifFeedback({
        kind: 'error',
        text: 'Could not dispatch a notification in this embedded frame. Open the app directly or as an installed PWA.',
      });
    }
  };

  const handleExport = async () => {
    setBackupBusy('export');
    setBackupMessage(null);
    try {
      const result = await exportSecondQuestBackup();
      setBackupMessage({
        kind: 'success',
        text: `Exported ${result.deckCount} decks, ${result.topicCount} topics (${result.maskCardCount} cards), and ${result.logCount} review logs to ${result.filename}.`,
      });
    } catch (err) {
      setBackupMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not export backup file.',
      });
    } finally {
      setBackupBusy(null);
    }
  };

  const handleImportFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setBackupBusy('import');
    setBackupMessage(null);
    try {
      const result = await importSecondQuestBackup(file);
      await onBackupRestored();
      setBackupMessage({
        kind: 'success',
        text: `Restored ${result.deckCount} decks, ${result.topicCount} topics (${result.maskCardCount} cards), and ${result.logCount} review logs.`,
      });
    } catch (err) {
      setBackupMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to import JSON backup.',
      });
    } finally {
      setBackupBusy(null);
    }
  };

  return (
    <section aria-labelledby="settings-heading" className="space-y-6 pb-10">
      <input
        ref={importInputRef}
        type="file"
        accept=".json,application/json,text/plain"
        onChange={handleImportFileChange}
        className="hidden"
      />

      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h2 id="settings-heading" className="text-xl font-bold text-white">
            Anki Study Settings
          </h2>
          <p className="mt-0.5 text-xs text-purple-300/75">
            Daily limits, review priority order, FSRS-5 pace, pile-up notifications, and JSON
            backups.
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            onUpdateSettings({
              targetRetention: DEFAULT_APP_SETTINGS.targetRetention,
              dailyNewLimit: DEFAULT_APP_SETTINGS.dailyNewLimit,
              dailyReviewLimit: DEFAULT_APP_SETTINGS.dailyReviewLimit,
              cardOrder: DEFAULT_APP_SETTINGS.cardOrder,
              newCardPosition: DEFAULT_APP_SETTINGS.newCardPosition,
            })
          }
          className="flex h-10 items-center gap-1.5 rounded-xl border border-purple-300/15 bg-[#191128] px-3.5 text-xs font-semibold text-purple-200 transition-colors hover:border-purple-400/40 hover:text-white whitespace-nowrap"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset Study Defaults
        </button>
      </div>

      {/* Prominent Rest Day / Freeze Mode Card (Zero Card Pile-Up) */}
      <div
        className={`overflow-hidden rounded-2xl border p-5 transition-all sm:p-6 ${
          settings.freezeModeActive
            ? 'border-sky-400/55 bg-gradient-to-br from-[#0e1b33] via-[#151531] to-[#1a112b] shadow-[0_0_28px_rgba(56,189,248,0.18)]'
            : 'sq-rank-surface'
        }`}
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3.5">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
                settings.freezeModeActive
                  ? 'border-sky-300/50 bg-sky-500/20 text-sky-300 shadow-[0_0_16px_rgba(56,189,248,0.3)]'
                  : 'border-purple-400/25 bg-[#24163d] text-sky-300'
              }`}
            >
              <Snowflake className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-bold text-white">Freeze / Rest Mode</h3>
                {settings.freezeModeActive && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-sky-400/50 bg-sky-500/20 px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-wider text-sky-200">
                    Active
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-purple-200/80">
                Take a guilt-free rest day or vacation with zero card pile-up. While ON, daily
                streak loss pauses, the Daily Tree freezes, and pile-up alerts stay silent. When
                turned OFF, every card&apos;s due date shifts forward by your exact paused duration.
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={settings.freezeModeActive}
            aria-label="Toggle Freeze / Rest Mode"
            disabled={freezeBusy}
            onClick={handleFreezeSwitch}
            className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors disabled:opacity-60 ${
              settings.freezeModeActive
                ? 'bg-sky-500 shadow-[0_0_18px_rgba(56,189,248,0.45)]'
                : 'bg-[#2c1e47]'
            }`}
          >
            <span
              className={`inline-block h-6 w-6 transform rounded-full bg-white transition-transform ${
                settings.freezeModeActive ? 'translate-x-7' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {settings.freezeModeActive && settings.freezeStartTimestamp && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-400/30 bg-[#0b1324]/85 px-4 py-3 text-xs">
            <span className="text-sky-100">
              Paused since{' '}
              <strong className="font-mono text-white">
                {new Date(settings.freezeStartTimestamp).toLocaleString(undefined, {
                  month: 'short',
                  day: 'numeric',
                  hour: 'numeric',
                  minute: '2-digit',
                })}
              </strong>
            </span>
            <span className="font-mono font-bold text-sky-300 tabular-nums">
              Elapsed: {formatPausedDuration(Math.max(0, now - settings.freezeStartTimestamp))} ·{' '}
              {maskCards.length} {maskCards.length === 1 ? 'card' : 'cards'} queued to shift
            </span>
          </div>
        )}

        {freezeFeedback && (
          <div
            className={`mt-3 flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
              freezeFeedback.kind === 'resumed'
                ? 'border-emerald-400/35 bg-emerald-500/12 text-emerald-200'
                : 'border-sky-400/35 bg-sky-500/12 text-sky-100'
            }`}
          >
            <CheckCircle2
              className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                freezeFeedback.kind === 'resumed' ? 'text-emerald-400' : 'text-sky-300'
              }`}
            />
            <span>{freezeFeedback.text}</span>
          </div>
        )}
      </div>

      {/* 0. Daily Reset Rank Climb & Automatic Theme Evolution */}
      <div className="sq-rank-surface overflow-hidden rounded-2xl border">
        <div className="sq-rank-surface-deep border-b border-purple-300/10">
          <RankHeaderWidget
            dailyRank={dailyRank}
            seasonXp={settings.seasonXp}
            freezeModeActive={settings.freezeModeActive}
          />
        </div>

        <div className="space-y-5 p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <Palette className="h-4 w-4 text-pink-400" />
                <h3 className="text-base font-bold text-white">Daily Reset Rank Climb</h3>
              </div>
              <p className="mt-1 text-xs text-purple-300/75">
                Resets to Bronze every morning (paused during Freeze Mode) and climbs through all 6
                themes as you clear today&apos;s scheduled queue to tomorrow or later.
              </p>
            </div>

            {/* Theme Override Dropdown (Defaults to Auto-Evolve With Daily Rank) */}
            <div className="flex flex-col gap-1 sm:min-w-[270px]">
              <label
                htmlFor="theme-override-select"
                className="text-[11px] font-semibold uppercase tracking-wider text-purple-300/80"
              >
                Theme Override
              </label>
              <select
                id="theme-override-select"
                value={settings.themeOverride}
                onChange={(e) =>
                  onUpdateSettings({ themeOverride: e.target.value as ThemeOverrideId })
                }
                className="h-11 rounded-xl border border-purple-400/25 bg-[#0f0a19] px-3 text-xs font-semibold text-white outline-none focus:border-pink-500"
              >
                <option value="auto">
                  Auto-Evolve With Daily Rank (Today: {dailyRank.tier.name} · {dailyRank.progressPct}%)
                </option>
                {RANK_THEMES.map((theme) => {
                  const threshold = DAILY_RANK_THRESHOLDS.find((t) => t.id === theme.id);
                  return (
                    <option key={theme.id} value={theme.id}>
                      {theme.name} ({threshold?.label ?? '0%'})
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          {/* 6-Tier Daily Rank Climb Theme Evolution Cards */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {RANK_THEMES.map((theme, idx) => {
              const threshold = DAILY_RANK_THRESHOLDS[idx];
              const reachedToday =
                theme.id === 'heroic'
                  ? dailyRank.isHeroicToday
                  : dailyRank.progressPct >= threshold.minPct;
              const isActive = activeRankTheme.id === theme.id;
              const tier = SEASON_RANK_TIERS.find((t) => t.id === theme.id)!;
              const perk = RANK_UNLOCK_PERKS.find((p) => p.rankId === theme.id);

              return (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      themeOverride:
                        theme.id === dailyRank.tier.id ? 'auto' : theme.id,
                    })
                  }
                  className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition-all ${
                    isActive
                      ? 'border-pink-400 bg-pink-500/14 shadow-[0_0_20px_rgba(236,72,153,0.22)]'
                      : reachedToday
                      ? 'border-purple-300/18 bg-[#0f0a19]/85 hover:border-purple-400/45'
                      : 'border-purple-300/10 bg-[#100a1b]/75 opacity-80 hover:border-purple-400/35 hover:opacity-100'
                  }`}
                >
                  <div>
                    <div
                      className={`h-7 w-full rounded-lg bg-gradient-to-r ${theme.swatchGradient} ring-1 ring-white/15`}
                    />
                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <RankCrestEmblem rankId={theme.id} size="sm" />
                        <span className={`truncate text-xs font-extrabold ${tier.accentText}`}>
                          {tier.name}
                        </span>
                      </div>

                      {isActive ? (
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold text-pink-300 shrink-0">
                          <Check className="h-3 w-3" />
                          {settings.themeOverride === 'auto' ? 'AUTO' : 'PINNED'}
                        </span>
                      ) : reachedToday ? (
                        <span className="font-mono text-[10px] font-semibold text-emerald-300 shrink-0">
                          {threshold.label} · EARNED
                        </span>
                      ) : (
                        <span className="font-mono text-[10px] font-semibold text-purple-300/75 tabular-nums shrink-0">
                          {threshold.label} TODAY
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-xs font-bold text-white">{perk?.title ?? theme.name}</p>
                    <p className="mt-0.5 text-[11px] leading-snug text-purple-300/75">
                      {theme.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-purple-300/10 pt-3.5 text-[11px] text-purple-300/80">
            <span className="inline-flex items-center gap-1.5 font-semibold text-amber-200">
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              Daily Climb:
            </span>
            <span className="font-mono">0% Bronze · 20% Silver · 40% Gold · 60% Platinum · 80% Diamond · 100% Heroic</span>
            <span aria-hidden="true">·</span>
            <span>Heroic Days: <strong className="font-mono text-amber-300">{(settings.heroicDates ?? []).length}</strong></span>
          </div>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* 1. Daily Limits */}
        <div className="sq-rank-surface rounded-2xl border p-5 sm:p-6">
          <div className="flex items-center gap-2.5">
            <SlidersHorizontal className="h-4 w-4 text-pink-400" />
            <h3 className="text-base font-bold text-white">Daily Limits</h3>
          </div>
          <p className="mt-1 text-xs text-purple-300/75">
            Cap how many New (Blue) and Due Review (Green) cards enter your daily queue. Missed Red
            cards are always shown so learning steps finish cleanly.
          </p>

          <div className="mt-5 space-y-4">
            <div className="flex items-center justify-between gap-4 rounded-xl border border-purple-300/10 bg-[#0f0a19] p-4">
              <div>
                <label htmlFor="daily-new-limit" className="text-sm font-bold text-white">
                  New cards / day
                </label>
                <p className="mt-0.5 font-mono text-xs text-[#38bdf8] tabular-nums">
                  {dailyUsage.newStudiedToday} / {settings.dailyNewLimit} studied today
                </p>
              </div>
              <input
                id="daily-new-limit"
                type="number"
                min={0}
                max={500}
                value={settings.dailyNewLimit}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  onUpdateSettings({ dailyNewLimit: Number.isNaN(val) ? 0 : val });
                }}
                className="h-11 w-24 rounded-xl border border-purple-400/25 bg-[#191128] px-3 text-center font-mono text-sm font-bold text-white tabular-nums outline-none focus:border-pink-500"
              />
            </div>

            <div className="flex items-center justify-between gap-4 rounded-xl border border-purple-300/10 bg-[#0f0a19] p-4">
              <div>
                <label htmlFor="daily-review-limit" className="text-sm font-bold text-white">
                  Maximum reviews / day
                </label>
                <p className="mt-0.5 font-mono text-xs text-[#10b981] tabular-nums">
                  {dailyUsage.reviewsStudiedToday} / {settings.dailyReviewLimit} reviewed today
                </p>
              </div>
              <input
                id="daily-review-limit"
                type="number"
                min={0}
                max={2000}
                value={settings.dailyReviewLimit}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  onUpdateSettings({ dailyReviewLimit: Number.isNaN(val) ? 0 : val });
                }}
                className="h-11 w-24 rounded-xl border border-purple-400/25 bg-[#191128] px-3 text-center font-mono text-sm font-bold text-white tabular-nums outline-none focus:border-pink-500"
              />
            </div>
          </div>
        </div>

        {/* 2. Card Order */}
        <div className="sq-rank-surface rounded-2xl border p-5 sm:p-6">
          <div className="flex items-center gap-2.5">
            <ListOrdered className="h-4 w-4 text-purple-300" />
            <h3 className="text-base font-bold text-white">Card Order</h3>
          </div>
          <p className="mt-1 text-xs text-purple-300/75">
            Control review priority and whether New (Blue) cards appear before, after, or mixed
            with Due (Green) reviews.
          </p>

          <div className="mt-4 space-y-2">
            {CARD_ORDER_OPTIONS.map((opt) => {
              const active = settings.cardOrder === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onUpdateSettings({ cardOrder: opt.value })}
                  aria-pressed={active}
                  className={`flex w-full flex-col rounded-xl border p-3 text-left transition-colors ${
                    active
                      ? 'border-pink-500/70 bg-pink-500/12'
                      : 'border-purple-300/10 bg-[#0f0a19] hover:border-purple-400/35'
                  }`}
                >
                  <span className="text-xs font-bold text-white">{opt.label}</span>
                  <span className="mt-0.5 text-[11px] text-purple-300/75">{opt.desc}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-4 border-t border-purple-300/10 pt-4">
            <p className="text-xs font-semibold text-purple-200">New Cards Placement</p>
            <div className="mt-2 grid grid-cols-3 gap-1.5 rounded-xl border border-purple-300/10 bg-[#0f0a19] p-1">
              {NEW_CARD_POSITIONS.map((pos) => {
                const active = settings.newCardPosition === pos.value;
                return (
                  <button
                    key={pos.value}
                    type="button"
                    onClick={() => onUpdateSettings({ newCardPosition: pos.value })}
                    className={`h-10 rounded-lg px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-gradient-to-r from-pink-600 to-rose-500 text-white'
                        : 'text-purple-200/80 hover:text-white'
                    }`}
                  >
                    {pos.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* 3. Exact FSRS-5 Target Retention % Slider */}
        <div className="sq-rank-surface rounded-2xl border p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Gauge className="h-4 w-4 text-pink-400" />
              <label htmlFor="target-retention-slider" className="text-base font-bold text-white">
                Target Retention: {retentionInfo.retentionPct}%
              </label>
            </div>
            <span className="font-mono text-xs font-semibold text-pink-400 tabular-nums">
              {retentionInfo.label}
            </span>
          </div>
          <p className="mt-1 text-xs text-purple-300/75">
            {retentionInfo.hint}. Individual decks can override this under{' '}
            <strong className="text-purple-100">⋮ → Deck Options</strong>.
          </p>

          <div className="mt-5 rounded-xl border border-purple-300/10 bg-[#0f0a19] p-4">
            <input
              id="target-retention-slider"
              type="range"
              min={80}
              max={97}
              step={1}
              value={retentionInfo.retentionPct}
              onChange={(e) => {
                const pct = parseInt(e.target.value, 10);
                onUpdateSettings({ targetRetention: clampTargetRetention(pct / 100) });
              }}
              className="h-2.5 w-full cursor-pointer appearance-none rounded-full bg-[#2c1e47] accent-pink-500"
            />
            <div className="mt-2.5 flex items-center justify-between font-mono text-[11px] font-medium text-purple-300/80">
              <span>80% (Lighter)</span>
              <span className="text-pink-300/90">90% (Default)</span>
              <span>97% (Strict)</span>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-purple-300/10 pt-3.5 text-xs">
              <span className="text-purple-200/80">Good recall cadence:</span>
              <span className="font-mono font-semibold text-purple-100 tabular-nums">
                {sampleProgression.join('  →  ')}
              </span>
            </div>

            {/* Self-Tuning Memory Calibration (Response-Time + Every-20-Review Personal Pace) */}
            <div className="mt-3.5 space-y-2 border-t border-purple-300/10 pt-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-purple-100">
                  <Activity className="h-3.5 w-3.5 text-emerald-400" />
                  Self-Tuning Personal Pace
                </span>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-pink-300 tabular-nums">
                    {(settings.personalPaceFactor ?? 1.0).toFixed(2)}×
                  </span>
                  {Math.abs((settings.personalPaceFactor ?? 1.0) - 1.0) >= 0.01 && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          personalPaceFactor: 1.0,
                          lastCalibratedReviewCount: reviewLogs.length,
                        })
                      }
                      className="text-[11px] font-medium text-purple-300/80 underline hover:text-pink-300"
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>
              <p className="text-[11px] leading-relaxed text-purple-300/75">
                Auto-calibrates every 20 reviews against your {retentionInfo.retentionPct}% retention
                target and micro-tunes Stability from tile uncover speed.{' '}
                {settings.lastCalibratedActualRetention !== undefined ? (
                  <span className="font-mono text-purple-200">
                    Last recall: {Math.round(settings.lastCalibratedActualRetention * 100)}%
                  </span>
                ) : (
                  <span className="font-mono text-purple-200">
                    {reviewsUntilNextCalibration} more{' '}
                    {reviewsUntilNextCalibration === 1 ? 'review' : 'reviews'} to next calibration
                  </span>
                )}
              </p>
            </div>
          </div>
        </div>

        {/* 4. Pile-Up Notification Alert (Browser Notification API + Service Worker) */}
        <div className="sq-rank-surface rounded-2xl border p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2.5">
                <BellRing className="h-4 w-4 text-rose-400" />
                <h3 className="text-base font-bold text-white">Pile-Up Notification Alert</h3>
              </div>
              <p className="mt-1 text-xs text-purple-300/75">
                Sends an Android / browser Service Worker reminder whenever your pending card queue
                exceeds your threshold.
                {settings.freezeModeActive && (
                  <span className="ml-1 font-semibold text-sky-300">
                    (Silenced while Freeze Mode is active.)
                  </span>
                )}
              </p>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={settings.pileUpAlertEnabled}
              aria-label="Enable pile-up notification alerts"
              onClick={() => handleTogglePileUpAlert(!settings.pileUpAlertEnabled)}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                settings.pileUpAlertEnabled ? 'bg-pink-600' : 'bg-[#2c1e47]'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                  settings.pileUpAlertEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="mt-4 rounded-xl border border-purple-300/10 bg-[#0f0a19] p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label htmlFor="pileup-threshold-input" className="text-xs font-medium text-purple-100">
                Notify me when pending cards exceed
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="pileup-threshold-input"
                  type="number"
                  min={1}
                  max={500}
                  value={settings.pileUpThreshold}
                  onChange={(e) => {
                    const val = parseInt(e.target.value, 10);
                    onUpdateSettings({ pileUpThreshold: Number.isNaN(val) ? 20 : val });
                  }}
                  className="h-10 w-20 rounded-xl border border-purple-400/25 bg-[#191128] px-2.5 text-center font-mono text-sm font-bold text-white tabular-nums outline-none focus:border-pink-500"
                />
                <span className="text-xs text-purple-300/75">cards</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-purple-300/10 pt-3 text-xs">
              <span className="text-purple-300/80">
                Pending now:{' '}
                <strong className="font-mono text-white tabular-nums">{currentPendingCount}</strong>{' '}
                · Permission:{' '}
                <strong className="font-mono text-purple-200 capitalize">{notifPermission}</strong>
              </span>
              <button
                type="button"
                onClick={handleSendTestAlert}
                className="flex h-9 items-center gap-1.5 rounded-lg border border-pink-400/40 bg-pink-500/15 px-3 text-xs font-semibold text-pink-200 transition-colors hover:bg-pink-500/25 whitespace-nowrap"
              >
                <Bell className="h-3.5 w-3.5" />
                Send Test Reminder
              </button>
            </div>
          </div>

          {notifFeedback && (
            <p
              className={`mt-3 rounded-xl border px-3 py-2 text-xs ${
                notifFeedback.kind === 'success'
                  ? 'border-emerald-400/35 bg-emerald-500/12 text-emerald-200'
                  : notifFeedback.kind === 'error'
                  ? 'border-rose-500/40 bg-rose-500/12 text-rose-200'
                  : 'border-purple-400/35 bg-purple-500/12 text-purple-200'
              }`}
            >
              {notifFeedback.text}
            </p>
          )}
        </div>
      </div>

      {/* 5. Backup & Restore */}
      <div className="sq-rank-surface rounded-2xl border p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-white">Backup and Restore</h3>
            <p className="mt-1 text-xs leading-relaxed text-purple-300/75">
              Save all your decks, sliced topic cards, masks, FSRS-5 schedules, review history,
              orchard trees, and settings into one single backup file in your Downloads folder, or
              pick a saved backup file from your tablet to restore everything.
            </p>
          </div>
          <PWAInstallButton compact />
        </div>

        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <button
            type="button"
            onClick={handleExport}
            disabled={backupBusy !== null}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-pink-600 to-rose-500 px-5 text-sm font-bold text-white shadow-[0_0_18px_rgba(236,72,153,0.28)] transition-all hover:from-pink-500 hover:to-rose-400 disabled:opacity-50 sm:w-auto sm:min-w-[200px] whitespace-nowrap"
          >
            {backupBusy === 'export' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            Download Backup
          </button>

          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            disabled={backupBusy !== null}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-purple-400/35 bg-[#24163d] px-5 text-sm font-bold text-purple-100 transition-all hover:border-pink-400/55 hover:bg-[#2f1d50] hover:text-white disabled:opacity-50 sm:w-auto sm:min-w-[200px] whitespace-nowrap"
          >
            {backupBusy === 'import' ? (
              <Loader2 className="h-4 w-4 animate-spin text-pink-400" />
            ) : (
              <Upload className="h-4 w-4 text-pink-400" />
            )}
            Restore Backup
          </button>
        </div>

        {backupMessage && (
          <div
            className={`mt-3 flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
              backupMessage.kind === 'success'
                ? 'border-emerald-400/35 bg-emerald-500/12 text-emerald-200'
                : 'border-rose-500/40 bg-rose-500/12 text-rose-200'
            }`}
          >
            {backupMessage.kind === 'success' && (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
            )}
            <span>{backupMessage.text}</span>
          </div>
        )}
      </div>
    </section>
  );
};
