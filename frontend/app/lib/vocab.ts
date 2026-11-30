export type VocabStatus = 'new' | 'learning' | 'known';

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
  timestampSec: number;
  inDeck: boolean;
  status: VocabStatus;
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
