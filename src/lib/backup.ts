import type {
  AppSettings,
  Deck,
  FsrsCardState,
  MaskCard,
  OcclusionMask,
  ReviewLog,
  TopicSlice,
} from '../types/models';
import {
  bulkRestoreBackupData,
  getAppSettings,
  listDecks,
  listMaskCards,
  listReviewLogs,
  listTopics,
} from './db';
import {
  createInitialFsrsState,
  createInitialMaskCard,
  normalizeAppSettings,
  normalizeDeckStudyOptions,
} from './fsrs';

interface SerializedTopicSlice {
  id: string;
  pdfId: string;
  pdfName: string;
  deckId: string | null;
  title: string;
  startPage: number;
  startYRatio: number;
  endPage: number;
  endYRatio: number;
  imageWidth: number;
  imageHeight: number;
  imageDataUrl: string;
  masks: OcclusionMask[];
  fsrs: FsrsCardState;
  createdAt: number;
  updatedAt: number;
  deleteLocked: boolean;
}

export interface SecondQuestBackupPayload {
  app: 'Second Quest';
  schemaVersion: 2;
  exportedAt: number;
  settings: AppSettings;
  decks: Deck[];
  topics: SerializedTopicSlice[];
  maskCards: MaskCard[];
  reviewLogs: ReviewLog[];
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to encode topic card image.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read topic card image blob.'));
    reader.readAsDataURL(blob);
  });
}

function dataUrlToBlob(dataUrl: string): Blob {
  const match = /^data:([^;,]+)?(;base64)?,(.*)$/.exec(dataUrl);
  if (!match) {
    throw new Error('Invalid image data inside backup file.');
  }
  const mime = match[1] || 'image/webp';
  const isBase64 = Boolean(match[2]);
  const raw = match[3] || '';

  if (isBase64) {
    const binary = atob(raw);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  }
  return new Blob([decodeURIComponent(raw)], { type: mime });
}

/**
 * Exports all Decks, sliced Topic Cards (images + occlusion masks), individual MaskCards
 * with their FSRS-5 memory states, Review Logs, and Global Pace settings to `.json`.
 */
export async function exportSecondQuestBackup(): Promise<{
  filename: string;
  deckCount: number;
  topicCount: number;
  maskCardCount: number;
  logCount: number;
}> {
  const [settings, decks, topics, maskCards, reviewLogs] = await Promise.all([
    getAppSettings(),
    listDecks(),
    listTopics(),
    listMaskCards(),
    listReviewLogs(),
  ]);

  const serializedTopics: SerializedTopicSlice[] = [];
  for (const topic of topics) {
    const imageDataUrl = await blobToDataUrl(topic.imageBlob);
    serializedTopics.push({
      id: topic.id,
      pdfId: topic.pdfId,
      pdfName: topic.pdfName,
      deckId: topic.deckId ?? null,
      title: topic.title,
      startPage: topic.startPage,
      startYRatio: topic.startYRatio,
      endPage: topic.endPage,
      endYRatio: topic.endYRatio,
      imageWidth: topic.imageWidth,
      imageHeight: topic.imageHeight,
      imageDataUrl,
      masks: topic.masks,
      fsrs: topic.fsrs ?? createInitialFsrsState(topic.createdAt),
      createdAt: topic.createdAt,
      updatedAt: topic.updatedAt,
      deleteLocked: topic.deleteLocked,
    });
  }

  const payload: SecondQuestBackupPayload = {
    app: 'Second Quest',
    schemaVersion: 2,
    exportedAt: Date.now(),
    settings,
    decks,
    topics: serializedTopics,
    maskCards,
    reviewLogs,
  };

  const jsonString = JSON.stringify(payload);
  const blob = new Blob([jsonString], { type: 'application/json' });
  const url = URL.createObjectURL(blob);

  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = `second-quest-backup-${dateStamp}.json`;

  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);

  return {
    filename,
    deckCount: decks.length,
    topicCount: serializedTopics.length,
    maskCardCount: maskCards.length,
    logCount: reviewLogs.length,
  };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Validates and imports a Second Quest JSON backup (v1 or v2) cleanly into IndexedDB.
 */
