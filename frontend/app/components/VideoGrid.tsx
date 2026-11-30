'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import VideoBadges from './VideoBadges';
import {
  CEFR_LEVELS,
  CefrLevel,
  Video,
  filterVideos,
  formatVideoDate,
  formatViews,
} from '../lib/videos';

interface VideoGridProps {
  searchQuery?: string;
  onSearchChange?: (query: string) => void;
}

type OpenDropdown = 'dialect' | 'level' | 'subject' | null;

const DIALECT_OPTIONS: { value: 'all' | 'nl' | 'fl'; label: string }[] = [
  { value: 'all', label: 'All dialects' },
  { value: 'nl', label: 'Dutch' },
  { value: 'fl', label: 'Flemish' },
];

export default function VideoGrid({ searchQuery = '', onSearchChange }: VideoGridProps) {
  const [videos, setVideos] = useState<Video[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [minLevel, setMinLevel] = useState<CefrLevel>('A1');
  const [maxLevel, setMaxLevel] = useState<CefrLevel>('C2');
  const [dialect, setDialect] = useState<'all' | 'nl' | 'fl'>('all');
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([]);
  const [openDropdown, setOpenDropdown] = useState<OpenDropdown>(null);

  const filterBarRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const fetchVideos = async () => {
      try {
        const response = await fetch('/api/videos');
        if (response.ok) {
          const data = await response.json();
          setVideos(data);
        }
      } catch (error) {
        console.error('Failed to fetch videos:', error);
      } finally {
        setIsLoading(false);
      }
    };

    void fetchVideos();
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (filterBarRef.current && !filterBarRef.current.contains(event.target as Node)) {
        setOpenDropdown(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenDropdown(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const availableSubjects = useMemo(() => {
    const unique = new Map<string, string>();
    for (const video of videos) {
      for (const rawTag of video.tags ?? []) {
        const trimmed = rawTag.trim();
        if (!trimmed) continue;
        const key = trimmed.toLowerCase();
        if (!unique.has(key)) {
          unique.set(key, trimmed);
        }
      }
    }
    return Array.from(unique.values()).sort((a, b) => a.localeCompare(b));
  }, [videos]);

  const filteredVideos = useMemo(
    () =>
      filterVideos(videos, {
        searchQuery,
        minLevel,
        maxLevel,
        dialect,
        subjects: selectedSubjects,
      }),
    [videos, searchQuery, minLevel, maxLevel, dialect, selectedSubjects]
  );

  const handleMinLevelChange = (nextMin: CefrLevel) => {
    setMinLevel(nextMin);
    if (CEFR_LEVELS.indexOf(nextMin) > CEFR_LEVELS.indexOf(maxLevel)) {
      setMaxLevel(nextMin);
    }
  };

  const handleMaxLevelChange = (nextMax: CefrLevel) => {
    setMaxLevel(nextMax);
    if (CEFR_LEVELS.indexOf(nextMax) < CEFR_LEVELS.indexOf(minLevel)) {
      setMinLevel(nextMax);
    }
  };

  const toggleSubject = (subject: string) => {
    setSelectedSubjects((prev) =>
      prev.includes(subject) ? prev.filter((item) => item !== subject) : [...prev, subject]
    );
  };

  const isLevelFiltered = minLevel !== 'A1' || maxLevel !== 'C2';
  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    isLevelFiltered ||
    dialect !== 'all' ||
    selectedSubjects.length > 0;

  const resetFilters = () => {
    onSearchChange?.('');
    setMinLevel('A1');
    setMaxLevel('C2');
    setDialect('all');
    setSelectedSubjects([]);
    setOpenDropdown(null);
  };

  const dialectLabel =
    dialect === 'nl' ? 'Dialect: Dutch' : dialect === 'fl' ? 'Dialect: Flemish' : 'Dialect';

  const levelLabel = !isLevelFiltered
    ? 'Level'
    : minLevel === maxLevel
      ? `Level: ${minLevel}`
      : `Level: ${minLevel}–${maxLevel}`;

  const subjectLabel =
    selectedSubjects.length === 0
      ? 'Subject'
      : selectedSubjects.length === 1
        ? `Subject: ${selectedSubjects[0]}`
        : `Subject: ${selectedSubjects.length}`;

  const triggerClass = (active: boolean) =>
    `inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border text-xs font-medium transition-colors cursor-pointer ${
      active
        ? 'border-green-600 bg-green-50 dark:bg-green-950/40 text-green-700 dark:text-green-300'
        : 'border-gray-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-zinc-800'
    }`;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64 text-gray-500 dark:text-gray-400">
        Videos loading...
      </div>
    );
  }

  if (videos.length === 0) {
    return (
      <div className="flex items-center justify-center h-64 text-gray-500 dark:text-gray-400">
        No videos available yet.
      </div>
    );
  }

  return (
    <div className="p-4 space-y-5">
      {/* Compact Dropdown Filter Bar */}
      <div ref={filterBarRef} className="space-y-3">
        {onSearchChange && (
          <div className="sm:hidden">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search videos by title..."
              aria-label="Search videos by title"
              className="w-full px-3.5 py-2 text-sm rounded-full border border-gray-300 dark:border-zinc-700 bg-gray-50 dark:bg-zinc-950 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-green-500"
            />
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {/* Dialect Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenDropdown((prev) => (prev === 'dialect' ? null : 'dialect'))}
                aria-expanded={openDropdown === 'dialect'}
                aria-haspopup="menu"
                className={triggerClass(dialect !== 'all')}
              >
                <span>{dialectLabel}</span>
                <svg className="w-3.5 h-3.5 opacity-70" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              {openDropdown === 'dialect' && (
                <div
                  role="menu"
                  className="absolute left-0 top-full mt-1.5 w-44 rounded-xl bg-white dark:bg-zinc-800 border border-gray-200 dark:border-zinc-700 shadow-lg py-1 z-40 text-xs"
                >
                  {DIALECT_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      role="menuitemradio"
                      aria-checked={dialect === opt.value}
                      onClick={() => {
                        setDialect(opt.value);
                        setOpenDropdown(null);
                      }}
                      className={`w-full text-left px-3.5 py-2 flex items-center justify-between hover:bg-gray-50 dark:hover:bg-zinc-700/60 cursor-pointer ${
                        dialect === opt.value
                          ? 'font-semibold text-green-700 dark:text-green-400'
                          : 'text-gray-700 dark:text-gray-200'
                      }`}
                    >
                      <span>{opt.label}</span>
                      {dialect === opt.value && <span>✓</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Level Range Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenDropdown((prev) => (prev === 'level' ? null : 'level'))}
                aria-expanded={openDropdown === 'level'}
                className={triggerClass(isLevelFiltered)}
              >
                <span>{levelLabel}</span>
                <svg className="w-3.5 h-3.5 opacity-70" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              {openDropdown === 'level' && (
                <div className="absolute left-0 top-full mt-1.5 w-60 rounded-xl bg-white dark:bg-zinc-800 border border-gray-200 dark:border-zinc-700 shadow-lg p-3.5 z-40 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-gray-800 dark:text-gray-100">CEFR Level Range</span>
                    {isLevelFiltered && (
                      <button
                        type="button"
                        onClick={() => {
                          setMinLevel('A1');
                          setMaxLevel('C2');
                        }}
                        className="text-green-600 dark:text-green-400 hover:underline cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={minLevel}
                      onChange={(e) => handleMinLevelChange(e.target.value as CefrLevel)}
                      aria-label="Minimum CEFR level"
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-zinc-600 bg-gray-50 dark:bg-zinc-900 text-gray-900 dark:text-white font-medium cursor-pointer"
                    >
                      {CEFR_LEVELS.map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {lvl}
                        </option>
                      ))}
                    </select>
                    <span className="text-gray-400">to</span>
                    <select
                      value={maxLevel}
                      onChange={(e) => handleMaxLevelChange(e.target.value as CefrLevel)}
                      aria-label="Maximum CEFR level"
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-zinc-600 bg-gray-50 dark:bg-zinc-900 text-gray-900 dark:text-white font-medium cursor-pointer"
                    >
                      {CEFR_LEVELS.map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {lvl}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </div>

            {/* Subject Dropdown */}
            {availableSubjects.length > 0 && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenDropdown((prev) => (prev === 'subject' ? null : 'subject'))}
                  aria-expanded={openDropdown === 'subject'}
                  className={triggerClass(selectedSubjects.length > 0)}
                >
                  <span>{subjectLabel}</span>
                  <svg className="w-3.5 h-3.5 opacity-70" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>

                {openDropdown === 'subject' && (
                  <div className="absolute left-0 top-full mt-1.5 w-56 rounded-xl bg-white dark:bg-zinc-800 border border-gray-200 dark:border-zinc-700 shadow-lg p-2 z-40 text-xs">
                    <div className="flex items-center justify-between px-2 py-1.5 border-b border-gray-100 dark:border-zinc-700 mb-1">
                      <span className="font-semibold text-gray-800 dark:text-gray-100">Subjects</span>
                      {selectedSubjects.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setSelectedSubjects([])}
                          className="text-green-600 dark:text-green-400 hover:underline cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <div className="max-h-60 overflow-y-auto space-y-0.5">
                      {availableSubjects.map((subject) => {
                        const checked = selectedSubjects.includes(subject);
                        return (
                          <label
                            key={subject}
                            className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-gray-50 dark:hover:bg-zinc-700/60 cursor-pointer text-gray-700 dark:text-gray-200"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleSubject(subject)}
                              className="rounded border-gray-300 text-green-600 focus:ring-green-500 cursor-pointer"
                            />
                            <span className="truncate">{subject}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="px-2.5 py-1.5 text-xs font-medium text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>

          <span className="text-xs text-gray-500 dark:text-gray-400 tabular-nums">
            {filteredVideos.length === videos.length
              ? `${videos.length} videos`
              : `${filteredVideos.length} of ${videos.length} videos`}
          </span>
        </div>
      </div>

      {/* Video Grid or Empty Match State */}
      {filteredVideos.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center space-y-3 bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 rounded-2xl">
          <p className="text-sm font-medium text-gray-800 dark:text-gray-200">
            No videos match your search or filters.
          </p>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Try widening your CEFR level range, switching dialect, or clearing subjects.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="px-4 py-2 rounded-full bg-green-600 hover:bg-green-700 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            Clear all filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-x-4 gap-y-8">
          {filteredVideos.map((video) => (
            <Link
              key={video.id}
              href={`/videos/${video.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-col group cursor-pointer w-full"
            >
              {/* Thumbnail */}
              <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-gray-200 dark:bg-zinc-800">
                <img
                  src={video.thumbnail}
                  alt={video.title}
                  className="object-cover w-full h-full transition-transform duration-200 group-hover:scale-105"
                />
                <span className="absolute bottom-1.5 right-1.5 bg-black/80 text-white text-xs font-semibold px-1.5 py-0.5 rounded">
                  {video.duration}
                </span>
              </div>
              {/* Video Metadata */}
              <div className="flex gap-3 mt-3">
                <div className="w-9 h-9 rounded-full bg-gray-200 dark:bg-zinc-700 flex-shrink-0 flex items-center justify-center text-gray-600 dark:text-gray-300 font-bold uppercase mt-0.5 text-sm">
                  {video.channel.substring(0, 2)}
                </div>

                <div className="flex flex-col overflow-hidden">
                  <h3 className="text-[15px] font-semibold text-gray-900 dark:text-white line-clamp-2 leading-tight group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                    {video.title}
                  </h3>
                  <p className="text-[13px] text-gray-600 dark:text-gray-400 mt-1 hover:text-gray-900 dark:hover:text-white transition-colors">
                    {video.channel}
                  </p>
                  <div className="text-[13px] text-gray-600 dark:text-gray-400 flex items-center gap-1">
                    <span>{formatViews(video.views)} weergaven</span>
                    <span className="text-[10px] leading-none">•</span>
                    <span>{formatVideoDate(video.date)}</span>
                  </div>
                  <div className="mt-2">
                    <VideoBadges level={video.level} dialect={video.dialect} tags={video.tags} />
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
