'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import VideoBadges from '../../components/VideoBadges';
import {
  CARD_CATEGORY_META,
  CardMode,
  RatingPreviewMap,
  ReviewRating,
  ReviewStats,
  ReviewVocabResponse,
  VocabItem,
  classifyCardCategory,
  countSessionQueueBuckets,
  formatTimestamp,
} from '../../lib/vocab';
import {
  CLOZE_FRONT_HINT_OPTIONS,
  ClozeFrontHint,
} from '../../lib/settings';
import { splitClozeSentence } from '../../lib/vocabExport';

export type StudyMode = 'due' | 'practice';

const CARD_MODE_OPTIONS: { value: CardMode; label: string }[] = [
  { value: 'cloze', label: 'Cloze' },
  { value: 'basic', label: 'Basic' },
];

/** Segmented toggle for switching study cards between Cloze deletion and Basic mode. */
export function CardModeToggle({
  mode,
  onChange,
}: {
  mode: CardMode;
  onChange: (nextMode: CardMode) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Card display mode"
      className="inline-flex items-center rounded-full border border-gray-200 dark:border-zinc-700 bg-gray-100/80 dark:bg-zinc-800/80 p-0.5 text-[11px] font-medium"
    >
      {CARD_MODE_OPTIONS.map((opt) => {
        const active = mode === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            className={`px-2.5 py-0.5 rounded-full transition-colors cursor-pointer ${
              active
                ? 'bg-white dark:bg-zinc-900 text-gray-900 dark:text-white shadow-xs font-semibold'
                : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

/** Compact selector for choosing which clue appears on the front of a Cloze deletion card. */
export function ClozeFrontHintSelect({
  hint,
  onChange,
}: {
  hint: ClozeFrontHint;
  onChange: (nextHint: ClozeFrontHint) => void;
}) {
  return (
    <select
      aria-label="Cloze front clue"
      value={hint}
      onChange={(e) => onChange(e.target.value as ClozeFrontHint)}
      className="px-2.5 py-1 rounded-full border border-gray-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[11px] font-medium text-gray-700 dark:text-gray-200 cursor-pointer"
    >
      {CLOZE_FRONT_HINT_OPTIONS.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.shortLabel}
        </option>
      ))}
    </select>
  );
}

interface FlashcardSessionProps {
  initialCards: VocabItem[];
  mode: StudyMode;
  initialCardMode?: CardMode;
  initialClozeFrontHint?: ClozeFrontHint;
  initialPreviews?: Record<string, RatingPreviewMap>;
  initialStats?: ReviewStats;
  onCardModeChange?: (mode: CardMode) => void;
  onClozeFrontHintChange?: (hint: ClozeFrontHint) => void;
  onReviewCard: (item: VocabItem, rating: ReviewRating) => Promise<ReviewVocabResponse>;
  onBuryCard?: (item: VocabItem) => Promise<void>;
  onSuspendCard?: (item: VocabItem) => Promise<void>;
  onExit: () => void;
}

const RATING_BUTTONS: {
  rating: ReviewRating;
  label: string;
  hotkey: string;
  fallbackInterval: string;
  containerClass: string;
  intervalClass: string;
}[] = [
  {
    rating: 'again',
    label: 'Again',
    hotkey: '1',
    fallbackInterval: '1m',
    containerClass:
      'border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 hover:bg-red-100/90 dark:hover:bg-red-950/60 text-red-700 dark:text-red-300',
    intervalClass: 'text-red-600 dark:text-red-400',
  },
  {
    rating: 'hard',
    label: 'Hard',
    hotkey: '2',
    fallbackInterval: '6m',
    containerClass:
      'border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100/90 dark:hover:bg-amber-950/60 text-amber-800 dark:text-amber-300',
    intervalClass: 'text-amber-700 dark:text-amber-400',
  },
  {
    rating: 'good',
    label: 'Good',
    hotkey: '3',
    fallbackInterval: '10m',
    containerClass:
      'border-green-200 dark:border-green-900/60 bg-green-50/70 dark:bg-green-950/30 hover:bg-green-100/90 dark:hover:bg-green-950/60 text-green-700 dark:text-green-300',
    intervalClass: 'text-green-700 dark:text-green-400',
  },
  {
    rating: 'easy',
    label: 'Easy',
    hotkey: '4',
    fallbackInterval: '4d',
    containerClass:
      'border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 hover:bg-blue-100/90 dark:hover:bg-blue-950/60 text-blue-700 dark:text-blue-300',
    intervalClass: 'text-blue-600 dark:text-blue-400',
  },
];

function shuffleCards(cards: VocabItem[]): VocabItem[] {
  const copy = [...cards];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Anki-style SM-2 spaced repetition review canvas for Sapling Study Deck cards. */
export default function FlashcardSession({
  initialCards,
  mode,
  initialCardMode = 'cloze',
  initialClozeFrontHint = 'sentence_translation',
  initialPreviews = {},
  initialStats,
  onCardModeChange,
  onClozeFrontHintChange,
  onReviewCard,
  onBuryCard,
  onSuspendCard,
  onExit,
}: FlashcardSessionProps) {
  const [queue, setQueue] = useState<VocabItem[]>(initialCards);
  const [practiceIndex, setPracticeIndex] = useState(0);
  const [cardMode, setCardMode] = useState<CardMode>(initialCardMode);
  const [clozeFrontHint, setClozeFrontHint] = useState<ClozeFrontHint>(initialClozeFrontHint);
  const [previewsById, setPreviewsById] = useState<Record<string, RatingPreviewMap>>(initialPreviews);
  const [stats, setStats] = useState<ReviewStats | undefined>(initialStats);
  const [isFlipped, setIsFlipped] = useState(false);
  const [showFrontClue, setShowFrontClue] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [studiedCardIds, setStudiedCardIds] = useState<string[]>([]);
  const [isComplete, setIsComplete] = useState(initialCards.length === 0);

  const currentCard = mode === 'due' ? queue[0] : queue[practiceIndex];

  const queueCounts = useMemo(() => {
    const slice = mode === 'due' ? queue : queue.slice(practiceIndex);
    return countSessionQueueBuckets(slice);
  }, [mode, practiceIndex, queue]);

  const activeBucket = useMemo(() => {
    const state = currentCard?.cardState || 'new';
    if (state === 'learning' || state === 'relearning') return 'learning';
    if (state === 'review') return 'review';
    return 'new';
  }, [currentCard]);

  const currentCategory = useMemo(
    () => (currentCard ? classifyCardCategory(currentCard) : 'new'),
    [currentCard]
  );

  const currentPreviews = currentCard ? previewsById[currentCard.id] : undefined;

  const clozeParts = useMemo(
    () => (currentCard ? splitClozeSentence(currentCard.term, currentCard.context) : null),
    [currentCard]
  );

  const hasContextSentence = Boolean(currentCard?.context?.trim()) && clozeParts !== null;
  const isAutoBasicFallback = cardMode === 'cloze' && !hasContextSentence;
  const effectiveCardMode: CardMode =
    cardMode === 'cloze' && hasContextSentence ? 'cloze' : 'basic';

  const handleCardModeChange = (nextMode: CardMode) => {
    setCardMode(nextMode);
    setShowFrontClue(false);
    onCardModeChange?.(nextMode);
  };

  const handleClozeFrontHintChange = (nextHint: ClozeFrontHint) => {
    setClozeFrontHint(nextHint);
    setShowFrontClue(false);
    onClozeFrontHintChange?.(nextHint);
  };

  const handleRate = useCallback(
    async (rating: ReviewRating) => {
      if (!currentCard || isSubmitting) return;
      setError('');
      setIsSubmitting(true);
      try {
        const res = await onReviewCard(currentCard, rating);
        const updatedCard = res.item;

        if (res.nextPreviews) {
          setPreviewsById((prev) => ({ ...prev, [updatedCard.id]: res.nextPreviews! }));
        }
        if (res.reviewStats) {
          setStats(res.reviewStats);
        }

        setStudiedCardIds((prev) =>
          prev.includes(currentCard.id) ? prev : [...prev, currentCard.id]
        );
        setIsFlipped(false);
        setShowFrontClue(false);

        if (mode === 'due') {
          const rest = queue.slice(1);
          const stillLearning =
            updatedCard.cardState === 'learning' || updatedCard.cardState === 'relearning';

          if (stillLearning) {
            const next = [...rest];
            const insertAt =
              rating === 'again' ? Math.min(next.length, 3) : next.length;
            next.splice(insertAt, 0, updatedCard);
            setQueue(next);
          } else {
            setQueue(rest);
            if (rest.length === 0) {
              setIsComplete(true);
            }
          }
        } else {
          setQueue((prev) =>
            prev.map((card, idx) => (idx === practiceIndex ? updatedCard : card))
          );
          if (practiceIndex + 1 >= queue.length) {
            setIsComplete(true);
          } else {
            setPracticeIndex((prev) => prev + 1);
          }
        }
      } catch {
        setError('Could not save review rating. Please try again.');
      } finally {
        setIsSubmitting(false);
      }
    },
    [currentCard, isSubmitting, mode, onReviewCard, practiceIndex, queue]
  );

  const handleHoldCard = useCallback(
    async (action: 'bury' | 'suspend') => {
      if (!currentCard || isSubmitting) return;
      const handler = action === 'bury' ? onBuryCard : onSuspendCard;
      if (!handler) return;

      setError('');
      setIsSubmitting(true);
      try {
        await handler(currentCard);
        const activeIdx = mode === 'due' ? 0 : practiceIndex;
        const nextQueue = queue.filter((_, idx) => idx !== activeIdx);
        setQueue(nextQueue);
        setIsFlipped(false);
        setShowFrontClue(false);
        if (nextQueue.length === 0) {
          setIsComplete(true);
        } else if (mode === 'practice' && practiceIndex >= nextQueue.length) {
          setPracticeIndex(nextQueue.length - 1);
        }
      } catch {
        setError(
          action === 'bury'
            ? 'Could not bury this card. Please try again.'
            : 'Could not suspend this card. Please try again.'
        );
      } finally {
        setIsSubmitting(false);
      }
    },
    [currentCard, isSubmitting, mode, onBuryCard, onSuspendCard, practiceIndex, queue]
  );

  const handleShuffle = () => {
    setQueue((prev) => shuffleCards(prev));
    setPracticeIndex(0);
    setIsFlipped(false);
    setShowFrontClue(false);
    setIsComplete(false);
  };

  useEffect(() => {
    if (isComplete || !currentCard) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'A')
      ) {
        return;
      }

      if (event.code === 'Space' || event.key === 'Enter') {
        event.preventDefault();
        if (!isFlipped) {
          setIsFlipped(true);
        }
      } else if ((event.key === 'b' || event.key === 'B') && onBuryCard) {
        event.preventDefault();
        void handleHoldCard('bury');
      } else if ((event.key === 's' || event.key === 'S') && onSuspendCard) {
        event.preventDefault();
        void handleHoldCard('suspend');
      } else if (isFlipped) {
        if (event.key === '1') void handleRate('again');
        else if (event.key === '2') void handleRate('hard');
        else if (event.key === '3') void handleRate('good');
        else if (event.key === '4') void handleRate('easy');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentCard, handleHoldCard, handleRate, isComplete, isFlipped, onBuryCard, onSuspendCard]);

  if (isComplete || !currentCard) {
    return (
      <div className="max-w-xl mx-auto py-12 px-4">
        <div className="bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 rounded-2xl p-8 shadow-sm text-center space-y-6">
          <div className="space-y-2">
            <span className="inline-block text-xs font-semibold uppercase tracking-wide px-3 py-1 rounded-full bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300">
              {mode === 'due' ? 'Due Queue Clear' : 'Practice Complete'}
            </span>
            <h2 className="text-2xl font-bold text-gray-900 dark:text-white">
              Congratulations! {studiedCardIds.length}{' '}
              {studiedCardIds.length === 1 ? 'card' : 'cards'} finished
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {stats && stats.currentStreak > 0
                ? `${stats.currentStreak}d study streak • Scheduled with SM-2 intervals.`
                : 'Cards scheduled with SM-2 intervals.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {mode === 'practice' && initialCards.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setPracticeIndex(0);
                  setStudiedCardIds([]);
                  setIsFlipped(false);
                  setShowFrontClue(false);
                  setIsComplete(false);
                }}
                className="px-4 py-2 rounded-full border border-gray-300 dark:border-zinc-600 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Practice Again
              </button>
            )}
            <button
              type="button"
              onClick={onExit}
              className="px-5 py-2 rounded-full bg-green-600 hover:bg-green-700 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              Back to Vocab
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto py-6 sm:py-10 px-4 flex flex-col min-h-[calc(100vh-7rem)] justify-between gap-5">
      {/* Minimal Anki Top Bar: Back | Blue+Red+Green Queue Counts | Stats */}
      <header className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onExit}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white cursor-pointer"
        >
          <span>←</span>
          <span>Vocab</span>
        </button>

        {mode === 'due' ? (
          <div
            aria-label="Anki due queue counters"
            className="flex items-center gap-2.5 text-sm font-bold tabular-nums"
          >
            <span
              title="New cards"
              className={`text-blue-600 dark:text-blue-400 ${
                activeBucket === 'new' ? 'underline decoration-2 underline-offset-4' : 'opacity-80'
              }`}
            >
              {queueCounts.new}
            </span>
            <span className="text-gray-300 dark:text-zinc-600 font-normal">+</span>
            <span
              title="Learning / relearning cards"
              className={`text-red-600 dark:text-red-400 ${
                activeBucket === 'learning'
                  ? 'underline decoration-2 underline-offset-4'
                  : 'opacity-80'
              }`}
            >
              {queueCounts.learning}
            </span>
            <span className="text-gray-300 dark:text-zinc-600 font-normal">+</span>
            <span
              title="Review cards due"
              className={`text-green-600 dark:text-green-400 ${
                activeBucket === 'review' ? 'underline decoration-2 underline-offset-4' : 'opacity-80'
              }`}
            >
              {queueCounts.review}
            </span>
          </div>
        ) : (
          <span className="text-xs font-semibold text-gray-600 dark:text-gray-300 tabular-nums">
            Practice {practiceIndex + 1} / {queue.length}
          </span>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 text-xs text-gray-500 dark:text-gray-400">
          {stats && (
            <span className="hidden sm:inline tabular-nums">
              {stats.todayReviews} today{stats.currentStreak > 0 ? ` • ${stats.currentStreak}d` : ''}
            </span>
          )}
          <CardModeToggle mode={cardMode} onChange={handleCardModeChange} />
          {cardMode === 'cloze' && (
            <ClozeFrontHintSelect hint={clozeFrontHint} onChange={handleClozeFrontHintChange} />
          )}
          <button
            type="button"
            onClick={handleShuffle}
            className="px-2.5 py-1 rounded-full border border-gray-200 dark:border-zinc-700 text-[11px] font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-zinc-800 cursor-pointer"
          >
            Shuffle
          </button>
        </div>
      </header>

      {/* Centered Anki Card Canvas */}
      <main className="flex-1 flex flex-col justify-center">
        <div
          role="button"
          tabIndex={0}
          onClick={() => {
            if (!isFlipped) setIsFlipped(true);
          }}
          onKeyDown={(e) => {
            if (
              e.target === e.currentTarget &&
              !isFlipped &&
              (e.key === 'Enter' || e.code === 'Space')
            ) {
              e.preventDefault();
              setIsFlipped(true);
            }
          }}
          aria-label={
            isFlipped
              ? 'Answer shown. Choose Again, Hard, Good, or Easy below.'
              : 'Card front. Click or press Space to show answer.'
          }
          className={`min-h-[340px] bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 rounded-2xl p-6 sm:p-10 shadow-sm flex flex-col justify-between transition-colors ${
            !isFlipped
              ? 'cursor-pointer hover:border-gray-300 dark:hover:border-zinc-700 select-none'
              : ''
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <VideoBadges level={currentCard.level} dialect={currentCard.dialect} size="sm" />
              <span
                title={CARD_CATEGORY_META[currentCategory].description}
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${CARD_CATEGORY_META[currentCategory].badgeClass}`}
              >
                {CARD_CATEGORY_META[currentCategory].label}
              </span>
              {isAutoBasicFallback && (
                <span
                  title="No saved sentence yet — automatically shown as a Basic card"
                  className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100/80 dark:bg-amber-900/30 text-amber-800 dark:text-amber-300"
                >
                  No sentence • Basic fallback
                </span>
              )}
            </div>
            <span className="text-[11px] font-medium text-gray-400 dark:text-gray-500 tabular-nums">
              {currentCard.cardState === 'review' && (currentCard.intervalDays ?? 0) > 0
                ? `${Math.round(currentCard.intervalDays ?? 1)}d ivl • ease ${(
                    currentCard.easeFactor ?? 2.5
                  ).toFixed(2)}`
                : currentCard.cardState || 'new'}
            </span>
          </div>

          <div className="my-auto py-8 text-center space-y-5">
            {effectiveCardMode === 'cloze' && clozeParts ? (
              (() => {
                const wordHint = currentCard.translation?.trim() || '';
                const showsInlineWordHint =
                  clozeFrontHint === 'word_translation' || clozeFrontHint === 'both_translations';
                const clozeBlankText =
                  showsInlineWordHint && wordHint ? `[... (${wordHint})]` : '[...]';
                const showsSentenceTranslationOnFront =
                  clozeFrontHint === 'sentence_translation' ||
                  clozeFrontHint === 'both_translations';

                return (
                  <>
                    <h2 className="text-2xl sm:text-3xl font-semibold leading-relaxed text-gray-900 dark:text-white max-w-xl mx-auto break-words">
                      {clozeParts.before}
                      {!isFlipped ? (
                        <span
                          aria-label={
                            currentCard.term.trim().includes(' ')
                              ? 'Missing phrase'
                              : 'Missing word'
                          }
                          title={
                            clozeParts.matchedInSentence
                              ? undefined
                              : 'Saved form differs from inflected word in sentence'
                          }
                          className="inline-block px-2 py-0.5 mx-0.5 rounded-md bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-bold tracking-wide border border-blue-200 dark:border-blue-800"
                        >
                          {clozeBlankText}
                        </span>
                      ) : (
                        <mark className="px-1.5 py-0.5 rounded-md bg-green-100 dark:bg-green-950/70 text-green-800 dark:text-green-300 font-bold">
                          {clozeParts.match}
                        </mark>
                      )}
                      {clozeParts.after}
                    </h2>

                    {!isFlipped ? (
                      <>
                        {showsSentenceTranslationOnFront && currentCard.contextTranslation && (
                          <p className="text-sm sm:text-base text-gray-600 dark:text-gray-300 max-w-lg mx-auto">
                            {currentCard.contextTranslation}
                          </p>
                        )}
                        {clozeFrontHint === 'blank_only' &&
                          (currentCard.contextTranslation || wordHint) && (
                            <div>
                              {showFrontClue ? (
                                <div className="space-y-1 max-w-lg mx-auto">
                                  {wordHint && (
                                    <p className="text-sm font-medium text-blue-700 dark:text-blue-300">
                                      Clue: {wordHint}
                                    </p>
                                  )}
                                  {currentCard.contextTranslation && (
                                    <p className="text-sm sm:text-base text-gray-600 dark:text-gray-300">
                                      {currentCard.contextTranslation}
                                    </p>
                                  )}
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setShowFrontClue(true);
                                  }}
                                  className="text-xs text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                                >
                                  Show clue
                                </button>
                              )}
                            </div>
                          )}
                      </>
                    ) : (
                      <>
                        {currentCard.contextTranslation && (
                          <p className="text-sm sm:text-base text-gray-600 dark:text-gray-300 max-w-lg mx-auto">
                            {currentCard.contextTranslation}
                          </p>
                        )}
                        <div className="space-y-4">
                          <hr className="border-gray-200 dark:border-zinc-800 max-w-md mx-auto" />

                          <div className="space-y-1">
                            <p className="text-xl font-semibold text-green-700 dark:text-green-400">
                              {currentCard.term}
                              {currentCard.translation && (
                                <>
                                  <span className="text-gray-400 dark:text-zinc-500 font-normal">
                                    {' — '}
                                  </span>
                                  <span>{currentCard.translation}</span>
                                </>
                              )}
                            </p>
                            {!currentCard.translation && (
                              <p className="text-xs italic text-gray-400">
                                No word translation saved
                              </p>
                            )}
                          </div>
                        </div>
                      </>
                    )}
                  </>
                );
              })()
            ) : (
              <>
                <h2 className="text-3xl sm:text-4xl font-bold text-gray-900 dark:text-white break-words">
                  {currentCard.term}
                </h2>

                {!isFlipped ? (
                  <div className="space-y-3">
                    {currentCard.context && (
                      <div>
                        {showFrontClue ? (
                          <p className="text-sm text-gray-600 dark:text-gray-400 italic max-w-md mx-auto">
                            &ldquo;{currentCard.context}&rdquo;
                          </p>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setShowFrontClue(true);
                            }}
                            className="text-xs text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                          >
                            Show sentence hint
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-4">
                    <hr className="border-gray-200 dark:border-zinc-800 max-w-md mx-auto" />

                    <p className="text-xl font-semibold text-green-700 dark:text-green-400">
                      {currentCard.translation || (
                        <span className="text-sm font-normal italic text-gray-400">
                          No word translation saved
                        </span>
                      )}
                    </p>

                    {(currentCard.context || currentCard.contextTranslation) && (
                      <div className="space-y-1 max-w-lg mx-auto">
                        {currentCard.context && (
                          <p className="text-sm text-gray-700 dark:text-gray-300 italic">
                            &ldquo;{currentCard.context}&rdquo;
                          </p>
                        )}
                        {currentCard.contextTranslation && (
                          <p className="text-xs text-gray-500 dark:text-gray-400">
                            {currentCard.contextTranslation}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            {isFlipped && (
              <div className="pt-1 text-xs text-gray-500 dark:text-gray-400">
                <Link
                  href={`/videos/${currentCard.videoId}`}
                  className="hover:text-green-600 dark:hover:text-green-400 hover:underline"
                >
                  {currentCard.videoTitle || currentCard.videoId}
                </Link>
                {' • '}
                <span className="font-mono tabular-nums">
                  @ {formatTimestamp(currentCard.timestampSec)}
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-400 dark:text-gray-500">
            <span>{isFlipped ? 'Rate recall below' : 'Press Space to show answer'}</span>
            <div className="flex items-center gap-3">
              {(onBuryCard || onSuspendCard) && (
                <div
                  className="inline-flex items-center gap-1.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  {onBuryCard && (
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => void handleHoldCard('bury')}
                      title="Skip until tomorrow [B]"
                      className="px-2 py-0.5 rounded-md border border-gray-200 dark:border-zinc-700 text-[10px] font-medium text-gray-600 dark:text-gray-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 hover:text-amber-700 dark:hover:text-amber-300 disabled:opacity-50 cursor-pointer"
                    >
                      Bury [B]
                    </button>
                  )}
                  {onSuspendCard && (
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => void handleHoldCard('suspend')}
                      title="Pause card until manually resumed [S]"
                      className="px-2 py-0.5 rounded-md border border-gray-200 dark:border-zinc-700 text-[10px] font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-zinc-800 hover:text-gray-900 dark:hover:text-white disabled:opacity-50 cursor-pointer"
                    >
                      Suspend [S]
                    </button>
                  )}
                </div>
              )}
              {currentCard.reps ? (
                <span className="tabular-nums">
                  {currentCard.reps} {currentCard.reps === 1 ? 'rep' : 'reps'}
                  {currentCard.lapses ? ` • ${currentCard.lapses} lapses` : ''}
                </span>
              ) : (
                <span>New card</span>
              )}
            </div>
          </div>
        </div>
      </main>

      {error && (
        <p role="alert" className="text-center text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      )}

      {/* Bottom Anki Control Dock */}
      <footer className="pb-2">
        {!isFlipped ? (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => setIsFlipped(true)}
              className="w-full sm:w-auto min-w-[220px] px-8 py-3 rounded-xl bg-gray-900 dark:bg-zinc-100 hover:bg-gray-800 dark:hover:bg-white text-white dark:text-zinc-900 text-sm font-semibold shadow-sm transition-colors cursor-pointer"
            >
              Show Answer
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-4 gap-2 sm:gap-3">
            {RATING_BUTTONS.map((btn) => {
              const intervalLabel = currentPreviews?.[btn.rating] || btn.fallbackInterval;
              return (
                <button
                  key={btn.rating}
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => void handleRate(btn.rating)}
                  className={`flex flex-col items-center justify-center py-2.5 px-2 rounded-xl border transition-colors disabled:opacity-50 cursor-pointer ${btn.containerClass}`}
                >
                  <span className={`text-[11px] font-semibold tabular-nums ${btn.intervalClass}`}>
                    {intervalLabel}
                  </span>
                  <span className="text-xs sm:text-sm font-bold mt-0.5">{btn.label}</span>
                  <span className="text-[10px] opacity-60 mt-0.5 hidden sm:inline">
                    [{btn.hotkey}]
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </footer>
    </div>
  );
}
