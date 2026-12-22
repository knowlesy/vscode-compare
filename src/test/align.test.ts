import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { compare, Comparison, differingRanges, splitLines } from '../align';
import { matchLines } from '../match';

const col = (c: Comparison, slot: number): (string | null)[] => c.rows.map(r => r.text[slot]);
const numbered = (n: number, from = 1): string[] => Array.from({ length: n }, (_, i) => `line ${from + i}`);

/** Length of a longest common subsequence, worked out the slow way. */
function lcsLength(a: string[], b: string[]): number {
  let row = new Array<number>(b.length + 1).fill(0);
  for (const x of a) {
    const next = [0];
    b.forEach((y, j) => next.push(x === y ? row[j] + 1 : Math.max(row[j + 1], next[j])));
    row = next;
  }
  return row[b.length];
}

/** Repeatable pseudo-random numbers below n. */
function random(seed: number): (n: number) => number {
  let s = seed;
  return n => { s = (s * 1103515245 + 12345) % 2147483648; return Math.floor(s / 2147483648 * n); };
}

test('matching finds a longest common subsequence', () => {
  for (let seed = 1; seed <= 400; seed++) {
    const r = random(seed), kinds = 1 + r(8);
    const make = (): string[] => Array.from({ length: r(40) }, () => `l${r(kinds)}`);
    const a = make(), b = make(), { pairs, complete } = matchLines(a, b);
    assert.ok(complete);
    let i = -1, j = -1;
    for (const [x, y] of pairs) {
      assert.ok(x > i && y > j, 'pairs go up on both sides');
      assert.equal(a[x], b[y]);
      [i, j] = [x, y];
    }
    assert.equal(pairs.length, lcsLength(a, b), `seed ${seed}`);
  }
});

test('matching stops at its time limit, and what it returns still lines up', () => {
  const r = random(7), a = Array.from({ length: 8000 }, (_, i) => `l${i}`), b = [...a];
  for (let i = b.length - 1; i > 0; i--) { const j = r(i + 1); [b[i], b[j]] = [b[j], b[i]]; }
  a.unshift('top'); b.unshift('top');
  const began = Date.now(), { pairs, complete } = matchLines(a, b, 20);
  assert.equal(complete, false);
  assert.ok(Date.now() - began < 500);
  assert.deepEqual(pairs[0], [0, 0]);
  assert.ok(pairs.every(([i, j]) => a[i] === b[j]));
});

test('every line of every file appears once, in order', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const r = random(seed);
    const files = Array.from({ length: 4 }, () => Array.from({ length: r(30) }, () => `l${r(6)}`));
    const c = compare(files, r(4));
    files.forEach((lines, slot) => {
      assert.deepEqual(col(c, slot).filter(t => t !== null), lines);
      assert.deepEqual(c.rows.map(x => x.line[slot]).filter(n => n), lines.map((_, n) => n + 1));
    });
  }
});

test('leftover lines pair up in order, then count as missing or inserted', () => {
  const c = compare([['a', 'x1', 'x2', 'z'], ['a', 'y1', 'z'], ['a', 'x1', 'x2', 'n', 'z'], null], 0);
  assert.deepEqual(col(c, 0), ['a', 'x1', 'x2', null, 'z']);
  assert.deepEqual(col(c, 1), ['a', 'y1', null, null, 'z']);
  assert.deepEqual(col(c, 2), ['a', 'x1', 'x2', 'n', 'z']);
  assert.deepEqual(c.changed, [0, 2, 1, 0]);
  assert.deepEqual(c.hunks, [{ row: 1, length: 3, slots: [1, 2] }]);
});

test("insertions from different files share rows", () => {
  const c = compare([['a', 'b'], ['a', 'p', 'q', 'b'], ['a', 'r', 'b'], null], 0);
  assert.deepEqual(col(c, 1), ['a', 'p', 'q', 'b']);
  assert.deepEqual(col(c, 2), ['a', 'r', null, 'b']);
  assert.equal(c.rows[2].diff[2], null, 'in neither file, so an empty spacer');
});

test('an empty line is not a missing line', () => {
  const c = compare([['a', '', 'b'], ['a', 'b'], null, null], 0);
  assert.equal(c.rows[1].text[0], '');
  assert.equal(c.rows[1].text[1], null);
  assert.ok(c.rows[1].diff[1]);
});

test('what the base has is given for each kind of difference', () => {
  const c = compare([['  timeout: 3000,', 'gone', 'end'], ['  timeout: 8000,', 'end', 'new'], null, null], 0);
  assert.deepEqual(c.rows.map(r => r.diff[1]?.base), ['3000', 'gone', undefined, 'no such line']);
  const long = compare([['x'.repeat(80)], ['y'], null, null], 0);
  assert.equal(long.rows[0].diff[1]!.base, 'x'.repeat(43) + '…');
  assert.equal(compare([['a b'], ['a c b'], null, null], 0).rows[0].diff[1]!.base, 'nothing here');
});

test('only the differing tokens are marked', () => {
  const mine = '  log.error("saveOrder failed", err);', base = '  log.error("saveOrder failed", res.status);';
  const { a, b } = differingRanges(mine, base);
  assert.equal(mine.slice(...a), 'err');
  assert.equal(base.slice(...b), 'res.status');
  const emoji = differingRanges('x = 😀;', 'x = 😁;');
  assert.equal('x = 😀;'.slice(...emoji.a), '😀');
});

test('unchanged runs fold, keeping two lines beside each change', () => {
  const base = numbered(200), other = [...base];
  other[49] = 'changed'; other[60] = 'changed'; other[69] = 'changed';
  const c = compare([base, other, null, null], 0);
  assert.deepEqual(c.hunks.map(h => h.row), [49, 60, 69]);
  assert.deepEqual(c.folds, [
    { row: 0, length: 47, after: 0 }, { row: 52, length: 6, after: 1 },
    { row: 63, length: 4, after: 2 }, { row: 72, length: 128, after: 3 },
  ]);
});

test('runs under four rows and comparisons of 40 rows or fewer do not fold', () => {
  const base = numbered(41), other = [...base];
  other[20] = 'changed'; other[28] = 'changed';
  assert.deepEqual(compare([base, other, null, null], 0).folds.map(f => f.after), [0, 2]);
  assert.deepEqual(compare([numbered(40), numbered(40), null, null], 0).folds, []);
});

test('unrelated files show as entirely different', () => {
  const c = compare([numbered(50), numbered(70, 1000), null, null], 0);
  assert.equal(c.changed[1], 70);
  assert.equal(c.hunks.length, 1);
});

test('changing the base compares against the new one', () => {
  const files = [['a', 'b'], ['a', 'c'], ['a', 'c'], null];
  assert.deepEqual(compare(files, 0).changed, [0, 1, 1, 0]);
  assert.deepEqual(compare(files, 1).changed, [1, 0, 0, 0]);
});

test('lines split on any line ending, as the editor does', () => {
  assert.deepEqual(splitLines('a\r\nb\nc\rd\n'), ['a', 'b', 'c', 'd', '']);
});
