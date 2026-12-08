import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  AppSettings,
  Deck,
  DeckStudyOptions,
  FsrsCardState,
  MaskCard,
  OcclusionMask,
  PdfRecord,
  ReviewLog,
  TopicSlice,
} from '../types/models';
import {
  createInitialFsrsState,
  createInitialMaskCard,
  normalizeAppSettings,
  normalizeDeckStudyOptions,
  normalizeTopicMasks,
} from './fsrs';

interface SecondQuestDB extends DBSchema {
  pdfs: {
    key: string;
    value: PdfRecord;
    indexes: { 'by-opened': number };
  };
  pdfFiles: {
    key: string;
    value: {
      id: string;
      data: ArrayBuffer;
    };
  };
  topics: {
    key: string;
    value: TopicSlice;
    indexes: {
      'by-pdf': string;
      'by-created': number;
      'by-deck': string;
    };
  };
  maskCards: {
    key: string;
    value: MaskCard;
    indexes: {
      'by-topic': string;
      'by-deck': string;
      'by-due': number;
    };
  };
  decks: {
    key: string;
    value: Deck;
    indexes: { 'by-parent': string };
  };
  settings: {
    key: 'global';
    value: AppSettings;
  };
  reviewLogs: {
    key: string;
    value: ReviewLog;
    indexes: {
      'by-topic': string;
      'by-reviewedAt': number;
    };
  };
}

// Keep existing DB name so Shift 1, Shift 2, and Shift 3 saved PDFs, Decks, and Topic Slices migrate seamlessly
const DB_NAME = 'questslice-db';
const DB_VERSION = 4;

let dbPromise: Promise<IDBPDatabase<SecondQuestDB>> | null = null;

function getDb(): Promise<IDBPDatabase<SecondQuestDB>> {
  if (!dbPromise) {
    dbPromise = openDB<SecondQuestDB>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion, _newVersion, tx) {
        if (oldVersion < 1) {
          if (!db.objectStoreNames.contains('pdfs')) {
            const pdfStore = db.createObjectStore('pdfs', { keyPath: 'id' });
            pdfStore.createIndex('by-opened', 'lastOpenedAt');
          }
          if (!db.objectStoreNames.contains('pdfFiles')) {
            db.createObjectStore('pdfFiles', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('topics')) {
            const topicStore = db.createObjectStore('topics', { keyPath: 'id' });
            topicStore.createIndex('by-pdf', 'pdfId');
            topicStore.createIndex('by-created', 'createdAt');
            topicStore.createIndex('by-deck', 'deckId');
          }
        }
        if (oldVersion < 2) {
          if (db.objectStoreNames.contains('topics')) {
            const topicStore = tx.objectStore('topics');
            if (!topicStore.indexNames.contains('by-deck')) {
              topicStore.createIndex('by-deck', 'deckId');
            }
          }
          if (!db.objectStoreNames.contains('decks')) {
            const deckStore = db.createObjectStore('decks', { keyPath: 'id' });
            deckStore.createIndex('by-parent', 'parentId');
          }
          if (!db.objectStoreNames.contains('settings')) {
            db.createObjectStore('settings', { keyPath: 'key' });
          }
        }
        if (oldVersion < 3) {
          if (!db.objectStoreNames.contains('reviewLogs')) {
            const logStore = db.createObjectStore('reviewLogs', { keyPath: 'id' });
            logStore.createIndex('by-topic', 'topicId');
            logStore.createIndex('by-reviewedAt', 'reviewedAt');
          }
        }
        if (oldVersion < 4) {
          if (!db.objectStoreNames.contains('maskCards')) {
            const maskStore = db.createObjectStore('maskCards', { keyPath: 'id' });
            maskStore.createIndex('by-topic', 'topicId');
            maskStore.createIndex('by-deck', 'deckId');
            maskStore.createIndex('by-due', 'dueTimestamp');
          }
        }
      },
    });
  }
  return dbPromise;
}

