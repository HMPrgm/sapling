'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import StudySettingsForm from './StudySettingsForm';
import { UserSettings } from '../lib/settings';

interface StudySettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved?: (settings: UserSettings) => void;
}

/** Accessible modal wrapper around StudySettingsForm for quick editing inside /vocab. */
export default function StudySettingsModal({
  isOpen,
  onClose,
  onSaved,
}: StudySettingsModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="study-settings-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 rounded-2xl shadow-xl p-6 max-h-[90vh] overflow-y-auto space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-gray-100 dark:border-zinc-800 pb-4">
          <div>
            <h2
              id="study-settings-modal-title"
              className="text-lg font-bold text-gray-900 dark:text-white"
            >
              Study &amp; Card Settings
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              Customize Cloze clues, SM-2 daily caps, and video note behavior.{' '}
              <Link href="/settings" className="text-green-600 dark:text-green-400 hover:underline">
                Open full page
              </Link>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings modal"
            className="p-1.5 rounded-full text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>

        <StudySettingsForm
          onSaved={(saved) => {
            onSaved?.(saved);
          }}
          onCancel={onClose}
        />
      </div>
    </div>
  );
}
