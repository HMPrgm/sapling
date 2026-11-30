'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from './AuthProvider';
import UserAvatar from './UserAvatar';

export default function Header() {
  const router = useRouter();
  const { user, isLoading, logout } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleLogout = async () => {
    setMenuOpen(false);
    await logout();
    router.refresh();
  };

  return (
    <header className="sticky top-0 z-50 flex items-center justify-between px-6 py-3 bg-white dark:bg-zinc-900 shadow-sm h-16">
      <div className="flex items-center gap-4">
        <button
          className="p-2 hover:bg-gray-100 dark:hover:bg-zinc-800 rounded-full"
          aria-label="Open menu"
          type="button"
        >
          <svg className="w-6 h-6 text-gray-700 dark:text-gray-200" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16"></path>
          </svg>
        </button>
        <Link href="/" className="text-xl font-bold tracking-tight text-green-600 dark:text-green-400 flex items-center gap-1">
          Sapling
        </Link>
      </div>

      {/* Search Bar */}
      <div className="hidden sm:flex flex-1 max-w-2xl px-6">
        <div className="flex w-full border border-gray-300 dark:border-zinc-700 rounded-full overflow-hidden bg-gray-50 dark:bg-zinc-950 focus-within:border-blue-500">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search for videos..."
            className="w-full px-4 py-2 bg-transparent outline-none dark:text-white"
          />
          <button
            type="button"
            aria-label="Search videos"
            title="Search videos"
            className="px-5 bg-gray-100 dark:bg-zinc-800 border-l border-gray-300 dark:border-zinc-700 hover:bg-gray-200 dark:hover:bg-zinc-700"
          >
            <svg className="w-5 h-5 text-gray-600 dark:text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path>
            </svg>
          </button>
        </div>
      </div>

      {/* Right Actions */}
      <div className="flex items-center gap-2 relative" ref={menuRef}>
        {isLoading ? (
          <div className="w-20 h-9 rounded-full bg-gray-200 dark:bg-zinc-800 animate-pulse" />
        ) : user ? (
          <>
            <Link
              href="/vocab"
              className="hidden sm:inline-flex items-center px-3 py-1.5 rounded-full text-xs font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-zinc-800 transition-colors"
            >
              Study Deck
            </Link>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-label="Account menu"
              className="flex items-center gap-2 rounded-full pl-1 pr-3 py-1 hover:bg-gray-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <UserAvatar name={user.name} email={user.email} avatarUrl={user.avatarUrl} />
              <span className="hidden md:inline text-sm font-medium text-gray-800 dark:text-gray-100 max-w-[140px] truncate">
                {user.name}
              </span>
            </button>

            {menuOpen && (
              <div className="absolute right-0 top-12 w-64 rounded-xl bg-white dark:bg-zinc-800 border border-gray-200 dark:border-zinc-700 shadow-lg py-2 z-50">
                <div className="px-4 py-2 border-b border-gray-100 dark:border-zinc-700">
                  <p className="text-sm font-semibold text-gray-900 dark:text-white truncate">{user.name}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 truncate">{user.email}</p>
                  <span className="inline-block mt-1 text-[11px] px-2 py-0.5 rounded-full bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300 font-medium capitalize">
                    Signed in via {user.provider}
                  </span>
                </div>
                <Link
                  href="/vocab"
                  onClick={() => setMenuOpen(false)}
                  className="block w-full text-left px-4 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-zinc-700/60 transition-colors"
                >
                  Study Deck
                </Link>
                <Link
                  href="/profile"
                  onClick={() => setMenuOpen(false)}
                  className="block w-full text-left px-4 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-zinc-700/60 transition-colors"
                >
                  Profile
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full text-left px-4 py-2 text-sm text-red-600 dark:text-red-400 hover:bg-gray-50 dark:hover:bg-zinc-700/60 transition-colors cursor-pointer"
                >
                  Log out
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="flex items-center gap-2">
            <Link
              href="/login"
              className="px-3.5 py-1.5 text-sm font-medium rounded-full text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-zinc-800 transition-colors"
            >
              Log in
            </Link>
            <Link
              href="/register"
              className="px-4 py-1.5 text-sm font-medium rounded-full bg-green-600 hover:bg-green-700 text-white transition-colors"
            >
              Register
            </Link>
          </div>
        )}
      </div>
    </header>
  );
}
