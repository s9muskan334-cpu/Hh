import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { PdfReaderView } from './components/PdfReaderView';
import { OfflineIndicator } from './components/PWAInstallButton';
import { QuestHubView } from './components/QuestHubView';
import { StudySessionView } from './components/StudySessionView';
import { TopicWorkspaceView } from './components/TopicWorkspaceView';
import {
  createDeck,
  createId,
  deleteDeckById,
  deleteMaskCardById,
  deleteTopicById,
  discardSourcePdf,
  getAppSettings,
  listDecks,
  listMaskCards,
  listPdfs,
  listReviewLogs,
  listTopics,
  resetMaskCardProgress,
  saveAppSettings,
  saveNewPdf,
  shiftAllMaskCardDueDates,
  toggleDeckDeleteLock,
  toggleTopicDeleteLock,
  updateDeck,
  updateTopicData,
} from './lib/db';
import {
  computeCountsForMaskCards,
  computePersonalCalibrationUpdate,
  computeTodayDailyUsage,
  DEFAULT_APP_SETTINGS,
  enumerateLocalDateKeys,
  normalizeAppSettings,
} from './lib/fsrs';
import { checkAndTriggerPileUpNotification } from './lib/notifications';
import { computeDailyTreeProgress } from './lib/heatmap';
import { loadPdfDocument } from './lib/pdfEngine';
import {
  DAILY_MISSION_BONUS_XP,
  getDailyRankProgress,
  getLocalDateKey,
  resolveActiveRankTheme,
} from './lib/ranks';
import { generateSampleStudyPdf } from './lib/samplePdf';
import { consumePendingSharedPdf } from './lib/shareTarget';
import type {
  AppSettings,
  AppView,
  Deck,
  DeckStudyOptions,
  MaskCard,
  PdfRecord,
  ReviewLog,
  TopicSlice,
} from './types/models';

const HEROIC_STARLIGHT_PARTICLES: ReadonlyArray<{
  top: string;
  left: string;
  size: number;
  color: string;
  dur: string;
  delay: string;
}> = [
  { top: '8%', left: '12%', size: 3, color: '#fde047', dur: '4.2s', delay: '0s' },
  { top: '14%', left: '78%', size: 2.5, color: '#fb7185', dur: '5.1s', delay: '0.7s' },
  { top: '24%', left: '34%', size: 2, color: '#f9a8d4', dur: '4.8s', delay: '1.3s' },
  { top: '19%', left: '91%', size: 3, color: '#fde047', dur: '5.5s', delay: '0.4s' },
  { top: '38%', left: '7%', size: 2.5, color: '#f43f5e', dur: '4.4s', delay: '1.8s' },
  { top: '46%', left: '66%', size: 2, color: '#fde68a', dur: '5.8s', delay: '0.9s' },
  { top: '58%', left: '22%', size: 3, color: '#fb7185', dur: '4.6s', delay: '2.1s' },
  { top: '63%', left: '84%', size: 2.5, color: '#fde047', dur: '5.2s', delay: '1.1s' },
  { top: '76%', left: '44%', size: 2, color: '#f9a8d4', dur: '4.9s', delay: '0.3s' },
  { top: '82%', left: '14%', size: 2.5, color: '#fde68a', dur: '5.4s', delay: '1.6s' },
  { top: '88%', left: '72%', size: 3, color: '#f43f5e', dur: '4.7s', delay: '2.4s' },
  { top: '31%', left: '54%', size: 2, color: '#fde047', dur: '6.0s', delay: '1.9s' },
];

