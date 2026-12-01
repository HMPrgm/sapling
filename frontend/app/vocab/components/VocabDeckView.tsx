'use client';

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useAuth } from '../../components/AuthProvider';
import VideoBadges from '../../components/VideoBadges';
import VocabExportMenu from '../../components/VocabExportMenu';
import StudySettingsModal from '../../components/StudySettingsModal';
import { splitClozeSentence } from '../../lib/vocabExport';
import {
  ClozeFrontHint,
  DEFAULT_USER_SETTINGS,
  applyDailyDueLimits,
  fetchUserSettings,
  loadLocalUserSettings,
  subscribeLocalUserSettings,
  updateUserSettings,
} from '../../lib/settings';
import FlashcardSession, {
  CardModeToggle,
  ClozeFrontHintSelect,
  StudyMode,
} from './FlashcardSession';
import {
  CardMode,
  DueQueueCounts,
  RatingPreviewMap,
  ReviewRating,
  ReviewStats,
  VocabItem,
  VocabStatus,
  countQueueBuckets,
  deleteVocabNote,
  fetchVocabLibrary,
  formatDueBadge,
  formatTimestamp,
  isVocabItemDue,
  reviewVocabCard,
  sortDueVocabItems,
  updateVocabNote,
} from '../../lib/vocab';

const LEVEL_OPTIONS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

const STATUS_OPTIONS: { value: VocabStatus; label: string; activeClass: string }[] = [
  {
    value: 'new',
    label: 'New',
    activeClass: 'bg-zinc-800 text-white dark:bg-zinc-200 dark:text-zinc-900 border-zinc-800 dark:border-zinc-200',
  },
  {
    value: 'learning',
    label: 'Learning',
    activeClass: 'bg-amber-500 text-white border-amber-500',
  },
  {
    value: 'known',
    label: 'Known',
    activeClass: 'bg-green-600 text-white border-green-600',
  },
];