export async function importSecondQuestBackup(file: File): Promise<{
  deckCount: number;
  topicCount: number;
  maskCardCount: number;
  logCount: number;
}> {
  const text = await file.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('This file is not valid JSON.');
  }

  if (!isRecord(parsed) || parsed.app !== 'Second Quest') {
    throw new Error('Unrecognized backup format. Please select a Second Quest (.json) export.');
  }

  const rawDecks = Array.isArray(parsed.decks) ? parsed.decks : [];
  const rawTopics = Array.isArray(parsed.topics) ? parsed.topics : [];
  const rawMaskCards = Array.isArray(parsed.maskCards) ? parsed.maskCards : [];
  const rawLogs = Array.isArray(parsed.reviewLogs) ? parsed.reviewLogs : [];

  const decks: Deck[] = rawDecks
    .filter(isRecord)
    .filter((d) => typeof d.id === 'string' && typeof d.name === 'string')
    .map((d) => ({
      id: String(d.id),
      name: String(d.name),
      parentId: typeof d.parentId === 'string' ? d.parentId : null,
      createdAt: typeof d.createdAt === 'number' ? d.createdAt : Date.now(),
      updatedAt: typeof d.updatedAt === 'number' ? d.updatedAt : Date.now(),
      deleteLocked: typeof d.deleteLocked === 'boolean' ? d.deleteLocked : true,
      options: isRecord(d.options)
        ? normalizeDeckStudyOptions(d.options as Deck['options'])
        : undefined,
    }));

  const topics: TopicSlice[] = [];
  for (const raw of rawTopics) {
    if (!isRecord(raw)) continue;
    if (typeof raw.id !== 'string' || typeof raw.title !== 'string') continue;
    if (typeof raw.imageDataUrl !== 'string' || !raw.imageDataUrl.startsWith('data:image/')) {
      continue;
    }

    const imageBlob = dataUrlToBlob(raw.imageDataUrl);
    const masks = Array.isArray(raw.masks) ? (raw.masks as OcclusionMask[]) : [];
    const createdAt = typeof raw.createdAt === 'number' ? raw.createdAt : Date.now();
    const fsrs: FsrsCardState = isRecord(raw.fsrs)
      ? {
          state:
            raw.fsrs.state === 'new' ||
            raw.fsrs.state === 'learning' ||
            raw.fsrs.state === 'review' ||
            raw.fsrs.state === 'relearning'
              ? raw.fsrs.state
              : 'new',
          stability: typeof raw.fsrs.stability === 'number' ? raw.fsrs.stability : 0,
          difficulty: typeof raw.fsrs.difficulty === 'number' ? raw.fsrs.difficulty : 0,
          retrievability:
            typeof raw.fsrs.retrievability === 'number' ? raw.fsrs.retrievability : undefined,
          elapsedDays: typeof raw.fsrs.elapsedDays === 'number' ? raw.fsrs.elapsedDays : 0,
          scheduledDays: typeof raw.fsrs.scheduledDays === 'number' ? raw.fsrs.scheduledDays : 0,
          reps: typeof raw.fsrs.reps === 'number' ? raw.fsrs.reps : 0,
          lapses: typeof raw.fsrs.lapses === 'number' ? raw.fsrs.lapses : 0,
          stepIndex: typeof raw.fsrs.stepIndex === 'number' ? raw.fsrs.stepIndex : 0,
          lastReviewAt:
            typeof raw.fsrs.lastReviewAt === 'number' ? raw.fsrs.lastReviewAt : null,
          dueAt: typeof raw.fsrs.dueAt === 'number' ? raw.fsrs.dueAt : createdAt,
        }
      : createInitialFsrsState(createdAt);

    topics.push({
      id: raw.id,
      pdfId: typeof raw.pdfId === 'string' ? raw.pdfId : 'imported',
      pdfName: typeof raw.pdfName === 'string' ? raw.pdfName : 'Imported Topic',
      deckId: typeof raw.deckId === 'string' ? raw.deckId : null,
      title: raw.title,
      startPage: typeof raw.startPage === 'number' ? raw.startPage : 1,
      startYRatio: typeof raw.startYRatio === 'number' ? raw.startYRatio : 0,
      endPage: typeof raw.endPage === 'number' ? raw.endPage : 1,
      endYRatio: typeof raw.endYRatio === 'number' ? raw.endYRatio : 1,
      imageBlob,
      imageWidth: typeof raw.imageWidth === 'number' ? raw.imageWidth : 800,
      imageHeight: typeof raw.imageHeight === 'number' ? raw.imageHeight : 600,
      masks,
      fsrs,
      createdAt,
      updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
      deleteLocked: typeof raw.deleteLocked === 'boolean' ? raw.deleteLocked : true,
    });
  }

  let maskCards: MaskCard[] = rawMaskCards
    .filter(isRecord)
    .filter((c) => typeof c.id === 'string' && typeof c.topicId === 'string')
    .map((c) => {
      const createdAt = typeof c.createdAt === 'number' ? c.createdAt : Date.now();
      return {
        id: String(c.id),
        topicId: String(c.topicId),
        deckId: typeof c.deckId === 'string' ? c.deckId : null,
        maskIndex: typeof c.maskIndex === 'number' ? c.maskIndex : 1,
        state:
          c.state === 'new' ||
          c.state === 'learning' ||
          c.state === 'review' ||
          c.state === 'relearning'
            ? c.state
            : 'new',
        stability: typeof c.stability === 'number' ? c.stability : 0,
        difficulty: typeof c.difficulty === 'number' ? c.difficulty : 0,
        retrievability: typeof c.retrievability === 'number' ? c.retrievability : 1,
        lapses: typeof c.lapses === 'number' ? c.lapses : 0,
        reps: typeof c.reps === 'number' ? c.reps : 0,
        stepIndex: typeof c.stepIndex === 'number' ? c.stepIndex : 0,
        elapsedDays: typeof c.elapsedDays === 'number' ? c.elapsedDays : 0,
        scheduledDays: typeof c.scheduledDays === 'number' ? c.scheduledDays : 0,
        lastReviewAt: typeof c.lastReviewAt === 'number' ? c.lastReviewAt : null,
        dueTimestamp: typeof c.dueTimestamp === 'number' ? c.dueTimestamp : createdAt,
        createdAt,
        updatedAt: typeof c.updatedAt === 'number' ? c.updatedAt : Date.now(),
      };
    });

  // Backwards-compatible v1 backup fallback: synthesize MaskCards from imported topics' masks
  if (maskCards.length === 0) {
    maskCards = topics.flatMap((topic) =>
      topic.masks.map((mask, idx) =>
        createInitialMaskCard({
          id: mask.id,
          topicId: topic.id,
          deckId: topic.deckId ?? null,
          maskIndex: idx + 1,
          now: topic.createdAt,
        })
      )
    );
  }

  const reviewLogs: ReviewLog[] = rawLogs
    .filter(isRecord)
    .filter((l) => typeof l.id === 'string' && typeof l.topicId === 'string')
    .map((l) => {
      const cardId =
        typeof l.cardId === 'string'
          ? l.cardId
          : typeof l.maskId === 'string'
          ? l.maskId
          : String(l.topicId);
      const prevS =
        typeof l.previousStability === 'number'
          ? l.previousStability
          : typeof l.stabilityBefore === 'number'
          ? l.stabilityBefore
          : 0;
      const nextS =
        typeof l.newStability === 'number'
          ? l.newStability
          : typeof l.stabilityAfter === 'number'
          ? l.stabilityAfter
          : 0;
      const prevD =
        typeof l.previousDifficulty === 'number'
          ? l.previousDifficulty
          : typeof l.difficultyBefore === 'number'
          ? l.difficultyBefore
          : 0;
      const nextD =
        typeof l.newDifficulty === 'number'
          ? l.newDifficulty
          : typeof l.difficultyAfter === 'number'
          ? l.difficultyAfter
          : 0;
      const responseTimeMs =
        typeof l.responseTimeMs === 'number'
          ? l.responseTimeMs
          : typeof l.durationMs === 'number'
          ? l.durationMs
          : 0;

      return {
        id: String(l.id),
        cardId,
        topicId: String(l.topicId),
        maskId: typeof l.maskId === 'string' ? l.maskId : cardId,
        maskIndex: typeof l.maskIndex === 'number' ? l.maskIndex : undefined,
        deckId: typeof l.deckId === 'string' ? l.deckId : null,
        rating: l.rating === 1 || l.rating === 2 || l.rating === 3 || l.rating === 4 ? l.rating : 3,
        stateBefore:
          l.stateBefore === 'new' ||
          l.stateBefore === 'learning' ||
          l.stateBefore === 'review' ||
          l.stateBefore === 'relearning'
            ? l.stateBefore
            : 'new',
        previousStability: prevS,
        newStability: nextS,
        previousDifficulty: prevD,
        newDifficulty: nextD,
        stabilityBefore: prevS,
        difficultyBefore: prevD,
        stabilityAfter: nextS,
        difficultyAfter: nextD,
        elapsedDays: typeof l.elapsedDays === 'number' ? l.elapsedDays : 0,
        scheduledDays: typeof l.scheduledDays === 'number' ? l.scheduledDays : 0,
        predictedRetrievability:
          typeof l.predictedRetrievability === 'number' ? l.predictedRetrievability : 1,
        recalled: typeof l.recalled === 'boolean' ? l.recalled : true,
        responseTimeMs,
        durationMs: typeof l.durationMs === 'number' ? l.durationMs : undefined,
        reviewedAt: typeof l.reviewedAt === 'number' ? l.reviewedAt : Date.now(),
      };
    });

  const settings: AppSettings | undefined = isRecord(parsed.settings)
    ? normalizeAppSettings(parsed.settings as Partial<AppSettings>)
    : undefined;

  await bulkRestoreBackupData({
    settings,
    decks,
    topics,
    maskCards,
    reviewLogs,
    isLegacyV1Backup: parsed.schemaVersion !== 2 || maskCards.length === 0,
  });

  return {
    deckCount: decks.length,
    topicCount: topics.length,
    maskCardCount: maskCards.length,
    logCount: reviewLogs.length,
  };
}
