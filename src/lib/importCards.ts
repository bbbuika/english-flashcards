import { WordCard } from '@/data/words';

/** A card being prepared for the deck; it gets an id only when it is added. */
export interface CardDraft {
  word: string;
  turkish: string;
  definition: string;
  example: string;
  imageUrl?: string;
}

type Field = keyof CardDraft;

/** Column order assumed when the text has no header row. */
const FIELD_ORDER = ['word', 'turkish', 'definition', 'example'] as const;

/** Header names (after foldHeader) that identify a column, in English and Turkish. */
const HEADER_ALIASES: Record<string, Field> = {
  word: 'word', english: 'word', ingilizce: 'word', kelime: 'word', sozcuk: 'word',
  turkish: 'turkish', turkce: 'turkish', translation: 'turkish', ceviri: 'turkish', anlam: 'turkish', meaning: 'turkish',
  definition: 'definition', tanim: 'definition', aciklama: 'definition',
  example: 'example', 'example sentence': 'example', ornek: 'example', 'ornek cumle': 'example', cumle: 'example',
  imageurl: 'imageUrl', image: 'imageUrl', gorsel: 'imageUrl', resim: 'imageUrl',
};

const LINE_SEPARATOR = /\t|\||;| [-–—=] |: /;
const LIST_MARKER = /^\s*(?:\d+[.)]|[-*•])\s+/;

/** Key used to compare words when looking for duplicates. */
export function wordKey(word: string): string {
  return word.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function toCard(draft: CardDraft): WordCard {
  return {
    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    word: draft.word.trim(),
    definition: draft.definition.trim(),
    example: draft.example.trim(),
    turkish: draft.turkish.trim(),
    imageUrl: draft.imageUrl?.trim() || undefined,
    isCustom: true,
  };
}

/**
 * Reads cards from pasted text or file contents: a JSON array, a table with a
 * header row, cells copied from a spreadsheet, or one "word - turkish" per line.
 */
export function parseCards(input: string): CardDraft[] {
  const text = input.replace(/^\uFEFF/, '').trim();
  if (!text) return [];
  if (text.startsWith('[') || text.startsWith('{')) {
    const cards = parseJSON(text);
    if (cards) return cards;
  }
  return parseWithHeader(text) ?? parseWithoutHeader(text);
}

/** Excel on Turkish Windows saves CSV as windows-1254 rather than UTF-8. */
export async function readTextFile(file: File): Promise<string> {
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1254').decode(bytes);
  }
}

function parseJSON(text: string): CardDraft[] | null {
  try {
    const data: unknown = JSON.parse(text);
    const items = Array.isArray(data) ? data : [data];
    return items
      .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
      .map((item) => {
        const draft: Partial<CardDraft> = {};
        for (const [key, value] of Object.entries(item)) {
          const field = fieldFor(key);
          if (field && value != null) draft[field] = String(value);
        }
        return toDraft(draft);
      })
      .filter(hasContent);
  } catch {
    return null;
  }
}

function parseWithHeader(text: string): CardDraft[] | null {
  const firstLine = text.split(/\r?\n/, 1)[0];
  for (const delimiter of ['\t', ',', ';', '|']) {
    const columns = parseDelimited(firstLine, delimiter)[0]?.map(fieldFor) ?? [];
    const known = new Set(columns.filter(Boolean));
    if (!known.has('word') || known.size < 2) continue;

    return parseDelimited(text, delimiter).slice(1).map((cells) => {
      const draft: Partial<CardDraft> = {};
      columns.forEach((field, i) => { if (field) draft[field] = cells[i]; });
      return toDraft(draft);
    }).filter(hasContent);
  }
  return null;
}

function parseWithoutHeader(text: string): CardDraft[] {
  // Spreadsheet cells can contain line breaks, so those are not split by line first.
  const rows = text.includes('\t')
    ? parseDelimited(text, '\t').map((cells) => (cells.length > 1 ? cells : splitLine(cells[0])))
    : text.split(/\r?\n/).map(splitLine);

  return rows.map((cells) => {
    const draft: Partial<CardDraft> = {};
    FIELD_ORDER.forEach((field, i) => { draft[field] = cells[i]; });
    return toDraft(draft);
  }).filter(hasContent);
}

function splitLine(rawLine: string): string[] {
  const line = rawLine.replace(LIST_MARKER, '').trim();
  if (line.startsWith('"')) return parseDelimited(line, ',')[0] ?? [];

  const separator = line.match(LINE_SEPARATOR)?.[0];
  if (separator) {
    // The last field keeps any further separators, since it is free text.
    const parts = line.split(separator);
    return [...parts.slice(0, 3), ...(parts.length > 3 ? [parts.slice(3).join(separator)] : [])];
  }
  // A comma usually separates Turkish synonyms, so only the first one splits.
  const comma = line.indexOf(',');
  return comma === -1 ? [line] : [line.slice(0, comma), line.slice(comma + 1)];
}

/** Splits delimited text into rows, honouring quoted cells that span lines. */
function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (ch === '"' && cell.trim() === '') {
      quoted = true;
      cell = '';
    } else if (ch === delimiter) {
      row.push(cell); cell = '';
    } else if (ch === '\n') {
      row.push(cell); cell = '';
      rows.push(row); row = [];
    } else if (ch !== '\r') {
      cell += ch;
    }
  }
  row.push(cell);
  rows.push(row);
  return rows;
}

function fieldFor(header: string): Field | undefined {
  const folded = header.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');
  return Object.hasOwn(HEADER_ALIASES, folded) ? HEADER_ALIASES[folded] : undefined;
}

function toDraft(fields: Partial<CardDraft>): CardDraft {
  const clean = (value?: string) => (value ?? '').replace(/\s+/g, ' ').trim();
  return {
    word: clean(fields.word),
    turkish: clean(fields.turkish),
    definition: clean(fields.definition),
    example: clean(fields.example),
    imageUrl: clean(fields.imageUrl) || undefined,
  };
}

function hasContent(draft: CardDraft): boolean {
  return Boolean(draft.word || draft.turkish);
}
