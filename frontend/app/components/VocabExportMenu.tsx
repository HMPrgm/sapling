'use client';

import { useEffect, useRef, useState } from 'react';
import { VocabItem } from '../lib/vocab';
import {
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

  const handleCopy = async (style: 'readable' | 'tsv') => {
    setIsOpen(false);
    if (items.length === 0) return;
    try {
      await navigator.clipboard.writeText(formatClipboardVocab(items, style));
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
        formatDelimitedVocab(items, ','),
        `${filenamePrefix}.csv`,
        'text/csv;charset=utf-8'
      );
      showFeedback('CSV downloaded');
    } else if (format === 'tsv') {
      downloadTextFile(
        formatDelimitedVocab(items, '\t'),
        `${filenamePrefix}.tsv`,
        'text/tab-separated-values;charset=utf-8'
      );
      showFeedback('TSV downloaded');
    } else if (format === 'anki') {
      downloadTextFile(
        formatAnkiVocab(items),
        `${filenamePrefix}-anki.txt`,
        'text/plain;charset=utf-8'
      );
      showFeedback('Anki .txt downloaded');
    } else {
      try {
        await downloadAnkiPackage(items, filenamePrefix);
        showFeedback('Anki .apkg downloaded');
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
          className={`absolute ${positionClass} w-56 rounded-xl bg-white dark:bg-zinc-800 border border-gray-200 dark:border-zinc-700 shadow-xl py-1.5 z-50 text-xs`}
        >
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
          <button
            type="button"
            role="menuitem"
            onClick={() => void handleDownload('anki')}
            className="w-full text-left px-3.5 py-2 font-medium text-green-700 dark:text-green-400 hover:bg-gray-50 dark:hover:bg-zinc-700/60 cursor-pointer"
          >
            Download Anki cards (.txt)
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => void handleDownload('apkg')}
            className="w-full text-left px-3.5 py-2 font-semibold text-green-700 dark:text-green-400 hover:bg-gray-50 dark:hover:bg-zinc-700/60 cursor-pointer"
          >
            Download Anki package (.apkg)
          </button>
        </div>
      )}
    </div>
  );
}
