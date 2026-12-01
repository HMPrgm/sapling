import { CardMode, ReviewStats, VocabItem, saveCardModePreference } from './vocab';

export type ClozeFrontHint =
  | 'sentence_translation'
  | 'blank_only'
  | 'word_translation'
  | 'both_translations';

export interface UserSettings {
  userId?: string;
  defaultCardMode: CardMode;
  clozeFrontHint: ClozeFrontHint;
  dailyNewLimit: number;
  dailyReviewLimit: number;
  pauseWhileTyping: boolean;
  updatedAt?: string;
}

export type UserSettingsPatch = Partial<
  Pick<
    UserSettings,
    | 'defaultCardMode'
    | 'clozeFrontHint'
    | 'dailyNewLimit'
    | 'dailyReviewLimit'
    | 'pauseWhileTyping'
  >
>;

export const MAX_DAILY_NEW_LIMIT = 500;
export const MAX_DAILY_REVIEW_LIMIT = 2000;

export const CLOZE_FRONT_HINT_OPTIONS: {
  value: ClozeFrontHint;
  label: string;
  shortLabel: string;
  description: string;
}[] = [
  {
    value: 'sentence_translation',
    label: 'Sentence English translation',
    shortLabel: 'Sentence clue',
    description: 'Shows the [...] sentence with its English translation underneath.',
  },
  {
    value: 'blank_only',
    label: 'Blank only ([...])',
    shortLabel: 'Blank only',
    description: 'Pure context recall with no front translation and an optional Show clue button.',
  },
  {
    value: 'word_translation',
    label: 'Inline word translation clue',
    shortLabel: 'Word clue',
    description: 'Shows the missing word English meaning inside the blank ([... (cozy)]).',
  },
  {
    value: 'both_translations',
    label: 'Word + sentence English translations',
    shortLabel: 'Word + sentence',
    description: 'Shows both the inline word clue and the English sentence translation.',
  },
];

export const DEFAULT_USER_SETTINGS: UserSettings = {
  defaultCardMode: 'cloze',
  clozeFrontHint: 'sentence_translation',
  dailyNewLimit: 20,
  dailyReviewLimit: 100,
  pauseWhileTyping: true,
};

const SETTINGS_STORAGE_KEY = 'sapling_user_settings_v1';
const SETTINGS_CHANGE_EVENT = 'sapling:user-settings-change';

let cachedSettingsRaw: string | null | undefined;
let cachedSettingsSnapshot: UserSettings = DEFAULT_USER_SETTINGS;

const VALID_CLOZE_HINTS = new Set<ClozeFrontHint>([
  'sentence_translation',
  'blank_only',
  'word_translation',
  'both_translations',
]);

function clampLimit(value: unknown, fallback: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const rounded = Math.round(value);
  if (rounded < 0) return fallback;
  return Math.min(rounded, max);
}

/** Normalizes partial or untrusted user settings into canonical defaults. */
export function normalizeUserSettings(raw?: Partial<UserSettings> | null): UserSettings {
  const cardMode: CardMode = raw?.defaultCardMode === 'basic' ? 'basic' : 'cloze';
  const rawHint = raw?.clozeFrontHint;
  const clozeFrontHint: ClozeFrontHint =
    rawHint && VALID_CLOZE_HINTS.has(rawHint) ? rawHint : DEFAULT_USER_SETTINGS.clozeFrontHint;

  return {
    userId: typeof raw?.userId === 'string' ? raw.userId : undefined,
    defaultCardMode: cardMode,
    clozeFrontHint,
    dailyNewLimit: clampLimit(
      raw?.dailyNewLimit,
      DEFAULT_USER_SETTINGS.dailyNewLimit,
      MAX_DAILY_NEW_LIMIT
    ),
    dailyReviewLimit: clampLimit(
      raw?.dailyReviewLimit,
      DEFAULT_USER_SETTINGS.dailyReviewLimit,
      MAX_DAILY_REVIEW_LIMIT
    ),
    pauseWhileTyping:
      typeof raw?.pauseWhileTyping === 'boolean'
        ? raw.pauseWhileTyping
        : DEFAULT_USER_SETTINGS.pauseWhileTyping,
    updatedAt: typeof raw?.updatedAt === 'string' ? raw.updatedAt : undefined,
  };
}

