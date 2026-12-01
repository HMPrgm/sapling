'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import VideoBadges from '../../../components/VideoBadges';
import VocabExportMenu from '../../../components/VocabExportMenu';
import { Video } from '../../../lib/videos';
import { VocabItem, formatTimestamp } from '../../../lib/vocab';

interface VocabReviewModalProps {
  isOpen: boolean;
  triggeredByVideoEnd: boolean;
  video: Video;
  notes: VocabItem[];
  isAuthenticated: boolean;
  onClose: () => void;
  onUpdateNote: (
    id: string,
    patch: { term: string; translation: string; context: string; contextTranslation?: string }
  ) => Promise<void>;
  onAddToDeck: (ids: string[]) => Promise<VocabItem[]>;
}

export default function VocabReviewModal({
  isOpen,
  triggeredByVideoEnd,
  video,
  notes,
  isAuthenticated,
  onClose,
  onUpdateNote,
  onAddToDeck,
}: VocabReviewModalProps) {
  return isOpen ? (
    <VocabReviewDialogContent
      triggeredByVideoEnd={triggeredByVideoEnd}
      video={video}
      notes={notes}
      isAuthenticated={isAuthenticated}
      onClose={onClose}
      onUpdateNote={onUpdateNote}
      onAddToDeck={onAddToDeck}
    />
  ) : null;
}

