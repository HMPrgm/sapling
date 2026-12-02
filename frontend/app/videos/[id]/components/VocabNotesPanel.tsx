'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import VocabEditFields from '../../../components/VocabEditFields';
import VocabExportMenu from '../../../components/VocabExportMenu';
import { Video } from '../../../lib/videos';
import {
  LookupResponse,
  VocabFieldErrors,
  VocabItem,
  VocabNoteFields,
  formatTimestamp,
  lookupDutchWord,
  validateVocabNoteFields,
} from '../../../lib/vocab';

interface VocabNotesPanelProps {
  video: Video;
  notes: VocabItem[];
  isLoadingNotes: boolean;
  isAuthenticated: boolean;
  authLoading: boolean;
  error: string;
  currentTime: number;
  pauseWhileTyping: boolean;
  onTogglePauseWhileTyping: (enabled: boolean) => void;
  onSeekTo: (seconds: number) => void;
  onStartTyping?: () => void;
  onFinishTyping?: () => void;
  onCreateNote: (input: {
    term: string;
    translation: string;
    context: string;
    contextTranslation?: string;
    timestampSec: number;
  }) => Promise<void>;
  onUpdateNote: (
    id: string,
    patch: { term: string; translation: string; context: string; contextTranslation?: string }
  ) => Promise<void>;
  onDeleteNote: (id: string) => Promise<void>;
  onOpenReview: () => void;
}