export function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeTopic(topic: TopicSlice): TopicSlice {
  return {
    ...topic,
    deckId: topic.deckId ?? null,
    masks: normalizeTopicMasks(topic.masks ?? [], topic.imageWidth, topic.imageHeight),
    fsrs: topic.fsrs ?? createInitialFsrsState(topic.createdAt),
  };
}

function normalizeMaskCard(card: MaskCard): MaskCard {
  return {
    ...card,
    deckId: card.deckId ?? null,
    stepIndex: typeof card.stepIndex === 'number' ? card.stepIndex : 0,
    retrievability: typeof card.retrievability === 'number' ? card.retrievability : 1,
  };
}

/**
 * Keeps the `maskCards` store strictly in sync with a single parent TopicSlice's masks.
 * - Creates a fresh New `MaskCard` for any newly drawn mask.
 * - Preserves existing FSRS-5 state for unchanged masks while updating `maskIndex` & `deckId`.
 * - Removes `MaskCard` records whose mask was deleted from the parent topic.
 */
async function syncMaskCardsForTopic(
  db: IDBPDatabase<SecondQuestDB>,
  topic: TopicSlice
): Promise<MaskCard[]> {
  const tx = db.transaction('maskCards', 'readwrite');
  const store = tx.objectStore('maskCards');
  const existing = await store.index('by-topic').getAll(topic.id);
  const existingById = new Map(existing.map((c) => [c.id, normalizeMaskCard(c)]));

  const activeIds = new Set<string>();
  const now = Date.now();
  const synced: MaskCard[] = [];

  for (let i = 0; i < topic.masks.length; i++) {
    const mask = topic.masks[i];
    const maskIndex = i + 1;
    activeIds.add(mask.id);

    const prev = existingById.get(mask.id);
    if (prev) {
      if (prev.maskIndex !== maskIndex || prev.deckId !== (topic.deckId ?? null)) {
        const updated: MaskCard = {
          ...prev,
          maskIndex,
          deckId: topic.deckId ?? null,
          updatedAt: now,
        };
        await store.put(updated);
        synced.push(updated);
      } else {
        synced.push(prev);
      }
    } else {
      const fresh = createInitialMaskCard({
        id: mask.id,
        topicId: topic.id,
        deckId: topic.deckId ?? null,
        maskIndex,
        now,
      });
      await store.put(fresh);
      synced.push(fresh);
    }
  }

  for (const prev of existing) {
    if (!activeIds.has(prev.id)) {
      await store.delete(prev.id);
    }
  }

  await tx.done;
  return synced;
}

/**
 * Detects legacy 16-day initial Easy jump artifacts (from raw FSRS-5 w[3] = 15.69d)
 * or unreviewed cards carrying a stale multi-day schedule so the one-time migration
 * can cleanly reset them back to New (1m / 6m / 10m / 3d).
 */
function hasLegacy16dInitialSchedule(
  card: Pick<MaskCard, 'state' | 'reps' | 'stability' | 'scheduledDays' | 'dueTimestamp'>,
  _now: number
): boolean {
  // Always reset any unreviewed card (reps === 0) cleanly to fresh New (1m / 6m / 10m / 3d)
  if (card.reps === 0) return true;
  // Reset any first-pass card that received an oversized >3d initial schedule (such as 16d)
  if (card.reps <= 1 && (card.scheduledDays > 3 || card.stability >= 5)) {
    return true;
  }
  return false;
}

/**
 * Automatic one-time migration & integrity pass across all topics and maskCards:
 * 1. Converts any existing Topic-level cards in IndexedDB into individual per-mask MaskCards.
 * 2. On first run (tracked via `perMaskCurveMigrationV3Done` in settings), resets all existing
 *    unreviewed cards and any first-pass oversized (>3d / 16d) schedules back to New (1m / 6m / 10m / 3d).
 * 3. Prunes orphaned MaskCards whose parent TopicSlice or mask no longer exists.
 */
