import { Video } from './videos';

export type VocabStatus = 'new' | 'learning' | 'known';
export type CardState = 'new' | 'learning' | 'review' | 'relearning';
export type CardCategory =
  | 'new'
  | 'learning'
  | 'relearning'
  | 'young'
  | 'mature'
  | 'suspended'
  | 'buried';
export type CardMode = 'cloze' | 'basic';
export type ReviewRating = 'again' | 'hard' | 'good' | 'easy';

export const MATURE_INTERVAL_DAYS = 21;

export const ALL_CARD_CATEGORIES: CardCategory[] = [
  'new',
  'learning',
  'relearning',
  'young',
  'mature',
  'suspended',
  'buried',
];

export const CARD_CATEGORY_META: Record<
  CardCategory,
  {
    label: string;
    description: string;
    badgeClass: string;
    activeFilterClass: string;
    barClass: string;
  }
> = {
  new: {
    label: 'New',
    description: 'Never reviewed yet',
    badgeClass: 'bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300',
    activeFilterClass: 'border-blue-600 bg-blue-600 text-white',
    barClass: 'bg-blue-500',
  },
  learning: {
    label: 'Learning',
    description: 'In initial learning steps',
    badgeClass: 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300',
    activeFilterClass: 'border-red-600 bg-red-600 text-white',
    barClass: 'bg-red-500',
  },
  relearning: {
    label: 'Relearning',
    description: 'Lapsed and being relearned',
    badgeClass: 'bg-orange-100 dark:bg-orange-900/40 text-orange-700 dark:text-orange-300',
    activeFilterClass: 'border-orange-500 bg-orange-500 text-white',
    barClass: 'bg-orange-500',
  },
  young: {
    label: 'Young',
    description: 'Graduated with interval < 21d',
    badgeClass: 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300',
    activeFilterClass: 'border-emerald-600 bg-emerald-600 text-white',
    barClass: 'bg-emerald-500',
  },
  mature: {
    label: 'Mature',
    description: 'Graduated with interval >= 21d',
    badgeClass: 'bg-green-200/80 dark:bg-green-900/60 text-green-800 dark:text-green-200',
    activeFilterClass: 'border-green-700 bg-green-700 text-white',
    barClass: 'bg-green-700',
  },
  suspended: {
    label: 'Suspended',
    description: 'Paused until manually resumed',
    badgeClass: 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300',
    activeFilterClass: 'border-zinc-700 bg-zinc-700 text-white',
    barClass: 'bg-zinc-400 dark:bg-zinc-500',
  },
  buried: {
    label: 'Buried',
    description: 'Skipped until tomorrow',
    badgeClass: 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300',
    activeFilterClass: 'border-amber-600 bg-amber-600 text-white',
    barClass: 'bg-amber-500',
  },
};

export interface CategoryCounts {
  new: number;
  learning: number;
  relearning: number;
  young: number;
  mature: number;
  suspended: number;
  buried: number;
  total: number;
}

export type RatingPreviewMap = Record<ReviewRating, string>;

export interface VocabNoteFields {
  term: string;
  translation: string;
  context: string;
  contextTranslation: string;
}

export type VocabFieldErrors = Partial<Record<keyof VocabNoteFields, string>>;

/** Validates that Word, Word Translation, Sentence, and Sentence Translation are all non-empty. */
export function validateVocabNoteFields(fields: VocabNoteFields): {
  valid: boolean;
  trimmed: VocabNoteFields;
  errors: VocabFieldErrors;
  summary: string;
} {
  const trimmed: VocabNoteFields = {
    term: fields.term.trim(),
    translation: fields.translation.trim(),
    context: fields.context.trim(),
    contextTranslation: fields.contextTranslation.trim(),
  };

  const errors: VocabFieldErrors = {};
  if (!trimmed.term) errors.term = 'Word or phrase is required.';
  if (!trimmed.translation) errors.translation = 'Word English translation is required.';
  if (!trimmed.context) errors.context = 'Sentence is required for Cloze cards.';
  if (!trimmed.contextTranslation) {
    errors.contextTranslation = 'Sentence English translation is required.';
  }

  const errorList = Object.values(errors);
  const summary =
    errorList.length === 0
      ? ''
      : errorList.length === 1
        ? errorList[0]!
        : 'Please complete Word, Word Translation, Sentence, and Sentence Translation.';

  return {
    valid: errorList.length === 0,
    trimmed,
    errors,
    summary,
  };
}

