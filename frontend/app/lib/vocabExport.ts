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

export type ExportField =
  | 'term'
  | 'translation'
  | 'context'
  | 'contextTranslation'
  | 'dialect'
  | 'level'
  | 'video';

export interface ExportFieldOption {
  key: ExportField;
  label: string;
}

export const EXPORT_FIELD_OPTIONS: ExportFieldOption[] = [
  { key: 'term', label: 'Word' },
  { key: 'translation', label: 'Word translation' },
  { key: 'context', label: 'Sentence' },
  { key: 'contextTranslation', label: 'Sentence translation' },
  { key: 'dialect', label: 'Dialect' },
  { key: 'level', label: 'CEFR level' },
  { key: 'video', label: 'Video & timestamp' },
];

export const DEFAULT_EXPORT_FIELDS: ExportField[] = EXPORT_FIELD_OPTIONS.map((opt) => opt.key);

function normalizeExportFields(fields?: ExportField[]): ExportField[] {
  if (!fields || fields.length === 0) return DEFAULT_EXPORT_FIELDS;
  const set = new Set(fields);
  const ordered = DEFAULT_EXPORT_FIELDS.filter((field) => set.has(field));
  return ordered.length > 0 ? ordered : DEFAULT_EXPORT_FIELDS;
}

export function formatClipboardVocab(
  items: VocabItem[],
  style: 'readable' | 'tsv' = 'readable',
  fields: ExportField[] = DEFAULT_EXPORT_FIELDS
): string {
  const active = normalizeExportFields(fields);
  const selected = new Set(active);

  if (style === 'tsv') {
    return items
      .map((item) => {
        const cells: string[] = [];
        for (const field of active) {
          switch (field) {
            case 'term':
              cells.push(sanitizeSingleLine(item.term));
              break;
            case 'translation':
              cells.push(sanitizeSingleLine(item.translation));
              break;
            case 'context':
              cells.push(sanitizeSingleLine(item.context));
              break;
            case 'contextTranslation':
              cells.push(sanitizeSingleLine(item.contextTranslation));
              break;
            case 'dialect':
              cells.push(formatDialectLabel(item.dialect));
              break;
            case 'level':
              cells.push(sanitizeSingleLine(item.level));
              break;
            case 'video':
              cells.push(
                `${sanitizeSingleLine(item.videoTitle || item.videoId)} @ ${formatTimestamp(item.timestampSec)}`
              );
              break;
          }
        }
        return cells.join('\t');
      })
      .join('\n');
  }

  return items
    .map((item) => {
      const head = [
        selected.has('term') ? item.term : '',
        selected.has('translation') && item.translation ? item.translation : '',
      ]
        .filter(Boolean)
        .join(' — ');

      const sentenceParts = [
        selected.has('context') && item.context ? `"${item.context}"` : '',
        selected.has('contextTranslation') && item.contextTranslation
          ? item.contextTranslation
          : '',
      ].filter(Boolean);
      const sentence = sentenceParts.length > 0 ? ` (${sentenceParts.join(' — ')})` : '';

      const metaParts = [
        selected.has('dialect') ? formatDialectLabel(item.dialect) : '',
        selected.has('level') && item.level ? item.level : '',
        selected.has('video')
          ? `${item.videoTitle || item.videoId} @ ${formatTimestamp(item.timestampSec)}`
          : '',
      ].filter(Boolean);
      const meta = metaParts.length > 0 ? ` [${metaParts.join(' • ')}]` : '';

      return `${head}${sentence}${meta}`.trim();
    })
    .join('\n');
}

export function formatDelimitedVocab(
  items: VocabItem[],
  delimiter: ',' | '\t',
  fields: ExportField[] = DEFAULT_EXPORT_FIELDS
): string {
  const active = normalizeExportFields(fields);

  const header: string[] = [];
  for (const field of active) {
    switch (field) {
      case 'term':
        header.push('Word');
        break;
      case 'translation':
        header.push('Word Translation');
        break;
      case 'context':
        header.push('Sentence');
        break;
      case 'contextTranslation':
        header.push('Sentence Translation');
        break;
      case 'dialect':
        header.push('Dialect');
        break;
      case 'level':
        header.push('Level');
        break;
      case 'video':
        header.push('Video', 'Timestamp');
        break;
    }
  }

  const rows = items.map((item) => {
    const row: string[] = [];
    for (const field of active) {
      switch (field) {
        case 'term':
          row.push(item.term);
          break;
        case 'translation':
          row.push(item.translation || '');
          break;
        case 'context':
          row.push(item.context || '');
          break;
        case 'contextTranslation':
          row.push(item.contextTranslation || '');
          break;
        case 'dialect':
          row.push(formatDialectLabel(item.dialect));
          break;
        case 'level':
          row.push(item.level || '');
          break;
        case 'video':
          row.push(item.videoTitle || item.videoId, formatTimestamp(item.timestampSec));
          break;
      }
    }
    return row;
  });

  return (
    [header, ...rows]
      .map((row) => row.map((cell) => escapeDelimitedCell(cell, delimiter)).join(delimiter))
      .join('\n') + '\n'
  );
}