export async function syncAllMaskCards(): Promise<MaskCard[]> {
  const db = await getDb();
  const [topics, existingCards, savedSettings] = await Promise.all([
    db.getAll('topics'),
    db.getAll('maskCards'),
    db.get('settings', 'global'),
  ]);

  const needsOneTimeCurveMigration = !savedSettings?.perMaskCurveMigrationV3Done;

  const existingById = new Map(existingCards.map((c) => [c.id, normalizeMaskCard(c)]));
  const validMaskIds = new Set<string>();
  const toPut: MaskCard[] = [];
  const topicsToResetLegacyFsrs: TopicSlice[] = [];
  const finalCards: MaskCard[] = [];
  const now = Date.now();

  for (const rawTopic of topics) {
    const topic = normalizeTopic(rawTopic);

    // Clean up any legacy 16d initial schedule stored on the parent TopicSlice itself
    if (
      needsOneTimeCurveMigration &&
      topic.fsrs &&
      hasLegacy16dInitialSchedule(
        {
          state: topic.fsrs.state,
          reps: topic.fsrs.reps,
          stability: topic.fsrs.stability,
          scheduledDays: topic.fsrs.scheduledDays,
          dueTimestamp: topic.fsrs.dueAt,
        },
        now
      )
    ) {
      topicsToResetLegacyFsrs.push({
        ...topic,
        fsrs: createInitialFsrsState(now),
        updatedAt: now,
      });
    }

    for (let i = 0; i < topic.masks.length; i++) {
      const mask = topic.masks[i];
      const maskIndex = i + 1;
      validMaskIds.add(mask.id);
      const prev = existingById.get(mask.id);

      if (prev) {
        if (needsOneTimeCurveMigration && hasLegacy16dInitialSchedule(prev, now)) {
          const resetCard = createInitialMaskCard({
            id: mask.id,
            topicId: topic.id,
            deckId: topic.deckId ?? null,
            maskIndex,
            now,
          });
          toPut.push(resetCard);
          finalCards.push(resetCard);
        } else if (
          prev.topicId !== topic.id ||
          prev.deckId !== (topic.deckId ?? null) ||
          prev.maskIndex !== maskIndex
        ) {
          const updated: MaskCard = {
            ...prev,
            topicId: topic.id,
            deckId: topic.deckId ?? null,
            maskIndex,
            updatedAt: now,
          };
          toPut.push(updated);
          finalCards.push(updated);
        } else {
          finalCards.push(prev);
        }
      } else {
        const fresh = createInitialMaskCard({
          id: mask.id,
          topicId: topic.id,
          deckId: topic.deckId ?? null,
          maskIndex,
          now: topic.createdAt || now,
        });
        toPut.push(fresh);
        finalCards.push(fresh);
      }
    }
  }

  const toDelete: string[] = [];
  for (const card of existingCards) {
    if (!validMaskIds.has(card.id)) {
      toDelete.push(card.id);
    }
  }

  if (
    toPut.length > 0 ||
    toDelete.length > 0 ||
    topicsToResetLegacyFsrs.length > 0 ||
    needsOneTimeCurveMigration
  ) {
    const tx = db.transaction(['maskCards', 'topics', 'settings'], 'readwrite');
    const maskStore = tx.objectStore('maskCards');
    const topicStore = tx.objectStore('topics');
    const settingsStore = tx.objectStore('settings');

    for (const card of toPut) {
      await maskStore.put(card);
    }
    for (const id of toDelete) {
      await maskStore.delete(id);
    }
    for (const cleanedTopic of topicsToResetLegacyFsrs) {
      await topicStore.put(cleanedTopic);
    }
    if (needsOneTimeCurveMigration) {
      await settingsStore.put(
        normalizeAppSettings({
          ...savedSettings,
          perMaskCurveMigrationDone: true,
          perMaskCurveMigrationV3Done: true,
        })
      );
    }
    await tx.done;
  }

  return finalCards.sort((a, b) => a.dueTimestamp - b.dueTimestamp);
}

// --- MaskCard Operations (Individual Per-Mask Anki Cards) ---

