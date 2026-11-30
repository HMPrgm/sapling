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

export type AnkiCardFormat = 'basic' | 'cloze';

const WORD_CHAR_REGEX = /[\p{L}\p{N}]/u;

function hasWordBoundaries(text: string, start: number, end: number): boolean {
  if (start > 0 && WORD_CHAR_REGEX.test(text[start - 1])) {
    return false;
  }
  if (end < text.length && WORD_CHAR_REGEX.test(text[end])) {
    return false;
  }
  return true;
}

export function buildAnkiClozeText(
  term: string,
  context?: string,
  translation?: string
): string {
  const trimmedTerm = term.trim();
  const trimmedCtx = (context || '').trim();
  const trimmedTranslation = (translation || '').trim();

  if (!trimmedTerm) return trimmedCtx;
  if (!trimmedCtx) {
    return trimmedTranslation
      ? `{{c1::${trimmedTerm}}} (${trimmedTranslation})`
      : `{{c1::${trimmedTerm}}}`;
  }

  const escaped = trimmedTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const matches = Array.from(trimmedCtx.matchAll(new RegExp(escaped, 'gi')));
  const chosen =
    matches.find((m) => {
      const idx = m.index ?? -1;
      return idx >= 0 && hasWordBoundaries(trimmedCtx, idx, idx + m[0].length);
    }) ?? matches[0];

  if (chosen && chosen.index !== undefined) {
    const start = chosen.index;
    const end = start + chosen[0].length;
    return `${trimmedCtx.slice(0, start)}{{c1::${trimmedCtx.slice(start, end)}}}${trimmedCtx.slice(end)}`;
  }

  return `${trimmedCtx} ({{c1::${trimmedTerm}}})`;
}

export function formatAnkiVocab(
  items: VocabItem[],
  cardFormat: AnkiCardFormat = 'basic'
): string {
  const lines =
    cardFormat === 'cloze'
      ? ['#separator:tab', '#html:false', '#notetype:Cloze', '#tags column:3']
      : ['#separator:tab', '#html:false', '#tags column:4'];

  for (const item of items) {
    const videoLabel = sanitizeSingleLine(item.videoTitle || item.videoId);
    const source = videoLabel
      ? `${videoLabel} @ ${formatTimestamp(item.timestampSec)}`
      : formatTimestamp(item.timestampSec);
    const translation = sanitizeSingleLine(item.translation);

    if (cardFormat === 'cloze') {
      const text = buildAnkiClozeText(
        sanitizeSingleLine(item.term),
        sanitizeSingleLine(item.context),
        translation
      );
      const backExtra = [translation, source].filter(Boolean).join(' — ');
      lines.push(`${text}\t${backExtra}\t${buildAnkiTags(item)}`);
      continue;
    }

    const front = sanitizeSingleLine(item.term);
    const context = sanitizeSingleLine(item.context);
    const back = context
      ? translation
        ? `${translation} — ${context}`
        : context
      : translation;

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
  deckName = 'Sapling',
  cardFormat: AnkiCardFormat = 'basic'
): Promise<void> {
  const response = await fetch('/api/vocab/export', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({
      format: 'apkg',
      cardFormat,
      deckName,
      items,
    }),
  });
  if (!response.ok) {
    throw new Error('Failed to generate Anki .apkg package');
  }
  const blob = await response.blob();
  const suffix = cardFormat === 'cloze' ? '-cloze' : '';
  downloadBlobFile(blob, `${filenamePrefix}${suffix}.apkg`);
}