/** Side panel for capturing, editing, and seeking to vocabulary notes while watching a video. */
export default function VocabNotesPanel({
  video,
  notes,
  isLoadingNotes,
  isAuthenticated,
  authLoading,
  error,
  currentTime,
  pauseWhileTyping,
  onTogglePauseWhileTyping,
  onSeekTo,
  onStartTyping,
  onFinishTyping,
  onCreateNote,
  onUpdateNote,
  onDeleteNote,
  onOpenReview,
}: VocabNotesPanelProps) {
  const contextInputRef = useRef<HTMLTextAreaElement | null>(null);
  const [localError, setLocalError] = useState('');

  // Add-note form state
  const [term, setTerm] = useState('');
  const [translation, setTranslation] = useState('');
  const [context, setContext] = useState('');
  const [contextTranslation, setContextTranslation] = useState('');
  const [fieldErrors, setFieldErrors] = useState<VocabFieldErrors>({});
  const [capturedTime, setCapturedTime] = useState<number | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const clearFieldError = (field: keyof VocabNoteFields) => {
    setFieldErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  };

  // Wiktionary lookup state
  const [lookupResult, setLookupResult] = useState<LookupResponse | null>(null);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [lookupDismissed, setLookupDismissed] = useState(false);

  useEffect(() => {
    const trimmed = term.trim();
    if (trimmed.length < 2 || trimmed.includes(' ')) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsLookingUp(true);
      setLookupError('');
      try {
        const result = await lookupDutchWord(trimmed, controller.signal);
        setLookupResult(result);
        setLookupDismissed(false);
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setLookupError('Wiktionary lookup unavailable.');
        }
      } finally {
        setIsLookingUp(false);
      }
    }, 500);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [term]);

  const handleManualLookup = async () => {
    const trimmed = term.trim();
    if (!trimmed) return;
    setIsLookingUp(true);
    setLookupError('');
    setLookupDismissed(false);
    try {
      const result = await lookupDutchWord(trimmed);
      setLookupResult(result);
    } catch {
      setLookupError('Wiktionary lookup unavailable.');
    } finally {
      setIsLookingUp(false);
    }
  };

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
    clearFieldError('term');
    if (nextValue.trim().length < 2) {
      setLookupResult(null);
      setLookupError('');
    }
  };

  const handleSyncTimestamp = () => {
    setCapturedTime(Math.max(0, Math.floor(currentTime)));
  };

  const applyWiktionarySuggestion = (opts: {
    def?: string;
    example?: string;
    exampleTranslation?: string;
  }) => {
    if (opts.def) {
      setTranslation(opts.def);
      clearFieldError('translation');
    }
    if (opts.example) {
      setContext(opts.example);
      clearFieldError('context');
    }
    if (opts.exampleTranslation) {
      setContextTranslation(opts.exampleTranslation);
      clearFieldError('contextTranslation');
    }
  };

  const handleInsertTermIntoContext = () => {
    const trimmed = term.trim();
    if (!trimmed) return;
    setContext((prev) => {
      if (!prev.trim()) return trimmed;
      if (prev.toLowerCase().includes(trimmed.toLowerCase())) return prev;
      return `${prev.trimEnd()} ${trimmed}`;
    });
    clearFieldError('context');
    onStartTyping?.();
    contextInputRef.current?.focus();
  };

  const handleAddNote = async (e: FormEvent) => {
    e.preventDefault();
    const validation = validateVocabNoteFields({
      term,
      translation,
      context,
      contextTranslation,
    });
    if (!validation.valid) {
      setFieldErrors(validation.errors);
      setLocalError('');
      return;
    }

    setFieldErrors({});
    setLocalError('');
    setIsSubmitting(true);
    const timestampSec = capturedTime ?? Math.max(0, Math.floor(currentTime));

    try {
      await onCreateNote({
        term: validation.trimmed.term,
        translation: validation.trimmed.translation,
        context: validation.trimmed.context,
        contextTranslation: validation.trimmed.contextTranslation,
        timestampSec,
      });
      setTerm('');
      setTranslation('');
      setContext('');
      setContextTranslation('');
      setFieldErrors({});
      setCapturedTime(null);
      setLookupResult(null);
      setLookupError('');
      setLookupDismissed(false);
      onFinishTyping?.();
    } catch {
      setLocalError('Failed to save note. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveEdit = async (id: string, fields: VocabNoteFields) => {
    setLocalError('');
    setIsSavingEdit(true);
    try {
      await onUpdateNote(id, fields);
      setEditingId(null);
    } catch {
      setLocalError('Could not update note.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDeleteNote = async (id: string) => {
    setLocalError('');
    try {
      await onDeleteNote(id);
    } catch {
      setLocalError('Could not delete note.');
    }
  };

  const displayError = localError || error;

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
      {!authLoading && !isAuthenticated && (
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
      <form
        onSubmit={handleAddNote}
        noValidate
        className="mt-3 space-y-2.5 pb-4 border-b border-gray-100 dark:border-zinc-800"
      >
        <div>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              required
              value={term}
              onFocus={handleTermFocus}
              onChange={(e) => handleTermChange(e.target.value)}
              placeholder="Word or phrase * (e.g. gezellig)"
              aria-label="Word or phrase"
              aria-invalid={Boolean(fieldErrors.term)}
              className={`flex-1 min-w-0 px-3 py-2 text-sm rounded-xl border bg-gray-50 dark:bg-zinc-950 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-green-500 ${
                fieldErrors.term
                  ? 'border-red-400 dark:border-red-600'
                  : 'border-gray-300 dark:border-zinc-700'
              }`}
            />
            <button
              type="button"
              disabled={!term.trim() || isLookingUp}
              onClick={() => void handleManualLookup()}
              title="Look up on Wiktionary"
              className="px-2.5 py-2 rounded-xl border border-gray-300 dark:border-zinc-700 bg-gray-50 dark:bg-zinc-800 hover:bg-gray-100 dark:hover:bg-zinc-700 disabled:opacity-50 text-xs font-medium text-gray-700 dark:text-gray-200 whitespace-nowrap cursor-pointer"
            >
              {isLookingUp ? '...' : 'Look up'}
            </button>
          </div>
          {fieldErrors.term && (
            <p role="alert" className="text-[11px] text-red-600 dark:text-red-400 mt-1">
              {fieldErrors.term}
            </p>
          )}
        </div>

        {/* Wiktionary Suggestions */}
        {!lookupDismissed && (lookupResult || lookupError) && (
          <div className="rounded-xl border border-blue-200/80 dark:border-blue-900/50 bg-blue-50/70 dark:bg-blue-950/20 p-2.5 text-xs space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-blue-900 dark:text-blue-200">
                Wiktionary {lookupResult ? `(${lookupResult.term})` : ''}
              </span>
              <div className="flex items-center gap-2">
                {lookupResult?.wiktionaryUrl && (
                  <a
                    href={lookupResult.wiktionaryUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] text-blue-700 dark:text-blue-300 hover:underline"
                  >
                    Open ↗
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setLookupDismissed(true)}
                  aria-label="Dismiss lookup suggestions"
                  className="text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 cursor-pointer"
                >
                  ×
                </button>
              </div>
            </div>

            {lookupError ? (
              <p className="text-[11px] text-red-600 dark:text-red-400">{lookupError}</p>
            ) : lookupResult && !lookupResult.found ? (
              <p className="text-[11px] text-gray-600 dark:text-gray-400">
                No Dutch/Flemish entry found—enter translation and sentence below.
              </p>
            ) : (
              lookupResult?.entries.slice(0, 2).map((entry, idx) => (
                <div key={`${entry.partOfSpeech}-${idx}`} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    {entry.partOfSpeech ? (
                      <span className="inline-block text-[10px] font-semibold uppercase tracking-wide text-blue-800 dark:text-blue-300">
                        {entry.partOfSpeech}
                      </span>
                    ) : (
                      <span />
                    )}
                    {(entry.definitions[0] || entry.examples?.[0]) && (
                      <button
                        type="button"
                        onClick={() =>
                          applyWiktionarySuggestion({
                            def: entry.definitions[0],
                            example: entry.examples?.[0]?.example,
                            exampleTranslation: entry.examples?.[0]?.translation,
                          })
                        }
                        className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
                      >
                        Autofill word + example
                      </button>
                    )}
                  </div>
                  <div className="space-y-1">
                    {entry.definitions.slice(0, 2).map((def, defIdx) => (
                      <button
                        key={defIdx}
                        type="button"
                        onClick={() => applyWiktionarySuggestion({ def })}
                        title="Click to use this translation"
                        className="w-full text-left px-2 py-1 rounded-lg bg-white/80 dark:bg-zinc-900/70 hover:bg-white dark:hover:bg-zinc-900 border border-blue-100 dark:border-zinc-700 text-[11px] text-gray-800 dark:text-gray-200 transition-colors cursor-pointer"
                      >
                        {def}
                      </button>
                    ))}
                  </div>
                  {entry.examples && entry.examples[0] && (
                    <button
                      type="button"
                      onClick={() =>
                        applyWiktionarySuggestion({
                          example: entry.examples![0].example,
                          exampleTranslation: entry.examples![0].translation,
                        })
                      }
                      title="Use example sentence as context"
                      className="text-left text-[11px] text-blue-700 dark:text-blue-300 hover:underline cursor-pointer"
                    >
                      + Use example: &ldquo;{entry.examples[0].example}&rdquo;
                      {entry.examples[0].translation
                        ? ` — ${entry.examples[0].translation}`
                        : ''}
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        <div>
          <input
            type="text"
            required
            value={translation}
            onChange={(e) => {
              setTranslation(e.target.value);
              clearFieldError('translation');
            }}
            placeholder="Word English translation *"
            aria-label="Word English translation"
            aria-invalid={Boolean(fieldErrors.translation)}
            className={`w-full px-3 py-2 text-sm rounded-xl border bg-gray-50 dark:bg-zinc-950 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-green-500 ${
              fieldErrors.translation
                ? 'border-red-400 dark:border-red-600'
                : 'border-gray-300 dark:border-zinc-700'
            }`}
          />
          {fieldErrors.translation && (
            <p role="alert" className="text-[11px] text-red-600 dark:text-red-400 mt-1">
              {fieldErrors.translation}
            </p>
          )}
        </div>

        <div className="space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
            <span className="text-gray-500 dark:text-gray-400">
              Quote @ {formatTimestamp(effectiveTimestamp)}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => onSeekTo(Math.max(0, effectiveTimestamp - 5))}
                title="Rewind 5 seconds to hear the full sentence again"
                className="px-2 py-0.5 rounded-full border border-gray-200 dark:border-zinc-700 bg-gray-50 dark:bg-zinc-800 hover:bg-gray-100 dark:hover:bg-zinc-700 text-gray-700 dark:text-gray-200 cursor-pointer"
              >
                ↺ Replay -5s
              </button>
              {term.trim() && (
                <button
                  type="button"
                  onClick={handleInsertTermIntoContext}
                  title="Insert word into sentence box"
                  className="px-2 py-0.5 rounded-full border border-green-200 dark:border-green-800 bg-green-50/70 dark:bg-green-950/30 hover:bg-green-100 dark:hover:bg-green-900/40 text-green-700 dark:text-green-300 cursor-pointer"
                >
                  + Insert &ldquo;{term.trim()}&rdquo;
                </button>
              )}
            </div>
          </div>
          <textarea
            ref={contextInputRef}
            rows={2}
            required
            value={context}
            onChange={(e) => {
              setContext(e.target.value);
              clearFieldError('context');
            }}
            placeholder="Dutch/Flemish sentence from the video *"
            aria-label="Sentence context"
            aria-invalid={Boolean(fieldErrors.context)}
            className={`w-full px-3 py-1.5 text-xs rounded-xl border bg-gray-50 dark:bg-zinc-950 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-green-500 resize-none ${
              fieldErrors.context
                ? 'border-red-400 dark:border-red-600'
                : 'border-gray-300 dark:border-zinc-700'
            }`}
          />
          {fieldErrors.context && (
            <p role="alert" className="text-[11px] text-red-600 dark:text-red-400">
              {fieldErrors.context}
            </p>
          )}
        </div>

        <div>
          <input
            type="text"
            required
            value={contextTranslation}
            onChange={(e) => {
              setContextTranslation(e.target.value);
              clearFieldError('contextTranslation');
            }}
            placeholder="Sentence English translation *"
            aria-label="Sentence English translation"
            aria-invalid={Boolean(fieldErrors.contextTranslation)}
            className={`w-full px-3 py-1.5 text-xs rounded-xl border bg-gray-50 dark:bg-zinc-950 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-green-500 ${
              fieldErrors.contextTranslation
                ? 'border-red-400 dark:border-red-600'
                : 'border-gray-300 dark:border-zinc-700'
            }`}
          />
          {fieldErrors.contextTranslation && (
            <p role="alert" className="text-[11px] text-red-600 dark:text-red-400 mt-1">
              {fieldErrors.contextTranslation}
            </p>
          )}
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
            disabled={isSubmitting}
            className="px-4 py-1.5 rounded-full bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            {isSubmitting ? 'Saving...' : 'Add Note'}
          </button>
        </div>
      </form>

      {displayError && (
        <p role="alert" className="mt-2 text-xs text-red-600 dark:text-red-400">
          {displayError}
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
                <VocabEditFields
                  compact
                  item={note}
                  isSaving={isSavingEdit}
                  onCancel={() => setEditingId(null)}
                  onSave={(fields) => handleSaveEdit(note.id, fields)}
                />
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
                      {note.contextTranslation && (
                        <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5 break-words">
                          {note.contextTranslation}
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
                      onClick={() => setEditingId(note.id)}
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

      {/* Review & Export Actions */}
      {notes.length > 0 && (
        <div className="pt-3 mt-3 border-t border-gray-100 dark:border-zinc-800 flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenReview}
            className="flex-1 py-2 px-4 rounded-xl bg-gray-900 dark:bg-zinc-100 hover:bg-gray-800 dark:hover:bg-white text-white dark:text-zinc-900 text-xs font-semibold transition-colors cursor-pointer"
          >
            Finish &amp; Review Vocab ({notes.length})
          </button>
          <VocabExportMenu
            items={notes}
            label="Export"
            filenamePrefix={`sapling-${video.id}`}
            align="right"
            openDirection="up"
            onError={setLocalError}
          />
        </div>
      )}
    </aside>
  );
}