export async function listMaskCards(): Promise<MaskCard[]> {
  return syncAllMaskCards();
}

export async function updateMaskCard(card: MaskCard): Promise<void> {
  const db = await getDb();
  await db.put('maskCards', normalizeMaskCard(card));
}

/**
 * Shifts the `dueTimestamp` of EVERY single MaskCard in IndexedDB forward by `pausedDurationMs`
 * when turning Freeze / Rest Mode OFF so zero cards pile up while the learner was away.
 */
export async function shiftAllMaskCardDueDates(pausedDurationMs: number): Promise<MaskCard[]> {
  const db = await getDb();
  const safeDelta = Math.max(0, Math.round(pausedDurationMs));
  const now = Date.now();
  const tx = db.transaction('maskCards', 'readwrite');
  const store = tx.objectStore('maskCards');
  const allCards = await store.getAll();
  const updatedCards: MaskCard[] = [];

  for (const rawCard of allCards) {
    const card = normalizeMaskCard(rawCard);
    if (safeDelta <= 0) {
      updatedCards.push(card);
      continue;
    }
    const shifted: MaskCard = {
      ...card,
      dueTimestamp: card.dueTimestamp + safeDelta,
      lastReviewAt:
        card.lastReviewAt !== null
          ? Math.min(now, card.lastReviewAt + safeDelta)
          : null,
      updatedAt: now,
    };
    await store.put(shifted);
    updatedCards.push(shifted);
  }

  await tx.done;
  return updatedCards.sort((a, b) => a.dueTimestamp - b.dueTimestamp);
}

export async function resetMaskCardProgress(maskId: string): Promise<MaskCard | undefined> {
  const db = await getDb();
  const existing = await db.get('maskCards', maskId);
  if (!existing) return undefined;

  const parentTopic = await db.get('topics', existing.topicId);
  if (parentTopic?.deleteLocked) {
    throw new Error('This Topic Slice is protected by Delete-Lock. Unlock it first.');
  }

  const now = Date.now();
  const resetCard = createInitialMaskCard({
    id: existing.id,
    topicId: existing.topicId,
    deckId: existing.deckId ?? null,
    maskIndex: existing.maskIndex,
    now,
  });
  await db.put('maskCards', resetCard);
  return resetCard;
}

export async function deleteMaskCardById(maskId: string): Promise<{ updatedTopic?: TopicSlice }> {
  const db = await getDb();
  const existing = await db.get('maskCards', maskId);
  if (!existing) return {};

  const parentTopic = await db.get('topics', existing.topicId);
  if (parentTopic?.deleteLocked) {
    throw new Error('This Topic Slice is protected by Delete-Lock. Unlock it first.');
  }

  let updatedTopic: TopicSlice | undefined;
  if (parentTopic) {
    const normalized = normalizeTopic(parentTopic);
    const remainingMasks = normalized.masks.filter((m) => m.id !== maskId);
    updatedTopic = {
      ...normalized,
      masks: remainingMasks,
      updatedAt: Date.now(),
    };
    await db.put('topics', updatedTopic);
    await syncMaskCardsForTopic(db, updatedTopic);
  } else {
    await db.delete('maskCards', maskId);
  }

  return { updatedTopic };
}

// --- Settings Operations (Global Pace, Daily Limits, Card Order & Pile-Up Alerts) ---

export async function getAppSettings(): Promise<AppSettings> {
  const db = await getDb();
  const saved = await db.get('settings', 'global');
  return normalizeAppSettings(saved);
}

export async function saveAppSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const db = await getDb();
  const existing = await db.get('settings', 'global');
  const next = normalizeAppSettings({
    ...existing,
    ...patch,
    key: 'global',
  });
  await db.put('settings', next);
  return next;
}

export async function saveGlobalPace(globalPace: number): Promise<AppSettings> {
  return saveAppSettings({ globalPace });
}

