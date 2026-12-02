'use client';

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useAuth } from '../../components/AuthProvider';
import VideoBadges from '../../components/VideoBadges';
import VocabEditFields from '../../components/VocabEditFields';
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
  ALL_CARD_CATEGORIES,
  CARD_CATEGORY_META,
  CardCategory,
  CardMode,
  CategoryCounts,
  DueQueueCounts,
  RatingPreviewMap,
  ReviewRating,
  ReviewStats,
  VocabItem,
  VocabNoteFields,
  classifyCardCategory,
  countCardCategories,
  countQueueBuckets,
  deleteVocabNote,
  fetchVocabLibrary,
  formatDueBadge,
  formatTimestamp,
  getVocabCompleteness,
  isVocabItemDue,
  reviewVocabCard,
  sortDueVocabItems,
  updateVocabNote,
} from '../../lib/vocab';

const LEVEL_OPTIONS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

export default function VocabDeckView() {
  const { user, isLoading: authLoading } = useAuth();

  const [items, setItems] = useState<VocabItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  // Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [dialectFilter, setDialectFilter] = useState<'all' | 'nl' | 'fl'>('all');
  const [levelFilter, setLevelFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | CardCategory>('all');
  const [videoFilter, setVideoFilter] = useState<string>('all');
  const [onlyIncomplete, setOnlyIncomplete] = useState(false);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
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
      if (dialectFilter !== 'all' && item.dialect.toLowerCase() !== dialectFilter) return false;
      if (levelFilter !== 'all' && item.level.toUpperCase() !== levelFilter) return false;
      if (categoryFilter !== 'all' && classifyCardCategory(item) !== categoryFilter) return false;
      if (videoFilter !== 'all' && item.videoId !== videoFilter) return false;
      if (onlyIncomplete && !getVocabCompleteness(item).needsBackfill) return false;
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
  }, [
    items,
    searchQuery,
    dialectFilter,
    levelFilter,
    categoryFilter,
    videoFilter,
    onlyIncomplete,
  ]);

  const categoryCounts: CategoryCounts = useMemo(() => countCardCategories(items), [items]);
  const incompleteCount = useMemo(
    () => items.filter((item) => getVocabCompleteness(item).needsBackfill).length,
    [items]
  );
  const rawDueFilteredItems = useMemo(
    () => sortDueVocabItems(filteredItems.filter((item) => isVocabItemDue(item))),
    [filteredItems]
  );
  const dueFilteredItems = useMemo(
    () => applyDailyDueLimits(rawDueFilteredItems, reviewStats, userSettings),
    [rawDueFilteredItems, reviewStats, userSettings]
  );
  const practiceFilteredItems = useMemo(
    () =>
      filteredItems.filter((item) => {
        if (categoryFilter === 'suspended' || categoryFilter === 'buried') return true;
        const cat = classifyCardCategory(item);
        return cat !== 'suspended' && cat !== 'buried';
      }),
    [categoryFilter, filteredItems]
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
    categoryFilter !== 'all' ||
    videoFilter !== 'all' ||
    onlyIncomplete;

  const resetFilters = () => {
    setSearchQuery('');
    setDialectFilter('all');
    setLevelFilter('all');
    setCategoryFilter('all');
    setVideoFilter('all');
    setOnlyIncomplete(false);
  };

  const applyVocabPatch = async (
    item: VocabItem,
    patch: {
      term?: string;
      translation?: string;
      context?: string;
      contextTranslation?: string;
      suspended?: boolean;
      buried?: boolean;
    }
  ) => {
    const updated = await updateVocabNote({
      isAuthenticated: true,
      videoId: item.videoId,
      id: item.id,
      patch,
      currentNotes: items,
    });
    setItems((prev) => prev.map((entry) => (entry.id === item.id ? updated : entry)));
    return updated;
  };

  const handlePatchItem = async (
    item: VocabItem,
    patch: {
      term?: string;
      translation?: string;
      context?: string;
      contextTranslation?: string;
      suspended?: boolean;
      buried?: boolean;
    }
  ) => {
    setError('');
    try {
      await applyVocabPatch(item, patch);
    } catch {
      setError('Could not update vocabulary entry.');
    }
  };

  const handleSaveEdit = async (item: VocabItem, fields: VocabNoteFields) => {
    setIsSavingEdit(true);
    try {
      await handlePatchItem(item, fields);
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
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Your Vocab</h1>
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
        onBuryCard={async (item) => {
          await applyVocabPatch(item, { buried: true });
        }}
        onSuspendCard={async (item) => {
          await applyVocabPatch(item, { suspended: true });
        }}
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
            Vocab
          </h1>
          <div className="flex flex-wrap items-center gap-2 mt-2 text-xs text-gray-600 dark:text-gray-400">
            <span className="px-2.5 py-1 rounded-full bg-gray-100 dark:bg-zinc-800 font-medium">
              {items.length} words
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
            <span className="hidden md:inline text-gray-500 dark:text-gray-400 tabular-nums">
              {categoryCounts.young} young / {categoryCounts.mature} mature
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
            disabled={practiceFilteredItems.length === 0}
            onClick={() => setStudySession({ cards: practiceFilteredItems, mode: 'practice' })}
            className="px-3.5 py-2 rounded-full border border-gray-300 dark:border-zinc-600 hover:bg-gray-50 dark:hover:bg-zinc-800 disabled:opacity-50 text-gray-700 dark:text-gray-200 text-xs font-medium transition-colors cursor-pointer"
          >
            Practice All ({practiceFilteredItems.length})
          </button>
          <VocabExportMenu
            items={filteredItems}
            label={`Export (${filteredItems.length})`}
            filenamePrefix="sapling-vocab"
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

      {/* Category Breakdown + Search & Filters */}
      <section className="bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 rounded-2xl p-4 shadow-sm space-y-4">
        <div
          role="group"
          aria-label="Filter by Anki category"
          className="flex flex-wrap items-center gap-2"
        >
          <button
            type="button"
            aria-pressed={categoryFilter === 'all'}
            onClick={() => setCategoryFilter('all')}
            className={`px-3 py-1 rounded-full border text-xs font-semibold transition-colors cursor-pointer tabular-nums ${
              categoryFilter === 'all'
                ? 'border-gray-900 bg-gray-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                : 'border-gray-200 dark:border-zinc-700 bg-gray-50 dark:bg-zinc-800/60 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-zinc-800'
            }`}
          >
            All ({categoryCounts.total})
          </button>
          {ALL_CARD_CATEGORIES.map((category) => {
            const meta = CARD_CATEGORY_META[category];
            const active = categoryFilter === category;
            return (
              <button
                key={category}
                type="button"
                aria-pressed={active}
                title={meta.description}
                onClick={() =>
                  setCategoryFilter((prev) => (prev === category ? 'all' : category))
                }
                className={`px-3 py-1 rounded-full border text-xs font-medium transition-colors cursor-pointer tabular-nums ${
                  active
                    ? meta.activeFilterClass
                    : 'border-gray-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-zinc-800'
                }`}
              >
                {meta.label} ({categoryCounts[category]})
              </button>
            );
          })}
        </div>

        {(incompleteCount > 0 || onlyIncomplete || hasActiveFilters) && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              {(incompleteCount > 0 || onlyIncomplete) && (
                <button
                  type="button"
                  aria-pressed={onlyIncomplete}
                  onClick={() => setOnlyIncomplete((prev) => !prev)}
                  title="Show older cards missing a sentence or translation so you can upgrade them to Cloze cards"
                  className={`px-3 py-1.5 rounded-full border text-xs font-medium transition-colors cursor-pointer ${
                    onlyIncomplete
                      ? 'border-amber-500 bg-amber-500 text-white'
                      : 'border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/40'
                  }`}
                >
                  Missing sentence / details ({incompleteCount})
                </button>
              )}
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
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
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
              ? 'No vocab saved yet.'
              : 'No vocabulary items match your current filters.'}
          </p>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {items.length === 0
              ? 'Watch a Dutch or Flemish video and save unfamiliar words as you listen.'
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
            const completeness = getVocabCompleteness(item);
            const hasContextSentence = !completeness.missingContext;
            const category = classifyCardCategory(item);
            const categoryMeta = CARD_CATEGORY_META[category];
            const isSuspended = Boolean(item.suspended);
            const isBuried = category === 'buried';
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
                className={`bg-white dark:bg-zinc-900 border rounded-2xl p-4 shadow-xs transition-opacity ${
                  isSuspended || isBuried ? 'opacity-75' : ''
                } ${
                  completeness.needsBackfill
                    ? 'border-amber-200/90 dark:border-amber-900/60'
                    : 'border-gray-200 dark:border-zinc-800'
                }`}
              >
                {editingId === item.id ? (
                  <VocabEditFields
                    item={item}
                    isSaving={isSavingEdit}
                    onCancel={() => setEditingId(null)}
                    onSave={(fields) => handleSaveEdit(item, fields)}
                  />
                ) : (
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-base font-bold text-gray-900 dark:text-white">
                          {item.term}
                        </span>
                        <VideoBadges level={item.level} dialect={item.dialect} size="sm" />
                        <span
                          title={categoryMeta.description}
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded ${categoryMeta.badgeClass}`}
                        >
                          {categoryMeta.label}
                        </span>
                        {category !== 'new' && !isSuspended && !isBuried && (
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
                        )}
                        {preferredCardMode === 'cloze' && hasContextSentence && (
                          <span
                            title="Studies as an inline Cloze deletion card"
                            className="text-[11px] font-medium px-2 py-0.5 rounded bg-sky-100/80 dark:bg-sky-900/30 text-sky-700 dark:text-sky-300"
                          >
                            Cloze
                          </span>
                        )}
                        {completeness.needsBackfill && (
                          <button
                            type="button"
                            onClick={() => setEditingId(item.id)}
                            title="Click to complete missing sentence or translation fields"
                            className="text-[11px] font-medium px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors cursor-pointer"
                          >
                            {completeness.missingContext
                              ? `Missing sentence${preferredCardMode === 'cloze' ? ' • Basic fallback' : ''}`
                              : completeness.missingContextTranslation
                                ? 'Missing sentence translation'
                                : 'Missing word translation'}
                          </button>
                        )}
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
                      <button
                        type="button"
                        onClick={() => void handlePatchItem(item, { buried: !isBuried })}
                        title={isBuried ? 'Restore buried card to queue' : 'Skip until tomorrow'}
                        className={`px-2 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                          isBuried
                            ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300'
                            : 'border-gray-200 dark:border-zinc-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-zinc-800'
                        }`}
                      >
                        {isBuried ? 'Unbury' : 'Bury'}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handlePatchItem(item, { suspended: !isSuspended })}
                        title={isSuspended ? 'Resume card in queue' : 'Pause card until manually resumed'}
                        className={`px-2 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                          isSuspended
                            ? 'border-zinc-400 dark:border-zinc-600 bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200'
                            : 'border-gray-200 dark:border-zinc-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-zinc-800'
                        }`}
                      >
                        {isSuspended ? 'Unsuspend' : 'Suspend'}
                      </button>

                      <button
                        type="button"
                        onClick={() => setEditingId(item.id)}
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
