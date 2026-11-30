'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '../../../components/AuthProvider';
import { Video } from '../../../lib/videos';
import {
  VocabItem,
  formatTimestamp,
  loadGuestVocab,
  saveGuestVocab,
} from '../../../lib/vocab';

interface VocabNotesPanelProps {
  video: Video;
  currentTime: number;
  pauseWhileTyping: boolean;
  onTogglePauseWhileTyping: (enabled: boolean) => void;
  onSeekTo: (seconds: number) => void;
  onStartTyping?: () => void;
  onFinishTyping?: () => void;
}

function createLocalID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `guest-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Side panel for capturing, editing, and seeking to vocabulary notes while watching a video. */
export default function VocabNotesPanel({
  video,
  currentTime,
  pauseWhileTyping,
  onTogglePauseWhileTyping,
  onSeekTo,
  onStartTyping,
  onFinishTyping,
}: VocabNotesPanelProps) {
  const { user, isLoading: authLoading } = useAuth();

  const [notes, setNotes] = useState<VocabItem[]>([]);
  const [isLoadingNotes, setIsLoadingNotes] = useState(true);
  const [error, setError] = useState('');

  // Add-note form state
  const [term, setTerm] = useState('');
  const [translation, setTranslation] = useState('');
  const [context, setContext] = useState('');
  const [capturedTime, setCapturedTime] = useState<number | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTerm, setEditTerm] = useState('');
  const [editTranslation, setEditTranslation] = useState('');
  const [editContext, setEditContext] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  useEffect(() => {
    if (authLoading) return;

    let cancelled = false;
    const loadNotes = async () => {
      if (!user) {
        const guestItems = await Promise.resolve(loadGuestVocab(video.id));
        if (!cancelled) {
          setNotes(guestItems);
          setIsLoadingNotes(false);
        }
        return;
      }

      try {
        const response = await fetch(`/api/vocab?videoId=${encodeURIComponent(video.id)}`, {
          credentials: 'include',
          cache: 'no-store',
        });
        if (!response.ok) {
          throw new Error('Failed to load vocab notes');
        }
        const data = (await response.json()) as { items?: VocabItem[] };
        if (!cancelled) {
          setNotes(data.items ?? []);
          setError('');
        }
      } catch {
        if (!cancelled) {
          setError('Could not load saved notes for this video.');
        }
      } finally {
        if (!cancelled) {
          setIsLoadingNotes(false);
        }
      }
    };

    void loadNotes();
    return () => {
      cancelled = true;
    };
  }, [authLoading, user, video.id]);

  const effectiveTimestamp = capturedTime ?? Math.max(0, Math.floor(currentTime));

  const handleTermFocus = () => {
    if (capturedTime === null && term === '') {
      setCapturedTime(Math.max(0, Math.floor(currentTime)));
    }
    onStartTyping?.();
  };

  const handleTermChange = (nextValue: string) => {
    if (term === '' && nextValue.trim() !== '' && capturedTime === null) {
      setCapturedTime(Math.max(0, Math.floor(currentTime)));
    }
    setTerm(nextValue);
  };

  const handleSyncTimestamp = () => {
    setCapturedTime(Math.max(0, Math.floor(currentTime)));
  };

  const handleAddNote = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedTerm = term.trim();
    if (!trimmedTerm) return;

    setError('');
    setIsSubmitting(true);
    const timestampSec = capturedTime ?? Math.max(0, Math.floor(currentTime));

    try {
      if (!user) {
        const nowIso = new Date().toISOString();
        const guestNote: VocabItem = {
          id: createLocalID(),
          videoId: video.id,
          videoTitle: video.title,
          dialect: video.dialect,
          level: video.level,
          term: trimmedTerm,
          translation: translation.trim(),
          context: context.trim(),
          timestampSec,
          inDeck: false,
          status: 'new',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        const nextNotes = [guestNote, ...notes];
        setNotes(nextNotes);
        saveGuestVocab(video.id, nextNotes);
      } else {
        const response = await fetch('/api/vocab', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            videoId: video.id,
            videoTitle: video.title,
            dialect: video.dialect,
            level: video.level,
            term: trimmedTerm,
            translation: translation.trim(),
            context: context.trim(),
            timestampSec,
          }),
        });
        if (!response.ok) {
          throw new Error('Failed to save note');
        }
        const data = (await response.json()) as { item: VocabItem };
        setNotes((prev) => [data.item, ...prev]);
      }

      setTerm('');
      setTranslation('');
      setContext('');
      setCapturedTime(null);
      onFinishTyping?.();
    } catch {
      setError('Failed to save note. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const startEditing = (note: VocabItem) => {
    setEditingId(note.id);
    setEditTerm(note.term);
    setEditTranslation(note.translation);
    setEditContext(note.context || '');
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditTerm('');
    setEditTranslation('');
    setEditContext('');
  };

  const handleSaveEdit = async (id: string) => {
    const trimmedTerm = editTerm.trim();
    if (!trimmedTerm) return;

    setError('');
    setIsSavingEdit(true);

    try {
      if (!user) {
        const nextNotes = notes.map((item) =>
          item.id === id
            ? {
                ...item,
                term: trimmedTerm,
                translation: editTranslation.trim(),
                context: editContext.trim(),
                updatedAt: new Date().toISOString(),
              }
            : item
        );
        setNotes(nextNotes);
        saveGuestVocab(video.id, nextNotes);
      } else {
        const response = await fetch(`/api/vocab/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            term: trimmedTerm,
            translation: editTranslation.trim(),
            context: editContext.trim(),
          }),
        });
        if (!response.ok) {
          throw new Error('Failed to update note');
        }
        const data = (await response.json()) as { item: VocabItem };
        setNotes((prev) => prev.map((item) => (item.id === id ? data.item : item)));
      }
      cancelEditing();
    } catch {
      setError('Could not update note.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDeleteNote = async (id: string) => {
    setError('');
    try {
      if (!user) {
        const nextNotes = notes.filter((item) => item.id !== id);
        setNotes(nextNotes);
        saveGuestVocab(video.id, nextNotes);
        return;
      }

      const response = await fetch(`/api/vocab/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!response.ok) {
        throw new Error('Failed to delete note');
      }
      setNotes((prev) => prev.filter((item) => item.id !== id));
    } catch {
      setError('Could not delete note.');
    }
  };

  return (
    <aside className="w-full lg:w-96 flex-shrink-0 bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 rounded-2xl p-4 shadow-sm flex flex-col max-h-[760px]">
      {/* Panel Header */}
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-gray-100 dark:border-zinc-800">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-semibold text-gray-900 dark:text-white">Vocab Notes</h2>
          <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-gray-100 dark:bg-zinc-800 text-gray-700 dark:text-gray-300 tabular-nums">
            {notes.length}
          </span>
        </div>

        <label className="flex items-center gap-1.5 text-xs text-gray-600 dark:text-gray-400 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={pauseWhileTyping}
            onChange={(e) => onTogglePauseWhileTyping(e.target.checked)}
            className="rounded border-gray-300 text-green-600 focus:ring-green-500 cursor-pointer"
          />
          Pause to type
        </label>
      </div>

      {/* Guest Banner */}
      {!authLoading && !user && (
        <div className="mt-3 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 px-3 py-2.5 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2">
          <span>Notes saved locally in this browser.</span>
          <Link
            href={`/login?next=${encodeURIComponent(`/videos/${video.id}`)}`}
            className="font-semibold text-green-700 dark:text-green-400 hover:underline whitespace-nowrap"
          >
            Sign in
          </Link>
        </div>
      )}

      {/* Add Note Form */}
      <form onSubmit={handleAddNote} className="mt-3 space-y-2.5 pb-4 border-b border-gray-100 dark:border-zinc-800">
        <div>
          <input
            type="text"
            required
            value={term}
            onFocus={handleTermFocus}
            onChange={(e) => handleTermChange(e.target.value)}
            placeholder="Word or phrase (e.g. gezellig)"
            aria-label="Word or phrase"
            className="w-full px-3 py-2 text-sm rounded-xl border border-gray-300 dark:border-zinc-700 bg-gray-50 dark:bg-zinc-950 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-green-500"
          />
        </div>
        <div>
          <input
            type="text"
            value={translation}
            onChange={(e) => setTranslation(e.target.value)}
            placeholder="Translation / meaning (optional)"
            aria-label="Translation or meaning"
            className="w-full px-3 py-2 text-sm rounded-xl border border-gray-300 dark:border-zinc-700 bg-gray-50 dark:bg-zinc-950 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-green-500"
          />
        </div>
        <div>
          <textarea
            rows={2}
            value={context}
            onChange={(e) => setContext(e.target.value)}
            placeholder="Context sentence or note (optional)"
            aria-label="Context sentence or note"
            className="w-full px-3 py-1.5 text-xs rounded-xl border border-gray-300 dark:border-zinc-700 bg-gray-50 dark:bg-zinc-950 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-green-500 resize-none"
          />
        </div>

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <div className="flex items-center gap-1.5 text-xs text-gray-600 dark:text-gray-400">
            <span className="font-mono px-2 py-1 rounded-md bg-gray-100 dark:bg-zinc-800 text-gray-800 dark:text-gray-200 tabular-nums">
              @ {formatTimestamp(effectiveTimestamp)}
            </span>
            <button
              type="button"
              onClick={handleSyncTimestamp}
              title="Sync to current video timestamp"
              className="text-xs text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200 underline cursor-pointer"
            >
              Sync
            </button>
          </div>

          <button
            type="submit"
            disabled={isSubmitting || !term.trim()}
            className="px-4 py-1.5 rounded-full bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            {isSubmitting ? 'Saving...' : 'Add Note'}
          </button>
        </div>
      </form>

      {error && (
        <p role="alert" className="mt-2 text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      )}

      {/* Notes List */}
      <div className="mt-3 flex-1 overflow-y-auto space-y-2.5 pr-1">
        {isLoadingNotes ? (
          <div className="space-y-2 py-2">
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="h-16 rounded-xl bg-gray-100 dark:bg-zinc-800 animate-pulse" />
            ))}
          </div>
        ) : notes.length === 0 ? (
          <div className="text-center py-8 px-3 text-xs text-gray-500 dark:text-gray-400">
            No vocab notes for this video yet. Type an unfamiliar word above as you watch!
          </div>
        ) : (
          notes.map((note) => (
            <div
              key={note.id}
              className="rounded-xl border border-gray-200 dark:border-zinc-800 bg-gray-50/70 dark:bg-zinc-800/50 p-3"
            >
              {editingId === note.id ? (
                <div className="space-y-2">
                  <input
                    type="text"
                    value={editTerm}
                    onChange={(e) => setEditTerm(e.target.value)}
                    aria-label="Edit word or phrase"
                    className="w-full px-2.5 py-1.5 text-sm rounded-lg border border-gray-300 dark:border-zinc-600 bg-white dark:bg-zinc-900 text-gray-900 dark:text-white"
                  />
                  <input
                    type="text"
                    value={editTranslation}
                    onChange={(e) => setEditTranslation(e.target.value)}
                    placeholder="Translation"
                    aria-label="Edit translation"
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-gray-300 dark:border-zinc-600 bg-white dark:bg-zinc-900 text-gray-900 dark:text-white"
                  />
                  <textarea
                    rows={2}
                    value={editContext}
                    onChange={(e) => setEditContext(e.target.value)}
                    placeholder="Context note"
                    aria-label="Edit context note"
                    className="w-full px-2.5 py-1 text-xs rounded-lg border border-gray-300 dark:border-zinc-600 bg-white dark:bg-zinc-900 text-gray-900 dark:text-white resize-none"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={cancelEditing}
                      className="px-2.5 py-1 text-xs rounded-lg border border-gray-300 dark:border-zinc-600 text-gray-700 dark:text-gray-300 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={isSavingEdit || !editTerm.trim()}
                      onClick={() => void handleSaveEdit(note.id)}
                      className="px-2.5 py-1 text-xs rounded-lg bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white font-medium cursor-pointer"
                    >
                      {isSavingEdit ? 'Saving...' : 'Save'}
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-gray-900 dark:text-white break-words">
                          {note.term}
                        </span>
                        {note.inDeck && (
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300">
                            In Deck
                          </span>
                        )}
                      </div>
                      {note.translation && (
                        <p className="text-xs text-gray-700 dark:text-gray-300 mt-0.5 break-words">
                          {note.translation}
                        </p>
                      )}
                      {note.context && (
                        <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1 italic break-words">
                          &ldquo;{note.context}&rdquo;
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onSeekTo(note.timestampSec)}
                      title={`Jump to ${formatTimestamp(note.timestampSec)}`}
                      className="flex-shrink-0 font-mono text-[11px] px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 hover:bg-blue-200 dark:hover:bg-blue-900/60 tabular-nums transition-colors cursor-pointer"
                    >
                      {formatTimestamp(note.timestampSec)}
                    </button>
                  </div>

                  <div className="flex items-center justify-end gap-3 mt-2 pt-1.5 border-t border-gray-200/70 dark:border-zinc-700/60 text-[11px]">
                    <button
                      type="button"
                      onClick={() => startEditing(note)}
                      className="text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200 cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteNote(note.id)}
                      className="text-red-500 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                </>
              )}
            </div>
          ))
        )}
      </div>
    </aside>
  );
}