function normalizeReviewLog(raw: ReviewLog): ReviewLog {
  const cardId = raw.cardId || raw.maskId || raw.topicId;
  const prevS = typeof raw.previousStability === 'number' ? raw.previousStability : raw.stabilityBefore ?? 0;
  const nextS = typeof raw.newStability === 'number' ? raw.newStability : raw.stabilityAfter ?? 0;
  const prevD = typeof raw.previousDifficulty === 'number' ? raw.previousDifficulty : raw.difficultyBefore ?? 0;
  const nextD = typeof raw.newDifficulty === 'number' ? raw.newDifficulty : raw.difficultyAfter ?? 0;
  const responseTimeMs =
    typeof raw.responseTimeMs === 'number' && Number.isFinite(raw.responseTimeMs)
      ? raw.responseTimeMs
      : typeof raw.durationMs === 'number' && Number.isFinite(raw.durationMs)
      ? raw.durationMs
      : 0;

  return {
    ...raw,
    cardId,
    maskId: raw.maskId ?? cardId,
    previousStability: prevS,
    newStability: nextS,
    previousDifficulty: prevD,
    newDifficulty: nextD,
    stabilityBefore: prevS,
    stabilityAfter: nextS,
    difficultyBefore: prevD,
    difficultyAfter: nextD,
    responseTimeMs,
  };
}

// --- Review Logs Operations (Memory Curve & Self-Tuning FSRS Analytics) ---

export async function listReviewLogs(): Promise<ReviewLog[]> {
  const db = await getDb();
  const items = await db.getAll('reviewLogs');
  return items.map(normalizeReviewLog).sort((a, b) => a.reviewedAt - b.reviewedAt);
}

export async function appendReviewLog(log: ReviewLog): Promise<void> {
  const db = await getDb();
  await db.put('reviewLogs', normalizeReviewLog(log));
}

export async function deleteReviewLogById(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('reviewLogs', id);
}

// --- Deck Operations (Manual Multi-Deck & Nested Sub-Decks) ---

export async function listDecks(): Promise<Deck[]> {
  const db = await getDb();
  const items = await db.getAll('decks');
  return items.sort((a, b) => a.name.localeCompare(b.name));
}

export async function createDeck(name: string, parentId: string | null = null): Promise<Deck> {
  const db = await getDb();
  const now = Date.now();
  const deck: Deck = {
    id: createId(),
    name: name.trim(),
    parentId,
    createdAt: now,
    updatedAt: now,
    deleteLocked: true,
  };
  await db.put('decks', deck);
  return deck;
}

export async function updateDeck(
  id: string,
  updates: { name?: string; parentId?: string | null; options?: DeckStudyOptions | null }
): Promise<Deck | undefined> {
  const db = await getDb();
  const existing = await db.get('decks', id);
  if (!existing) return undefined;
  const nextOptions =
    updates.options === undefined
      ? existing.options
      : normalizeDeckStudyOptions(updates.options);
  const updated: Deck = {
    ...existing,
    name: updates.name !== undefined ? updates.name.trim() || existing.name : existing.name,
    parentId: updates.parentId !== undefined ? updates.parentId : existing.parentId,
    options: nextOptions,
    updatedAt: Date.now(),
  };
  await db.put('decks', updated);
  return updated;
}

export async function toggleDeckDeleteLock(id: string, locked: boolean): Promise<Deck | undefined> {
  const db = await getDb();
  const existing = await db.get('decks', id);
  if (!existing) return undefined;
  const updated: Deck = { ...existing, deleteLocked: locked };
  await db.put('decks', updated);
  return updated;
}

