import Link from 'next/link';
import Header from '../components/Header';
import Footer from '../components/Footer';
import StudySettingsForm from '../components/StudySettingsForm';

export default function SettingsPage() {
  return (
    <div className="bg-white dark:bg-zinc-900 text-gray-900 dark:text-white p-4 flex flex-col min-h-screen">
      <Header />
      <main className="flex-1">
        <div className="max-w-2xl mx-auto py-8 px-2 sm:px-4 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
                Study &amp; Card Settings
              </h1>
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                Configure your flashcard defaults, Cloze prompt style, SM-2 daily limits, and note capture behavior.
              </p>
            </div>
            <Link
              href="/vocab"
              className="px-3.5 py-1.5 rounded-full border border-gray-300 dark:border-zinc-700 text-xs font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-zinc-800 transition-colors"
            >
              Back to Study Deck
            </Link>
          </div>

          <div className="bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 rounded-2xl p-6 shadow-xs">
            <StudySettingsForm />
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
