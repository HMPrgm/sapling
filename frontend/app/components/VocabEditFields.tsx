'use client';

import { useState } from 'react';
import {
  LookupResponse,
  VocabFieldErrors,
  VocabItem,
  VocabNoteFields,
  lookupDutchWord,
  validateVocabNoteFields,
} from '../lib/vocab';

interface VocabEditFieldsProps {
  item: Pick<VocabItem, 'term' | 'translation' | 'context' | 'contextTranslation'>;
  isSaving: boolean;
  compact?: boolean;
  onCancel: () => void;
  onSave: (fields: VocabNoteFields) => Promise<void>;
}

/** Shared inline editor requiring Word, Word Translation, Sentence, and Sentence Translation. */
export default function VocabEditFields({
  item,
  isSaving,
  compact = false,
  onCancel,
  onSave,
}: VocabEditFieldsProps) {
  const [term, setTerm] = useState(item.term);
  const [translation, setTranslation] = useState(item.translation);
  const [context, setContext] = useState(item.context || '');
  const [contextTranslation, setContextTranslation] = useState(item.contextTranslation || '');
  const [errors, setErrors] = useState<VocabFieldErrors>({});
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [lookupHint, setLookupHint] = useState<LookupResponse | null>(null);
  const [lookupErr, setLookupErr] = useState('');

  const clearError = (field: keyof VocabNoteFields) => {
    setErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  };

  const handleBackfillLookup = async () => {
    const trimmed = term.trim();
    if (!trimmed) return;
    setIsLookingUp(true);
    setLookupErr('');
    try {
      const res = await lookupDutchWord(trimmed);
      setLookupHint(res);
      if (!res.found || res.entries.length === 0) {
        setLookupErr('No Wiktionary entry found — please fill in manually.');
      }
    } catch {
      setLookupErr('Wiktionary lookup unavailable.');
    } finally {
      setIsLookingUp(false);
    }
  };

  const handleSave = async () => {
    const check = validateVocabNoteFields({
      term,
      translation,
      context,
      contextTranslation,
    });
    if (!check.valid) {
      setErrors(check.errors);
      return;
    }
    setErrors({});
    await onSave(check.trimmed);
  };

  const inputBase = compact
    ? 'w-full px-2.5 py-1.5 text-xs rounded-lg border bg-white dark:bg-zinc-900 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-green-500'
    : 'w-full px-3 py-2 text-xs rounded-xl border bg-gray-50 dark:bg-zinc-950 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-green-500';
  const borderClass = (hasError: boolean) =>
    hasError ? 'border-red-400 dark:border-red-600' : 'border-gray-300 dark:border-zinc-600';

  return (
    <div className="space-y-2">
      <div className={compact ? 'space-y-2' : 'grid grid-cols-1 sm:grid-cols-2 gap-2.5'}>
        <div>
          <input
            type="text"
            required
            value={term}
            onChange={(e) => {
              setTerm(e.target.value);
              clearError('term');
            }}
            placeholder="Word or phrase *"
            aria-label="Edit word or phrase"
            aria-invalid={Boolean(errors.term)}
            className={`${inputBase} ${compact ? 'text-sm' : 'text-sm'} ${borderClass(Boolean(errors.term))}`}
          />
          {errors.term && (
            <p role="alert" className="text-[11px] text-red-600 dark:text-red-400 mt-0.5">
              {errors.term}
            </p>
          )}
        </div>

        <div>
          <input
            type="text"
            required
            value={translation}
            onChange={(e) => {
              setTranslation(e.target.value);
              clearError('translation');
            }}
            placeholder="Word English translation *"
            aria-label="Edit translation"
            aria-invalid={Boolean(errors.translation)}
            className={`${inputBase} ${borderClass(Boolean(errors.translation))}`}
          />
          {errors.translation && (
            <p role="alert" className="text-[11px] text-red-600 dark:text-red-400 mt-0.5">
              {errors.translation}
            </p>
          )}
        </div>
      </div>

      <div>
        <textarea
          rows={2}
          required
          value={context}
          onChange={(e) => {
            setContext(e.target.value);
            clearError('context');
          }}
          placeholder="Dutch/Flemish sentence *"
          aria-label="Edit context sentence"
          aria-invalid={Boolean(errors.context)}
          className={`${inputBase} resize-none ${borderClass(Boolean(errors.context))}`}
        />
        {errors.context && (
          <p role="alert" className="text-[11px] text-red-600 dark:text-red-400 mt-0.5">
            {errors.context}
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
            clearError('contextTranslation');
          }}
          placeholder="Sentence English translation *"
          aria-label="Edit sentence translation"
          aria-invalid={Boolean(errors.contextTranslation)}
          className={`${inputBase} ${borderClass(Boolean(errors.contextTranslation))}`}
        />
        {errors.contextTranslation && (
          <p role="alert" className="text-[11px] text-red-600 dark:text-red-400 mt-0.5">
            {errors.contextTranslation}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          {(!translation.trim() || !context.trim() || !contextTranslation.trim()) &&
            term.trim().length >= 2 && (
              <button
                type="button"
                disabled={isLookingUp}
                onClick={() => void handleBackfillLookup()}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50 cursor-pointer"
              >
                {isLookingUp ? 'Looking up...' : 'Look up example on Wiktionary'}
              </button>
            )}
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 text-xs rounded-lg border border-gray-300 dark:border-zinc-600 text-gray-700 dark:text-gray-300 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSave()}
            className="px-3.5 py-1.5 text-xs rounded-lg bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white font-semibold cursor-pointer"
          >
            {isSaving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </div>

      {lookupErr && (
        <p className="text-[11px] text-amber-700 dark:text-amber-300">{lookupErr}</p>
      )}
      {lookupHint?.found && lookupHint.entries[0] && (
        <div className="rounded-lg border border-blue-200 dark:border-blue-900/50 bg-blue-50/70 dark:bg-blue-950/20 p-2 text-[11px] space-y-1">
          {lookupHint.entries[0].definitions[0] && (
            <button
              type="button"
              onClick={() => {
                setTranslation(lookupHint.entries[0].definitions[0]);
                clearError('translation');
              }}
              className="block text-left text-blue-700 dark:text-blue-300 hover:underline cursor-pointer"
            >
              + Use word translation: {lookupHint.entries[0].definitions[0]}
            </button>
          )}
          {lookupHint.entries[0].examples?.[0] && (
            <button
              type="button"
              onClick={() => {
                setContext(lookupHint.entries[0].examples![0].example);
                clearError('context');
                if (lookupHint.entries[0].examples![0].translation) {
                  setContextTranslation(lookupHint.entries[0].examples![0].translation);
                  clearError('contextTranslation');
                }
              }}
              className="block text-left text-blue-700 dark:text-blue-300 hover:underline cursor-pointer"
            >
              + Use example: &ldquo;{lookupHint.entries[0].examples[0].example}&rdquo;
              {lookupHint.entries[0].examples[0].translation
                ? ` — ${lookupHint.entries[0].examples[0].translation}`
                : ''}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
