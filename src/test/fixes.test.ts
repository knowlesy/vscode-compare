import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { compare, moveRanges, splitLines } from '../align';
import { badlyEncoded, byteOrderMark, bytesDiffer, isBinary, lineCount, plain, shortNames } from '../check';
import { globMatcher, matchExclude } from '../glob';

const { closedParts, shownAround } = require('../../media/text.js');
const bytes = (...parts: (string | number)[]): Buffer => Buffer.concat(parts.map(p => (typeof p === 'string' ? Buffer.from(p) : Buffer.from([p]))));
const numbered = (n: number): string[] => Array.from({ length: n }, (_, i) => `line ${i + 1}`);

test('bytes that differ are told apart, line endings aside', () => {
  assert.equal(bytesDiffer(bytes('caf', 0xe9, '\n'), bytes('caf', 0xe8, '\n')), true);
  assert.equal(bytesDiffer(bytes(0xef, 0xbb, 0xbf, 'a\n'), bytes('a\n')), true);
  assert.equal(bytesDiffer(bytes('a\r\nb\rc\n'), bytes('a\nb\nc\r\n')), false);
  assert.equal(bytesDiffer(bytes('a\n'), bytes('a\n\n')), true);
  const wide = (s: string): Buffer => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(s, 'utf16le')]);
  assert.equal(bytesDiffer(wide('a\r\nb'), wide('a\nb')), false);
  assert.equal(bytesDiffer(wide('a'), wide('b')), true);
  assert.equal(byteOrderMark(wide('a')), 'utf16le');
});

test('bytes that are not valid in their encoding are noticed, a real replacement character is not', () => {
  assert.equal(badlyEncoded('caf\ufffd', bytes('caf', 0xe9)), true);
  assert.equal(badlyEncoded('a \ufffd b', bytes('a \ufffd b')), false);
  assert.equal(badlyEncoded('\ufffd \ufffd', bytes('\ufffd ', 0xe9)), true);
  assert.equal(badlyEncoded('abc', bytes('abc')), false);
});

test('a zero byte is not text without a UTF-16 byte-order mark', () => {
  assert.equal(isBinary(bytes('a', 0, 'b')), true);
  assert.equal(isBinary(bytes(0xff, 0xfe, 'a', 0)), false);
  assert.equal(isBinary(bytes(0xfe, 0xff, 0, 'a')), false);
  assert.equal(isBinary(bytes(0xef, 0xbb, 0xbf, 0)), true);
});

test('a final line break does not count as a line', () => {
  assert.equal(lineCount(splitLines('a\nb\n')), 2);
  assert.equal(lineCount(splitLines('a\nb')), 2);
  assert.equal(lineCount(splitLines('x\n'.repeat(20_000))), 20_000);
  assert.equal(lineCount(splitLines('x\n'.repeat(20_000) + 'y')), 20_001);
});

