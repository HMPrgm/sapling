'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import VideoBadges from '../../components/VideoBadges';
import { VocabItem, VocabStatus, formatTimestamp } from '../../lib/vocab';

interface FlashcardSessionProps {
  initialCards: VocabItem[];
  onMarkStatus: (item: VocabItem, status: VocabStatus) => Promise<void>;
  onExit: () => void;
}

function shuffleCards(cards: VocabItem[]): VocabItem[] {
  const copy = [...cards];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Interactive active-recall flashcard review session for Study Deck / vocab items. */
export default function FlashcardSession({
  initialCards,
  onMarkStatus,
  onExit,
}: FlashcardSessionProps) {
  const [deck, setDeck] = useState<VocabItem[]>(initialCards);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [sessionResults, setSessionResults] = useState<Record<string, VocabStatus>>({});
  const [isComplete, setIsComplete] = useState(false);

  const currentCard = deck[currentIndex];
  const progressPercent = deck.length > 0 ? Math.round(((currentIndex + (isComplete ? 1 : 0)) / deck.length) * 100) : 0;

  const advanceOrFinish = useCallback(() => {
    setIsFlipped(false);
    setShowHint(false);
    if (currentIndex + 1 >= deck.length) {
      setIsComplete(true);
    } else {
      setCurrentIndex((prev) => prev + 1);
    }
  }, [currentIndex, deck.length]);

  const handleRate = useCallback(
    async (status: 'learning' | 'known') => {
      if (!currentCard || isUpdating) return;
      setIsUpdating(true);
      try {
        await onMarkStatus(currentCard, status);
        setDeck((prev) =>
          prev.map((item) => (item.id === currentCard.id ? { ...item, status } : item))
        );
        setSessionResults((prev) => ({ ...prev, [currentCard.id]: status }));
        advanceOrFinish();
      } finally {
        setIsUpdating(false);
      }
    },
    [advanceOrFinish, currentCard, isUpdating, onMarkStatus]
  );

  const handleShuffle = () => {
    setDeck(shuffleCards(deck));
    setCurrentIndex(0);
    setIsFlipped(false);
    setShowHint(false);
    setSessionResults({});
    setIsComplete(false);
  };

  const handleRestart = (onlyStillLearning: boolean) => {
    const nextDeck = onlyStillLearning
      ? deck.filter((card) => (sessionResults[card.id] ?? card.status) === 'learning')
      : deck;
    if (nextDeck.length === 0) return;
    setDeck(nextDeck);
    setCurrentIndex(0);
    setIsFlipped(false);
    setShowHint(false);
    setSessionResults({});
    setIsComplete(false);
  };

  useEffect(() => {
    if (isComplete || !currentCard) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'A')) {
        return;
      }

      if (event.code === 'Space' || event.key === 'Enter') {
        event.preventDefault();
        setIsFlipped((prev) => !prev);
      } else if (isFlipped && event.key === '1') {
        void handleRate('learning');
      } else if (isFlipped && event.key === '2') {
        void handleRate('known');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentCard, handleRate, isComplete, isFlipped]);

  const knownInSession = Object.values(sessionResults).filter((s) => s === 'known').length;
  const learningInSession = Object.values(sessionResults).filter((s) => s === 'learning').length;

  if (isComplete || !currentCard) {
    return (
      <div className="max-w-xl mx-auto py-10 px-4">
        <div className="bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 rounded-2xl p-8 shadow-sm text-center space-y-6">
          <div className="space-y-2">
            <span className="inline-block text-xs font-semibold uppercase tracking-wide px-3 py-1 rounded-full bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300">
              Session Complete
            </span>
            <h2 className="text-2xl font-bold text-gray-900 dark:text-white">
              Reviewed {deck.length} {deck.length === 1 ? 'card' : 'cards'}
            </h2>
          </div>

          <div className="grid grid-cols-2 gap-3 text-left">
            <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/20 p-4">
              <p className="text-xs font-medium text-amber-800 dark:text-amber-300">Still learning</p>
              <p className="text-2xl font-bold text-amber-900 dark:text-amber-200 mt-1">{learningInSession}</p>
            </div>
            <div className="rounded-xl border border-green-200 dark:border-green-900/50 bg-green-50/70 dark:bg-green-950/20 p-4">
              <p className="text-xs font-medium text-green-800 dark:text-green-300">Known</p>
              <p className="text-2xl font-bold text-green-900 dark:text-green-200 mt-1">{knownInSession}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {learningInSession > 0 && (
              <button
                type="button"
                onClick={() => handleRestart(true)}
                className="px-4 py-2 rounded-full bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                Review Still Learning ({learningInSession})
              </button>
            )}
            <button
              type="button"
              onClick={() => handleRestart(false)}
              className="px-4 py-2 rounded-full bg-green-600 hover:bg-green-700 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              Review All Again
            </button>
            <button
              type="button"
              onClick={onExit}
              className="px-4 py-2 rounded-full border border-gray-300 dark:border-zinc-600 text-xs font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              Back to Study Deck
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto py-8 px-4 space-y-5">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onExit}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white cursor-pointer"
        >
          <span>←</span>
          <span>Back to Study Deck</span>
        </button>

        <div className="flex items-center gap-3">
          <span className="text-xs font-medium text-gray-500 dark:text-gray-400 tabular-nums">
            Card {currentIndex + 1} of {deck.length}
          </span>
          <button
            type="button"
            onClick={handleShuffle}
            className="px-3 py-1 rounded-full border border-gray-300 dark:border-zinc-700 text-xs font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-zinc-800 cursor-pointer"
          >
            Shuffle
          </button>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="w-full h-1.5 rounded-full bg-gray-100 dark:bg-zinc-800 overflow-hidden">
        <div
          className="h-full rounded-full bg-green-600 dark:bg-green-500 transition-all"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      {/* Flashcard */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => setIsFlipped((prev) => !prev)}
        onKeyDown={(e) => {
          if (e.target === e.currentTarget && (e.key === 'Enter' || e.code === 'Space')) {
            e.preventDefault();
            setIsFlipped((prev) => !prev);
          }
        }}
        aria-label={isFlipped ? 'Flashcard answer revealed. Click to show front.' : 'Flashcard front. Click to reveal answer.'}
        className="min-h-[300px] bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 rounded-2xl p-6 sm:p-8 shadow-sm flex flex-col justify-between cursor-pointer select-none hover:border-gray-300 dark:hover:border-zinc-700 transition-colors"
      >
        <div className="flex items-center justify-between gap-2">
          <VideoBadges level={currentCard.level} dialect={currentCard.dialect} size="sm" />
          <span className="text-[11px] font-medium uppercase tracking-wide px-2 py-0.5 rounded bg-gray-100 dark:bg-zinc-800 text-gray-600 dark:text-gray-300">
            {currentCard.status}
          </span>
        </div>

        <div className="my-auto py-8 text-center space-y-4">
          <h2 className="text-3xl sm:text-4xl font-bold text-gray-900 dark:text-white break-words">
            {currentCard.term}
          </h2>

          {!isFlipped ? (
            <div className="space-y-3">
              {currentCard.context && (
                <div>
                  {showHint ? (
                    <p className="text-sm text-gray-600 dark:text-gray-400 italic max-w-md mx-auto">
                      &ldquo;{currentCard.context}&rdquo;
                    </p>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowHint(true);
                      }}
                      className="text-xs text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      Show sentence hint
                    </button>
                  )}
                </div>
              )}
              <p className="text-xs text-gray-400 dark:text-gray-500">
                Click card or press Space to reveal translation
              </p>
            </div>
          ) : (
            <div className="pt-4 border-t border-gray-100 dark:border-zinc-800 space-y-3">
              <p className="text-xl font-semibold text-green-700 dark:text-green-400">
                {currentCard.translation || (
                  <span className="text-sm font-normal italic text-gray-400">
                    No translation saved
                  </span>
                )}
              </p>

              {currentCard.context && (
                <div className="space-y-1 max-w-lg mx-auto">
                  <p className="text-sm text-gray-600 dark:text-gray-300 italic">
                    &ldquo;{currentCard.context}&rdquo;
                  </p>
                  {currentCard.contextTranslation && (
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      {currentCard.contextTranslation}
                    </p>
                  )}
                </div>
              )}

              <div className="pt-1 text-xs text-gray-500 dark:text-gray-400">
                <Link
                  href={`/videos/${currentCard.videoId}`}
                  onClick={(e) => e.stopPropagation()}
                  className="hover:text-green-600 dark:hover:text-green-400 hover:underline"
                >
                  {currentCard.videoTitle || currentCard.videoId}
                </Link>
                {' • '}
                <span className="font-mono tabular-nums">
                  @ {formatTimestamp(currentCard.timestampSec)}
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between text-[11px] text-gray-400 dark:text-gray-500">
          <span>{isFlipped ? 'Back (Answer)' : 'Front (Recall)'}</span>
          <span>Space: flip{isFlipped ? ' • 1: learning • 2: known' : ''}</span>
        </div>
      </div>

      {/* Controls */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          disabled={currentIndex === 0}
          onClick={() => {
            setCurrentIndex((prev) => Math.max(0, prev - 1));
            setIsFlipped(false);
            setShowHint(false);
          }}
          className="px-3.5 py-2 rounded-full border border-gray-300 dark:border-zinc-700 text-xs font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-zinc-800 disabled:opacity-40 cursor-pointer"
        >
          Previous
        </button>

        {!isFlipped ? (
          <button
            type="button"
            onClick={() => setIsFlipped(true)}
            className="px-6 py-2.5 rounded-full bg-gray-900 dark:bg-zinc-100 hover:bg-gray-800 dark:hover:bg-white text-white dark:text-zinc-900 text-xs font-semibold transition-colors cursor-pointer"
          >
            Show Answer
          </button>
        ) : (
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={isUpdating}
              onClick={() => void handleRate('learning')}
              className="px-5 py-2.5 rounded-full bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              Still learning
            </button>
            <button
              type="button"
              disabled={isUpdating}
              onClick={() => void handleRate('known')}
              className="px-5 py-2.5 rounded-full bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              Known
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={advanceOrFinish}
          className="px-3.5 py-2 rounded-full border border-gray-300 dark:border-zinc-700 text-xs font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-zinc-800 cursor-pointer"
        >
          Skip
        </button>
      </div>
    </div>
  );
}
