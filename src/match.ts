// Finds the lines two files have in common.

import diffSequences from '@jest/diff-sequences';

const LIMIT_MS = 1000;
const CHECKS_PER_CLOCK = 4096;

export interface Matches {
  /** Index pairs of matching lines, going up on both sides. */
  pairs: [number, number][];
  /** False when time ran out, so later matches may be missing. Otherwise the pairs are a longest common subsequence. */
  complete: boolean;
}

export function matchLines(a: string[], b: string[], limitMs = LIMIT_MS): Matches {
  const shared = Math.min(a.length, b.length);
  let start = 0, end = 0;
  while (start < shared && a[start] === b[start]) { start++; }
  while (end < shared - start && a[a.length - 1 - end] === b[b.length - 1 - end]) { end++; }

  // Numbers compare faster than text. A line the other file doesn't have can't be matched, so it is left out.
  const ids = new Map<string, number>();
  for (let i = start; i < a.length - end; i++) { if (!ids.has(a[i])) { ids.set(a[i], ids.size); } }
  const y: number[] = [], yIds: number[] = [], inB = new Set<number>();
  for (let j = start; j < b.length - end; j++) {
    const id = ids.get(b[j]);
    if (id !== undefined) { y.push(j); yIds.push(id); inB.add(id); }
  }
  const x: number[] = [], xIds: number[] = [];
  for (let i = start; i < a.length - end; i++) {
    const id = ids.get(a[i])!;
    if (inB.has(id)) { x.push(i); xIds.push(id); }
  }

  const pairs: [number, number][] = [];
  for (let i = 0; i < start; i++) { pairs.push([i, i]); }
  const complete = withinTime(limitMs, tick => diffSequences(
    x.length, y.length,
    (i, j) => { tick(); return xIds[i] === yIds[j]; },
    (count, i, j) => { for (let k = 0; k < count; k++) { pairs.push([x[i + k], y[j + k]]); } },
  ));
  for (let k = end; k > 0; k--) { pairs.push([a.length - k, b.length - k]); }
  return { pairs, complete };
}

/** Runs `work`, which must call `tick` often. The library has no limit of its own, so `tick` throws to stop it. */
function withinTime(limitMs: number, work: (tick: () => void) => void): boolean {
  const outOfTime = new Error('out of time'), deadline = Date.now() + limitMs;
  let calls = 0;
  try {
    work(() => { if (++calls % CHECKS_PER_CLOCK === 0 && Date.now() > deadline) { throw outOfTime; } });
    return true;
  } catch (e) {
    if (e !== outOfTime) { throw e; }
    return false;
  }
}
