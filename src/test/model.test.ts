import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { LETTERS, Model } from '../model';

/** Ticks a, b and c, so they are A, B and C with A as the base. */
function three(baseTakesA = false): Model {
  const m = new Model(baseTakesA);
  ['a', 'b', 'c'].forEach(f => m.tick(f));
  return m;
}
/** Such as "a* b c -", with * on the base. */
const show = (m: Model): string => m.slots.map((f, i) => (f ?? '-') + (i === m.baseSlot() ? '*' : '')).join(' ');
const slot = (letter: string): number => LETTERS.indexOf(letter);

test('ticking gives the lowest free letter, and the only ticked file is the base', () => {
  const m = new Model();
  assert.equal(m.baseSlot(), -1);
  m.tick('a');
  assert.equal(show(m), 'a* - - -');
  assert.equal(show(three()), 'a* b c -');
});

test('a fifth file is refused', () => {
  const m = three();
  assert.equal(m.tick('d'), true);
  assert.equal(m.tick('e'), false);
  assert.equal(show(m), 'a* b c d');
});

test('Make base moves the base and no letter', () => {
  const m = three();
  m.makeBase(slot('B'));
  assert.equal(show(m), 'a b* c -');
});

test('Make base on an empty letter does nothing', () => {
  const m = three();
  m.makeBase(slot('D'));
  assert.equal(show(m), 'a* b c -');
});

test('changing to a taken letter swaps, and the base stays with its file', () => {
  const m = three();
  m.changeLetter(slot('B'), slot('A'));
  assert.equal(show(m), 'b a* c -');
});

test('changing to a free letter moves the file, and it is still the base', () => {
  const m = three();
  m.changeLetter(slot('A'), slot('D'));
  assert.equal(show(m), '- b c a*');
});

test('unticking frees a letter and moves nothing else', () => {
  const m = three();
  m.untick('b');
  assert.equal(show(m), 'a* - c -');
  m.tick('d');
  assert.equal(show(m), 'a* d c -');
});

test('unticking the base makes the lowest remaining letter the base', () => {
  const m = three();
  m.untick('a');
  assert.equal(show(m), '- b* c -');
  const n = three();
  n.makeBase(slot('C'));
  n.untick('c');
  assert.equal(show(n), 'a* b - -');
});

test('clear unticks everything', () => {
  const m = three();
  m.makeBase(slot('C'));
  m.clear();
  assert.equal(show(m), '- - - -');
  m.tick('x');
  assert.equal(show(m), 'x* - - -');
});

test('option: turning it on swaps the base into A', () => {
  const m = three();
  m.makeBase(slot('B'));
  m.setBaseTakesA(true);
  assert.equal(show(m), 'b* a c -');
  m.setBaseTakesA(false);
  assert.equal(show(m), 'b* a c -');
});

test('option: Make base swaps the file into A', () => {
  const m = three(true);
  m.makeBase(slot('C'));
  assert.equal(show(m), 'c* b a -');
});

test('option: unticking A moves the lowest remaining letter into A', () => {
  const m = three(true);
  m.untick('a');
  assert.equal(show(m), 'b* - c -');
});

test('option: a file moved into A by hand is the base', () => {
  const m = three(true);
  m.changeLetter(slot('C'), slot('A'));
  assert.equal(show(m), 'c* b a -');
});

test('option: moving A to a free letter pulls the lowest letter into A', () => {
  const m = three(true);
  m.changeLetter(slot('A'), slot('D'));
  assert.equal(show(m), 'b* - c a');
});