export async function deleteDeckById(id: string): Promise<void> {
  const db = await getDb();
  const existing = await db.get('decks', id);
  if (!existing) return;
  if (existing.deleteLocked) {
    throw new Error('This Deck is protected by Delete-Lock. Unlock it first.');
  }

  const now = Date.now();
  const tx = db.transaction(['decks', 'topics', 'maskCards'], 'readwrite');
  const deckStore = tx.objectStore('decks');
  const topicStore = tx.objectStore('topics');
  const maskStore = tx.objectStore('maskCards');

  const allDecks = await deckStore.getAll();
  for (const child of allDecks) {
    if (child.parentId === id) {
      await deckStore.put({ ...child, parentId: existing.parentId, updatedAt: now });
    }
  }

  const allTopics = await topicStore.getAll();
  for (const t of allTopics) {
    if (t.deckId === id) {
      await topicStore.put({ ...t, deckId: null, updatedAt: now });
    }
  }

  const allMasks = await maskStore.getAll();
  for (const m of allMasks) {
    if (m.deckId === id) {
      await maskStore.put({ ...m, deckId: null, updatedAt: now });
    }
  }

  await deckStore.delete(id);
  await tx.done;
}

// --- PDF Library Operations ---

export async function listPdfs(): Promise<PdfRecord[]> {
  const db = await getDb();
  const records = await db.getAll('pdfs');
  return records.sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
}

export async function getPdfMeta(id: string): Promise<PdfRecord | undefined> {
  const db = await getDb();
  return db.get('pdfs', id);
}

export async function getPdfBytes(id: string): Promise<ArrayBuffer | undefined> {
  const db = await getDb();
  const record = await db.get('pdfFiles', id);
  return record?.data;
}

export async function saveNewPdf(meta: PdfRecord, buffer: ArrayBuffer): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['pdfs', 'pdfFiles'], 'readwrite');
  const copy = buffer.slice(0);
  await Promise.all([
    tx.objectStore('pdfs').put(meta),
    tx.objectStore('pdfFiles').put({ id: meta.id, data: copy }),
    tx.done,
  ]);
}

export async function updatePdfScrollState(
  id: string,
  state: {
    lastScrollTop: number;
    lastPage: number;
    lastPageOffsetRatio: number;
    lastZoom: number;
  }
): Promise<void> {
  const db = await getDb();
  const existing = await db.get('pdfs', id);
  if (!existing) return;
  await db.put('pdfs', {
    ...existing,
    lastScrollTop: state.lastScrollTop,
    lastPage: state.lastPage,
    lastPageOffsetRatio: state.lastPageOffsetRatio,
    lastZoom: state.lastZoom,
    lastOpenedAt: Date.now(),
  });
}

export async function togglePdfDeleteLock(id: string, locked: boolean): Promise<PdfRecord | undefined> {
  const db = await getDb();
  const existing = await db.get('pdfs', id);
  if (!existing) return undefined;
  const updated: PdfRecord = { ...existing, deleteLocked: locked };
  await db.put('pdfs', updated);
  return updated;
}

export async function deletePdfById(id: string): Promise<void> {
  const db = await getDb();
  const existing = await db.get('pdfs', id);
  if (!existing) return;
  if (existing.deleteLocked) {
    throw new Error('This PDF is protected by Delete-Lock. Unlock it first.');
  }
  const tx = db.transaction(['pdfs', 'pdfFiles'], 'readwrite');
  await Promise.all([
    tx.objectStore('pdfs').delete(id),
    tx.objectStore('pdfFiles').delete(id),
    tx.done,
  ]);
}

/**
 * Discards a temporary raw source PDF from IndexedDB (`pdfs` + `pdfFiles`)
 * while leaving all saved Topic Slice images and Mask Cards completely intact.
 */
export async function discardSourcePdf(id: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['pdfs', 'pdfFiles'], 'readwrite');
  await Promise.all([
    tx.objectStore('pdfs').delete(id),
    tx.objectStore('pdfFiles').delete(id),
    tx.done,
  ]);
}

// --- Topic Slice Operations ---

export async function listTopics(): Promise<TopicSlice[]> {
  const db = await getDb();
  const items = await db.getAll('topics');
  return items.map(normalizeTopic).sort((a, b) => b.createdAt - a.createdAt);
}

export async function listTopicsByPdf(pdfId: string): Promise<TopicSlice[]> {
  const db = await getDb();
  const items = await db.getAllFromIndex('topics', 'by-pdf', pdfId);
  return items.map(normalizeTopic).sort((a, b) => b.createdAt - a.createdAt);
}

