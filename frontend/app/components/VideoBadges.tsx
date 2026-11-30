'use client';

const DIALECT_STYLES: Record<string, { label: string; className: string }> = {
  nl: {
    label: 'Dutch',
    className: 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-800 dark:text-emerald-300',
  },
  fl: {
    label: 'Flemish',
    className: 'bg-amber-100 dark:bg-amber-900/30 text-amber-800 dark:text-amber-300',
  },
};

interface VideoBadgesProps {
  level?: string;
  dialect?: string;
  tags?: string[];
  size?: 'sm' | 'md';
}

/** Renders consistent CEFR level, Dutch/Flemish dialect, and topic tag pills. */
export default function VideoBadges({
  level,
  dialect,
  tags = [],
  size = 'sm',
}: VideoBadgesProps) {
  const normalizedDialect = (dialect || '').toLowerCase().trim();
  const dialectBadge = DIALECT_STYLES[normalizedDialect];
  const sizeClass = size === 'md' ? 'text-xs px-2.5 py-1' : 'text-[11px] px-2 py-0.5';

  return (
    <div className="flex flex-wrap gap-1.5">
      {level && (
        <span
          className={`${sizeClass} rounded font-medium bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-300`}
        >
          Level: {level}
        </span>
      )}
      {dialectBadge && (
        <span className={`${sizeClass} rounded font-medium ${dialectBadge.className}`}>
          {dialectBadge.label}
        </span>
      )}
      {tags.map((tag) => (
        <span
          key={tag}
          className={`${sizeClass} rounded font-medium bg-gray-100 dark:bg-zinc-800 text-gray-700 dark:text-gray-300`}
        >
          {tag}
        </span>
      ))}
    </div>
  );
}
