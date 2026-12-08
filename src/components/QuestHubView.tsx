import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Clock,
  FilePlus2,
  FileText,
  Loader2,
  Scissors,
  Snowflake,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  computeCountsForMaskCards,
  computeStudyTimeSummary,
  formatAvgTimePerCard,
  formatStudyDuration,
  getDeckFullPath,
} from '../lib/fsrs';
import type { DailyRankProgress } from '../lib/ranks';
import type {
  AppSettings,
  Deck,
  DeckStudyOptions,
  HubTab,
  MaskCard,
  PdfRecord,
  ReviewLog,
  TopicSlice,
} from '../types/models';
import { DeckModal } from './DeckModal';
import { DeckTreeSection } from './DeckTreeSection';
import { DeleteConfirmModal } from './DeleteConfirmModal';
import { MemoryCurveView } from './MemoryCurveView';
import { PWAInstallButton } from './PWAInstallButton';
import { RankHeaderWidget } from './RankCrestBar';
import { ReviewHeatmapOrchard } from './ReviewHeatmapOrchard';
import { SettingsView } from './SettingsView';

interface QuestHubViewProps {
  initialTab?: HubTab;
  pdfs: PdfRecord[];
  topics: TopicSlice[];
  maskCards: MaskCard[];
  decks: Deck[];
  reviewLogs: ReviewLog[];
  settings: AppSettings;
  dailyRank: DailyRankProgress;
  importing: boolean;
  importError: string | null;
  onImportPdfFile: (file: File, targetDeckId?: string | null) => Promise<void>;
  onLoadSamplePdf: () => Promise<void>;
  onOpenPdf: (pdfId: string, targetDeckId?: string | null) => void;
  onOpenTopic: (topicId: string, mode: 'edit' | 'preview', fromTab: HubTab) => void;
  onStudyDeck: (deckId: string | null) => void;
  onStudyTopic: (topic: TopicSlice) => void;
  onDrillWeakCards: (maskIds: string[]) => void;
  onStartBossRush: (maskIds: string[]) => void;
  onCreateDeck: (name: string, parentId: string | null) => Promise<Deck>;
  onUpdateDeck: (id: string, name: string, parentId: string | null) => Promise<void>;
  onUpdateDeckOptions: (deckId: string, options: DeckStudyOptions | null) => Promise<void>;
  onToggleDeckLock: (deck: Deck) => Promise<void>;
  onDeleteDeck: (deckId: string) => Promise<void>;
  onClearPdf: (pdfId: string) => Promise<void>;
  onRenameTopic: (topicId: string, newTitle: string) => Promise<void>;
  onAssignTopicDeck: (topicId: string, deckId: string | null) => Promise<void>;
  onToggleTopicLock: (topic: TopicSlice) => Promise<void>;
  onResetMaskCardProgress: (maskId: string) => Promise<void>;
  onDeleteMaskCard: (maskId: string) => Promise<void>;
  onDeleteTopic: (topicId: string) => Promise<void>;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onToggleFreezeMode: (enable: boolean) => Promise<{ pausedMs: number; shiftedCount: number }>;
  onBackupRestored: () => Promise<void>;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const QuestHubView: React.FC<QuestHubViewProps> = ({
  initialTab = 'decks',
  pdfs,
  topics,
  maskCards,
  decks,
  reviewLogs,
  settings,
  dailyRank,
  importing,
  importError,
  onImportPdfFile,
  onLoadSamplePdf,
  onOpenPdf,
  onOpenTopic,
  onStudyDeck,
  onStudyTopic,
  onDrillWeakCards,
  onStartBossRush,
  onCreateDeck,
  onUpdateDeck,
  onUpdateDeckOptions,
  onToggleDeckLock,
  onDeleteDeck,
  onClearPdf,
  onRenameTopic,
  onAssignTopicDeck,
  onToggleTopicLock,
  onResetMaskCardProgress,
  onDeleteMaskCard,
  onDeleteTopic,
  onUpdateSettings,
  onToggleFreezeMode,
  onBackupRestored,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingUploadDeckIdRef = useRef<string | null>(null);
  const [activeTab, setActiveTab] = useState<HubTab>(initialTab);
  const [dragOver, setDragOver] = useState(false);
  const [sliceTargetDeckId, setSliceTargetDeckId] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Modals: Deck Create/Edit & Delete/Reset Confirmation
  const [deckModal, setDeckModal] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    parentId: string | null;
    editingDeck: Deck | null;
  }>({ open: false, mode: 'create', parentId: null, editingDeck: null });

  const [pendingAction, setPendingAction] = useState<
    | { kind: 'delete-topic'; record: TopicSlice }
    | { kind: 'reset-mask'; card: MaskCard; topic: TopicSlice }
    | { kind: 'delete-mask'; card: MaskCard; topic: TopicSlice }
    | { kind: 'delete-deck'; record: Deck }
    | null
  >(null);

  const now = Date.now();
  const overallCounts = useMemo(() => computeCountsForMaskCards(maskCards, now), [maskCards, now]);
  const studyTime = useMemo(
    () => computeStudyTimeSummary(reviewLogs, topics, now),
    [reviewLogs, topics, now]
  );

  const topicCountByPdf = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of topics) {
      counts.set(t.pdfId, (counts.get(t.pdfId) ?? 0) + 1);
    }
    return counts;
  }, [topics]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const targetDeckId = pendingUploadDeckIdRef.current;
    pendingUploadDeckIdRef.current = null;
    if (file) {
      await onImportPdfFile(file, targetDeckId);
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file && (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'))) {
      await onImportPdfFile(file, null);
    }
  };

  const triggerFilePicker = (targetDeckId: string | null = null) => {
    pendingUploadDeckIdRef.current = targetDeckId;
    fileInputRef.current?.click();
  };

  const handleSliceIntoDeck = (deckId: string) => {
    if (pdfs.length === 0) {
      triggerFilePicker(deckId);
      return;
    }
    setSliceTargetDeckId(deckId);
  };

  return (
    <div className="min-h-screen text-purple-50">
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* Top Bar Contract: 3 clean zones (Wordmark — 4 concise single-line Nav Links — 1 Subtle Primary Action) */}
      <header className="sq-header-bar sticky top-0 z-30 border-b backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-4 py-3 sm:px-6">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('decks')}
            className="flex items-center gap-2.5 text-lg font-extrabold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            <svg viewBox="0 0 28 28" className="h-7 w-7 shrink-0" aria-hidden="true">
              <rect width="28" height="28" rx="8" fill="#24163d" />
              <path
                d="M7 9.5h14M7 18.5h14"
                stroke="#ec4899"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
              <path
                d="M9 14h10"
                stroke="#a855f7"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            </svg>
            Second Quest
          </button>

          {/* Zone 2: Clean Single-Line Nav Links (Vault Tab Removed) */}
          <nav className="hidden items-center gap-6 text-sm font-medium text-purple-200/80 md:flex">
            <button
              type="button"
              onClick={() => setActiveTab('decks')}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'decks'
                  ? 'text-pink-400 underline decoration-pink-500/80 underline-offset-8'
                  : 'hover:text-white'
              }`}
            >
              Decks
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('pdfs')}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'pdfs'
                  ? 'text-pink-400 underline decoration-pink-500/80 underline-offset-8'
                  : 'hover:text-white'
              }`}
            >
              Documents
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('analytics')}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'analytics'
                  ? 'text-pink-400 underline decoration-pink-500/80 underline-offset-8'
                  : 'hover:text-white'
              }`}
            >
              Curve
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'settings'
                  ? 'text-pink-400 underline decoration-pink-500/80 underline-offset-8'
                  : 'hover:text-white'
              }`}
            >
              Settings
            </button>
          </nav>

          {/* Zone 3: Subtle Freeze Badge (when active) + Install Prompt + Upload Document */}
          <div className="flex items-center gap-2 shrink-0">
            {settings.freezeModeActive && (
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                title="Freeze / Rest Mode is active — tap to manage in Settings"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-sky-400/45 bg-sky-500/15 px-2.5 text-xs font-bold text-sky-200 transition-colors hover:border-sky-300/70 hover:bg-sky-500/25 whitespace-nowrap shrink-0"
              >
                <Snowflake className="h-3.5 w-3.5 text-sky-300" />
                <span className="hidden sm:inline">Rest Mode</span>
              </button>
            )}
            <div className="hidden sm:block">
              <PWAInstallButton compact />
            </div>
            <button
              type="button"
              onClick={() => triggerFilePicker(null)}
              disabled={importing}
              className="flex h-10 items-center gap-1.5 rounded-xl border border-pink-400/35 bg-pink-500/15 px-3.5 text-xs font-bold text-pink-200 transition-colors hover:border-pink-400/60 hover:bg-pink-500/25 disabled:opacity-50 whitespace-nowrap shrink-0 sm:text-sm"
            >
              {importing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FilePlus2 className="h-4 w-4 text-pink-400" />
              )}
              Upload Document
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-5 sm:px-6 sm:py-6">
        {/* Mobile / Tablet 4-Tab Bar (Vault Removed) */}
        <div className="grid grid-cols-4 gap-1 rounded-xl border border-purple-300/12 bg-[#191128] p-1 md:hidden">
          <button
            type="button"
            onClick={() => setActiveTab('decks')}
            className={`h-10 rounded-lg px-2 text-xs font-bold transition-colors whitespace-nowrap ${
              activeTab === 'decks' ? 'bg-pink-600 text-white' : 'text-purple-200/80'
            }`}
          >
            Decks
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('pdfs')}
            className={`h-10 rounded-lg px-2 text-xs font-bold transition-colors whitespace-nowrap ${
              activeTab === 'pdfs' ? 'bg-pink-600 text-white' : 'text-purple-200/80'
            }`}
          >
            Documents
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('analytics')}
            className={`h-10 rounded-lg px-2 text-xs font-bold transition-colors whitespace-nowrap ${
              activeTab === 'analytics' ? 'bg-pink-600 text-white' : 'text-purple-200/80'
            }`}
          >
            Curve
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`h-10 rounded-lg px-2 text-xs font-bold transition-colors whitespace-nowrap ${
              activeTab === 'settings' ? 'bg-pink-600 text-white' : 'text-purple-200/80'
            }`}
          >
            Settings
          </button>
        </div>

        {/* TAB 1: Compact Anki Top Summary Bar + Book -> Topics -> Cards Nested Decks */}
        {activeTab === 'decks' && (
          <>
            {/* Compact Status Bar: Glowing SVG Rank Crest + Classic Anki Counters + Study Time Tracker */}
            <section
              aria-label="Daily Study Status"
              className="sq-rank-surface overflow-hidden rounded-2xl border"
            >
              {/* Top Strip: Daily Reset Rank Climb Crest & Segmented Progress Bar */}
              <div className="sq-rank-surface-deep border-b border-purple-300/10">
                <RankHeaderWidget
                  dailyRank={dailyRank}
                  seasonXp={settings.seasonXp}
                  freezeModeActive={settings.freezeModeActive}
                  onClick={() => setActiveTab('settings')}
                />
              </div>

              <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                {/* Classic Anki Color-Coded Counters */}
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                  <div className="flex items-baseline gap-2" title="New cards ready to learn">
                    <span className="font-mono text-xl font-extrabold text-[#38bdf8] tabular-nums">
                      {overallCounts.newCount}
                    </span>
                    <span className="text-xs font-semibold text-[#38bdf8]/85">New</span>
                  </div>

                  <span aria-hidden="true" className="hidden h-4 w-px bg-purple-300/15 sm:inline-block" />

                  <div
                    className="flex items-baseline gap-2"
                    title="Learning and wrong/relearning cards shown first"
                  >
                    <span className="font-mono text-xl font-extrabold text-[#f43f5e] tabular-nums">
                      {overallCounts.learningCount}
                    </span>
                    <span className="text-xs font-semibold text-[#f43f5e]/85">Learning / Wrong</span>
                  </div>

                  <span aria-hidden="true" className="hidden h-4 w-px bg-purple-300/15 sm:inline-block" />

                  <div className="flex items-baseline gap-2" title="Scheduled review cards due now">
                    <span className="font-mono text-xl font-extrabold text-[#10b981] tabular-nums">
                      {overallCounts.dueCount}
                    </span>
                    <span className="text-xs font-semibold text-[#10b981]/85">Due</span>
                  </div>
                </div>

                {/* Study Time Tracker: Total Today + Average Time Per Card */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-purple-300/10 pt-2.5 text-xs sm:border-t-0 sm:pt-0">
                  <span className="inline-flex items-center gap-1.5 text-purple-200/85">
                    <Clock className="h-3.5 w-3.5 text-pink-400" />
                    <span>Today:</span>
                    <strong className="font-mono text-sm font-bold text-white tabular-nums">
                      {formatStudyDuration(studyTime.todayTotalMs)}
                    </strong>
                  </span>
                  <span aria-hidden="true" className="text-purple-400/35">
                    ·
                  </span>
                  <span className="text-purple-200/85">
                    Avg:{' '}
                    <strong className="font-mono text-sm font-bold text-purple-100 tabular-nums">
                      {formatAvgTimePerCard(studyTime.avgMsPerCard)}
                    </strong>{' '}
                    <span className="text-purple-300/70">/ card</span>
                  </span>
                </div>
              </div>
            </section>

            {importError && (
              <p className="rounded-xl border border-rose-500/35 bg-rose-500/12 px-4 py-2.5 text-xs text-rose-300">
                {importError}
              </p>
            )}

            {/* Collapsible Ultra-Minimalist Subject -> Chapter -> Topic Nested Hierarchy */}
            <DeckTreeSection
              decks={decks}
              topics={topics}
              maskCards={maskCards}
              reviewLogs={reviewLogs}
              studyTime={studyTime}
              settings={settings}
              importing={importing}
              onCreateDeck={(parentId) =>
                setDeckModal({ open: true, mode: 'create', parentId, editingDeck: null })
              }
              onEditDeck={(deck) =>
                setDeckModal({
                  open: true,
                  mode: 'edit',
                  parentId: deck.parentId,
                  editingDeck: deck,
                })
              }
              onUpdateDeckOptions={onUpdateDeckOptions}
              onToggleDeckLock={onToggleDeckLock}
              onRequestDeleteDeck={(deck) => setPendingAction({ kind: 'delete-deck', record: deck })}
              onStudyDeck={onStudyDeck}
              onStudyTopic={onStudyTopic}
              onEditMasks={(topicId) => onOpenTopic(topicId, 'edit', 'decks')}
              onRenameTopic={onRenameTopic}
              onAssignTopicDeck={onAssignTopicDeck}
              onToggleTopicLock={onToggleTopicLock}
              onRequestDeleteTopic={(topic) =>
                setPendingAction({ kind: 'delete-topic', record: topic })
              }
              onRequestResetMaskCard={(card, topic) =>
                setPendingAction({ kind: 'reset-mask', card, topic })
              }
              onRequestDeleteMaskCard={(card, topic) =>
                setPendingAction({ kind: 'delete-mask', card, topic })
              }
              onSliceIntoDeck={handleSliceIntoDeck}
              onUploadDocument={() => triggerFilePicker(null)}
              onLoadSampleDocument={onLoadSamplePdf}
            />

            {/* Classic Anki Review Heatmap + Daily Growing Tree & My Orchard */}
            <ReviewHeatmapOrchard
              maskCards={maskCards}
              reviewLogs={reviewLogs}
              orchardCompletedDates={settings.orchardCompletedDates ?? []}
              heroicDates={settings.heroicDates ?? []}
              orchardFruitByDate={settings.orchardFruitByDate ?? {}}
              freezeModeActive={settings.freezeModeActive}
              freezeStartTimestamp={settings.freezeStartTimestamp}
              frozenDateKeys={settings.frozenDateKeys ?? []}
            />
          </>
        )}

        {/* TAB 2: Temporary Source Documents Slicing Workspace */}
        {activeTab === 'pdfs' && (
          <section aria-labelledby="doc-library-heading" className="space-y-5 pb-10">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 id="doc-library-heading" className="text-xl font-bold text-white">
                  Study Documents
                </h2>
                <p className="mt-0.5 text-xs text-purple-300/75">
                  Temporary slicing workspace — tap Done Slicing or Clear (×) when finished to
                  discard the raw PDF while keeping all saved Topic Slices and Mask Cards.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onLoadSamplePdf}
                  disabled={importing}
                  className="flex h-10 items-center gap-1.5 rounded-xl border border-purple-400/30 bg-purple-500/15 px-3.5 text-xs font-semibold text-purple-200 transition-colors hover:bg-purple-500/25 whitespace-nowrap"
                >
                  <Sparkles className="h-3.5 w-3.5 text-purple-300" />
                  Load Sample Guide
                </button>
                <button
                  type="button"
                  onClick={() => triggerFilePicker(null)}
                  disabled={importing}
                  className="flex h-10 items-center gap-1.5 rounded-xl bg-gradient-to-r from-pink-600 to-rose-500 px-4 text-xs font-bold text-white shadow-[0_0_16px_rgba(236,72,153,0.28)] hover:from-pink-500 hover:to-rose-400 whitespace-nowrap"
                >
                  <FilePlus2 className="h-3.5 w-3.5" />
                  Upload Document
                </button>
              </div>
            </div>

            {/* Drag & Drop Importer Strip */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
              onClick={() => triggerFilePicker(null)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  triggerFilePicker(null);
                }
              }}
              className={`flex cursor-pointer items-center justify-between gap-4 rounded-2xl border-2 border-dashed px-5 py-4 transition-colors ${
                dragOver
                  ? 'border-pink-500 bg-pink-500/10'
                  : 'border-purple-400/25 bg-[#191128] hover:border-pink-500/50'
              }`}
            >
              <div className="flex items-center gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#271940] text-pink-400">
                  {importing ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <Upload className="h-5 w-5" />
                  )}
                </div>
                <div>
                  <p className="text-sm font-bold text-white">
                    {importing ? 'Saving document to local storage...' : 'Drop a textbook or notebook PDF here'}
                  </p>
                  <p className="text-xs text-purple-300/75">
                    Handles 100+ page documents smoothly offline without memory lag.
                  </p>
                </div>
              </div>
              <span className="hidden text-xs font-semibold text-pink-400 sm:inline whitespace-nowrap">
                Browse Files
              </span>
            </div>

            {importError && (
              <p className="rounded-xl border border-rose-500/35 bg-rose-500/12 px-4 py-2.5 text-xs text-rose-300">
                {importError}
              </p>
            )}

            {pdfs.length === 0 ? (
              <div className="rounded-2xl border border-purple-300/12 bg-[#191128] p-10 text-center">
                <FileText className="mx-auto h-8 w-8 text-purple-400/60" />
                <p className="mt-3 text-sm font-semibold text-purple-100">
                  No documents added yet
                </p>
                <p className="mt-1 text-xs text-purple-300/75">
                  Upload any textbook or study notes above to slice multi-page topics into your
                  Book Decks.
                </p>
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {pdfs.map((pdf) => {
                  const slicedCount = topicCountByPdf.get(pdf.id) ?? 0;
                  return (
                    <article
                      key={pdf.id}
                      className="flex flex-col justify-between rounded-2xl border border-purple-300/12 bg-[#191128] p-5 transition-colors hover:border-pink-500/40"
                    >
                      <div className="flex items-start gap-3.5">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#271940] text-pink-400 ring-1 ring-purple-400/20">
                          <BookOpen className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="truncate text-base font-bold text-white" title={pdf.name}>
                            {pdf.name}
                          </h3>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-purple-300/75">
                            <span className="font-mono tabular-nums">
                              {pdf.pageCount} {pdf.pageCount === 1 ? 'page' : 'pages'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {formatFileSize(pdf.fileSize)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-purple-300 tabular-nums">
                              Last read p.{pdf.lastPage || 1}
                            </span>
                            {slicedCount > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono text-pink-400 tabular-nums">
                                  {slicedCount} {slicedCount === 1 ? 'topic' : 'topics'}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="mt-5 flex flex-wrap items-center justify-between gap-2.5 border-t border-purple-300/10 pt-4">
                        <button
                          type="button"
                          onClick={() => onClearPdf(pdf.id)}
                          title="Clear this temporary source PDF (all saved Topic Slices stay intact)"
                          className="flex h-10 items-center gap-1.5 rounded-xl border border-purple-300/15 bg-[#231738] px-3.5 text-xs font-semibold text-purple-200 transition-colors hover:border-rose-400/50 hover:bg-rose-500/15 hover:text-rose-200 whitespace-nowrap shrink-0"
                        >
                          <X className="h-4 w-4" />
                          Clear
                        </button>

                        <button
                          type="button"
                          onClick={() => onOpenPdf(pdf.id)}
                          className="flex h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-pink-600 to-rose-500 px-4 text-xs font-bold text-white shadow-[0_0_16px_rgba(236,72,153,0.28)] transition-all hover:from-pink-500 hover:to-rose-400 whitespace-nowrap shrink-0 sm:text-sm"
                        >
                          <BookOpen className="h-4 w-4" />
                          {pdf.lastScrollTop > 40 || pdf.lastPage > 1
                            ? `Continue Slicing p.${pdf.lastPage}`
                            : 'Open Slicer'}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* TAB 3: Interactive Forgetting Curve + Weakest Cards Radar + Boss Rush */}
        {activeTab === 'analytics' && (
          <MemoryCurveView
            topics={topics}
            maskCards={maskCards}
            decks={decks}
            reviewLogs={reviewLogs}
            seasonXp={settings.seasonXp}
            isHeroicToday={dailyRank.isHeroicToday}
            heroicDaysCount={(settings.heroicDates ?? []).length}
            onDrillWeakCards={onDrillWeakCards}
            onStartBossRush={onStartBossRush}
            onOpenLoadout={() => setActiveTab('settings')}
            onEditMasks={(id) => onOpenTopic(id, 'edit', 'analytics')}
            onQuestPreview={(id) => onOpenTopic(id, 'preview', 'analytics')}
          />
        )}

        {/* TAB 4: Dedicated Anki Settings & Pile-Up Notifications Tab */}
        {activeTab === 'settings' && (
          <SettingsView
            settings={settings}
            maskCards={maskCards}
            reviewLogs={reviewLogs}
            onUpdateSettings={onUpdateSettings}
            onToggleFreezeMode={onToggleFreezeMode}
            onBackupRestored={onBackupRestored}
          />
        )}
      </main>

      {/* Deck Create / Rename / Nest Modal */}
      <DeckModal
        open={deckModal.open}
        mode={deckModal.mode}
        decks={decks}
        initialParentId={deckModal.parentId}
        editingDeck={deckModal.editingDeck}
        onClose={() => setDeckModal((prev) => ({ ...prev, open: false }))}
        onSubmit={async (name, parentId) => {
          if (deckModal.mode === 'create') {
            await onCreateDeck(name, parentId);
          } else if (deckModal.editingDeck) {
            await onUpdateDeck(deckModal.editingDeck.id, name, parentId);
          }
        }}
      />

      {/* Slice Document Directly Into Selected Deck / Sub-Deck Chooser Modal */}
      {sliceTargetDeckId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#07040d]/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="slice-into-deck-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-pink-500/35 bg-[#191128] p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 id="slice-into-deck-title" className="text-base font-bold text-white">
                  Slice Pages into Deck
                </h2>
                <p className="mt-0.5 truncate text-xs text-pink-300">
                  Target: {getDeckFullPath(sliceTargetDeckId, decks)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSliceTargetDeckId(null)}
                aria-label="Close document picker"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-purple-300/75 hover:bg-purple-400/15 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 max-h-60 space-y-2 overflow-y-auto pr-1">
              {pdfs.map((pdf) => (
                <button
                  key={pdf.id}
                  type="button"
                  onClick={() => {
                    const target = sliceTargetDeckId;
                    setSliceTargetDeckId(null);
                    onOpenPdf(pdf.id, target);
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-xl border border-purple-300/12 bg-[#130c21] px-3.5 py-2.5 text-left transition-colors hover:border-pink-400/50 hover:bg-[#211537]"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <FileText className="h-4 w-4 shrink-0 text-pink-400" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-white">{pdf.name}</p>
                      <p className="font-mono text-[11px] text-purple-300/75 tabular-nums">
                        {pdf.pageCount}p · Last read p.{pdf.lastPage || 1}
                      </p>
                    </div>
                  </div>
                  <Scissors className="h-4 w-4 shrink-0 text-pink-300" />
                </button>
              ))}
            </div>

            <div className="mt-4 flex items-center justify-between gap-2 border-t border-purple-300/10 pt-3.5">
              <button
                type="button"
                onClick={() => {
                  const target = sliceTargetDeckId;
                  setSliceTargetDeckId(null);
                  triggerFilePicker(target);
                }}
                className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-pink-600 to-rose-500 px-4 text-xs font-bold text-white shadow-[0_0_16px_rgba(236,72,153,0.28)] hover:from-pink-500 hover:to-rose-400"
              >
                <FilePlus2 className="h-4 w-4" />
                Upload New Document
              </button>
              <button
                type="button"
                onClick={() => setSliceTargetDeckId(null)}
                className="h-10 rounded-xl border border-purple-300/15 px-3.5 text-xs font-semibold text-purple-200 hover:bg-purple-400/10"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete-Lock Safety Confirmation Modal */}
      <DeleteConfirmModal
        open={pendingAction !== null}
        mode={pendingAction?.kind === 'reset-mask' ? 'reset' : 'delete'}
        itemType={
          pendingAction?.kind === 'delete-deck'
            ? 'Deck'
            : pendingAction?.kind === 'reset-mask' || pendingAction?.kind === 'delete-mask'
            ? 'Mask Card'
            : 'Topic'
        }
        itemName={
          pendingAction?.kind === 'delete-deck'
            ? pendingAction.record.name
            : pendingAction?.kind === 'reset-mask' || pendingAction?.kind === 'delete-mask'
            ? `${pendingAction.topic.title} — Part ${pendingAction.card.maskIndex}`
            : pendingAction?.record.title ?? ''
        }
        helperNote={
          pendingAction?.kind === 'delete-deck'
            ? 'Nested sub-decks will move up one level and sliced topics inside this deck will remain safely preserved under Unassigned Topics.'
            : pendingAction?.kind === 'reset-mask'
            ? 'Other cards on this topic keep their FSRS-5 schedule; only this single card resets to New.'
            : pendingAction?.kind === 'delete-mask'
            ? 'This permanently removes this occlusion mask from its topic and deletes its FSRS-5 schedule.'
            : 'All occlusion masks and individual cards for this topic will also be removed.'
        }
        onClose={() => setPendingAction(null)}
        onConfirm={async () => {
          if (!pendingAction) return;
          if (pendingAction.kind === 'delete-deck') {
            await onDeleteDeck(pendingAction.record.id);
          } else if (pendingAction.kind === 'reset-mask') {
            await onResetMaskCardProgress(pendingAction.card.id);
          } else if (pendingAction.kind === 'delete-mask') {
            await onDeleteMaskCard(pendingAction.card.id);
          } else {
            await onDeleteTopic(pendingAction.record.id);
          }
        }}
      />
    </div>
  );
};