function VocabReviewDialogContent({
  triggeredByVideoEnd,
  video,
  notes,
  isAuthenticated,
  onClose,
  onUpdateNote,
  onAddToDeck,
}: Omit<VocabReviewModalProps, 'isOpen'>) {
  const defaultSelected = () => {
    const notInDeck = notes.filter((n) => !n.inDeck).map((n) => n.id);
    return new Set(notInDeck.length > 0 ? notInDeck : notes.map((n) => n.id));
  };

  const [selectedIds, setSelectedIds] = useState<Set<string>>(defaultSelected);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTerm, setEditTerm] = useState('');
  const [editTranslation, setEditTranslation] = useState('');
  const [editContext, setEditContext] = useState('');
  const [editContextTranslation, setEditContextTranslation] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const [isAddingToDeck, setIsAddingToDeck] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const allSelected = notes.length > 0 && selectedIds.size === notes.length;

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(notes.map((n) => n.id)));
    }
  };

  const startEdit = (note: VocabItem) => {
    setEditingId(note.id);
    setEditTerm(note.term);
    setEditTranslation(note.translation);
    setEditContext(note.context || '');
    setEditContextTranslation(note.contextTranslation || '');
  };

  const handleSaveEdit = async (id: string) => {
    const trimmed = editTerm.trim();
    if (!trimmed) return;
    setErrorMessage('');
    setIsSavingEdit(true);
    try {
      await onUpdateNote(id, {
        term: trimmed,
        translation: editTranslation.trim(),
        context: editContext.trim(),
        contextTranslation: editContextTranslation.trim(),
      });
      setEditingId(null);
    } catch {
      setErrorMessage('Could not save changes to this word.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const selectedNotes = notes.filter((n) => selectedIds.has(n.id));

  const handleAddSelectedToDeck = async () => {
    if (selectedNotes.length === 0) return;
    setErrorMessage('');
    setStatusMessage('');
    setIsAddingToDeck(true);
    try {
      const updated = await onAddToDeck(selectedNotes.map((n) => n.id));
      const count = updated.length;
      setStatusMessage(
        count === 1
          ? 'Added 1 word to your Study Deck.'
          : `Added ${count} words to your Study Deck.`
      );
    } catch {
      setErrorMessage('Failed to add selected words to your Study Deck.');
    } finally {
      setIsAddingToDeck(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="review-modal-title"
    >
      <div
        className="w-full max-w-2xl max-h-[85vh] bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 rounded-2xl shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-100 dark:border-zinc-800 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 id="review-modal-title" className="text-lg font-bold text-gray-900 dark:text-white">
              {triggeredByVideoEnd ? 'Video Complete — Review Your Vocab' : 'Review Captured Vocab'}
            </h2>
            <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5 truncate">
              {video.title}
            </p>
            <div className="mt-2">
              <VideoBadges level={video.level} dialect={video.dialect} size="sm" />
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close review modal"
            className="p-1.5 rounded-full text-gray-500 hover:bg-gray-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
          {notes.length === 0 ? (
            <div className="text-center py-10 text-sm text-gray-500 dark:text-gray-400">
              You didn&apos;t note any vocabulary words during this video yet. Add words anytime in the Vocab Notes panel!
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between text-xs text-gray-600 dark:text-gray-400 pb-1">
                <button
                  type="button"
                  onClick={toggleSelectAll}
                  className="font-medium text-green-600 dark:text-green-400 hover:underline cursor-pointer"
                >
                  {allSelected ? 'Deselect all' : 'Select all'}
                </button>
                <span>
                  {selectedIds.size} of {notes.length} selected
                </span>
              </div>

              {notes.map((note) => (
                <div
                  key={note.id}
                  className="rounded-xl border border-gray-200 dark:border-zinc-800 bg-gray-50/70 dark:bg-zinc-800/50 p-3.5"
                >
                  {editingId === note.id ? (
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={editTerm}
                        onChange={(e) => setEditTerm(e.target.value)}
                        aria-label="Edit term"
                        className="w-full px-3 py-1.5 text-sm rounded-lg border border-gray-300 dark:border-zinc-600 bg-white dark:bg-zinc-900 text-gray-900 dark:text-white"
                      />
                      <input
                        type="text"
                        value={editTranslation}
                        onChange={(e) => setEditTranslation(e.target.value)}
                        placeholder="Translation"
                        aria-label="Edit translation"
                        className="w-full px-3 py-1.5 text-xs rounded-lg border border-gray-300 dark:border-zinc-600 bg-white dark:bg-zinc-900 text-gray-900 dark:text-white"
                      />
                      <input
                        type="text"
                        value={editContext}
                        onChange={(e) => setEditContext(e.target.value)}
                        placeholder="Sentence / context"
                        aria-label="Edit context"
                        className="w-full px-3 py-1.5 text-xs rounded-lg border border-gray-300 dark:border-zinc-600 bg-white dark:bg-zinc-900 text-gray-900 dark:text-white"
                      />
                      <input
                        type="text"
                        value={editContextTranslation}
                        onChange={(e) => setEditContextTranslation(e.target.value)}
                        placeholder="Sentence English translation"
                        aria-label="Edit sentence translation"
                        className="w-full px-3 py-1.5 text-xs rounded-lg border border-gray-300 dark:border-zinc-600 bg-white dark:bg-zinc-900 text-gray-900 dark:text-white"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="px-3 py-1 text-xs rounded-lg border border-gray-300 dark:border-zinc-600 text-gray-700 dark:text-gray-300 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={isSavingEdit || !editTerm.trim()}
                          onClick={() => void handleSaveEdit(note.id)}
                          className="px-3 py-1 text-xs rounded-lg bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white font-medium cursor-pointer"
                        >
                          {isSavingEdit ? 'Saving...' : 'Save'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(note.id)}
                        onChange={() => toggleSelect(note.id)}
                        aria-label={`Select ${note.term}`}
                        className="mt-1 rounded border-gray-300 text-green-600 focus:ring-green-500 cursor-pointer"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-gray-900 dark:text-white">
                            {note.term}
                          </span>
                          <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 tabular-nums">
                            {formatTimestamp(note.timestampSec)}
                          </span>
                          {note.inDeck && (
                            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300">
                              In Deck
                            </span>
                          )}
                        </div>
                        {note.translation && (
                          <p className="text-xs text-gray-700 dark:text-gray-300 mt-0.5">
                            {note.translation}
                          </p>
                        )}
                        {note.context && (
                          <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1 italic">
                            &ldquo;{note.context}&rdquo;
                          </p>
                        )}
                        {note.contextTranslation && (
                          <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                            {note.contextTranslation}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => startEdit(note)}
                        className="text-xs text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200 cursor-pointer"
                      >
                        Edit
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </>
          )}

          {statusMessage && (
            <div className="rounded-xl border border-green-200 dark:border-green-900/60 bg-green-50 dark:bg-green-950/30 px-4 py-2.5 text-xs text-green-800 dark:text-green-200 flex items-center justify-between gap-2">
              <span>{statusMessage}</span>
              <Link
                href="/vocab"
                className="font-semibold text-green-700 dark:text-green-300 hover:underline whitespace-nowrap"
              >
                Open Study Deck →
              </Link>
            </div>
          )}

          {errorMessage && (
            <div role="alert" className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
              {errorMessage}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-gray-100 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {!isAuthenticated && notes.length > 0 ? (
            <div className="text-xs text-amber-800 dark:text-amber-300">
              <Link
                href={`/login?next=${encodeURIComponent(`/videos/${video.id}`)}`}
                className="font-semibold text-green-700 dark:text-green-400 hover:underline"
              >
                Sign in with Google
              </Link>{' '}
              to save these words to your Study Deck.
            </div>
          ) : (
            <div className="text-xs text-gray-500 dark:text-gray-400">
              {notes.length > 0 ? 'Save selected words to review later or copy them now.' : ''}
            </div>
          )}

          <div className="flex items-center gap-2 self-end sm:self-auto">
            {notes.length > 0 && (
              <>
                <VocabExportMenu
                  items={selectedNotes}
                  label="Export Selected"
                  filenamePrefix={`sapling-${video.id}`}
                  align="right"
                  openDirection="up"
                  onError={setErrorMessage}
                />
                {isAuthenticated && (
                  <button
                    type="button"
                    disabled={isAddingToDeck || selectedNotes.length === 0}
                    onClick={() => void handleAddSelectedToDeck()}
                    className="px-4 py-2 rounded-full bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    {isAddingToDeck ? 'Adding...' : 'Add Selected to Study Deck'}
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-full border border-gray-300 dark:border-zinc-600 text-xs font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