export default function App() {
  const [view, setView] = useState<AppView>({ kind: 'hub', tab: 'decks' });
  const [pdfs, setPdfs] = useState<PdfRecord[]>([]);
  const [topics, setTopics] = useState<TopicSlice[]>([]);
  const [maskCards, setMaskCards] = useState<MaskCard[]>([]);
  const [decks, setDecks] = useState<Deck[]>([]);
  const [reviewLogs, setReviewLogs] = useState<ReviewLog[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [bootLoading, setBootLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const [todayDateKey, setTodayDateKey] = useState<string>(() => getLocalDateKey());

  useEffect(() => {
    const syncDayKey = () => {
      const nextKey = getLocalDateKey();
      setTodayDateKey((prev) => (prev === nextKey ? prev : nextKey));
    };
    const timer = window.setInterval(syncDayKey, 60_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncDayKey();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const dailyTree = useMemo(
    () => computeDailyTreeProgress(maskCards, reviewLogs, Date.now()),
    // Recompute immediately when cards, logs, or the local calendar day changes
    [maskCards, reviewLogs, todayDateKey]
  );
  const dailyRank = useMemo(() => getDailyRankProgress(dailyTree), [dailyTree]);

  const activeRankTheme = resolveActiveRankTheme(settings.themeOverride, dailyRank.tier.id);

  // Sync full-app CSS variables whenever Daily Rank Climb or Theme Override evolves
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--sq-bg-color', activeRankTheme.appBgColor);
    root.style.setProperty('--sq-bg-gradient', activeRankTheme.appBgGradient);
    root.style.setProperty('--sq-surface-bg', activeRankTheme.surfaceBg);
    root.style.setProperty('--sq-surface-deep-bg', activeRankTheme.surfaceDeepBg);
    root.style.setProperty('--sq-surface-border', activeRankTheme.surfaceBorder);
    root.style.setProperty('--sq-surface-glow', activeRankTheme.surfaceGlow);
    root.style.setProperty('--sq-header-bg', activeRankTheme.headerBg);
    document.body.style.backgroundColor = activeRankTheme.appBgColor;
  }, [activeRankTheme]);

  const refreshVault = useCallback(async () => {
    const [loadedPdfs, loadedTopics, loadedMaskCards, loadedDecks, loadedLogs, loadedSettings] =
      await Promise.all([
        listPdfs(),
        listTopics(),
        listMaskCards(),
        listDecks(),
        listReviewLogs(),
        getAppSettings(),
      ]);
    setPdfs(loadedPdfs);
    setTopics(loadedTopics);
    setMaskCards(loadedMaskCards);
    setDecks(loadedDecks);
    setReviewLogs(loadedLogs);
    setSettings(loadedSettings);
  }, []);

  const importBufferAsPdf = useCallback(
    async (name: string, buffer: ArrayBuffer, defaultDeckId: string | null = null) => {
      setImporting(true);
      setImportError(null);
      try {
        const { doc, destroy } = await loadPdfDocument(buffer);
        const pageCount = doc.numPages;
        await destroy();

        const now = Date.now();
        const record: PdfRecord = {
          id: createId(),
          name,
          fileSize: buffer.byteLength,
          pageCount,
          addedAt: now,
          lastOpenedAt: now,
          lastScrollTop: 0,
          lastPage: 1,
          lastPageOffsetRatio: 0,
          lastZoom: 1,
          deleteLocked: true,
        };

        await saveNewPdf(record, buffer);
        await refreshVault();
        setView({ kind: 'reader', pdfId: record.id, defaultDeckId });
      } catch (err) {
        console.error('Failed to import PDF:', err);
        setImportError('Could not read this file as a valid PDF. Please select another PDF.');
      } finally {
        setImporting(false);
      }
    },
    [refreshVault]
  );

  // Boot vault + check if Android 1-tap Share Target (Samsung Notes) delivered a PDF via Service Worker
  useEffect(() => {
    let active = true;
    (async () => {
      await refreshVault();
      const sharedPdf = await consumePendingSharedPdf();
      if (active && sharedPdf) {
        await importBufferAsPdf(sharedPdf.name, sharedPdf.buffer);
      }
    })().finally(() => {
      if (active) setBootLoading(false);
    });
    return () => {
      active = false;
    };
  }, [refreshVault, importBufferAsPdf]);

  // Automatic Pile-Up Notification check (on load & when returning to the PWA)
  const handleUpdateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => normalizeAppSettings({ ...prev, ...patch }));
    saveAppSettings(patch).catch(() => {});
  }, []);

  const handleSeasonXpDelta = useCallback((delta: number) => {
    if (!delta) return;
    setSettings((prev) => {
      const nextXp = Math.max(0, Math.floor((prev.seasonXp || 0) + delta));
      const next = normalizeAppSettings({ ...prev, seasonXp: nextXp });
      saveAppSettings({ seasonXp: nextXp }).catch(() => {});
      return next;
    });
  }, []);

  const handleToggleSoundMuted = useCallback(() => {
    setSettings((prev) => {
      const nextMuted = !prev.soundMuted;
      const next = normalizeAppSettings({ ...prev, soundMuted: nextMuted });
      saveAppSettings({ soundMuted: nextMuted }).catch(() => {});
      return next;
    });
  }, []);

  // Rest Day / Freeze Mode toggle:
  // - Turning ON records freezeStartTimestamp, freezes Daily Tree, protects streak, and silences pile-up alerts.
  // - Turning OFF computes pausedDuration = now - freezeStartTimestamp and shifts every MaskCard's dueTimestamp forward cleanly.
  const handleToggleFreezeMode = useCallback(
    async (enable: boolean): Promise<{ pausedMs: number; shiftedCount: number }> => {
      const now = Date.now();
      if (enable) {
        const startTs = settings.freezeStartTimestamp ?? now;
        const nextFrozen = Array.from(
          new Set([...(settings.frozenDateKeys ?? []), ...enumerateLocalDateKeys(startTs, now)])
        ).sort();
        const patch: Partial<AppSettings> = {
          freezeModeActive: true,
          freezeStartTimestamp: startTs,
          frozenDateKeys: nextFrozen,
        };
        const saved = await saveAppSettings(patch);
        setSettings(saved);
        return { pausedMs: 0, shiftedCount: 0 };
      }

      const startTs = settings.freezeStartTimestamp ?? now;
      const pausedMs = Math.max(0, now - startTs);
      const shiftedCards = await shiftAllMaskCardDueDates(pausedMs);
      const nextFrozen = Array.from(
        new Set([...(settings.frozenDateKeys ?? []), ...enumerateLocalDateKeys(startTs, now)])
      ).sort();

      const patch: Partial<AppSettings> = {
        freezeModeActive: false,
        freezeStartTimestamp: null,
        frozenDateKeys: nextFrozen,
      };
      const saved = await saveAppSettings(patch);
      setMaskCards(shiftedCards);
      setSettings(saved);
      return { pausedMs, shiftedCount: shiftedCards.length };
    },
    [settings.freezeStartTimestamp, settings.frozenDateKeys]
  );

  useEffect(() => {
    if (bootLoading || !settings.pileUpAlertEnabled || settings.freezeModeActive) return;

    const runCheck = () => {
      checkAndTriggerPileUpNotification(maskCards, settings, {
        onNotified: (ts) => {
          handleUpdateSettings({ lastPileUpNotifiedAt: ts });
        },
      }).catch(() => {});
    };

    runCheck();

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        runCheck();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [bootLoading, maskCards, settings, handleUpdateSettings]);

  // Automatic once-per-day +100 Bonus XP when clearing all pending Red + Green cards for the day
  useEffect(() => {
    if (bootLoading) return;
    const now = Date.now();
    const todayKey = getLocalDateKey(now);
    if (settings.lastDailyQuestClearedDate === todayKey) return;

    const usage = computeTodayDailyUsage(reviewLogs, now);
    if (usage.totalStudiedToday <= 0) return;

    const counts = computeCountsForMaskCards(maskCards, now);
    if (counts.learningCount === 0 && counts.dueCount === 0) {
      setSettings((prev) => {
        if (prev.lastDailyQuestClearedDate === todayKey) return prev;
        const nextXp = Math.max(0, Math.floor((prev.seasonXp || 0) + DAILY_MISSION_BONUS_XP));
        const patch: Partial<AppSettings> = {
          seasonXp: nextXp,
          lastDailyQuestClearedDate: todayKey,
        };
        saveAppSettings(patch).catch(() => {});
        return normalizeAppSettings({ ...prev, ...patch });
      });
    }
  }, [bootLoading, reviewLogs, maskCards, settings.lastDailyQuestClearedDate]);

  // Persist miniature blooming tree, Heroic Day record, and accuracy-based Orchard fruit once all today's due cards clear to tomorrow+
  useEffect(() => {
    if (bootLoading || settings.freezeModeActive) return;
    if (!dailyTree.isCompletedToday) return;

    const todayKey = dailyTree.todayDateKey;
    const fruitTier = dailyTree.todayFruitTier;
    const existingOrchard = settings.orchardCompletedDates ?? [];
    const existingHeroic = settings.heroicDates ?? [];
    const existingFruit = settings.orchardFruitByDate?.[todayKey];

    const needsOrchard = !existingOrchard.includes(todayKey);
    const needsHeroic = !existingHeroic.includes(todayKey);
    const needsFruit = existingFruit !== fruitTier;
    if (!needsOrchard && !needsHeroic && !needsFruit) return;

    setSettings((prev) => {
      const nextOrchard = Array.from(
        new Set([...(prev.orchardCompletedDates ?? []), todayKey])
      ).sort();
      const nextHeroic = Array.from(
        new Set([...(prev.heroicDates ?? []), todayKey])
      ).sort();
      const nextFruitMap = {
        ...(prev.orchardFruitByDate ?? {}),
        [todayKey]: fruitTier,
      };
      const patch: Partial<AppSettings> = {
        orchardCompletedDates: nextOrchard,
        heroicDates: nextHeroic,
        orchardFruitByDate: nextFruitMap,
      };
      saveAppSettings(patch).catch(() => {});
      return normalizeAppSettings({ ...prev, ...patch });
    });
  }, [
    bootLoading,
    settings.freezeModeActive,
    dailyTree,
    settings.orchardCompletedDates,
    settings.heroicDates,
    settings.orchardFruitByDate,
  ]);

  const handleImportPdfFile = useCallback(
    async (file: File, targetDeckId: string | null = null) => {
      const buffer = await file.arrayBuffer();
      await importBufferAsPdf(file.name, buffer, targetDeckId);
    },
    [importBufferAsPdf]
  );

  const handleLoadSamplePdf = useCallback(async () => {
    const sample = generateSampleStudyPdf();
    await importBufferAsPdf(sample.name, sample.buffer, null);
  }, [importBufferAsPdf]);

  // --- Deck Handlers ---
  const handleCreateDeck = useCallback(async (name: string, parentId: string | null = null) => {
    const created = await createDeck(name, parentId);
    setDecks((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
    return created;
  }, []);

  const handleUpdateDeck = useCallback(
    async (id: string, name: string, parentId: string | null) => {
      const updated = await updateDeck(id, { name, parentId });
      if (updated) {
        setDecks((prev) =>
          prev
            .map((d) => (d.id === id ? updated : d))
            .sort((a, b) => a.name.localeCompare(b.name))
        );
      }
    },
    []
  );

  const handleUpdateDeckOptions = useCallback(
    async (deckId: string, options: DeckStudyOptions | null) => {
      const updated = await updateDeck(deckId, { options });
      if (updated) {
        setDecks((prev) => prev.map((d) => (d.id === deckId ? updated : d)));
      }
    },
    []
  );

  const handleToggleDeckLock = useCallback(async (deck: Deck) => {
    const updated = await toggleDeckDeleteLock(deck.id, !deck.deleteLocked);
    if (updated) {
      setDecks((prev) => prev.map((d) => (d.id === deck.id ? updated : d)));
    }
  }, []);

  const handleDeleteDeck = useCallback(
    async (deckId: string) => {
      await deleteDeckById(deckId);
      await refreshVault();
    },
    [refreshVault]
  );

  // --- Temporary Source Document Handlers ---
  const handleClearPdf = useCallback(async (pdfId: string) => {
    await discardSourcePdf(pdfId);
    setPdfs((prev) => prev.filter((item) => item.id !== pdfId));
  }, []);

  const handleDoneSlicingPdf = useCallback(
    async (pdfId: string) => {
      await discardSourcePdf(pdfId);
      setPdfs((prev) => prev.filter((item) => item.id !== pdfId));
      await refreshVault();
      setView({ kind: 'hub', tab: 'decks' });
    },
    [refreshVault]
  );

  // --- Topic & Per-Mask FSRS-5 Handlers ---
  const handleRenameTopic = useCallback(async (topicId: string, newTitle: string) => {
    const clean = newTitle.trim();
    if (!clean) return;
    const updated = await updateTopicData(topicId, { title: clean });
    if (updated) {
      setTopics((prev) => prev.map((item) => (item.id === topicId ? updated : item)));
    }
  }, []);

  const handleAssignTopicDeck = useCallback(async (topicId: string, deckId: string | null) => {
    const updated = await updateTopicData(topicId, { deckId });
    if (updated) {
      setTopics((prev) => prev.map((item) => (item.id === topicId ? updated : item)));
      const updatedMasks = await listMaskCards();
      setMaskCards(updatedMasks);
    }
  }, []);

  const handleToggleTopicLock = useCallback(async (topic: TopicSlice) => {
    const updated = await toggleTopicDeleteLock(topic.id, !topic.deleteLocked);
    if (updated) {
      setTopics((prev) => prev.map((item) => (item.id === topic.id ? updated : item)));
    }
  }, []);

  const handleResetMaskCardProgress = useCallback(async (maskId: string) => {
    const updated = await resetMaskCardProgress(maskId);
    if (updated) {
      setMaskCards((prev) => prev.map((item) => (item.id === maskId ? updated : item)));
    }
  }, []);

  const handleDeleteMaskCard = useCallback(async (maskId: string) => {
    const { updatedTopic } = await deleteMaskCardById(maskId);
    if (updatedTopic) {
      setTopics((prev) => prev.map((item) => (item.id === updatedTopic.id ? updatedTopic : item)));
    }
    const updatedMasks = await listMaskCards();
    setMaskCards(updatedMasks);
  }, []);

  const handleDeleteTopic = useCallback(async (topicId: string) => {
    await deleteTopicById(topicId);
    setTopics((prev) => prev.filter((item) => item.id !== topicId));
    setMaskCards((prev) => prev.filter((item) => item.topicId !== topicId));
  }, []);

  if (bootLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#0f0a19] text-purple-200">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-pink-500" />
          <p className="text-sm font-medium">Loading Second Quest...</p>
        </div>
      </div>
    );
  }

  let content: React.ReactNode;

  if (view.kind === 'reader') {
    content = (
      <PdfReaderView
        pdfId={view.pdfId}
        defaultDeckId={view.defaultDeckId ?? null}
        decks={decks}
        onCreateDeck={handleCreateDeck}
        onDoneSlicing={handleDoneSlicingPdf}
        onOpenTopic={(topicId, mode) => {
          refreshVault();
          setView({
            kind: 'topic',
            topicId,
            initialMode: mode,
            returnTo: { kind: 'reader', pdfId: view.pdfId, defaultDeckId: view.defaultDeckId },
          });
        }}
      />
    );
  } else if (view.kind === 'study') {
    const isCustomDrill = Boolean(view.customMaskIds && view.customMaskIds.length > 0);
    content = (
      <StudySessionView
        deckId={view.deckId}
        topicId={view.topicId}
        customMaskIds={view.customMaskIds}
        customTitle={view.customTitle}
        isBossRush={view.isBossRush}
        xpMultiplier={view.xpMultiplier}
        decks={decks}
        allTopics={topics}
        allMaskCards={maskCards}
        reviewLogs={reviewLogs}
        settings={settings}
        onMaskCardReviewed={(updated, log) => {
          setMaskCards((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
          setReviewLogs((prevLogs) => {
            const nextLogs = [...prevLogs, log];
            // Personal Retention Auto-Calibration every 20 logged reviews
            setSettings((prevSettings) => {
              const calibration = computePersonalCalibrationUpdate(nextLogs, prevSettings);
              if (!calibration) return prevSettings;
              const patch: Partial<AppSettings> = {
                personalPaceFactor: calibration.personalPaceFactor,
                lastCalibratedReviewCount: calibration.lastCalibratedReviewCount,
                lastCalibratedActualRetention: calibration.actualRetention,
              };
              saveAppSettings(patch).catch(() => {});
              return normalizeAppSettings({ ...prevSettings, ...patch });
            });
            return nextLogs;
          });
        }}
        onMaskCardUndone={(restored, removedLogId) => {
          setMaskCards((prev) => prev.map((item) => (item.id === restored.id ? restored : item)));
          setReviewLogs((prev) => prev.filter((item) => item.id !== removedLogId));
        }}
        onSeasonXpDelta={handleSeasonXpDelta}
        onToggleSoundMuted={handleToggleSoundMuted}
        onEditMasks={(topicId) => {
          setView({
            kind: 'topic',
            topicId,
            initialMode: 'edit',
            returnTo: view,
          });
        }}
        onExit={() => {
          refreshVault();
          setView({ kind: 'hub', tab: isCustomDrill ? 'analytics' : 'decks' });
        }}
      />
    );
  } else if (view.kind === 'topic') {
    content = (
      <TopicWorkspaceView
        topicId={view.topicId}
        initialMode={view.initialMode}
        onBack={() => {
          refreshVault();
          setView(view.returnTo ?? { kind: 'hub', tab: 'decks' });
        }}
        onTopicUpdated={(updated) => {
          setTopics((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
          listMaskCards()
            .then(setMaskCards)
            .catch(() => {});
        }}
      />
    );
  } else {
    content = (
      <QuestHubView
        initialTab={view.tab ?? 'decks'}
        pdfs={pdfs}
        topics={topics}
        maskCards={maskCards}
        decks={decks}
        reviewLogs={reviewLogs}
        settings={settings}
        dailyRank={dailyRank}
        importing={importing}
        importError={importError}
        onImportPdfFile={handleImportPdfFile}
        onLoadSamplePdf={handleLoadSamplePdf}
        onOpenPdf={(pdfId, targetDeckId = null) =>
          setView({ kind: 'reader', pdfId, defaultDeckId: targetDeckId })
        }
        onOpenTopic={(topicId, mode, fromTab) =>
          setView({
            kind: 'topic',
            topicId,
            initialMode: mode,
            returnTo: { kind: 'hub', tab: fromTab },
          })
        }
        onStudyDeck={(deckId) => setView({ kind: 'study', deckId })}
        onStudyTopic={(topic) =>
          setView({
            kind: 'study',
            deckId: topic.deckId ?? null,
            topicId: topic.id,
            customTitle: topic.title,
          })
        }
        onDrillWeakCards={(maskIds) =>
          setView({
            kind: 'study',
            deckId: null,
            customMaskIds: maskIds,
            customTitle: 'Weak Topics Drill',
          })
        }
        onStartBossRush={(maskIds) =>
          setView({
            kind: 'study',
            deckId: null,
            customMaskIds: maskIds,
            customTitle: 'Boss Rush',
            isBossRush: true,
            xpMultiplier: 2,
          })
        }
        onCreateDeck={handleCreateDeck}
        onUpdateDeck={handleUpdateDeck}
        onUpdateDeckOptions={handleUpdateDeckOptions}
        onToggleDeckLock={handleToggleDeckLock}
        onDeleteDeck={handleDeleteDeck}
        onClearPdf={handleClearPdf}
        onRenameTopic={handleRenameTopic}
        onAssignTopicDeck={handleAssignTopicDeck}
        onToggleTopicLock={handleToggleTopicLock}
        onResetMaskCardProgress={handleResetMaskCardProgress}
        onDeleteMaskCard={handleDeleteMaskCard}
        onDeleteTopic={handleDeleteTopic}
        onUpdateSettings={handleUpdateSettings}
        onToggleFreezeMode={handleToggleFreezeMode}
        onBackupRestored={refreshVault}
      />
    );
  }

  return (
    <div className="sq-app-shell relative min-h-screen">
      {/* Heroic Grandmaster Ambient Starlight Particle Layer */}
      {activeRankTheme.hasStarlightParticles && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
        >
          {HEROIC_STARLIGHT_PARTICLES.map((p, idx) => (
            <span
              key={idx}
              className="animate-starlight-drift absolute rounded-full"
              style={
                {
                  top: p.top,
                  left: p.left,
                  width: `${p.size}px`,
                  height: `${p.size}px`,
                  backgroundColor: p.color,
                  boxShadow: `0 0 ${p.size * 4}px ${p.color}`,
                  '--star-dur': p.dur,
                  '--star-delay': p.delay,
                } as React.CSSProperties
              }
            />
          ))}
        </div>
      )}

      <div className="relative z-10">{content}</div>
      <OfflineIndicator />
    </div>
  );
}
