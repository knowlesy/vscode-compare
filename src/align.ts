// Lines every other file up against the base and describes the result as one list of rows.

import { matchLines } from './match';

/** One file's text on a row, or null when it has no line there. */
export type Cell = string | null;

/** How a file that isn't the base differs on a row. */
export interface Diff {
  /** Character range of the differing tokens, when both files have a line. */
  range?: [number, number];
  /** What the base has there, for Simple view. */
  base: string;
}

export interface Row {
  /** By slot. Slots with no file are null. */
  text: Cell[];
  /** Line number by slot, 0 where there is no line. */
  line: number[];
  /** By slot. Null where the file matches the base. */
  diff: (Diff | null)[];
}

/** A run of consecutive changed rows. */
export interface Hunk { row: number; length: number; slots: number[] }

/** A run of unchanged rows to collapse. `after` counts the hunks above it. */
export interface Fold { row: number; length: number; after: number }

export interface Comparison {
  rows: Row[];
  hunks: Hunk[];
  folds: Fold[];
  /** Changed lines by slot. */
  changed: number[];
  /** Files that took too long to line up in full, so some matching lines may show as changed. */
  partial: number[];
}

const FOLD_OVER_ROWS = 40;
const CONTEXT = 2;
const MIN_FOLD = 4;
const CLIP = 44;

/** Splits as the editor does, so a file that ends in a newline has an empty last line. */
export const splitLines = (text: string): string[] => text.split(/\r\n|\r|\n/);

const tokens = (s: string): string[] => s.match(/\s+|"[^"]*"|[A-Za-z0-9_.$]+|[^]/gu) ?? [];
const size = (list: string[]): number => list.reduce((n, t) => n + t.length, 0);
const clip = (s: string): string => {
  const chars = Array.from(s);
  return chars.length > CLIP ? chars.slice(0, CLIP - 1).join('') + '…' : s;
};

/** Drops the tokens two lines share at the start and end. Returns what is left of each as a character range. */
export function differingRanges(a: string, b: string): { a: [number, number]; b: [number, number] } {
  const x = tokens(a), y = tokens(b);
  let start = 0, end = 0;
  while (start < x.length && start < y.length && x[start] === y[start]) { start++; }
  while (end < x.length - start && end < y.length - start && x[x.length - 1 - end] === y[y.length - 1 - end]) { end++; }
  const from = size(x.slice(0, start)), tail = size(x.slice(x.length - end));
  return { a: [from, a.length - tail], b: [from, b.length - tail] };
}

function describe(mine: Cell, base: Cell): Diff | null {
  if (mine === base) { return null; }
  if (base === null) { return { base: 'no such line' }; }
  if (mine === null) { return { base: base === '' ? 'an empty line' : clip(visible(base) ? base.trim() : spell(base)) }; }
  const { a, b } = differingRanges(mine, base);
  return { range: a, base: baseNote(mine.slice(...a), base, b) };
}

/** A line without its spacing and invisible characters. */
const visible = (s: string): string => s.replace(/[\s\p{Cf}]/gu, '');

/** Says what a piece of a line holds, with spacing and invisible characters named. */
function spell(s: string): string {
  const names: [RegExp, string][] = [
    [/^ /, 'space'], [/^\t/, 'tab'], [/^\u00a0/, 'non-breaking space'], [/^[\u200b-\u200d\u2060\ufeff]/, 'zero-width character'],
    [/^\p{Cf}/u, 'invisible character'], [/^\s/, 'unusual space'],
  ];
  return (s.match(/ +|\t+|\u00a0+|[\u200b-\u200d\u2060\ufeff]+|\p{Cf}|[^\S \t\u00a0\ufeff]+|[^\s\p{Cf}]+/gu) ?? []).map(run => {
    const name = names.find(([first]) => first.test(run))?.[1];
    if (!name) { return `“${run}”`; }
    if (run.length > 1) { return `${run.length} ${name}s`; }
    return name === 'space' ? '1 space' : name;
  }).join(', ');
}

