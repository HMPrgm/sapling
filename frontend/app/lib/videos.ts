export const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
export type CefrLevel = (typeof CEFR_LEVELS)[number];

export interface Video {
  id: string;
  title: string;
  description: string;
  thumbnail: string;
  channel: string;
  duration: string;
  views: number;
  likes: number;
  dislikes: number;
  comments: string[];
  date: string;
  url: string;
  level: string;
  tags: string[];
  dialect: string;
}

export interface VideoFilterOptions {
  searchQuery: string;
  minLevel: CefrLevel;
  maxLevel: CefrLevel;
  dialect: 'all' | 'nl' | 'fl';
  subjects: string[];
}

export function filterVideos(videos: Video[], options: VideoFilterOptions): Video[] {
  const query = options.searchQuery.trim().toLowerCase();
  const minIndex = CEFR_LEVELS.indexOf(options.minLevel);
  const maxIndex = CEFR_LEVELS.indexOf(options.maxLevel);
  const isFullLevelRange = minIndex === 0 && maxIndex === CEFR_LEVELS.length - 1;
  const selectedSubjects = new Set(options.subjects.map((s) => s.toLowerCase()));

  return videos.filter((video) => {
    if (query && !video.title.toLowerCase().includes(query)) {
      return false;
    }

    if (options.dialect !== 'all' && (video.dialect || '').toLowerCase() !== options.dialect) {
      return false;
    }

    if (!isFullLevelRange) {
      const videoLevelIdx = CEFR_LEVELS.indexOf((video.level || '').toUpperCase() as CefrLevel);
      if (videoLevelIdx === -1 || videoLevelIdx < minIndex || videoLevelIdx > maxIndex) {
        return false;
      }
    }

    if (selectedSubjects.size > 0) {
      const videoTags = (video.tags ?? []).map((t) => t.toLowerCase());
      if (!videoTags.some((tag) => selectedSubjects.has(tag))) {
        return false;
      }
    }

    return true;
  });
}

export function formatViews(views: number): string {
  return new Intl.NumberFormat('nl-NL', {
    notation: 'compact',
    compactDisplay: 'short',
  }).format(views);
}

export function formatVideoDate(dateString: string, month: 'short' | 'long' = 'short'): string {
  return new Date(dateString).toLocaleDateString('nl-NL', {
    year: 'numeric',
    month,
    day: 'numeric',
  });
}