export async function getTopic(id: string): Promise<TopicSlice | undefined> {
  const db = await getDb();
  const item = await db.get('topics', id);
  return item ? normalizeTopic(item) : undefined;
}

export async function saveTopic(topic: TopicSlice): Promise<void> {
  const db = await getDb();
  const normalized = normalizeTopic(topic);
  await db.put('topics', normalized);
  await syncMaskCardsForTopic(db, normalized);
}

export async function updateTopicData(
  id: string,
  updates: {
    masks?: OcclusionMask[];
    title?: string;
    deckId?: string | null;
    fsrs?: FsrsCardState;
  }
): Promise<TopicSlice | undefined> {
  const db = await getDb();
  const existing = await db.get('topics', id);
  if (!existing) return undefined;
  const normalized = normalizeTopic(existing);
  const updated: TopicSlice = {
    ...normalized,
    masks: updates.masks
      ? normalizeTopicMasks(updates.masks, normalized.imageWidth, normalized.imageHeight)
      : normalized.masks,
    title: updates.title !== undefined ? updates.title : normalized.title,
    deckId: updates.deckId !== undefined ? updates.deckId : normalized.deckId,
    fsrs: updates.fsrs ?? normalized.fsrs,
    updatedAt: Date.now(),
  };
  await db.put('topics', updated);
  await syncMaskCardsForTopic(db, updated);
  return updated;
}

export async function toggleTopicDeleteLock(id: string, locked: boolean): Promise<TopicSlice | undefined> {
  const db = await getDb();
  const existing = await db.get('topics', id);
  if (!existing) return undefined;
  const updated: TopicSlice = { ...normalizeTopic(existing), deleteLocked: locked };
  await db.put('topics', updated);
  return updated;
}

export async function deleteTopicById(id: string): Promise<void> {
  const db = await getDb();
  const existing = await db.get('topics', id);
  if (!existing) return;
  if (existing.deleteLocked) {
    throw new Error('This Topic Slice is protected by Delete-Lock. Unlock it first.');
  }
  const tx = db.transaction(['topics', 'maskCards'], 'readwrite');
  const maskStore = tx.objectStore('maskCards');
  const linkedMasks = await maskStore.index('by-topic').getAll(id);
  for (const card of linkedMasks) {
    await maskStore.delete(card.id);
  }
  await tx.objectStore('topics').delete(id);
  await tx.done;
}

// --- Bulk Restore Helper (JSON Backup Import) ---

export async function bulkRestoreBackupData(payload: {
  settings?: AppSettings;
  decks: Deck[];
  topics: TopicSlice[];
  maskCards?: MaskCard[];
  reviewLogs: ReviewLog[];
  isLegacyV1Backup?: boolean;
}): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['decks', 'topics', 'maskCards', 'reviewLogs', 'settings'], 'readwrite');
  const deckStore = tx.objectStore('decks');
  const topicStore = tx.objectStore('topics');
  const maskStore = tx.objectStore('maskCards');
  const logStore = tx.objectStore('reviewLogs');
  const settingsStore = tx.objectStore('settings');

  for (const deck of payload.decks) {
    await deckStore.put(deck);
  }
  for (const topic of payload.topics) {
    await topicStore.put(normalizeTopic(topic));
  }
  if (payload.maskCards && payload.maskCards.length > 0) {
    for (const card of payload.maskCards) {
      await maskStore.put(normalizeMaskCard(card));
    }
  }
  for (const log of payload.reviewLogs) {
    await logStore.put(normalizeReviewLog(log));
  }
  if (payload.settings) {
    const shouldMigrateLegacy = Boolean(payload.isLegacyV1Backup);
    await settingsStore.put(
      normalizeAppSettings({
        ...payload.settings,
        perMaskCurveMigrationDone: shouldMigrateLegacy ? false : true,
        perMaskCurveMigrationV3Done: shouldMigrateLegacy ? false : true,
      })
    );
  }

  await tx.done;
  await syncAllMaskCards();
}
