'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../components/AuthProvider';
import UserAvatar from '../../components/UserAvatar';
import { VocabItem, fetchUserVocab } from '../../lib/vocab';

interface StatCard {
  label: string;
  value: string;
  description: string;
}

interface Milestone {
  title: string;
  description: string;
  current: number;
  target: number;
  unit: string;
}

function formatMemberSince(dateString?: string): string | null {
  if (!dateString) return null;
  const parsed = new Date(dateString);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export default function ProfileView() {
  const router = useRouter();
  const { user, isLoading, logout } = useAuth();
  const [vocabItems, setVocabItems] = useState<VocabItem[]>([]);

  useEffect(() => {
    if (!user) return;

    let cancelled = false;
    const loadVocab = async () => {
      try {
        const items = await fetchUserVocab();
        if (!cancelled) {
          setVocabItems(items);
        }
      } catch {
        // Keep profile stats resilient if vocab fetch fails.
      }
    };

    void loadVocab();
    return () => {
      cancelled = true;
    };
  }, [user]);

  const handleLogout = async () => {
    await logout();
    router.push('/');
    router.refresh();
  };

  if (isLoading) {
    return (
      <div className="max-w-4xl mx-auto py-8 px-4 space-y-6">
        <div className="h-32 rounded-2xl bg-gray-100 dark:bg-zinc-800 animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((item) => (
            <div key={item} className="h-28 rounded-xl bg-gray-100 dark:bg-zinc-800 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-md mx-auto my-12 bg-white dark:bg-zinc-800/80 border border-gray-200 dark:border-zinc-700 rounded-2xl shadow-lg p-8 text-center">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Your Sapling Profile</h1>
        <p className="text-sm text-gray-600 dark:text-gray-400 mt-2">
          Sign in with Google to view your profile, streaks, watch time, and vocabulary milestones.
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <Link
            href="/login?next=/profile"
            className="px-5 py-2.5 rounded-full bg-green-600 hover:bg-green-700 text-white text-sm font-semibold transition-colors"
          >
            Sign in with Google
          </Link>
          <Link
            href="/"
            className="px-4 py-2.5 rounded-full border border-gray-300 dark:border-zinc-600 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-zinc-700/60 transition-colors"
          >
            Browse videos
          </Link>
        </div>
      </div>
    );
  }

  const memberSince = formatMemberSince(user.createdAt);
  const inDeckCount = vocabItems.filter((item) => item.inDeck).length;
  const learnedCount = vocabItems.filter((item) => item.status === 'known').length;

  const progressStats: StatCard[] = [
    {
      label: 'Current Streak',
      value: '0 days',
      description: 'Daily watch consistency',
    },
    {
      label: 'Videos Watched',
      value: '0',
      description: 'Completed Dutch & Flemish videos',
    },
    {
      label: 'Minutes Watched',
      value: '0 min',
      description: 'Total comprehensible input time',
    },
    {
      label: 'Vocab Learned',
      value: `${learnedCount} ${learnedCount === 1 ? 'word' : 'words'}`,
      description:
        vocabItems.length > 0
          ? `${inDeckCount} in study deck • ${vocabItems.length} noted`
          : 'Words marked known in your study deck',
    },
  ];

  const milestones: Milestone[] = [
    {
      title: 'First Video Watched',
      description: 'Finish your first Dutch or Flemish video on Sapling.',
      current: 0,
      target: 1,
      unit: 'video',
    },
    {
      title: '3-Day Streak',
      description: 'Watch comprehensible input three days in a row.',
      current: 0,
      target: 3,
      unit: 'days',
    },
    {
      title: '1 Hour of Input',
      description: 'Reach 60 minutes of total Dutch & Flemish listening.',
      current: 0,
      target: 60,
      unit: 'min',
    },
    {
      title: 'First 25 Words',
      description: 'Note and save 25 vocabulary words to your study deck.',
      current: Math.min(25, inDeckCount),
      target: 25,
      unit: 'words',
    },
  ];

  return (
    <div className="max-w-4xl mx-auto py-8 px-4 space-y-8">
      {/* Account Summary */}
      <section className="bg-white dark:bg-zinc-800/80 border border-gray-200 dark:border-zinc-700 rounded-2xl p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <UserAvatar
            name={user.name}
            email={user.email}
            avatarUrl={user.avatarUrl}
            sizeClassName="w-16 h-16"
            textClassName="text-xl"
          />
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white truncate">{user.name}</h1>
            <p className="text-sm text-gray-600 dark:text-gray-400 truncate">{user.email}</p>
            <div className="flex flex-wrap items-center gap-2 mt-2">
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300 font-medium capitalize">
                Signed in via {user.provider}
              </span>
              {memberSince && (
                <span className="text-xs text-gray-500 dark:text-gray-400">
                  Member since {memberSince}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
          <Link
            href="/vocab"
            className="px-4 py-2 rounded-full bg-green-600 hover:bg-green-700 text-white text-sm font-semibold transition-colors"
          >
            Study Deck
          </Link>
          <Link
            href="/"
            className="px-4 py-2 rounded-full border border-gray-300 dark:border-zinc-600 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-zinc-700/60 transition-colors"
          >
            Browse videos
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="px-4 py-2 rounded-full border border-red-200 dark:border-red-900/60 text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
          >
            Log out
          </button>
        </div>
      </section>

      {/* Progress Stats */}
      <section aria-labelledby="progress-heading">
        <div className="flex items-baseline justify-between mb-4">
          <h2 id="progress-heading" className="text-lg font-semibold text-gray-900 dark:text-white">
            Learning Progress
          </h2>
          <span className="text-xs text-gray-500 dark:text-gray-400">
            Watch-time tracking coming soon
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {progressStats.map((stat) => (
            <div
              key={stat.label}
              className="bg-white dark:bg-zinc-800/80 border border-gray-200 dark:border-zinc-700 rounded-xl p-5 shadow-sm"
            >
              <p className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
                {stat.label}
              </p>
              <p className="text-2xl font-bold text-gray-900 dark:text-white mt-2">{stat.value}</p>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{stat.description}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Milestones */}
      <section aria-labelledby="milestones-heading">
        <h2 id="milestones-heading" className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
          Milestones
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {milestones.map((milestone) => {
            const percent = Math.min(100, Math.round((milestone.current / milestone.target) * 100));
            return (
              <div
                key={milestone.title}
                className="bg-white dark:bg-zinc-800/80 border border-gray-200 dark:border-zinc-700 rounded-xl p-5 shadow-sm flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
                      {milestone.title}
                    </h3>
                    <span className="text-xs font-medium text-gray-500 dark:text-gray-400 tabular-nums">
                      {milestone.current} / {milestone.target} {milestone.unit}
                    </span>
                  </div>
                  <p className="text-xs text-gray-600 dark:text-gray-400 mt-1">
                    {milestone.description}
                  </p>
                </div>

                <div className="w-full h-2 rounded-full bg-gray-100 dark:bg-zinc-700 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-green-600 dark:bg-green-500 transition-all"
                    style={{ width: `${percent}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