/** What the base has where a line of another file differs from it. */
function baseNote(mine: string, base: string, [from, to]: [number, number]): string {
  if (base === '') { return 'an empty line'; }
  const there = base.slice(from, to);
  if (!there) { return from >= base.length ? 'end of line' : 'nothing here'; }
  // Spacing alone would show as nothing, or as the same text.
  return clip(!visible(there) || visible(there) === visible(mine) ? spell(there) : there.trim());
}

/**
 * Where ranges of base lines, numbered from 1, are once the base has changed. A range takes in whatever
 * was put in or changed inside it and against its ends.
 */
export function moveRanges(ranges: [number, number][], before: string[], after: string[]): [number, number][] {
  const { pairs } = matchLines(before, after);
  return ranges.map(([a, b]): [number, number] => {
    let from = 1, to = after.length;
    for (const [i, j] of pairs) {
      if (i + 1 < a) { from = j + 2; }
      if (i + 1 > b) { to = j; break; }
    }
    return [from, to];
  }).filter(([from, to]) => from <= to);
}

/** `files` holds each slot's lines, or null for a slot with no file. */
export function compare(files: (string[] | null)[], base: number): Comparison {
  const baseLines = files[base] ?? [];
  const n = baseLines.length;
  const others = files.flatMap((f, i) => (f && i !== base ? [i] : []));

  const aligned = others.map(slot => {
    const lines = files[slot]!;
    const paired = new Array<number>(n).fill(-1);
    const inserted = new Map<number, number[]>();
    let i = 0, j = 0;
    const flush = (toI: number, toJ: number): void => {
      while (i < toI && j < toJ) { paired[i++] = j++; }
      if (j < toJ) {
        const extra: number[] = [];
        while (j < toJ) { extra.push(j++); }
        inserted.set(toI, extra);
      }
      i = toI;
    };
    const { pairs, complete } = matchLines(baseLines, lines);
    for (const [bi, oj] of pairs) {
      flush(bi, oj);
      paired[bi] = oj;
      i = bi + 1;
      j = oj + 1;
    }
    flush(n, lines.length);
    return { slot, lines, paired, inserted, complete };
  });

  const rows: Row[] = [];
  const add = (baseIndex: number, indexOf: (k: number) => number): void => {
    const row: Row = { text: files.map(() => null), line: files.map(() => 0), diff: files.map(() => null) };
    const baseText = baseIndex < 0 ? null : baseLines[baseIndex];
    row.text[base] = baseText;
    row.line[base] = baseIndex + 1;
    aligned.forEach(({ slot, lines }, k) => {
      const at = indexOf(k);
      row.text[slot] = at < 0 ? null : lines[at];
      row.line[slot] = at + 1;
      row.diff[slot] = describe(row.text[slot], baseText);
    });
    rows.push(row);
  };
  for (let i = 0; i <= n; i++) {
    const depth = Math.max(0, ...aligned.map(f => f.inserted.get(i)?.length ?? 0));
    for (let x = 0; x < depth; x++) { add(-1, k => aligned[k].inserted.get(i)?.[x] ?? -1); }
    if (i < n) { add(i, k => aligned[k].paired[i]); }
  }

  const hunks: Hunk[] = [];
  const changed = files.map(() => 0);
  let open: Hunk | null = null;
  rows.forEach((row, r) => {
    const slots = others.filter(i => row.diff[i]);
    if (!slots.length) { open = null; return; }
    if (!open) { hunks.push(open = { row: r, length: 0, slots: [] }); }
    open.length++;
    for (const i of slots) {
      changed[i]++;
      if (!open.slots.includes(i)) { open.slots.push(i); }
    }
  });

  return { rows, hunks, folds: foldsBetween(hunks, rows.length), changed, partial: aligned.filter(f => !f.complete).map(f => f.slot) };
}

function foldsBetween(hunks: Hunk[], total: number): Fold[] {
  if (total <= FOLD_OVER_ROWS) { return []; }
  const folds: Fold[] = [];
  for (let after = 0; after <= hunks.length; after++) {
    const above = hunks[after - 1], below = hunks[after];
    const from = above ? above.row + above.length + CONTEXT : 0;
    const to = below ? below.row - CONTEXT : total;
    if (to - from >= MIN_FOLD) { folds.push({ row: from, length: to - from, after }); }
  }
  return folds;
}