test('a name cannot make a link or an icon', () => {
  const link = /\[([^\]]+)\]\(((?:https?:\/\/|command:|file:)[^\)\s]+)(?: (["'])(.+?)(\3))?\)/i; // VS Code's own
  for (const name of ['[Click](command:a.b).bin', '[a](https://x.test)', '[[a](file:x)', '[a](command:b "c")']) {
    assert.match(name, link);
    assert.doesNotMatch(plain(name), link);
    assert.equal(plain(name).replace(/\u2060/g, ''), name);
  }
  assert.equal(plain('$(error).txt'), '$\u2060(error).txt');
});

test('files with the same folder and name show as many folders as tell them apart', () => {
  assert.deepEqual(shortNames(['alpha/src/index.js', 'beta/src/index.js', 'lib/a.js']), ['alpha/src/index.js', 'beta/src/index.js', 'lib/a.js']);
  assert.deepEqual(shortNames(['src/a.js', 'x/src/a.js']), ['src/a.js', 'x/src/a.js']);
  assert.deepEqual(shortNames(['one/x/y/f', 'two/x/y/f']), ['one/x/y/f', 'two/x/y/f']);
  assert.deepEqual(shortNames(['a.js']), ['a.js']);
});

test('globs match as before', () => {
  const yes = (glob: string, path: string): void => assert.equal(globMatcher(glob)!(path), true, `${glob} ${path}`);
  const no = (glob: string, path: string): void => assert.equal(globMatcher(glob)!(path), false, `${glob} ${path}`);
  yes('**/.git', '.git'); yes('**/.git', 'a/b/.git'); no('**/.git', 'a.git');
  yes('*.log', 'a.log'); no('*.log', 'a/b.log'); yes('a/**', 'a/b/c'); yes('a/**/b', 'a/b'); yes('a/**/b', 'a/x/y/b');
  yes('**/*.{js,ts}', 'x/y.ts'); no('**/*.{js,ts}', 'y.tsx'); yes('{a,b{c,d}}e', 'bde'); yes('a?c', 'abc'); no('a?c', 'a/c');
  yes('[abc].txt', 'b.txt'); no('[!abc].txt', 'b.txt'); yes('[!abc].txt', 'd.txt'); yes('a[', 'a['); yes('a}', 'a}'); yes('a,b', 'a,b');
  yes('x.(y)+', 'x.(y)+'); no('x.y', 'xzy');
});

test('a bad pattern or "when" is skipped, and the rest still apply', () => {
  const none = (): boolean => true;
  for (const bad of ['**/{tmp', '[z-a]', 'x'.repeat(2000)]) {
    assert.equal(globMatcher(bad), null);
    assert.equal(matchExclude('a.log', { [bad]: true, '*.log': true }, none), '*.log');
  }
  for (const value of [{ when: 5 }, { when: null }, {}, 'false', 1, null]) {
    assert.equal(matchExclude('a.log', { '*.log': value } as never, none), undefined, JSON.stringify(value));
  }
  assert.equal(matchExclude('a.js', { '*.js': { when: '$(basename).ts' } }, (_, name) => name === 'a.ts'), '*.js');
  assert.equal(matchExclude('abc', 'abc' as never, none), undefined);
});

test('no pattern takes long on a long name', () => {
  const began = Date.now();
  for (const glob of ['*a*a*a*a*a*a*a*a*b', '**/**/**/**/**/x', '{*,*}{*,*}{*,*}{*,*}{*,*}{*,*}b', '*a'.repeat(400) + 'b']) {
    assert.equal(globMatcher(glob)!('a'.repeat(255)), false);
  }
  assert.ok(Date.now() - began < 1000);
});

test('the note about the base says what is there', () => {
  const note = (base: string, mine: string): string => compare([[base], [mine]], 0).rows[0].diff[1]!.base;
  assert.equal(note('    return x;', '  return x;'), '4 spaces');
  assert.equal(note('a b', 'a  b'), '1 space');
  assert.equal(note('x', 'x '), 'end of line');
  assert.equal(note('x ', 'x'), '1 space');
  assert.equal(note('\tx', '    x'), 'tab');
  assert.equal(note('a\u200bb', 'ab'), '“a”, zero-width character, “b”');
  assert.equal(note('a\u200b', 'a'), 'zero-width character');
  assert.equal(note('a b c', 'a  b  c'), '1 space, “b”, 1 space');
  assert.equal(note('x\u00a0y', 'x y'), 'non-breaking space');
  assert.equal(note('', 'x'), 'an empty line');
  assert.equal(note('a b', 'a c b'), 'nothing here');
  const gone = (base: string): string => compare([[base, 'z'], ['z']], 0).rows[0].diff[1]!.base;
  assert.equal(gone(''), 'an empty line');
  assert.equal(gone('  '), '2 spaces');
});

test('opened lines move with the base', () => {
  const base = numbered(20), range: [number, number][] = [[8, 12]];
  assert.deepEqual(moveRanges(range, base, base), range);
  assert.deepEqual(moveRanges(range, base, ['new', ...base]), [[9, 13]]);
  assert.deepEqual(moveRanges(range, base, base.slice(1)), [[7, 11]]);
  assert.deepEqual(moveRanges(range, base, [...base.slice(0, 9), 'new', ...base.slice(9)]), [[8, 13]]);
  assert.deepEqual(moveRanges(range, base, [...base, 'new']), range);
});

test('an open fold stays open where it is when a file changes', () => {
  const base = numbered(200), other = [...base];
  other[99] = 'x';
  other[149] = 'y';
  const before = compare([base, other], 0);
  const shut = before.folds.flatMap(f => closedParts(before.rows, 0, f, []));
  const open = [shownAround(before.rows, 0, shut, 1)];
  assert.deepEqual(open, [[98, 152]]);
  const after = compare([base, [...other.slice(0, 29), 'new', ...other.slice(29)]], 0);
  const still = after.folds.flatMap(f => closedParts(after.rows, 0, f, open))
    .map((f: { row: number; length: number }) => [after.rows[f.row].line[0], after.rows[f.row + f.length - 1].line[0]]);
  assert.deepEqual(still, [[1, 27], [32, 97], [153, 200]]);
  // Undoing a change inside the open part doesn't close any of it.
  const undone = compare([base, base.map((l, i) => (i === 149 ? 'y' : l))], 0);
  const left = undone.folds.flatMap(f => closedParts(undone.rows, 0, f, open));
  assert.ok(left.every((f: { row: number; length: number }) => f.row + f.length <= 97 || f.row >= 152));
});
