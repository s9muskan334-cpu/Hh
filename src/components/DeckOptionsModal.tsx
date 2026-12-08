import React, { useMemo, useState } from 'react';
import { Gauge, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import {
  clampTargetRetention,
  createInitialFsrsState,
  describeTargetRetention,
  getDeckFullPath,
  resolveEffectiveDeckOptions,
  scheduleFsrsRating,
} from '../lib/fsrs';
import type { AppSettings, Deck, DeckStudyOptions } from '../types/models';

interface DeckOptionsModalProps {
  deck: Deck;
  decks: Deck[];
  settings: AppSettings;
  onSave: (deckId: string, options: DeckStudyOptions | null) => Promise<void>;
  onClose: () => void;
}

export const DeckOptionsModal: React.FC<DeckOptionsModalProps> = ({
  deck,
  decks,
  settings,
  onSave,
  onClose,
}) => {
  // Baseline inherited from parent chain (or global settings if root deck)
  const inherited = useMemo(
    () => resolveEffectiveDeckOptions(deck.parentId, decks, settings),
    [deck.parentId, decks, settings]
  );

  const deckPath = useMemo(() => getDeckFullPath(deck.id, decks), [deck.id, decks]);

  const [useCustomRetention, setUseCustomRetention] = useState<boolean>(
    typeof deck.options?.targetRetention === 'number'
  );
  const [targetRetention, setTargetRetention] = useState<number>(
    typeof deck.options?.targetRetention === 'number'
      ? clampTargetRetention(deck.options.targetRetention)
      : inherited.targetRetention
  );

  const [useCustomNewLimit, setUseCustomNewLimit] = useState<boolean>(
    typeof deck.options?.dailyNewLimit === 'number'
  );
  const [dailyNewLimit, setDailyNewLimit] = useState<number>(
    typeof deck.options?.dailyNewLimit === 'number'
      ? deck.options.dailyNewLimit
      : inherited.dailyNewLimit
  );

  const [useCustomReviewLimit, setUseCustomReviewLimit] = useState<boolean>(
    typeof deck.options?.dailyReviewLimit === 'number'
  );
  const [dailyReviewLimit, setDailyReviewLimit] = useState<number>(
    typeof deck.options?.dailyReviewLimit === 'number'
      ? deck.options.dailyReviewLimit
      : inherited.dailyReviewLimit
  );

  const [saving, setSaving] = useState(false);

  const effectiveRetention = useCustomRetention ? targetRetention : inherited.targetRetention;
  const retentionInfo = useMemo(
    () => describeTargetRetention(effectiveRetention),
    [effectiveRetention]
  );

  const sampleCadence = useMemo(() => {
    let ts = Date.now();
    let card = createInitialFsrsState(ts);
    const steps: string[] = [];
    for (let i = 0; i < 4; i++) {
      const outcome = scheduleFsrsRating(card, 3, ts, effectiveRetention, {
        personalPaceFactor: settings.personalPaceFactor,
      });
      steps.push(outcome.intervalLabel);
      card = outcome.nextState;
      ts = card.dueAt;
    }
    return steps;
  }, [effectiveRetention, settings.personalPaceFactor]);

  const parentDeckName = useMemo(
    () => (deck.parentId ? decks.find((d) => d.id === deck.parentId)?.name : undefined),
    [deck.parentId, decks]
  );

  const formatInheritedLabel = (source: { kind: 'custom' | 'inherited' | 'global'; deckName?: string }) => {
    if (source.kind === 'inherited' || source.kind === 'custom') {
      const originName = source.deckName ?? parentDeckName;
      return originName ? `Inherited from ${originName}` : 'Inherited from Parent';
    }
    return 'Global Default';
  };

  const inheritedRetentionLabel = formatInheritedLabel(inherited.sources.targetRetention);
  const inheritedNewLabel = formatInheritedLabel(inherited.sources.dailyNewLimit);
  const inheritedReviewLabel = formatInheritedLabel(inherited.sources.dailyReviewLimit);

  const hasAnyCustom = useCustomRetention || useCustomNewLimit || useCustomReviewLimit;

  const handleResetAll = () => {
    setUseCustomRetention(false);
    setTargetRetention(inherited.targetRetention);
    setUseCustomNewLimit(false);
    setDailyNewLimit(inherited.dailyNewLimit);
    setUseCustomReviewLimit(false);
    setDailyReviewLimit(inherited.dailyReviewLimit);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const next: DeckStudyOptions = {};
      if (useCustomRetention) next.targetRetention = clampTargetRetention(targetRetention);
      if (useCustomNewLimit) next.dailyNewLimit = Math.max(0, Math.min(500, Math.round(dailyNewLimit)));
      if (useCustomReviewLimit) {
        next.dailyReviewLimit = Math.max(0, Math.min(2000, Math.round(dailyReviewLimit)));
      }
      await onSave(deck.id, Object.keys(next).length > 0 ? next : null);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#07040d]/82 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="deck-options-title"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="sq-rank-surface w-full max-w-lg rounded-2xl border p-5 shadow-2xl sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-pink-400 shrink-0" />
              <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-pink-300/90">
                Deck Options
              </p>
            </div>
            <h3
              id="deck-options-title"
              className="mt-1 truncate text-lg font-extrabold text-white"
              title={deck.name}
            >
              {deck.name}
            </h3>
            <p className="mt-0.5 truncate text-xs text-purple-300/75">{deckPath}</p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close deck options"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-purple-300/80 hover:bg-purple-400/15 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-purple-300/80">
          Customize FSRS-5 retention and daily limits for this deck and its sub-decks. Any option
          left uncustomized automatically inherits from parent decks or global settings.
        </p>

        <div className="mt-4 space-y-3.5">
          {/* 1. Target Retention % */}
          <div className="rounded-xl border border-purple-300/12 bg-[#0f0a19]/90 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Gauge className="h-4 w-4 text-pink-400" />
                <label htmlFor="deck-retention-slider" className="text-sm font-bold text-white">
                  Target Retention: {retentionInfo.retentionPct}%
                </label>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`font-mono text-[10px] font-bold ${
                    useCustomRetention ? 'text-pink-300' : 'text-purple-300/70'
                  }`}
                >
                  {useCustomRetention ? 'CUSTOM' : inheritedRetentionLabel.toUpperCase()}
                </span>
                {useCustomRetention && (
                  <button
                    type="button"
                    onClick={() => {
                      setUseCustomRetention(false);
                      setTargetRetention(inherited.targetRetention);
                    }}
                    className="text-[11px] font-medium text-purple-300/80 underline hover:text-pink-300"
                  >
                    Inherit
                  </button>
                )}
              </div>
            </div>

            <div className="mt-3">
              <input
                id="deck-retention-slider"
                type="range"
                min={80}
                max={97}
                step={1}
                value={retentionInfo.retentionPct}
                onChange={(e) => {
                  const pct = parseInt(e.target.value, 10);
                  setUseCustomRetention(true);
                  setTargetRetention(clampTargetRetention(pct / 100));
                }}
                className="h-2.5 w-full cursor-pointer appearance-none rounded-full bg-[#2c1e47] accent-pink-500"
              />
              <div className="mt-1.5 flex items-center justify-between font-mono text-[11px] text-purple-300/70">
                <span>80% (Lighter)</span>
                <span>90% (Default)</span>
                <span>97% (Strict)</span>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-purple-300/10 pt-2.5 text-[11px]">
              <span className="text-purple-300/80">{retentionInfo.label} · Good cadence:</span>
              <span className="font-mono font-semibold text-purple-100 tabular-nums">
                {sampleCadence.join(' → ')}
              </span>
            </div>
          </div>

          {/* 2. Daily New Card Limit */}
          <div className="flex items-center justify-between gap-4 rounded-xl border border-purple-300/12 bg-[#0f0a19]/90 p-3.5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="deck-new-limit" className="text-sm font-bold text-white">
                  Daily New Card Limit
                </label>
                <span
                  className={`font-mono text-[10px] font-bold ${
                    useCustomNewLimit ? 'text-[#38bdf8]' : 'text-purple-300/65'
                  }`}
                >
                  {useCustomNewLimit ? 'CUSTOM' : inheritedNewLabel.toUpperCase()}
                </span>
              </div>
              {useCustomNewLimit ? (
                <button
                  type="button"
                  onClick={() => {
                    setUseCustomNewLimit(false);
                    setDailyNewLimit(inherited.dailyNewLimit);
                  }}
                  className="mt-0.5 text-[11px] text-purple-300/75 underline hover:text-pink-300"
                >
                  Reset to inherited ({inherited.dailyNewLimit}/day)
                </button>
              ) : (
                <p className="mt-0.5 text-[11px] text-purple-300/70">
                  Using inherited value ({inherited.dailyNewLimit} new cards/day)
                </p>
              )}
            </div>
            <input
              id="deck-new-limit"
              type="number"
              min={0}
              max={500}
              value={useCustomNewLimit ? dailyNewLimit : inherited.dailyNewLimit}
              onChange={(e) => {
                const val = parseInt(e.target.value, 10);
                setUseCustomNewLimit(true);
                setDailyNewLimit(Number.isNaN(val) ? 0 : Math.max(0, Math.min(500, val)));
              }}
              className="h-10 w-24 shrink-0 rounded-xl border border-purple-400/25 bg-[#191128] px-3 text-center font-mono text-sm font-bold text-white tabular-nums outline-none focus:border-pink-500"
            />
          </div>

          {/* 3. Daily Review Limit */}
          <div className="flex items-center justify-between gap-4 rounded-xl border border-purple-300/12 bg-[#0f0a19]/90 p-3.5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="deck-review-limit" className="text-sm font-bold text-white">
                  Daily Review Limit
                </label>
                <span
                  className={`font-mono text-[10px] font-bold ${
                    useCustomReviewLimit ? 'text-[#10b981]' : 'text-purple-300/65'
                  }`}
                >
                  {useCustomReviewLimit ? 'CUSTOM' : inheritedReviewLabel.toUpperCase()}
                </span>
              </div>
              {useCustomReviewLimit ? (
                <button
                  type="button"
                  onClick={() => {
                    setUseCustomReviewLimit(false);
                    setDailyReviewLimit(inherited.dailyReviewLimit);
                  }}
                  className="mt-0.5 text-[11px] text-purple-300/75 underline hover:text-pink-300"
                >
                  Reset to inherited ({inherited.dailyReviewLimit}/day)
                </button>
              ) : (
                <p className="mt-0.5 text-[11px] text-purple-300/70">
                  Using inherited value ({inherited.dailyReviewLimit} reviews/day)
                </p>
              )}
            </div>
            <input
              id="deck-review-limit"
              type="number"
              min={0}
              max={2000}
              value={useCustomReviewLimit ? dailyReviewLimit : inherited.dailyReviewLimit}
              onChange={(e) => {
                const val = parseInt(e.target.value, 10);
                setUseCustomReviewLimit(true);
                setDailyReviewLimit(Number.isNaN(val) ? 0 : Math.max(0, Math.min(2000, val)));
              }}
              className="h-10 w-24 shrink-0 rounded-xl border border-purple-400/25 bg-[#191128] px-3 text-center font-mono text-sm font-bold text-white tabular-nums outline-none focus:border-pink-500"
            />
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-purple-300/10 pt-4">
          <button
            type="button"
            disabled={!hasAnyCustom || saving}
            onClick={handleResetAll}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-purple-300/15 bg-[#191128] px-3 text-xs font-semibold text-purple-200 transition-colors hover:border-purple-400/40 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset to Inherited
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-xl border border-purple-300/15 bg-[#1f1533] px-4 text-xs font-semibold text-purple-100 hover:bg-[#2c1e47]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-10 rounded-xl bg-gradient-to-r from-pink-600 to-rose-500 px-5 text-xs font-bold text-white shadow-[0_0_16px_rgba(236,72,153,0.28)] transition-all hover:from-pink-500 hover:to-rose-400 disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save Options'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
