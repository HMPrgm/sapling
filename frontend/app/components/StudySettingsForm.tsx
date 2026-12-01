'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useAuth } from './AuthProvider';
import {
  CLOZE_FRONT_HINT_OPTIONS,
  ClozeFrontHint,
  DEFAULT_USER_SETTINGS,
  MAX_DAILY_NEW_LIMIT,
  MAX_DAILY_REVIEW_LIMIT,
  UserSettings,
  fetchUserSettings,
  loadLocalUserSettings,
  normalizeUserSettings,
  updateUserSettings,
} from '../lib/settings';
import { CardMode } from '../lib/vocab';

interface StudySettingsFormProps {
  onSaved?: (settings: UserSettings) => void;
  onCancel?: () => void;
  submitLabel?: string;
}

/** Reusable form for editing study card modes, Cloze clues, SM-2 daily caps, and video typing pause defaults. */
export default function StudySettingsForm({
  onSaved,
  onCancel,
  submitLabel = 'Save settings',
}: StudySettingsFormProps) {
  const { user, isLoading: authLoading } = useAuth();
  const [draft, setDraft] = useState<UserSettings>(() => loadLocalUserSettings());
  const [isSaving, setIsSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (authLoading || !user) return;
    let cancelled = false;
    void fetchUserSettings()
      .then((loaded) => {
        if (!cancelled) {
          setDraft(loaded);
          setError('');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('Could not load saved settings from server; using local settings.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [authLoading, user]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setStatusMessage('');
    setIsSaving(true);
    try {
      const normalized = normalizeUserSettings(draft);
      const saved = await updateUserSettings(
        {
          defaultCardMode: normalized.defaultCardMode,
          clozeFrontHint: normalized.clozeFrontHint,
          dailyNewLimit: normalized.dailyNewLimit,
          dailyReviewLimit: normalized.dailyReviewLimit,
          pauseWhileTyping: normalized.pauseWhileTyping,
        },
        { isAuthenticated: Boolean(user) }
      );
      setDraft(saved);
      setStatusMessage(user ? 'Settings saved to your account.' : 'Saved in this browser.');
      onSaved?.(saved);
    } catch {
      setError('Failed to save settings. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetDefaults = async () => {
    setError('');
    setStatusMessage('');
    setIsSaving(true);
    try {
      const saved = await updateUserSettings(
        {
          defaultCardMode: DEFAULT_USER_SETTINGS.defaultCardMode,
          clozeFrontHint: DEFAULT_USER_SETTINGS.clozeFrontHint,
          dailyNewLimit: DEFAULT_USER_SETTINGS.dailyNewLimit,
          dailyReviewLimit: DEFAULT_USER_SETTINGS.dailyReviewLimit,
          pauseWhileTyping: DEFAULT_USER_SETTINGS.pauseWhileTyping,
        },
        { isAuthenticated: Boolean(user) }
      );
      setDraft(saved);
      setStatusMessage('Reset to default settings.');
      onSaved?.(saved);
    } catch {
      setError('Failed to reset settings.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-6">
      {!authLoading && !user && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-800 dark:text-amber-300">
          Guest preferences are saved locally in this browser. Sign in with Google to sync them across devices.
        </div>
      )}

      {/* Default Card Mode */}
      <div className="space-y-2">
        <label className="block text-sm font-semibold text-gray-900 dark:text-white">
          Default Flashcard Mode
        </label>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Cloze Deletion masks target words inside their saved sentence (auto-falling back to Basic when no sentence exists).
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          {(
            [
              {
                value: 'cloze' as CardMode,
                title: 'Cloze Deletion (Default)',
                desc: 'Practice words in sentence context with [...] blanks.',
              },
              {
                value: 'basic' as CardMode,
                title: 'Basic Flashcards',
                desc: 'See target Dutch/Flemish word first and flip for translation.',
              },
            ] as const
          ).map((option) => {
            const active = draft.defaultCardMode === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => setDraft((prev) => ({ ...prev, defaultCardMode: option.value }))}
                className={`text-left rounded-xl border p-3.5 transition-colors cursor-pointer ${
                  active
                    ? 'border-green-600 bg-green-50/70 dark:bg-green-950/30 dark:border-green-500'
                    : 'border-gray-200 dark:border-zinc-700 hover:bg-gray-50 dark:hover:bg-zinc-800/60'
                }`}
              >
                <p className="text-sm font-semibold text-gray-900 dark:text-white">{option.title}</p>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{option.desc}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Cloze Front Prompt Personalization */}
      <div className="space-y-2">
        <label
          htmlFor="settings-cloze-hint"
          className="block text-sm font-semibold text-gray-900 dark:text-white"
        >
          Cloze Card Front Prompt
        </label>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Choose which English translation clue helps you recall the masked word on the front.
        </p>
        <div className="space-y-2 pt-1">
          {CLOZE_FRONT_HINT_OPTIONS.map((option) => {
            const active = draft.clozeFrontHint === option.value;
            return (
              <label
                key={option.value}
                className={`flex items-start gap-3 rounded-xl border p-3 cursor-pointer transition-colors ${
                  active
                    ? 'border-green-600 bg-green-50/60 dark:bg-green-950/30 dark:border-green-500'
                    : 'border-gray-200 dark:border-zinc-700 hover:bg-gray-50 dark:hover:bg-zinc-800/60'
                }`}
              >
                <input
                  type="radio"
                  name="clozeFrontHint"
                  value={option.value}
                  checked={active}
                  onChange={() =>
                    setDraft((prev) => ({ ...prev, clozeFrontHint: option.value as ClozeFrontHint }))
                  }
                  className="mt-0.5 accent-green-600"
                />
                <div className="text-xs">
                  <p className="font-semibold text-gray-900 dark:text-white">{option.label}</p>
                  <p className="text-gray-500 dark:text-gray-400 mt-0.5">{option.description}</p>
                </div>
              </label>
            );
          })}
        </div>
      </div>

      {/* Daily SM-2 Limits */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label
            htmlFor="settings-daily-new-limit"
            className="block text-sm font-semibold text-gray-900 dark:text-white"
          >
            Daily New Card Limit
          </label>
          <input
            id="settings-daily-new-limit"
            type="number"
            min={0}
            max={MAX_DAILY_NEW_LIMIT}
            value={draft.dailyNewLimit}
            onChange={(e) => {
              const parsed = Number.parseInt(e.target.value, 10);
              setDraft((prev) => ({
                ...prev,
                dailyNewLimit: Number.isNaN(parsed)
                  ? 0
                  : Math.max(0, Math.min(parsed, MAX_DAILY_NEW_LIMIT)),
              }));
            }}
            className="w-full px-3.5 py-2 text-sm rounded-xl border border-gray-300 dark:border-zinc-700 bg-gray-50 dark:bg-zinc-950 text-gray-900 dark:text-white tabular-nums"
          />
          <p className="text-[11px] text-gray-500 dark:text-gray-400">
            Max new cards per day in Due queue (0–{MAX_DAILY_NEW_LIMIT}).
          </p>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="settings-daily-review-limit"
            className="block text-sm font-semibold text-gray-900 dark:text-white"
          >
            Daily Review Limit
          </label>
          <input
            id="settings-daily-review-limit"
            type="number"
            min={0}
            max={MAX_DAILY_REVIEW_LIMIT}
            value={draft.dailyReviewLimit}
            onChange={(e) => {
              const parsed = Number.parseInt(e.target.value, 10);
              setDraft((prev) => ({
                ...prev,
                dailyReviewLimit: Number.isNaN(parsed)
                  ? 0
                  : Math.max(0, Math.min(parsed, MAX_DAILY_REVIEW_LIMIT)),
              }));
            }}
            className="w-full px-3.5 py-2 text-sm rounded-xl border border-gray-300 dark:border-zinc-700 bg-gray-50 dark:bg-zinc-950 text-gray-900 dark:text-white tabular-nums"
          />
          <p className="text-[11px] text-gray-500 dark:text-gray-400">
            Max total scheduled reviews per day (0–{MAX_DAILY_REVIEW_LIMIT}).
          </p>
        </div>
      </div>

      {/* Pause Video While Typing Default */}
      <label className="flex items-start justify-between gap-4 rounded-xl border border-gray-200 dark:border-zinc-700 p-4 cursor-pointer hover:bg-gray-50/70 dark:hover:bg-zinc-800/40 transition-colors">
        <div>
          <p className="text-sm font-semibold text-gray-900 dark:text-white">
            Pause video while typing
          </p>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
            Default state on watch pages: automatically pause YouTube playback while taking vocabulary notes.
          </p>
        </div>
        <input
          type="checkbox"
          checked={draft.pauseWhileTyping}
          onChange={(e) =>
            setDraft((prev) => ({ ...prev, pauseWhileTyping: e.target.checked }))
          }
          className="mt-1 h-4 w-4 accent-green-600 cursor-pointer flex-shrink-0"
        />
      </label>

      {error && (
        <p role="alert" className="text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      {statusMessage && (
        <p role="status" className="text-xs font-medium text-green-700 dark:text-green-400">
          {statusMessage}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-gray-100 dark:border-zinc-800">
        <button
          type="button"
          disabled={isSaving}
          onClick={() => void handleResetDefaults()}
          className="text-xs font-medium text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200 cursor-pointer disabled:opacity-50"
        >
          Reset to defaults
        </button>

        <div className="flex items-center gap-2">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 rounded-full border border-gray-300 dark:border-zinc-600 text-xs font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-zinc-800 cursor-pointer"
            >
              Close
            </button>
          )}
          <button
            type="submit"
            disabled={isSaving}
            className="px-5 py-2 rounded-full bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            {isSaving ? 'Saving...' : submitLabel}
          </button>
        </div>
      </div>
    </form>
  );
}
