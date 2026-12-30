// The compare window's page. The extension sends a snapshot; this draws it and keeps view state.
(function () {
  'use strict';
  const vscode = acquireVsCodeApi();
  const { textBetween, closedParts, shownAround } = window.compareText;
  const LETTERS = 'ABCD';
  const $ = id => document.getElementById(id);
  const scroller = $('scroll'), grid = $('grid'), map = $('map');

  /** view, layout; focus and shown are file URIs; change is the current one, or -1 before the first Next or Previous. */
  const state = Object.assign(
    { view: 'main', layout: 'focus', focus: null, shown: null, key: '', change: -1, top: 0 },
    vscode.getState(),
  );
  let snap = null;
  /** What the grid holds: files with a full column, how many headings come first, and each row or fold in order, with its place among the grid's children. */
  let columns = [], heads = 0, drawn = [];
  /** The folds drawn closed, in order. */
  let shut = [];

  const save = () => vscode.setState(state);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const count = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`;
  const active = () => snap.files.flatMap((f, i) => (f ? [i] : []));
  const others = () => active().filter(i => i !== snap.base);
  /** The slot of a remembered file, or the first file that isn't the base. */
  const slotOr = (uri, from) => {
    const i = snap.files.findIndex(f => f && f.uri === uri);
    return from.includes(i) ? i : others()[0];
  };
  const badge = (i, small) =>
    `<span class="badge l${i}${i === snap.base ? ' fill' : ''}${small ? ' small' : ''}" aria-hidden="true">${LETTERS[i]}</span>`;
  /** Never "identical" for files that differ on disk. `differs` says how, when the text is the same. */
  const role = i => (i === snap.base ? 'the base'
    : snap.comparison.changed[i] ? count(snap.comparison.changed[i], 'changed line')
      : snap.files[i].differs ? `same text as ${LETTERS[snap.base]}, ${snap.files[i].differs}` : `identical to ${LETTERS[snap.base]}`);
  const who = i => `<span class="who" title="${esc(snap.files[i].path)}"><span class="name">${esc(snap.files[i].name)}</span><span class="role">${role(i)}</span></span>`;
  const letterMenu = i => `<span class="letter l${i}${i === snap.base ? ' fill' : ''}"><select data-letter="${i}" aria-label="Letter for ${esc(snap.files[i].name)}">${
    snap.files.map((f, j) => `<option value="${j}"${i === j ? ' selected' : ''}>${LETTERS[j]}${i === j ? '' : f ? ` · swap with ${esc(f.name)}` : ' · free'}</option>`).join('')
  }</select></span>`;

  /** For screen readers only: the signs and colours say nothing to them. */
  const spoken = words => `<span class="sr">${words} </span>`;
  const hunkMark = hunk => (hunk === undefined ? '' : ` data-hunk="${hunk}"`);

  /** The base's own lines are never marked: `diff` is always null for it. */
  function cell(i, r, simple, attributes = '') {
    const row = snap.comparison.rows[r], text = row.text[i], base = row.text[snap.base], diff = row.diff[i];
    const ghost = simple && diff ? `<span class="ghost">${badge(snap.base, true)}${spoken(`${LETTERS[snap.base]} has`)}<span>${esc(diff.base)}</span></span>` : '';
    let kind = '', mark = '', body = '';
    if (text === null && (diff || i === snap.base)) {
      kind = ' missing'; mark = '−'; body = `<span class="text note">not in ${LETTERS[i]}</span>`;
    } else if (text !== null && base === null) {
      kind = ' added'; mark = '+'; body = `<span class="text">${esc(text)}</span>`;
    } else if (diff) {
      const [from, to] = diff.range;
      kind = ' changed'; mark = '~';
      body = `<span class="text">${esc(text.slice(0, from))}${to > from ? `<span class="token">${esc(text.slice(from, to))}</span>` : ''}${esc(text.slice(to))}</span>`;
    } else if (text !== null) {
      kind = i === snap.base || simple ? '' : ' same';
      body = `<span class="text">${esc(text)}</span>`;
    }
    const said = kind === ' changed' ? spoken(`Changed in ${LETTERS[i]}:`) : kind === ' added' ? spoken(`Added in ${LETTERS[i]}:`) : '';
    return `<div class="cell l${i}${kind}"${attributes}><span class="line">${row.line[i] || ''}</span><span class="mark" aria-hidden="true">${mark}</span>${said}${body}${ghost}</div>`;
  }

  /** Every row in order, with closed folds drawn as bars. A row takes `size` elements. */
  function rows(size, draw) {
    const { rows: all, folds, hunks } = snap.comparison;
    shut = folds.flatMap(f => closedParts(all, snap.base, f, snap.open));
    const foldAt = new Map(shut.map(f => [f.row, f]));
    const hunkAt = new Map(hunks.map((h, k) => [h.row, k]));
    const out = [];
    drawn = [];
    let at = heads;
    for (let r = 0; r < all.length;) {
      const fold = foldAt.get(r);
      drawn.push({ row: r, at, fold: Boolean(fold) });
      at += fold ? 1 : size;
      if (fold) {
        out.push(`<button class="fold" data-fold="${fold.row}">${fold.length} unchanged lines. Show them</button>`);
        r += fold.length;
      } else {
        out.push(draw(r, hunkAt.get(r)));
        r++;
      }
    }
    return out.join('');
  }

  function drawMain() {
    const rest = others(), focus = slotOr(state.focus, rest);
    const focused = state.layout === 'focus' && rest.length > 1;
    const wide = focused ? [snap.base, focus] : [snap.base, ...rest];
    const strips = focused ? rest.filter(i => i !== focus) : [];
    const head = wide.map(i => `<div class="head l${i}${i === snap.base ? ' base' : ''}">${letterMenu(i)}${who(i)}${
      i === snap.base ? '<span class="pill">BASE</span>' : `<button class="act" data-base="${i}" aria-label="Make ${LETTERS[i]} the base">Make base</button>`}</div>`)
      .concat(strips.map(i => `<button class="head strip l${i}" data-focus="${i}" title="${esc(snap.files[i].path)}" aria-label="Show ${LETTERS[i]}, ${esc(snap.files[i].name)}, ${esc(role(i))}, in the wide column">${badge(i, true)}<span>${snap.comparison.changed[i]}</span></button>`));
    grid.className = `main wide${wide.length} strips${strips.length}`;
    columns = wide; heads = head.length;
    grid.innerHTML = head.join('') + rows(heads, (r, hunk) =>
      wide.map((i, n) => cell(i, r, false, n ? '' : hunkMark(hunk))).join('')
      + strips.map(i => stripe(i, r)).join(''));
  }

  /** A narrow strip's part of one row. */
  function stripe(i, r) {
    const row = snap.comparison.rows[r];
    if (!row.diff[i]) { return `<div class="stripe l${i}"></div>`; }
    const what = row.text[i] === null ? 'Not in' : row.text[snap.base] === null ? 'Added in' : 'Changed in';
    return `<div class="stripe l${i} on">${spoken(`${what} ${LETTERS[i]}`)}</div>`;
  }

  function drawSimple() {
    const shown = slotOr(state.shown, active());
    $('bar').innerHTML = active().map((i, n) =>
      `<button class="pick l${i}${i === shown ? ' on' : ''}" data-show="${i}" aria-pressed="${i === shown}"><kbd>${n + 1}</kbd>${badge(i)}${who(i)}</button>`).join('')
      + (shown === snap.base ? `<span class="pill l${shown}">BASE</span>` : `<button class="act" data-base="${shown}">Make ${LETTERS[shown]} the base</button>`);
    grid.className = 'simple';
    // A differing row holds every file's version, with only one visible, so its height is the same for each.
    columns = [shown]; heads = 0;
    grid.innerHTML = rows(1, (r, hunk) => `<div class="stack"${hunkMark(hunk)}>${
      cell(shown, r, true)}${snap.comparison.rows[r].diff.some(Boolean)
        ? active().filter(i => i !== shown).map(i => cell(i, r, true, ' data-hidden aria-hidden="true"')).join('') : ''}</div>`);
  }

  function draw() {
    if (!snap) { return; }
    const two = Boolean(snap.comparison), files = active();
    const reset = snap.key !== state.key;
    if (reset) { Object.assign(state, { key: snap.key, change: -1, top: 0 }); }
    $('chips').innerHTML = files.map(i => badge(i, true)).join('');
    $('summary').textContent = two ? `${count(files.length, 'file')}, base ${LETTERS[snap.base]}` : '';
    const partial = two ? snap.comparison.partial.map(i => LETTERS[i]) : [];
    const notes = partial.length
      ? [`${partial.join(' and ')} took too long to line up with the base, so some matching lines may show as changed.`] : [];
    for (const i of two ? files : []) {
      const { differs, invalid } = snap.files[i];
      if (invalid) { notes.push(`${LETTERS[i]} isn't valid in its encoding, so the comparison may miss differences.`); }
      if (differs) { notes.push(`${LETTERS[i]} has the same text as ${LETTERS[snap.base]}: ${differs}.`); }
    }
    $('partial').textContent = notes.join(' ');
    $('tools').hidden = $('body').hidden = !two;
    $('empty').hidden = two;
    $('bar').hidden = !two || state.view !== 'simple';
    if (!two) {
      $('empty').innerHTML = files.length
        ? `<h2>One more file</h2><p>${LETTERS[files[0]]} is ${esc(snap.files[files[0]].name)}. Tick a second file in the Compare pane and both open here.</p>`
        : '<h2>Nothing to compare yet</h2><p>Tick two or more files in the Compare pane. The first one you tick becomes A, the base.</p>';
      save();
      return;
    }
    $('layouts').hidden = state.view !== 'main' || files.length < 3;
    document.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === state.view)));
    document.querySelectorAll('[data-layout]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.layout === state.layout)));

    const top = state.top, focus = focusKey();
    if (state.view === 'main') { drawMain(); } else { drawSimple(); }
    const last = snap.files.findIndex(f => f && f.uri === clicked);
    pick(columns.includes(last) ? last : columns[0]);
    paint();
    scroller.scrollTop = top;
    if (focus) { const el = document.querySelector(focus); if (el) { el.focus({ preventScroll: true }); } }
    drawMap();
    save();
  }

  /** A selector for the focused control, so that redrawing doesn't lose keyboard focus. */
  function focusKey() {
    const el = document.activeElement;
    for (const name of ['base', 'focus', 'show', 'letter', 'fold']) {
      if (el && el.dataset && el.dataset[name] !== undefined) { return `[data-${name}="${el.dataset[name]}"]`; }
    }
    return '';
  }

  function drawMap() {
    const { hunks } = snap.comparison, lanes = others();
    const total = grid.scrollHeight || 1, tall = map.clientHeight || 1;
    const marks = document.createDocumentFragment();
    grid.querySelectorAll('[data-hunk]').forEach(el => {
      const hunk = hunks[el.dataset.hunk];
      let last = el;
      for (let n = grid.classList.contains('simple') ? hunk.length : 0; n > 1; n--) { last = last.nextElementSibling; }
      const height = grid.classList.contains('simple') ? last.offsetTop + last.offsetHeight - el.offsetTop : hunk.length * el.offsetHeight;
      for (const i of hunk.slots) {
        const mark = document.createElement('i');
        mark.className = `l${i} lane${lanes.indexOf(i)}`;
        mark.style.top = `${el.offsetTop / total * 100}%`;
        mark.style.height = `${Math.max(3, height / total * tall)}px`;
        marks.append(mark);
      }
    });
    const range = document.createElement('b');
    marks.append(range);
    map.replaceChildren(marks);
    state.change = Math.min(state.change, hunks.length - 1);
    showPosition();
    showRange();
  }

  /** The height of the headings that stay on top. */
  const headHeight = () => (state.view === 'main' ? grid.firstElementChild.offsetHeight : 0);

  /** Whether a change's first line is in view, below the headings. */
  function onShow(k) {
    const el = grid.querySelector(`[data-hunk="${k}"]`);
    const top = el ? el.offsetTop - scroller.scrollTop : -1;
    return top >= headHeight() && top + el.offsetHeight <= scroller.clientHeight;
  }

  /** Before the first Next or Previous, the first change is named only while it is on show. */
  function showPosition() {
    const total = snap.comparison.hunks.length;
    const text = !total ? (snap.files.some(f => f && f.differs) ? 'No line differences' : 'No differences')
      : state.change >= 0 ? `Change ${state.change + 1} of ${total}`
        : onShow(0) ? `Change 1 of ${total}` : count(total, 'change');
    // Written only when it changes, or a screen reader would repeat it on every scroll.
    if ($('position').textContent !== text) { $('position').textContent = text; }
  }

  function showRange() {
    const range = map.querySelector('b'), total = grid.scrollHeight || 1;
    if (!range) { return; }
    range.style.top = `${scroller.scrollTop / total * 100}%`;
    range.style.height = `${Math.min(100, scroller.clientHeight / total * 100)}%`;
  }

  function step(by) {
    const total = snap && snap.comparison ? snap.comparison.hunks.length : 0;
    if (!total) { return; }
    // Before the first press: a first change on show counts as the current one, and otherwise Next goes to it.
    const from = state.change >= 0 ? state.change : onShow(0) || by < 0 ? 0 : -1;
    state.change = (from + by + total) % total;
    scroller.scrollTop = grid.querySelector(`[data-hunk="${state.change}"]`).offsetTop - headHeight() - 16;
    showPosition();
    save();
  }

  // Selecting. A selection stays in the version it started in, as if that column were a file of its own.
  const selection = window.getSelection();
  /** The version that selecting works in, the file last clicked in, and where the pointer is while it drags out a selection. */
  let picked = -1, clicked = null, drag = null;

  /** Makes this the version that selecting works in. A selection in another one goes. */
  function pick(slot) {
    if (slot === picked) { return; }
    if (grid.contains(selection.anchorNode)) { selection.removeAllRanges(); }
    picked = slot;
  }

  const childAt = node => { while (node.parentNode !== grid) { node = node.parentNode; } return node; };

  /** The text element of a cell, or of a row in Simple view, where the file on show comes first. Null in a gap. */
  const textIn = child => (heads ? child : child.firstElementChild).querySelector('.text:not(.note)');

  /** Where in `drawn` a test that holds up to some place last holds, or 0. */
  function lastDrawn(test) {
    let low = 0, high = drawn.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (test(drawn[middle])) { low = middle + 1; } else { high = middle; }
    }
    return Math.max(0, low - 1);
  }

  /** The row and column of a place in the grid, in the picked version. A place outside its text counts as the nearest end of that line. */
  function locate(node, offset) {
    const children = grid.children;
    const index = node === grid ? offset : Array.prototype.indexOf.call(children, childAt(node));
    if (index >= children.length) { return { row: snap.comparison.rows.length, column: 0 }; }
    const { row, at, fold } = drawn[lastDrawn(d => d.at <= index)];
    const text = fold ? null : textIn(children[at + columns.indexOf(picked)]);
    if (!text) { return { row, column: 0 }; }
    const before = document.createRange();
    before.selectNodeContents(text);
    const side = before.comparePoint(node, offset);
    if (side) { return { row, column: side < 0 ? 0 : Infinity }; }
    before.setEnd(node, offset);
    return { row, column: before.toString().length };
  }

  /** The selected range, when it is in the grid. A file name selected in a heading is left to the browser. */
  function selected() {
    const range = selection.isCollapsed ? null : selection.getRangeAt(0);
    if (!range || !grid.contains(range.startContainer) || !grid.contains(range.endContainer)) { return null; }
    return [range.startContainer, range.endContainer].every(n => (n.closest ? n : n.parentNode).closest('.head')) ? null : range;
  }

  /** The selected text of the picked version, as copied. Null when the selection is somewhere else. */
  function selectedText() {
    const range = selected();
    return range && textBetween(snap.comparison.rows, picked,
      locate(range.startContainer, range.startOffset), locate(range.endContainer, range.endOffset));
  }

  /** Colours the selected text of the picked version, up to a screen above and below what is in view. */
  function paint() {
    const range = selected(), parts = [];
    if (range) {
      const { startContainer, startOffset, endContainer, endOffset } = range;
      const from = locate(startContainer, startOffset), to = locate(endContainer, endOffset);
      const top = scroller.scrollTop - scroller.clientHeight, bottom = scroller.scrollTop + 2 * scroller.clientHeight;
      for (let k = lastDrawn(d => grid.children[d.at].offsetTop < top); k < drawn.length; k++) {
        const { row, at, fold } = drawn[k];
        if (row > to.row || grid.children[at].offsetTop > bottom) { break; }
        const text = fold || row < from.row ? null : textIn(grid.children[at + columns.indexOf(picked)]);
        if (text) {
          const part = { startContainer: text, startOffset: 0, endContainer: text, endOffset: text.childNodes.length };
          if (row === from.row && from.column) {
            Object.assign(part, text.contains(startContainer) ? { startContainer, startOffset } : { startOffset: part.endOffset });
          }
          if (row === to.row && to.column !== Infinity) {
            Object.assign(part, text.contains(endContainer) ? { endContainer, endOffset } : { endOffset: 0 });
          }
          parts.push(new StaticRange(part));
        }
      }
    }
    CSS.highlights.set('selected', new Highlight(...parts));
  }

  /** Brings a selection that reaches past the grid, as Select All does, back to the start or end of the version. */
  function keepInside() {
    if (selection.isCollapsed || !snap || !snap.comparison || !selection.getRangeAt(0).intersectsNode(grid)) { return; }
    const { anchorNode, anchorOffset, focusNode, focusOffset } = selection;
    if (grid.contains(anchorNode) && grid.contains(focusNode)) { return; }
    const { startContainer, startOffset } = selection.getRangeAt(0);
    const inside = (node, offset) => (grid.contains(node) ? [node, offset]
      : [grid, node === startContainer && offset === startOffset ? 0 : grid.childNodes.length]);
    selection.setBaseAndExtent(...inside(anchorNode, anchorOffset), ...inside(focusNode, focusOffset));
  }

  /** The place in the picked version level with the pointer, wherever the pointer is. */
  function level(x, y) {
    const column = columns.indexOf(picked), box = scroller.getBoundingClientRect();
    const head = heads ? grid.children[column].getBoundingClientRect() : { left: box.left, bottom: box.top };
    const top = head.bottom + 1, bottom = box.top + scroller.clientHeight - 1;
    const hit = document.elementFromPoint(head.left + 1, Math.min(Math.max(y, top), bottom));
    if (!hit || !grid.contains(hit) || hit === grid) { return [grid, grid.childNodes.length]; }
    const child = childAt(hit), index = Array.prototype.indexOf.call(grid.children, child);
    if (child.classList.contains('fold')) {
      const below = selection.anchorNode && child.compareDocumentPosition(selection.anchorNode) & Node.DOCUMENT_POSITION_PRECEDING;
      return [grid, below ? index + 1 : index];
    }
    const text = hit.closest('.cell').querySelector('.text:not(.note)');
    if (!text) { return [grid, index]; }
    const lines = text.getBoundingClientRect();
    const caret = document.caretRangeFromPoint(
      Math.min(Math.max(x, lines.left + 1), lines.right - 1), Math.min(Math.max(y, lines.top + 1), lines.bottom - 1));
    return caret && text.contains(caret.startContainer) ? [caret.startContainer, caret.startOffset] : [text, 0];
  }

  /** While the pointer drags outside the version, keeps the selection's end level with it. The browser would pick another line. */
  function follow() {
    if (!drag || !selection.anchorNode || !grid.contains(selection.anchorNode)) { return; }
    const over = document.elementFromPoint(drag.x, drag.y);
    if (over && over.closest(`.cell.l${picked}`)) { return; }
    const [node, offset] = level(drag.x, drag.y);
    if (selection.focusNode !== node || selection.focusOffset !== offset) { selection.extend(node, offset); }
  }

  /** Shift and an arrow key. The browser on its own also stops at every line number and sign on the way. */
  function extendByKey(e) {
    if (!e.shiftKey || e.metaKey || !/^Arrow/.test(e.key) || selection.isCollapsed || !grid.contains(selection.focusNode)) { return; }
    const unit = /Up|Down/.test(e.key) ? 'line' : e.altKey || e.ctrlKey ? 'word' : 'character';
    e.preventDefault();
    for (let tries = 0; tries < 30; tries++) {
      selection.modify('extend', /Up|Left/.test(e.key) ? 'backward' : 'forward', unit);
      const node = selection.focusNode, at = node && (node.closest ? node : node.parentNode).closest('.text');
      if (at && at.closest(`.cell.l${picked}`)) { at.scrollIntoView({ block: 'nearest' }); return; }
    }
  }

  const set = change => { Object.assign(state, change); draw(); };
  const switchView = () => set({ view: state.view === 'main' ? 'simple' : 'main' });
  const switchLayout = () => set({ layout: state.layout === 'focus' ? 'all' : 'focus' });

  /** Opens a fold. The extension remembers the lines, and moves them as the base changes. */
  function openFold(row) {
    const [from, to] = shownAround(snap.comparison.rows, snap.base, shut, shut.findIndex(f => f.row === row));
    snap.open.push([from, to]);
    vscode.postMessage({ type: 'openFold', from, to });
    draw();
  }

  document.addEventListener('click', e => {
    const el = e.target.closest('button');
    if (!el) { return; }
    const d = el.dataset;
    if (d.view) { set({ view: d.view }); }
    if (d.layout) { set({ layout: d.layout }); }
    if (d.step) { step(Number(d.step)); }
    if (d.fold) { openFold(Number(d.fold)); }
    if (d.focus) { set({ focus: snap.files[d.focus].uri }); }
    if (d.show) { set({ shown: snap.files[d.show].uri }); }
    if (d.base) { vscode.postMessage({ type: 'makeBase', slot: Number(d.base) }); }
  });
  document.addEventListener('change', e => {
    if (e.target.dataset.letter) { vscode.postMessage({ type: 'changeLetter', from: Number(e.target.dataset.letter), to: Number(e.target.value) }); }
  });
  document.addEventListener('keydown', extendByKey);
  document.addEventListener('keydown', e => {
    if (!snap || !snap.comparison || state.view !== 'simple' || e.ctrlKey || e.metaKey || e.altKey) { return; }
    const slot = /^[1-4]$/.test(e.key) ? active()[Number(e.key) - 1] : undefined;
    if (slot !== undefined) { set({ shown: snap.files[slot].uri }); }
  });
  document.addEventListener('mousedown', e => {
    const place = e.target.closest('.cell, .head:not(.strip)');
    if (!place || !grid.contains(place)) { return; }
    const slot = Number(/\bl(\d)/.exec(place.className)[1]);
    drag = e.button === 0 && place.classList.contains('cell') ? { x: e.clientX, y: e.clientY } : null;
    if (!e.shiftKey || !drag || !grid.contains(selection.anchorNode)) { clicked = snap.files[slot].uri; pick(slot); return; }
    if (slot !== picked) { e.preventDefault(); follow(); }
  });
  document.addEventListener('mousemove', e => {
    if (!(e.buttons & 1)) { drag = null; }
    if (!drag) { return; }
    drag = { x: e.clientX, y: e.clientY };
    follow();
  });
  document.addEventListener('mouseup', () => { drag = null; });
  document.addEventListener('dragstart', e => {
    drag = null;
    const text = selectedText();
    if (text === null) { return; }
    e.dataTransfer.clearData();
    e.dataTransfer.setData('text/plain', text);
  });
  document.addEventListener('selectionchange', () => { keepInside(); follow(); paint(); });
  document.addEventListener('copy', e => {
    keepInside();
    const text = selectedText();
    if (text === null) { return; }
    // Nothing but a line number or a sign, so the browser has nothing to copy either.
    if (!text) { selection.removeAllRanges(); return; }
    e.clipboardData.setData('text/plain', text);
    e.preventDefault();
  });
  scroller.addEventListener('scroll', () => {
    state.top = scroller.scrollTop;
    showRange();
    if (snap && snap.comparison) { showPosition(); }
    if (selected()) { paint(); }
  }, { passive: true });
  scroller.addEventListener('scrollend', save);
  map.addEventListener('click', e => {
    const box = map.getBoundingClientRect();
    scroller.scrollTop = (e.clientY - box.top) / box.height * grid.scrollHeight - scroller.clientHeight / 2;
  });
  new ResizeObserver(() => { if (snap && snap.comparison) { drawMap(); } }).observe(scroller);
  window.addEventListener('message', ({ data }) => {
    if (data.type === 'show') { snap = data.snapshot; draw(); }
    if (data.type === 'step') { step(data.by); }
    if (data.type === 'switchView') { switchView(); }
    if (data.type === 'switchLayout') { switchLayout(); }
  });
  vscode.postMessage({ type: 'ready' });
})();