/** Reports which required study fields are missing on a saved vocab note (for legacy backfill). */
export function getVocabCompleteness(
  item: Pick<VocabItem, 'term' | 'translation' | 'context' | 'contextTranslation'>
) {
  const missingTerm = !item.term?.trim();
  const missingTranslation = !item.translation?.trim();
  const missingContext = !item.context?.trim();
  const missingContextTranslation = !item.contextTranslation?.trim();

  return {
    missingTerm,
    missingTranslation,
    missingContext,
    missingContextTranslation,
    needsBackfill:
      missingTerm || missingTranslation || missingContext || missingContextTranslation,
  };
}

export interface DueQueueCounts {
  new: number;
  learning: number;
  review: number;
  totalDue: number;
}

export interface ReviewStats {
  userId?: string;
  totalReviews: number;
  todayReviews: number;
  todayNew: number;
  currentStreak: number;
  longestStreak: number;
  lastReviewDate?: string;
}

export interface VocabLibraryResponse {
  items: VocabItem[];
  queueCounts?: DueQueueCounts;
  categoryCounts?: CategoryCounts;
  reviewStats?: ReviewStats;
  ratingPreviews?: Record<string, RatingPreviewMap>;
}

export interface ReviewVocabResponse {
  item: VocabItem;
  rating: ReviewRating;
  intervalLabel: string;
  nextPreviews?: RatingPreviewMap;
  reviewStats?: ReviewStats;
}

