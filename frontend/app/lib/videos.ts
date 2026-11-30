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