export default function VocabDeckView() {
  const { user, isLoading: authLoading } = useAuth();

  const [items, setItems] = useState<VocabItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  // Filter state
  const [scope, setScope] = useState<'deck' | 'all'>('deck');
  const [searchQuery, setSearchQuery] = useState('');
  const [dialectFilter, setDialectFilter] = useState<'all' | 'nl' | 'fl'>('all');
  const [levelFilter, setLevelFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | VocabStatus>('all');
  const [videoFilter, setVideoFilter] = useState<string>('all');

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTerm, setEditTerm] = useState('');
  const [editTranslation, setEditTranslation] = useState('');
  const [editContext, setEditContext] = useState('');
  const [editContextTranslation, setEditContextTranslation] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Flashcard session snapshot + SM-2 queue & persisted settings state
  const userSettings = useSyncExternalStore(
    subscribeLocalUserSettings,
    loadLocalUserSettings,
    () => DEFAULT_USER_SETTINGS
  );
  const preferredCardMode = userSettings.defaultCardMode;
  const [studySession, setStudySession] = useState<{
    cards: VocabItem[];
    mode: StudyMode;
  } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [previewsById, setPreviewsById] = useState<Record<string, RatingPreviewMap>>({});
  const [reviewStats, setReviewStats] = useState<ReviewStats | undefined>(undefined);

  const handleCardModeChange = (nextMode: CardMode) => {
    void updateUserSettings({ defaultCardMode: nextMode }, { isAuthenticated: Boolean(user) }).catch(
      () => {}
    );
  };

  const handleClozeFrontHintChange = (nextHint: ClozeFrontHint) => {
    void updateUserSettings({ clozeFrontHint: nextHint }, { isAuthenticated: Boolean(user) }).catch(
      () => {}
    );
  };

  useEffect(() => {
    if (authLoading || !user) return;

    let cancelled = false;
    const load = async () => {
      try {
        const [library] = await Promise.all([
          fetchVocabLibrary({ includePreviews: true }),
          fetchUserSettings().catch(() => null),
        ]);
        if (!cancelled) {
          setItems(library.items);
          if (library.ratingPreviews) setPreviewsById(library.ratingPreviews);
          if (library.reviewStats) setReviewStats(library.reviewStats);
          setError('');
        }
      } catch {
        if (!cancelled) {
          setError('Could not load your vocabulary library.');
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [authLoading, user]);

  const videoOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of items) {
      if (!map.has(item.videoId)) {
        map.set(item.videoId, item.videoTitle || item.videoId);
      }
    }
    return Array.from(map.entries()).map(([id, title]) => ({ id, title }));
  }, [items]);

  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (scope === 'deck' && !item.inDeck) return false;
      if (dialectFilter !== 'all' && item.dialect.toLowerCase() !== dialectFilter) return false;
      if (levelFilter !== 'all' && item.level.toUpperCase() !== levelFilter) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (videoFilter !== 'all' && item.videoId !== videoFilter) return false;
      if (query) {
        const haystack = [
          item.term,
          item.translation,
          item.context,
          item.contextTranslation,
          item.videoTitle,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
  }, [items, scope, searchQuery, dialectFilter, levelFilter, statusFilter, videoFilter]);

  const deckCount = useMemo(() => items.filter((i) => i.inDeck).length, [items]);
  const learningCount = useMemo(
    () => items.filter((i) => i.status === 'learning').length,
    [items]
  );
  const knownCount = useMemo(() => items.filter((i) => i.status === 'known').length, [items]);
  const rawDueFilteredItems = useMemo(
    () => sortDueVocabItems(filteredItems.filter((item) => isVocabItemDue(item))),
    [filteredItems]
  );
  const dueFilteredItems = useMemo(
    () => applyDailyDueLimits(rawDueFilteredItems, reviewStats, userSettings),
    [rawDueFilteredItems, reviewStats, userSettings]
  );
  const dueQueueCounts: DueQueueCounts = useMemo(
    () => countQueueBuckets(dueFilteredItems),
    [dueFilteredItems]
  );
  const isDailyLimitReached = rawDueFilteredItems.length > 0 && dueFilteredItems.length === 0;

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    dialectFilter !== 'all' ||
    levelFilter !== 'all' ||
    statusFilter !== 'all' ||
    videoFilter !== 'all';

  const resetFilters = () => {
    setSearchQuery('');
    setDialectFilter('all');
    setLevelFilter('all');
    setStatusFilter('all');
    setVideoFilter('all');
  };

  const handlePatchItem = async (
    item: VocabItem,
    patch: {
      term?: string;
      translation?: string;
      context?: string;
      contextTranslation?: string;
      inDeck?: boolean;
      status?: VocabStatus;
    }
  ) => {
    setError('');
    try {
      const updated = await updateVocabNote({
        isAuthenticated: true,
        videoId: item.videoId,
        id: item.id,
        patch,
        currentNotes: items,
      });
      setItems((prev) => prev.map((entry) => (entry.id === item.id ? updated : entry)));
    } catch {
      setError('Could not update vocabulary entry.');
    }
  };

  const startEditing = (item: VocabItem) => {
    setEditingId(item.id);
    setEditTerm(item.term);
    setEditTranslation(item.translation);
    setEditContext(item.context || '');
    setEditContextTranslation(item.contextTranslation || '');
  };

  const handleSaveEdit = async (item: VocabItem) => {
    const trimmedTerm = editTerm.trim();
    if (!trimmedTerm) return;
    setIsSavingEdit(true);
    try {
      await handlePatchItem(item, {
        term: trimmedTerm,
        translation: editTranslation.trim(),
        context: editContext.trim(),
        contextTranslation: editContextTranslation.trim(),
      });
      setEditingId(null);
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDeleteItem = async (item: VocabItem) => {
    setError('');
    try {
      await deleteVocabNote({
        isAuthenticated: true,
        videoId: item.videoId,
        id: item.id,
        currentNotes: items,
      });
      setItems((prev) => prev.filter((entry) => entry.id !== item.id));
    } catch {
      setError('Could not delete vocabulary entry.');
    }
  };

  const handleReviewCard = async (item: VocabItem, rating: ReviewRating) => {
    const res = await reviewVocabCard(item.id, rating);
    setItems((prev) => prev.map((entry) => (entry.id === item.id ? res.item : entry)));
    if (res.nextPreviews) {
      setPreviewsById((prev) => ({ ...prev, [item.id]: res.nextPreviews! }));
    }
    if (res.reviewStats) {
      setReviewStats(res.reviewStats);
    }
    return res;
  };

  if (authLoading || (user && isLoading)) {
    return (
      <div className="max-w-5xl mx-auto py-8 px-4 space-y-4">
        <div className="h-24 rounded-2xl bg-gray-100 dark:bg-zinc-800 animate-pulse" />
        <div className="h-16 rounded-xl bg-gray-100 dark:bg-zinc-800 animate-pulse" />
        <div className="space-y-3">
          {[0, 1, 2].map((idx) => (
            <div key={idx} className="h-24 rounded-xl bg-gray-100 dark:bg-zinc-800 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-md mx-auto my-12 bg-white dark:bg-zinc-800/80 border border-gray-200 dark:border-zinc-700 rounded-2xl shadow-lg p-8 text-center">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Your Study Deck</h1>
        <p className="text-sm text-gray-600 dark:text-gray-400 mt-2">
          Sign in with Google to save words from Dutch &amp; Flemish videos, track what you&apos;ve learned, and export to Anki or CSV.
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <Link
            href="/login?next=/vocab"
            className="px-5 py-2.5 rounded-full bg-green-600 hover:bg-green-700 text-white text-sm font-semibold transition-colors"
          >
            Sign in with Google
          </Link>
          <Link
            href="/"
            className="px-4 py-2.5 rounded-full border border-gray-300 dark:border-zinc-600 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-zinc-700/60 transition-colors"
          >
            Browse videos
          </Link>
        </div>
      </div>
    );
  }

  if (studySession) {
    return (
      <FlashcardSession
        initialCards={studySession.cards}
        mode={studySession.mode}
        initialCardMode={preferredCardMode}
        initialClozeFrontHint={userSettings.clozeFrontHint}
        initialPreviews={previewsById}
        initialStats={reviewStats}
        onCardModeChange={handleCardModeChange}
        onClozeFrontHintChange={handleClozeFrontHintChange}
        onReviewCard={handleReviewCard}
        onExit={() => {
          setStudySession(null);
          void fetchVocabLibrary({ includePreviews: true })
            .then((lib) => {
              setItems(lib.items);
              if (lib.ratingPreviews) setPreviewsById(lib.ratingPreviews);
              if (lib.reviewStats) setReviewStats(lib.reviewStats);
            })
            .catch(() => {});
        }}
      />
    );
  }

  return (
    <div className="max-w-5xl mx-auto py-8 px-4 space-y-6">
      {/* Header & Summary */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
            Study Deck &amp; Vocab Library
          </h1>
          <div className="flex flex-wrap items-center gap-2 mt-2 text-xs text-gray-600 dark:text-gray-400">
            <span className="px-2.5 py-1 rounded-full bg-gray-100 dark:bg-zinc-800 font-medium">
              {deckCount} in Study Deck
            </span>
            <span className="px-2.5 py-1 rounded-full bg-blue-100/80 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 font-medium tabular-nums">
              {dueQueueCounts.new} new
            </span>
            <span className="px-2.5 py-1 rounded-full bg-red-100/80 dark:bg-red-900/30 text-red-700 dark:text-red-300 font-medium tabular-nums">
              {dueQueueCounts.learning} learning
            </span>
            <span className="px-2.5 py-1 rounded-full bg-green-100/80 dark:bg-green-900/30 text-green-700 dark:text-green-300 font-medium tabular-nums">
              {dueQueueCounts.review} to review
            </span>
            <span className="hidden md:inline text-gray-400 dark:text-zinc-600">•</span>
            <span className="hidden md:inline text-gray-500 dark:text-gray-400">
              {learningCount} learning / {knownCount} known
            </span>
            {reviewStats && reviewStats.totalReviews > 0 && (
              <span className="px-2.5 py-1 rounded-full bg-amber-100/70 dark:bg-amber-900/30 text-amber-800 dark:text-amber-300 font-medium tabular-nums">
                {reviewStats.todayReviews} today • {reviewStats.currentStreak}d streak
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
          <CardModeToggle mode={preferredCardMode} onChange={handleCardModeChange} />
          {preferredCardMode === 'cloze' && (
            <ClozeFrontHintSelect
              hint={userSettings.clozeFrontHint}
              onChange={handleClozeFrontHintChange}
            />
          )}
          <button
            type="button"
            disabled={dueFilteredItems.length === 0}
            onClick={() => setStudySession({ cards: dueFilteredItems, mode: 'due' })}
            className="px-4 py-2 rounded-full bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            {dueFilteredItems.length > 0
              ? `Study Due Cards (${dueFilteredItems.length})`
              : isDailyLimitReached
                ? 'Daily Limit Reached (0 due)'
                : 'All Caught Up (0 due)'}
          </button>
          <button
            type="button"
            disabled={filteredItems.length === 0}
            onClick={() => setStudySession({ cards: filteredItems, mode: 'practice' })}
            className="px-3.5 py-2 rounded-full border border-gray-300 dark:border-zinc-600 hover:bg-gray-50 dark:hover:bg-zinc-800 disabled:opacity-50 text-gray-700 dark:text-gray-200 text-xs font-medium transition-colors cursor-pointer"
          >
            Practice All ({filteredItems.length})
          </button>
          <VocabExportMenu
            items={filteredItems}
            label={`Export (${filteredItems.length})`}
            filenamePrefix={scope === 'deck' ? 'sapling-study-deck' : 'sapling-vocab'}
            align="right"
            openDirection="down"
            onError={setError}
          />
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Open study settings"
            className="px-3.5 py-2 rounded-full border border-gray-300 dark:border-zinc-600 hover:bg-gray-50 dark:hover:bg-zinc-800 text-gray-700 dark:text-gray-200 text-xs font-medium transition-colors cursor-pointer"
          >
            Settings
          </button>
        </div>
      </section>

      {/* Scope Tabs + Search & Filters */}
      <section className="bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 rounded-2xl p-4 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl bg-gray-100 dark:bg-zinc-800 p-1">
            <button
              type="button"
              onClick={() => setScope('deck')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                scope === 'deck'
                  ? 'bg-white dark:bg-zinc-900 text-gray-900 dark:text-white shadow-xs'
                  : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              Study Deck ({deckCount})
            </button>
            <button
              type="button"
              onClick={() => setScope('all')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                scope === 'all'
                  ? 'bg-white dark:bg-zinc-900 text-gray-900 dark:text-white shadow-xs'
                  : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              All Notes ({items.length})
            </button>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs font-medium text-green-600 dark:text-green-400 hover:underline cursor-pointer"
            >
              Reset filters
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search term, meaning, context..."
            aria-label="Search vocabulary"
            className="sm:col-span-2 lg:col-span-1 px-3 py-2 text-xs rounded-xl border border-gray-300 dark:border-zinc-700 bg-gray-50 dark:bg-zinc-950 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-green-500"
          />

          <select
            value={dialectFilter}
            onChange={(e) => setDialectFilter(e.target.value as 'all' | 'nl' | 'fl')}
            aria-label="Filter by dialect"
            className="px-3 py-2 text-xs rounded-xl border border-gray-300 dark:border-zinc-700 bg-gray-50 dark:bg-zinc-950 text-gray-900 dark:text-white"
          >
            <option value="all">All dialects</option>
            <option value="nl">Dutch</option>
            <option value="fl">Flemish</option>
          </select>

          <select
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
            aria-label="Filter by CEFR level"
            className="px-3 py-2 text-xs rounded-xl border border-gray-300 dark:border-zinc-700 bg-gray-50 dark:bg-zinc-950 text-gray-900 dark:text-white"
          >
            <option value="all">All levels</option>
            {LEVEL_OPTIONS.map((lvl) => (
              <option key={lvl} value={lvl}>
                {lvl}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | VocabStatus)}
            aria-label="Filter by study status"
            className="px-3 py-2 text-xs rounded-xl border border-gray-300 dark:border-zinc-700 bg-gray-50 dark:bg-zinc-950 text-gray-900 dark:text-white"
          >
            <option value="all">All statuses</option>
            <option value="new">New</option>
            <option value="learning">Learning</option>
            <option value="known">Known</option>
          </select>

          <select
            value={videoFilter}
            onChange={(e) => setVideoFilter(e.target.value)}
            aria-label="Filter by video"
            className="px-3 py-2 text-xs rounded-xl border border-gray-300 dark:border-zinc-700 bg-gray-50 dark:bg-zinc-950 text-gray-900 dark:text-white truncate"
          >
            <option value="all">All videos</option>
            {videoOptions.map((vid) => (
              <option key={vid.id} value={vid.id}>
                {vid.title}
              </option>
            ))}
          </select>
        </div>
      </section>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Vocab List */}
      {filteredItems.length === 0 ? (
        <div className="bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 rounded-2xl p-10 text-center space-y-3">
          <p className="text-sm font-medium text-gray-800 dark:text-gray-200">
            {items.length === 0
              ? 'No vocabulary notes saved yet.'
              : scope === 'deck' && deckCount === 0
                ? 'Your Study Deck is empty.'
                : 'No vocabulary items match your current filters.'}
          </p>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {items.length === 0
              ? 'Watch a Dutch or Flemish video and note unfamiliar words as you listen.'
              : scope === 'deck' && deckCount === 0
                ? 'Switch to All Notes or finish a video review to add words to your Study Deck.'
                : 'Try clearing one of the filters above.'}
          </p>
          <div className="pt-2">
            {items.length === 0 ? (
              <Link
                href="/"
                className="inline-block px-4 py-2 rounded-full bg-green-600 hover:bg-green-700 text-white text-xs font-semibold transition-colors"
              >
                Browse videos
              </Link>
            ) : scope === 'deck' && deckCount === 0 ? (
              <button
                type="button"
                onClick={() => setScope('all')}
                className="px-4 py-2 rounded-full bg-green-600 hover:bg-green-700 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                View All Notes ({items.length})
              </button>
            ) : (
              <button
                type="button"
                onClick={resetFilters}
                className="px-4 py-2 rounded-full border border-gray-300 dark:border-zinc-600 text-xs font-medium text-gray-700 dark:text-gray-200 cursor-pointer"
              >
                Clear filters
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredItems.map((item) => {
            const clozeParts = item.context
              ? splitClozeSentence(item.term, item.context)
              : null;
            const hasContextSentence = Boolean(item.context?.trim());
            const dueBadge = formatDueBadge(item);
            const dueBadgeClass = !dueBadge.isDue
              ? 'bg-gray-100 dark:bg-zinc-800 text-gray-600 dark:text-gray-400'
              : dueBadge.bucket === 'new'
                ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300'
                : dueBadge.bucket === 'learning'
                  ? 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300'
                  : 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300';

            return (
              <div
                key={item.id}
                className="bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 rounded-2xl p-4 shadow-xs"
              >
                {editingId === item.id ? (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={editTerm}
                        onChange={(e) => setEditTerm(e.target.value)}
                        aria-label="Edit term"
                        className="px-3 py-2 text-sm rounded-xl border border-gray-300 dark:border-zinc-600 bg-gray-50 dark:bg-zinc-950 text-gray-900 dark:text-white"
                      />
                      <input
                        type="text"
                        value={editTranslation}
                        onChange={(e) => setEditTranslation(e.target.value)}
                        placeholder="Translation"
                        aria-label="Edit translation"
                        className="px-3 py-2 text-sm rounded-xl border border-gray-300 dark:border-zinc-600 bg-gray-50 dark:bg-zinc-950 text-gray-900 dark:text-white"
                      />
                    </div>
                    <input
                      type="text"
                      value={editContext}
                      onChange={(e) => setEditContext(e.target.value)}
                      placeholder="Context sentence or note"
                      aria-label="Edit context"
                      className="w-full px-3 py-2 text-xs rounded-xl border border-gray-300 dark:border-zinc-600 bg-gray-50 dark:bg-zinc-950 text-gray-900 dark:text-white"
                    />
                    <input
                      type="text"
                      value={editContextTranslation}
                      onChange={(e) => setEditContextTranslation(e.target.value)}
                      placeholder="Sentence English translation (optional)"
                      aria-label="Edit sentence translation"
                      className="w-full px-3 py-2 text-xs rounded-xl border border-gray-300 dark:border-zinc-600 bg-gray-50 dark:bg-zinc-950 text-gray-900 dark:text-white"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-3 py-1.5 text-xs rounded-lg border border-gray-300 dark:border-zinc-600 text-gray-700 dark:text-gray-300 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isSavingEdit || !editTerm.trim()}
                        onClick={() => void handleSaveEdit(item)}
                        className="px-3.5 py-1.5 text-xs rounded-lg bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white font-semibold cursor-pointer"
                      >
                        {isSavingEdit ? 'Saving...' : 'Save'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-base font-bold text-gray-900 dark:text-white">
                          {item.term}
                        </span>
                        <VideoBadges level={item.level} dialect={item.dialect} size="sm" />
                        <span
                          title={
                            item.reps
                              ? `${item.reps} reps • ease ${(item.easeFactor ?? 2.5).toFixed(2)}`
                              : 'Not reviewed yet'
                          }
                          className={`text-[11px] font-medium px-2 py-0.5 rounded ${dueBadgeClass}`}
                        >
                          {dueBadge.label}
                        </span>
                        {item.inDeck && (
                          <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300">
                            In Deck
                          </span>
                        )}
                        {preferredCardMode === 'cloze' &&
                          (hasContextSentence ? (
                            <span
                              title="Studies as an inline Cloze deletion card"
                              className="text-[11px] font-medium px-2 py-0.5 rounded bg-sky-100/80 dark:bg-sky-900/30 text-sky-700 dark:text-sky-300"
                            >
                              Cloze
                            </span>
                          ) : (
                            <span
                              title="No saved sentence yet — falls back to Basic card during study"
                              className="text-[11px] font-medium px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-700 dark:text-amber-300"
                            >
                              Basic fallback
                            </span>
                          ))}
                      </div>

                      {item.translation && (
                        <p className="text-sm text-gray-700 dark:text-gray-300">{item.translation}</p>
                      )}
                      {item.context && (
                        <p className="text-xs text-gray-500 dark:text-gray-400 italic">
                          &ldquo;
                          {clozeParts && clozeParts.matchedInSentence ? (
                            <>
                              {clozeParts.before}
                              <mark className="px-1 py-0.5 rounded bg-green-100/80 dark:bg-green-950/60 text-green-800 dark:text-green-300 not-italic font-semibold">
                                {clozeParts.match}
                              </mark>
                              {clozeParts.after}
                            </>
                          ) : (
                            item.context
                          )}
                          &rdquo;
                        </p>
                      )}
                      {item.contextTranslation && (
                        <p className="text-xs text-gray-500 dark:text-gray-400">
                          {item.contextTranslation}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500 dark:text-gray-400 pt-0.5">
                        <Link
                          href={`/videos/${item.videoId}`}
                          className="hover:text-green-600 dark:hover:text-green-400 hover:underline truncate max-w-md"
                        >
                          {item.videoTitle || item.videoId}
                        </Link>
                        <span aria-hidden="true">•</span>
                        <span className="font-mono tabular-nums">
                          @ {formatTimestamp(item.timestampSec)}
                        </span>
                        {(item.reps ?? 0) > 0 && (
                          <>
                            <span aria-hidden="true">•</span>
                            <span className="tabular-nums text-[11px]">
                              {item.reps} {item.reps === 1 ? 'rep' : 'reps'}
                              {(item.intervalDays ?? 0) > 0
                                ? ` • ${Math.round(item.intervalDays ?? 0)}d ivl`
                                : ''}
                              {` • ease ${(item.easeFactor ?? 2.5).toFixed(2)}`}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
                      <div className="inline-flex rounded-lg border border-gray-200 dark:border-zinc-700 overflow-hidden">
                        {STATUS_OPTIONS.map((opt) => {
                          const active = item.status === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => void handlePatchItem(item, { status: opt.value })}
                              className={`px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                                active
                                  ? opt.activeClass
                                  : 'bg-white dark:bg-zinc-900 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-zinc-800'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        onClick={() => void handlePatchItem(item, { inDeck: !item.inDeck })}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                          item.inDeck
                            ? 'border-green-300 dark:border-green-800 text-green-700 dark:text-green-300 hover:bg-green-50 dark:hover:bg-green-950/30'
                            : 'border-gray-300 dark:border-zinc-700 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-zinc-800'
                        }`}
                      >
                        {item.inDeck ? 'Remove from Deck' : 'Add to Deck'}
                      </button>

                      <button
                        type="button"
                        onClick={() => startEditing(item)}
                        className="px-2 py-1 text-xs text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200 cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteItem(item)}
                        className="px-2 py-1 text-xs text-red-500 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <StudySettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}