function buildAnkiTags(item: VocabItem, selected: Set<ExportField>): string {
  const tags = ['sapling'];
  if (selected.has('dialect')) {
    const dialect = (item.dialect || '').toLowerCase().trim();
    if (dialect === 'nl') tags.push('dutch');
    else if (dialect === 'fl') tags.push('flemish');
  }
  if (selected.has('level') && item.level?.trim()) {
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

export interface ClozeSentenceParts {
  before: string;
  match: string;
  after: string;
  matchedInSentence: boolean;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Splits a sentence around the best whole-word (or fallback substring) match of `term` for cloze masking. */
export function splitClozeSentence(term: string, context?: string): ClozeSentenceParts | null {
  const trimmedTerm = term.trim();
  const trimmedCtx = (context || '').trim();
  if (!trimmedTerm || !trimmedCtx) return null;

  const phrasePattern = trimmedTerm
    .split(/\s+/)
    .filter(Boolean)
    .map(escapeRegExp)
    .join('\\s+');
  if (!phrasePattern) return null;

  const matches = Array.from(trimmedCtx.matchAll(new RegExp(phrasePattern, 'giu')));
  const chosen =
    matches.find((m) => {
      const idx = m.index ?? -1;
      return idx >= 0 && hasWordBoundaries(trimmedCtx, idx, idx + m[0].length);
    }) ?? matches[0];

  if (chosen && chosen.index !== undefined) {
    const start = chosen.index;
    const end = start + chosen[0].length;
    return {
      before: trimmedCtx.slice(0, start),
      match: trimmedCtx.slice(start, end),
      after: trimmedCtx.slice(end),
      matchedInSentence: true,
    };
  }

  return {
    before: `${trimmedCtx} (`,
    match: trimmedTerm,
    after: ')',
    matchedInSentence: false,
  };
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
  const parts = splitClozeSentence(trimmedTerm, trimmedCtx);
  if (!parts) {
    return trimmedTranslation
      ? `{{c1::${trimmedTerm}}} (${trimmedTranslation})`
      : `{{c1::${trimmedTerm}}}`;
  }

  return `${parts.before}{{c1::${parts.match}}}${parts.after}`;
}

function buildAnkiSourceMetadata(item: VocabItem, selected: Set<ExportField>): string {
  const parts: string[] = [];
  if (selected.has('video')) {
    const videoLabel = sanitizeSingleLine(item.videoTitle || item.videoId);
    const ts = formatTimestamp(item.timestampSec);
    parts.push(videoLabel ? `${videoLabel} @ ${ts}` : ts);
  }
  if (selected.has('dialect')) {
    const dialect = formatDialectLabel(item.dialect);
    if (dialect) parts.push(dialect);
  }
  if (selected.has('level')) {
    const level = sanitizeSingleLine(item.level);
    if (level) parts.push(level);
  }
  return parts.join(' • ');
}

export function formatAnkiVocab(
  items: VocabItem[],
  cardFormat: AnkiCardFormat = 'basic',
  fields: ExportField[] = DEFAULT_EXPORT_FIELDS
): string {
  const active = normalizeExportFields(fields);
  const selected = new Set(active);
  const lines =
    cardFormat === 'cloze'
      ? ['#separator:tab', '#html:false', '#notetype:Cloze', '#tags column:3']
      : ['#separator:tab', '#html:false', '#tags column:4'];

  for (const item of items) {
    const source = buildAnkiSourceMetadata(item, selected);
    const translation = selected.has('translation') ? sanitizeSingleLine(item.translation) : '';
    const context = selected.has('context') ? sanitizeSingleLine(item.context) : '';
    const contextTranslation = selected.has('contextTranslation')
      ? sanitizeSingleLine(item.contextTranslation)
      : '';
    const tags = buildAnkiTags(item, selected);

    if (cardFormat === 'cloze') {
      const text = buildAnkiClozeText(sanitizeSingleLine(item.term), context, translation);
      const backExtra = [translation, contextTranslation, source].filter(Boolean).join(' — ');
      lines.push(`${text}\t${backExtra}\t${tags}`);
      continue;
    }

    const front = selected.has('term') ? sanitizeSingleLine(item.term) : '';
    const back = [translation, context, contextTranslation].filter(Boolean).join(' — ');

    lines.push(`${front}\t${back}\t${source}\t${tags}`);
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
  cardFormat: AnkiCardFormat = 'basic',
  fields: ExportField[] = DEFAULT_EXPORT_FIELDS
): Promise<void> {
  const response = await fetch('/api/vocab/export', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({
      format: 'apkg',
      cardFormat,
      fields: normalizeExportFields(fields),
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
