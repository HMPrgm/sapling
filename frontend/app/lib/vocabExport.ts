import { VocabItem, formatTimestamp } from './vocab';

export function formatDialectLabel(dialect: string): string {
  switch ((dialect || '').toLowerCase().trim()) {
    case 'nl':
      return 'Dutch';
    case 'fl':
      return 'Flemish';
    default:
      return dialect || '';
  }
}

function sanitizeSingleLine(value?: string): string {
  return (value || '').replace(/[\t\r\n]+/g, ' ').trim();
}

function escapeDelimitedCell(value: string, delimiter: ',' | '\t'): string {
  const needsQuotes =
    value.includes(delimiter) ||
    value.includes('"') ||
    value.includes('\n') ||
    value.includes('\r');
  if (!needsQuotes) return value;
  return `"${value.replace(/"/g, '""')}"`;
}

export function formatClipboardVocab(
  items: VocabItem[],
  style: 'readable' | 'tsv' = 'readable'
): string {
  if (style === 'tsv') {
    return items
      .map((item) =>
        [
          sanitizeSingleLine(item.term),
          sanitizeSingleLine(item.translation),
          sanitizeSingleLine(item.context),
        ].join('\t')
      )
      .join('\n');
  }

  return items
    .map((item) => {
      const meaning = item.translation ? ` — ${item.translation}` : '';
      const ctx = item.context ? ` (${item.context})` : '';
      return `${item.term}${meaning}${ctx}`;
    })
    .join('\n');
}

export function formatDelimitedVocab(items: VocabItem[], delimiter: ',' | '\t'): string {
  const header = [
    'Term',
    'Translation',
    'Context',
    'Dialect',
    'Level',
    'Video',
    'Timestamp',
    'Status',
    'InDeck',
  ];

  const rows = items.map((item) => [
    item.term,
    item.translation || '',
    item.context || '',
    formatDialectLabel(item.dialect),
    item.level || '',
    item.videoTitle || item.videoId,
    formatTimestamp(item.timestampSec),
    item.status,
    String(item.inDeck),
  ]);

  return (
    [header, ...rows]
      .map((row) => row.map((cell) => escapeDelimitedCell(cell, delimiter)).join(delimiter))
      .join('\n') + '\n'
  );
}

function buildAnkiTags(item: VocabItem): string {
  const tags = ['sapling'];
  const dialect = (item.dialect || '').toLowerCase().trim();
  if (dialect === 'nl') tags.push('dutch');
  else if (dialect === 'fl') tags.push('flemish');
  if (item.level?.trim()) {
    tags.push(item.level.trim().replace(/\s+/g, '_'));
  }
  return tags.join(' ');
}

export function formatAnkiVocab(items: VocabItem[]): string {
  const lines = ['#separator:tab', '#html:false', '#tags column:4'];

  for (const item of items) {
    const front = sanitizeSingleLine(item.term);
    const translation = sanitizeSingleLine(item.translation);
    const context = sanitizeSingleLine(item.context);
    const back = context
      ? translation
        ? `${translation} — ${context}`
        : context
      : translation;

    const videoLabel = sanitizeSingleLine(item.videoTitle || item.videoId);
    const source = videoLabel
      ? `${videoLabel} @ ${formatTimestamp(item.timestampSec)}`
      : formatTimestamp(item.timestampSec);

    lines.push(`${front}\t${back}\t${source}\t${buildAnkiTags(item)}`);
  }

  return lines.join('\n') + '\n';
}

export function downloadBlobFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function downloadTextFile(content: string, filename: string, mimeType: string): void {
  downloadBlobFile(new Blob([content], { type: mimeType }), filename);
}

export async function downloadAnkiPackage(
  items: VocabItem[],
  filenamePrefix = 'sapling-vocab',
  deckName = 'Sapling'
): Promise<void> {
  const response = await fetch('/api/vocab/export', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({
      format: 'apkg',
      deckName,
      items,
    }),
  });
  if (!response.ok) {
    throw new Error('Failed to generate Anki .apkg package');
  }
  const blob = await response.blob();
  downloadBlobFile(blob, `${filenamePrefix}.apkg`);
}