export interface VocabItem {
  id: string;
  userId?: string;
  videoId: string;
  videoTitle?: string;
  dialect: string;
  level: string;
  term: string;
  translation: string;
  context?: string;
  contextTranslation?: string;
  timestampSec: number;
  inDeck: boolean;
  status: VocabStatus;
  cardState?: CardState;
  suspended?: boolean;
  buriedUntil?: string | null;
  dueAt?: string;
  intervalDays?: number;
  easeFactor?: number;
  reps?: number;
  lapses?: number;
  stepIndex?: number;
  lastReviewedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export function formatTimestamp(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const totalSeconds = Math.floor(seconds);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  const paddedSecs = String(secs).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${paddedSecs}`;
  }
  return `${minutes}:${paddedSecs}`;
}

const CARD_MODE_STORAGE_KEY = 'sapling_default_card_mode';
const CARD_MODE_CHANGE_EVENT = 'sapling:card-mode-change';

/** Reads the user's preferred study card mode (Cloze by default), safe for SSR. */
export function getSavedCardModePreference(): CardMode {
  if (typeof window === 'undefined') return 'cloze';
  try {
    return window.localStorage.getItem(CARD_MODE_STORAGE_KEY) === 'basic' ? 'basic' : 'cloze';
  } catch {
    return 'cloze';
  }
}

/** Subscribes to local card mode preference changes (cross-tab and in-tab). */
export function subscribeCardModePreference(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => onChange();
  window.addEventListener('storage', handler);
  window.addEventListener(CARD_MODE_CHANGE_EVENT, handler);
  return () => {
    window.removeEventListener('storage', handler);
    window.removeEventListener(CARD_MODE_CHANGE_EVENT, handler);
  };
}

/** Persists the preferred study card mode locally until backend UserSettings syncs it. */
export function saveCardModePreference(mode: CardMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CARD_MODE_STORAGE_KEY, mode);
    window.dispatchEvent(new Event(CARD_MODE_CHANGE_EVENT));
  } catch {
    // Ignore storage quota / private mode failures.
  }
}

function guestStorageKey(videoId: string): string {
  return `sapling_guest_vocab_${videoId}`;
}

export function loadGuestVocab(videoId: string): VocabItem[] {
  if (typeof window === 'undefined' || !videoId) return [];
  try {
    const raw = window.localStorage.getItem(guestStorageKey(videoId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as VocabItem[]) : [];
  } catch {
    return [];
  }
}

export function saveGuestVocab(videoId: string, items: VocabItem[]): void {
  if (typeof window === 'undefined' || !videoId) return;
  try {
    window.localStorage.setItem(guestStorageKey(videoId), JSON.stringify(items));
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
}

function createLocalID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `guest-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export interface LookupExample {
  example: string;
  translation?: string;
}

export interface LookupEntry {
  partOfSpeech: string;
  definitions: string[];
  examples?: LookupExample[];
}

export interface LookupResponse {
  term: string;
  found: boolean;
  entries: LookupEntry[];
  wiktionaryUrl: string;
}

export async function lookupDutchWord(
  term: string,
  signal?: AbortSignal
): Promise<LookupResponse> {
  const response = await fetch(`/api/vocab/lookup?term=${encodeURIComponent(term.trim())}`, {
    signal,
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error('Wiktionary lookup failed');
  }
  return (await response.json()) as LookupResponse;
}

export async function fetchVocabLibrary(params?: {
  videoId?: string;
  dueOnly?: boolean;
  includePreviews?: boolean;
}): Promise<VocabLibraryResponse> {
  const search = new URLSearchParams();
  if (params?.videoId) search.set('videoId', params.videoId);
  if (params?.dueOnly) search.set('dueOnly', 'true');
  if (params?.includePreviews) search.set('includePreviews', 'true');

  const query = search.toString() ? `?${search.toString()}` : '';
  const response = await fetch(`/api/vocab${query}`, {
    credentials: 'include',
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error('Failed to load vocabulary');
  }
  const data = (await response.json()) as Partial<VocabLibraryResponse>;
  return {
    items: data.items ?? [],
    queueCounts: data.queueCounts,
    reviewStats: data.reviewStats,
    ratingPreviews: data.ratingPreviews,
  };
}

export async function fetchUserVocab(videoId?: string): Promise<VocabItem[]> {
  const data = await fetchVocabLibrary({ videoId });
  return data.items;
}

export async function reviewVocabCard(
  id: string,
  rating: ReviewRating
): Promise<ReviewVocabResponse> {
  const response = await fetch(`/api/vocab/${encodeURIComponent(id)}/review`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ rating }),
  });
  if (!response.ok) {
    throw new Error('Failed to submit card review');
  }
  return (await response.json()) as ReviewVocabResponse;
}

const LEARN_AHEAD_WINDOW_MS = 20 * 60 * 1000;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export function getNextDayStartIso(nowMs = Date.now()): string {
  const dayStart = Math.floor(nowMs / ONE_DAY_MS) * ONE_DAY_MS;
  return new Date(dayStart + ONE_DAY_MS).toISOString();
}

export function isVocabItemBuried(item: VocabItem, nowMs = Date.now()): boolean {
  if (!item.buriedUntil) return false;
  const buriedMs = Date.parse(item.buriedUntil);
  return !Number.isNaN(buriedMs) && buriedMs > nowMs;
}

export function classifyCardCategory(item: VocabItem, nowMs = Date.now()): CardCategory {
  if (item.suspended) return 'suspended';
  if (isVocabItemBuried(item, nowMs)) return 'buried';

  const state = item.cardState || 'new';
  switch (state) {
    case 'learning':
      return 'learning';
    case 'relearning':
      return 'relearning';
    case 'review':
      return (item.intervalDays ?? 0) >= MATURE_INTERVAL_DAYS ? 'mature' : 'young';
    default:
      return 'new';
  }
}

export function countCardCategories(items: VocabItem[], nowMs = Date.now()): CategoryCounts {
  const counts: CategoryCounts = {
    new: 0,
    learning: 0,
    relearning: 0,
    young: 0,
    mature: 0,
    suspended: 0,
    buried: 0,
    total: items.length,
  };
  for (const item of items) {
    counts[classifyCardCategory(item, nowMs)] += 1;
  }
  return counts;
}

export function isVocabItemDue(item: VocabItem, nowMs = Date.now()): boolean {
  if (item.suspended || isVocabItemBuried(item, nowMs)) return false;
  const state = item.cardState || 'new';
  if (state === 'new') return true;
  if (!item.dueAt) return true;
  const dueMs = Date.parse(item.dueAt);
  if (Number.isNaN(dueMs)) return true;
  const cutoffMs =
    state === 'learning' || state === 'relearning' ? nowMs + LEARN_AHEAD_WINDOW_MS : nowMs;
  return dueMs <= cutoffMs;
}

function tallyQueueBuckets(items: VocabItem[], filterDue: boolean, nowMs: number): DueQueueCounts {
  let newCount = 0;
  let learningCount = 0;
  let reviewCount = 0;
  for (const item of items) {
    if (filterDue && !isVocabItemDue(item, nowMs)) continue;
    const state = item.cardState || 'new';
    if (state === 'new') newCount += 1;
    else if (state === 'learning' || state === 'relearning') learningCount += 1;
    else if (state === 'review') reviewCount += 1;
  }
  return {
    new: newCount,
    learning: learningCount,
    review: reviewCount,
    totalDue: newCount + learningCount + reviewCount,
  };
}

export function countQueueBuckets(items: VocabItem[], nowMs = Date.now()): DueQueueCounts {
  return tallyQueueBuckets(items, true, nowMs);
}

/** Counts every card currently inside an active study session queue by SM-2 bucket. */
export function countSessionQueueBuckets(items: VocabItem[]): DueQueueCounts {
  return tallyQueueBuckets(items, false, 0);
}

export function sortDueVocabItems(items: VocabItem[]): VocabItem[] {
  const priority = (item: VocabItem): number => {
    const state = item.cardState || 'new';
    if (state === 'learning' || state === 'relearning') return 0;
    if (state === 'review') return 1;
    return 2;
  };
  return [...items].sort((a, b) => {
    const pa = priority(a);
    const pb = priority(b);
    if (pa !== pb) return pa - pb;
    if (pa < 2 && a.dueAt && b.dueAt) {
      return Date.parse(a.dueAt) - Date.parse(b.dueAt);
    }
    return Date.parse(a.createdAt) - Date.parse(b.createdAt);
  });
}

export function formatDueBadge(
  item: VocabItem,
  nowMs = Date.now()
): { label: string; isDue: boolean; bucket: 'new' | 'learning' | 'review' } {
  if (item.suspended) {
    return { label: 'Suspended', isDue: false, bucket: 'review' };
  }
  if (isVocabItemBuried(item, nowMs)) {
    return { label: 'Buried until tomorrow', isDue: false, bucket: 'review' };
  }
  const state = item.cardState || 'new';
  if (state === 'new') {
    return { label: 'New', isDue: true, bucket: 'new' };
  }
  if (isVocabItemDue(item, nowMs)) {
    return state === 'learning' || state === 'relearning'
      ? { label: 'Due (Learning)', isDue: true, bucket: 'learning' }
      : { label: 'Due now', isDue: true, bucket: 'review' };
  }

  const diffMs = Math.max(0, Date.parse(item.dueAt || '') - nowMs);
  const diffMins = Math.round(diffMs / 60000);
  if (diffMins < 60) {
    return { label: `Due in ${Math.max(1, diffMins)}m`, isDue: false, bucket: state === 'review' ? 'review' : 'learning' };
  }
  const diffHours = Math.round(diffMs / 3600000);
  if (diffHours < 24) {
    return { label: `Due in ${diffHours}h`, isDue: false, bucket: state === 'review' ? 'review' : 'learning' };
  }
  const diffDays = Math.round(diffMs / 86400000);
  return {
    label: diffDays === 1 ? 'Due tomorrow' : `Due in ${diffDays}d`,
    isDue: false,
    bucket: 'review',
  };
}

export async function createVocabNote(params: {
  isAuthenticated: boolean;
  video: Video;
  term: string;
  translation: string;
  context: string;
  contextTranslation?: string;
  timestampSec: number;
  currentNotes: VocabItem[];
}): Promise<VocabItem> {
  const {
    isAuthenticated,
    video,
    term,
    translation,
    context,
    contextTranslation = '',
    timestampSec,
    currentNotes,
  } = params;
  if (!isAuthenticated) {
    const nowIso = new Date().toISOString();
    const guestNote: VocabItem = {
      id: createLocalID(),
      videoId: video.id,
      videoTitle: video.title,
      dialect: video.dialect,
      level: video.level,
      term: term.trim(),
      translation: translation.trim(),
      context: context.trim(),
      contextTranslation: contextTranslation.trim(),
      timestampSec,
      inDeck: true,
      status: 'new',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    saveGuestVocab(video.id, [guestNote, ...currentNotes]);
    return guestNote;
  }

  const response = await fetch('/api/vocab', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({
      videoId: video.id,
      videoTitle: video.title,
      dialect: video.dialect,
      level: video.level,
      term: term.trim(),
      translation: translation.trim(),
      context: context.trim(),
      contextTranslation: contextTranslation.trim(),
      timestampSec,
      inDeck: true,
    }),
  });
  if (!response.ok) {
    throw new Error('Failed to save note');
  }
  const data = (await response.json()) as { item: VocabItem };
  return data.item;
}

export async function updateVocabNote(params: {
  isAuthenticated: boolean;
  videoId: string;
  id: string;
  patch: {
    term?: string;
    translation?: string;
    context?: string;
    contextTranslation?: string;
    inDeck?: boolean;
    status?: VocabStatus;
    suspended?: boolean;
    buried?: boolean;
    buriedUntil?: string | null;
  };
  currentNotes: VocabItem[];
}): Promise<VocabItem> {
  const { isAuthenticated, videoId, id, patch, currentNotes } = params;
  if (!isAuthenticated) {
    let updatedItem: VocabItem | null = null;
    const nextNotes = currentNotes.map((item) => {
      if (item.id !== id) return item;
      const resolvedBuriedUntil =
        patch.buriedUntil !== undefined
          ? patch.buriedUntil
          : patch.buried !== undefined
            ? patch.buried
              ? getNextDayStartIso()
              : null
            : item.buriedUntil;
      updatedItem = {
        ...item,
        ...patch,
        term: patch.term !== undefined ? patch.term.trim() : item.term,
        translation: patch.translation !== undefined ? patch.translation.trim() : item.translation,
        context: patch.context !== undefined ? patch.context.trim() : item.context,
        contextTranslation:
          patch.contextTranslation !== undefined
            ? patch.contextTranslation.trim()
            : item.contextTranslation,
        buriedUntil: resolvedBuriedUntil,
        updatedAt: new Date().toISOString(),
      };
      return updatedItem;
    });
    if (!updatedItem) {
      throw new Error('Note not found');
    }
    saveGuestVocab(videoId, nextNotes);
    return updatedItem;
  }

  const response = await fetch(`/api/vocab/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(patch),
  });
  if (!response.ok) {
    throw new Error('Failed to update note');
  }
  const data = (await response.json()) as { item: VocabItem };
  return data.item;
}

export async function deleteVocabNote(params: {
  isAuthenticated: boolean;
  videoId: string;
  id: string;
  currentNotes: VocabItem[];
}): Promise<void> {
  const { isAuthenticated, videoId, id, currentNotes } = params;
  if (!isAuthenticated) {
    saveGuestVocab(
      videoId,
      currentNotes.filter((item) => item.id !== id)
    );
    return;
  }

  const response = await fetch(`/api/vocab/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  if (!response.ok) {
    throw new Error('Failed to delete note');
  }
}

export async function addVocabToDeck(ids: string[]): Promise<VocabItem[]> {
  const response = await fetch('/api/vocab/deck', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ ids }),
  });
  if (!response.ok) {
    throw new Error('Failed to add vocabulary to study deck');
  }
  const data = (await response.json()) as { items?: VocabItem[] };
  return data.items ?? [];
}