/** Reads saved settings from localStorage with referential stability for useSyncExternalStore. */
export function loadLocalUserSettings(): UserSettings {
  if (typeof window === 'undefined') return DEFAULT_USER_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      cachedSettingsRaw = null;
      cachedSettingsSnapshot = DEFAULT_USER_SETTINGS;
      return DEFAULT_USER_SETTINGS;
    }
    if (raw === cachedSettingsRaw) {
      return cachedSettingsSnapshot;
    }
    const parsed = normalizeUserSettings(JSON.parse(raw) as Partial<UserSettings>);
    cachedSettingsRaw = raw;
    cachedSettingsSnapshot = parsed;
    return parsed;
  } catch {
    return DEFAULT_USER_SETTINGS;
  }
}

/** Persists settings locally in localStorage and broadcasts change listeners. */
export function saveLocalUserSettings(settings: UserSettings): UserSettings {
  const normalized = normalizeUserSettings(settings);
  saveCardModePreference(normalized.defaultCardMode);
  if (typeof window === 'undefined') return normalized;
  try {
    const serialized = JSON.stringify(normalized);
    cachedSettingsRaw = serialized;
    cachedSettingsSnapshot = normalized;
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, serialized);
    window.dispatchEvent(new Event(SETTINGS_CHANGE_EVENT));
  } catch {
    // Ignore storage quota or private mode restrictions.
  }
  return normalized;
}

/** Subscribes to local user settings updates in the current tab and across tabs. */
export function subscribeLocalUserSettings(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => onChange();
  window.addEventListener('storage', handler);
  window.addEventListener(SETTINGS_CHANGE_EVENT, handler);
  return () => {
    window.removeEventListener('storage', handler);
    window.removeEventListener(SETTINGS_CHANGE_EVENT, handler);
  };
}

/** Loads persisted user settings from /api/settings, falling back to localStorage for guests. */
export async function fetchUserSettings(): Promise<UserSettings> {
  const res = await fetch('/api/settings', {
    credentials: 'include',
    cache: 'no-store',
  });
  if (res.status === 401) {
    return loadLocalUserSettings();
  }
  if (!res.ok) {
    throw new Error('Failed to load user settings');
  }
  const data = (await res.json()) as { settings?: Partial<UserSettings> };
  return saveLocalUserSettings(normalizeUserSettings(data.settings));
}

/** Updates user settings via PATCH /api/settings, or saves locally when unauthenticated. */
export async function updateUserSettings(
  patch: UserSettingsPatch,
  options?: { isAuthenticated?: boolean }
): Promise<UserSettings> {
  const optimistic = saveLocalUserSettings(
    normalizeUserSettings({ ...loadLocalUserSettings(), ...patch })
  );
  if (options?.isAuthenticated === false) {
    return optimistic;
  }

  const res = await fetch('/api/settings', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(patch),
  });
  if (res.status === 401) {
    return optimistic;
  }
  if (!res.ok) {
    throw new Error('Failed to update user settings');
  }
  const data = (await res.json()) as { settings?: Partial<UserSettings> };
  return saveLocalUserSettings(normalizeUserSettings(data.settings));
}

/** Caps a sorted due queue according to remaining dailyNewLimit and dailyReviewLimit quotas. */
export function applyDailyDueLimits(
  sortedDueItems: VocabItem[],
  stats: ReviewStats | undefined,
  settings: Pick<UserSettings, 'dailyNewLimit' | 'dailyReviewLimit'>
): VocabItem[] {
  const remainingNew = Math.max(0, settings.dailyNewLimit - (stats?.todayNew ?? 0));
  const remainingTotal = Math.max(0, settings.dailyReviewLimit - (stats?.todayReviews ?? 0));
  if (remainingTotal === 0) return [];

  const capped: VocabItem[] = [];
  let newCount = 0;
  for (const item of sortedDueItems) {
    if (capped.length >= remainingTotal) break;
    const isNew = (item.cardState || 'new') === 'new';
    if (isNew) {
      if (newCount >= remainingNew) continue;
      newCount += 1;
    }
    capped.push(item);
  }
  return capped;
}
