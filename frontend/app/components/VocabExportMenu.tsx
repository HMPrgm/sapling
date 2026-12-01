'use client';

import { useEffect, useRef, useState } from 'react';
import { VocabItem } from '../lib/vocab';
import {
  AnkiCardFormat,
  DEFAULT_EXPORT_FIELDS,
  EXPORT_FIELD_OPTIONS,
  ExportField,
  downloadAnkiPackage,
  downloadTextFile,
  formatAnkiVocab,
  formatClipboardVocab,
  formatDelimitedVocab,
} from '../lib/vocabExport';

interface VocabExportMenuProps {
  items: VocabItem[];
  disabled?: boolean;
  label?: string;
  filenamePrefix?: string;
  align?: 'left' | 'right';
  openDirection?: 'up' | 'down';
  onError?: (message: string) => void;
}

/** Reusable multi-format export dropdown for copying or downloading vocabulary lists. */
export default function VocabExportMenu({
  items,
  disabled = false,
  label = 'Export',
  filenamePrefix = 'sapling-vocab',
  align = 'right',
  openDirection = 'up',
  onError,
}: VocabExportMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [ankiCardFormat, setAnkiCardFormat] = useState<AnkiCardFormat>('basic');
  const [selectedFields, setSelectedFields] = useState<ExportField[]>(DEFAULT_EXPORT_FIELDS);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const showFeedback = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(''), 2000);
  };

  const toggleField = (field: ExportField) => {
    setSelectedFields((prev) => {
      if (prev.includes(field)) {
        if (prev.length === 1) return prev;
        return prev.filter((item) => item !== field);
      }
      const next = new Set([...prev, field]);
      return DEFAULT_EXPORT_FIELDS.filter((candidate) => next.has(candidate));
    });
  };

  const handleCopy = async (style: 'readable' | 'tsv') => {
    setIsOpen(false);
    if (items.length === 0) return;
    try {
      await navigator.clipboard.writeText(formatClipboardVocab(items, style, selectedFields));
      showFeedback(style === 'tsv' ? 'Copied TSV!' : 'Copied!');
    } catch {
      onError?.('Could not copy to clipboard.');
    }
  };

  const handleDownload = async (format: 'csv' | 'tsv' | 'anki' | 'apkg') => {
    setIsOpen(false);
    if (items.length === 0) return;

    if (format === 'csv') {
      downloadTextFile(
        formatDelimitedVocab(items, ',', selectedFields),
        `${filenamePrefix}.csv`,
        'text/csv;charset=utf-8'
      );
      showFeedback('CSV downloaded');
    } else if (format === 'tsv') {
      downloadTextFile(
        formatDelimitedVocab(items, '\t', selectedFields),
        `${filenamePrefix}.tsv`,
        'text/tab-separated-values;charset=utf-8'
      );
      showFeedback('TSV downloaded');
    } else if (format === 'anki') {
      const suffix = ankiCardFormat === 'cloze' ? '-cloze' : '';
      downloadTextFile(
        formatAnkiVocab(items, ankiCardFormat, selectedFields),
        `${filenamePrefix}-anki${suffix}.txt`,
        'text/plain;charset=utf-8'
      );
      showFeedback(ankiCardFormat === 'cloze' ? 'Anki Cloze .txt downloaded' : 'Anki .txt downloaded');
    } else {
      try {
        await downloadAnkiPackage(items, filenamePrefix, 'Sapling', ankiCardFormat, selectedFields);
        showFeedback(ankiCardFormat === 'cloze' ? 'Anki Cloze .apkg downloaded' : 'Anki .apkg downloaded');
      } catch {
        onError?.('Could not generate Anki .apkg package.');
      }
    }
  };

  const isDisabled = disabled || items.length === 0;
  const positionClass = `${align === 'left' ? 'left-0' : 'right-0'} ${
    openDirection === 'up' ? 'bottom-full mb-2' : 'top-full mt-2'
  }`;

  return (
    <div className="relative inline-block" ref={containerRef}>
      <button
        type="button"
        disabled={isDisabled}
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-haspopup="menu"
        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-gray-300 dark:border-zinc-600 text-xs font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-zinc-800 disabled:opacity-50 transition-colors cursor-pointer"
      >
        <span>{feedback || label}</span>
        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {isOpen && (
        <div
          role="menu"
          className={`absolute ${positionClass} w-72 rounded-xl bg-white dark:bg-zinc-800 border border-gray-200 dark:border-zinc-700 shadow-xl py-1.5 z-50 text-xs`}
        >
          <div className="px-3.5 py-2">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="text-[11px] font-medium text-gray-500 dark:text-gray-400">
                Include fields ({selectedFields.length}/{EXPORT_FIELD_OPTIONS.length})
              </span>
              {selectedFields.length < EXPORT_FIELD_OPTIONS.length && (
                <button
                  type="button"
                  onClick={() => setSelectedFields(DEFAULT_EXPORT_FIELDS)}
                  className="text-[11px] font-medium text-green-700 dark:text-green-400 hover:underline cursor-pointer"
                >
                  All
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-x-2 gap-y-1">
              {EXPORT_FIELD_OPTIONS.map((option) => {
                const checked = selectedFields.includes(option.key);
                const isLastRemaining = checked && selectedFields.length === 1;
                return (
                  <label
                    key={option.key}
                    className={`flex items-center gap-1.5 text-[11px] text-gray-700 dark:text-gray-200 select-none ${
                      isLastRemaining ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={isLastRemaining}
                      onChange={() => toggleField(option.key)}
                      className="rounded border-gray-300 text-green-600 focus:ring-green-500 cursor-pointer"
                    />
                    <span className="truncate">{option.label}</span>
                  </label>
                );
              })}
            </div>
          </div>
          <div className="my-1 border-t border-gray-100 dark:border-zinc-700" />
          <button
            type="button"
            role="menuitem"
            onClick={() => void handleCopy('readable')}
            className="w-full text-left px-3.5 py-2 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-zinc-700/60 cursor-pointer"
          >
            Copy as text
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => void handleCopy('tsv')}
            className="w-full text-left px-3.5 py-2 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-zinc-700/60 cursor-pointer"
          >
            Copy as TSV (Sheets / Excel)
          </button>
          <div className="my-1 border-t border-gray-100 dark:border-zinc-700" />
          <button
            type="button"
            role="menuitem"
            onClick={() => void handleDownload('csv')}
            className="w-full text-left px-3.5 py-2 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-zinc-700/60 cursor-pointer"
          >
            Download CSV (.csv)
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => void handleDownload('tsv')}
            className="w-full text-left px-3.5 py-2 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-zinc-700/60 cursor-pointer"
          >
            Download TSV (.tsv)
          </button>
          <div className="my-1 border-t border-gray-100 dark:border-zinc-700" />
          <div className="px-3.5 py-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-gray-500 dark:text-gray-400">
                Anki card format
              </span>
              <div
                role="group"
                aria-label="Anki card format"
                className="inline-flex rounded-lg bg-gray-100 dark:bg-zinc-900 p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setAnkiCardFormat('basic')}
                  aria-pressed={ankiCardFormat === 'basic'}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                    ankiCardFormat === 'basic'
                      ? 'bg-white dark:bg-zinc-700 text-gray-900 dark:text-white shadow-xs'
                      : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
                  }`}
                >
                  Basic
                </button>
                <button
                  type="button"
                  onClick={() => setAnkiCardFormat('cloze')}
                  aria-pressed={ankiCardFormat === 'cloze'}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                    ankiCardFormat === 'cloze'
                      ? 'bg-white dark:bg-zinc-700 text-green-700 dark:text-green-400 shadow-xs'
                      : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
                  }`}
                >
                  Cloze
                </button>
              </div>
            </div>
            {ankiCardFormat === 'cloze' && (
              <p className="mt-1 text-[10px] leading-tight text-gray-400 dark:text-gray-500">
                Clozes each word in its sentence (&#123;&#123;c1::word&#125;&#125;).
              </p>
            )}
          </div>
          <button
            type="button"
            role="menuitem"
            onClick={() => void handleDownload('anki')}
            className="w-full text-left px-3.5 py-2 font-medium text-green-700 dark:text-green-400 hover:bg-gray-50 dark:hover:bg-zinc-700/60 cursor-pointer"
          >
            {ankiCardFormat === 'cloze' ? 'Download Anki Cloze (.txt)' : 'Download Anki cards (.txt)'}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => void handleDownload('apkg')}
            className="w-full text-left px-3.5 py-2 font-semibold text-green-700 dark:text-green-400 hover:bg-gray-50 dark:hover:bg-zinc-700/60 cursor-pointer"
          >
            {ankiCardFormat === 'cloze' ? 'Download Anki Cloze (.apkg)' : 'Download Anki package (.apkg)'}
          </button>
        </div>
      )}
    </div>
  );
}
