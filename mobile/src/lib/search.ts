/**
 * How every search box matches (M1): a word is found however its letters were written (أ إ آ ا,
 * ة ه, ى ي, with or without tashkeel), in any case, and the words may come in any order.
 */
import { latinDigits } from './digits';

/** Letters written one way or another in the same word; the first one stands for all of them. */
const SAME = ['اأإآٱ', 'ةه', 'يىئی', 'وؤ', 'كک'];
const GROUP = new Map(SAME.flatMap((group) => [...group].map((ch) => [ch, group] as const)));
const VARIANTS = new RegExp(`[${SAME.join('')}]`, 'g');
/** Tashkeel, the small alef and the stretching line: written or not, the word is the same. */
const MARKS = /[\u064B-\u0652\u0670\u0640]/g;

/** A text as it is compared by searches. */
export const searchKey = (text: string) =>
  latinDigits(text)
    .replace(MARKS, '')
    .toLowerCase()
    .replace(VARIANTS, (ch) => GROUP.get(ch)![0]);

const wordsOf = (search: string) => searchKey(search).split(/\s+/).filter(Boolean);

/** True when every word typed is found in one of the fields; nothing typed finds everything. */
export function matchesSearch(search: string, fields: (string | null | undefined)[]): boolean {
  const words = wordsOf(search);
  if (words.length === 0) return true;
  const keys = fields.map((f) => (f ? searchKey(f) : ''));
  return words.every((w) => keys.some((k) => k.includes(w)));
}

/** One letter as a GLOB pattern: every way it may be written, in either case. */
function globLetter(ch: string): string {
  const group = GROUP.get(ch);
  if (group) return `[${group}]`;
  if ('*?['.includes(ch)) return `[${ch}]`;
  const upper = ch.toUpperCase();
  return upper !== ch && upper.length === 1 ? `[${ch}${upper}]` : ch;
}

/**
 * The same search inside the database: one GLOB pattern a word (LIKE has no way to say "one of
 * these letters"). The columns are read as they are, so nothing is stored or changed for it.
 */
export const searchGlobs = (search: string): string[] =>
  wordsOf(search).map((w) => `*${[...w].map(globLetter).join('')}*`);

/**
 * A WHERE part for a search: every word in one of the places. `places` are conditions with one
 * `?` each, such as `c.name GLOB ?`. Null when nothing is typed.
 */
export function searchWhere(
  search: string | null | undefined,
  places: string[],
): { sql: string; params: string[] } | null {
  const globs = searchGlobs(search ?? '');
  if (globs.length === 0) return null;
  return {
    sql: `(${globs.map(() => `(${places.join(' OR ')})`).join(' AND ')})`,
    params: globs.flatMap((g) => places.map(() => g)),
  };
}
