import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { compare } from '../align';
const { textBetween } = require('../../media/text.js');

test('the base never differs from itself, whichever file is the base', () => {
  const files = [['a', 'b', 'only'], ['a', 'B', 'new'], ['new', 'a', 'b'], ['b']];
  for (let base = 0; base < files.length; base++) {
    assert.ok(compare(files, base).rows.every(r => r.diff[base] === null), `base ${base}`);
  }
});

test("copied text is one file's own lines, without gap rows", () => {
  const { rows } = compare([['a', 'b', '', 'z'], ['a', 'new', 'b', 'z'], null, null], 0);
  const all = { row: rows.length, column: 0 }, top = { row: 0, column: 0 };
  assert.equal(textBetween(rows, 0, top, all), 'a\nb\n\nz');
  assert.equal(textBetween(rows, 1, top, all), 'a\nnew\nb\nz');
});

test('copied text starts and ends inside a line, or in a gap', () => {
  const { rows } = compare([['one two', 'three four', 'end'], ['one two', 'extra', 'three four', 'end'], null, null], 0);
  assert.equal(textBetween(rows, 0, { row: 0, column: 4 }, { row: 2, column: 5 }), 'two\nthree');
  assert.equal(textBetween(rows, 0, { row: 0, column: 4 }, { row: 0, column: 6 }), 'tw');
  assert.equal(textBetween(rows, 0, { row: 1, column: 0 }, { row: 2, column: Infinity }), 'three four');
  assert.equal(textBetween(rows, 0, { row: 0, column: Infinity }, { row: 1, column: 0 }), '');
});

test('copied text includes folded lines', () => {
  const base = Array.from({ length: 200 }, (_, i) => `line ${i}`), other = [...base];
  other[100] = 'changed';
  const { rows, folds } = compare([base, other, null, null], 0);
  assert.equal(folds.length, 2);
  assert.equal(textBetween(rows, 1, { row: 0, column: 0 }, { row: 200, column: 0 }), other.join('\n'));
});
