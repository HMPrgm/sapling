import { Video } from './videos';

export type VocabStatus = 'new' | 'learning' | 'known';
export type CardState = 'new' | 'learning' | 'review' | 'relearning';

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

export async function fetchUserVocab(videoId?: string): Promise<VocabItem[]> {
  const query = videoId ? `?videoId=${encodeURIComponent(videoId)}` : '';
  const response = await fetch(`/api/vocab${query}`, {
    credentials: 'include',
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error('Failed to load vocabulary');
  }
  const data = (await response.json()) as { items?: VocabItem[] };
  return data.items ?? [];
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
      inDeck: false,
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
  };
  currentNotes: VocabItem[];
}): Promise<VocabItem> {
  const { isAuthenticated, videoId, id, patch, currentNotes } = params;
  if (!isAuthenticated) {
    let updatedItem: VocabItem | null = null;
    const nextNotes = currentNotes.map((item) => {
      if (item.id !== id) return item;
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
