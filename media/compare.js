// The compare window's page. The extension sends a snapshot; this draws it and keeps view state.
(function () {
  'use strict';
  const vscode = acquireVsCodeApi();
  const LETTERS = 'ABCD';
  const $ = id => document.getElementById(id);
  const scroller = $('scroll'), grid = $('grid'), map = $('map');

  /** view, layout; focus and shown are file URIs; open lists unfolded folds; change is the current one. */
  const state = Object.assign(
    { view: 'main', layout: 'focus', focus: null, shown: null, key: '', open: [], change: 0, top: 0 },
    vscode.getState(),
  );
  let snap = null;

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
  const role = i => (i === snap.base ? 'the base'
    : snap.comparison.changed[i] ? count(snap.comparison.changed[i], 'changed line') : `identical to ${LETTERS[snap.base]}`);
  const who = i => `<span class="who" title="${esc(snap.files[i].path)}"><span class="name">${esc(snap.files[i].name)}</span><span class="role">${role(i)}</span></span>`;
  const letterMenu = i => `<span class="letter l${i}${i === snap.base ? ' fill' : ''}"><select data-letter="${i}" aria-label="Letter for ${esc(snap.files[i].name)}">${
    snap.files.map((f, j) => `<option value="${j}"${i === j ? ' selected' : ''}>${LETTERS[j]}${i === j ? '' : f ? ` · swap with ${esc(f.name)}` : ' · free'}</option>`).join('')
  }</select></span>`;

  const hunkMark = hunk => (hunk === undefined ? '' : ` data-hunk="${hunk}"`);

  function cell(i, r, simple, attributes = '') {
    const row = snap.comparison.rows[r], text = row.text[i], base = row.text[snap.base], diff = row.diff[i];
    const ghost = simple && diff ? `<span class="ghost">${badge(snap.base, true)}<span>${esc(diff.base)}</span></span>` : '';
    let kind = '', mark = '', body = '';
    if (text === null && diff) {
      kind = ' missing'; mark = '−'; body = `<span class="text note">not in ${LETTERS[i]}</span>`;
    } else if (text !== null && base === null) {
      kind = ' added'; mark = '+'; body = `<span class="text">${esc(text)}</span>`;
    } else if (diff) {
      const [from, to] = diff.range;
      kind = ' changed';
      body = `<span class="text">${esc(text.slice(0, from))}${to > from ? `<span class="token">${esc(text.slice(from, to))}</span>` : ''}${esc(text.slice(to))}</span>`;
    } else if (text !== null) {
      kind = i === snap.base || simple ? '' : ' same';
      body = `<span class="text">${esc(text)}</span>`;
    }
    return `<div class="cell l${i}${kind}"${attributes}><span class="line">${row.line[i] || ''}</span><span class="mark" aria-hidden="true">${mark}</span>${body}${ghost}</div>`;
  }

  /** Every row in order, with closed folds drawn as bars. */
  function rows(draw) {
    const { rows: all, folds, hunks } = snap.comparison;
    const foldAt = new Map(folds.filter(f => !state.open.includes(f.after)).map(f => [f.row, f]));
    const hunkAt = new Map(hunks.map((h, k) => [h.row, k]));
    const out = [];
    for (let r = 0; r < all.length;) {
      const fold = foldAt.get(r);
      if (fold) {
        out.push(`<button class="fold" data-fold="${fold.after}">${fold.length} unchanged lines. Show them</button>`);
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
      .concat(strips.map(i => `<button class="head strip l${i}" data-focus="${i}" title="${esc(snap.files[i].path)}" aria-label="Show ${LETTERS[i]}, ${esc(snap.files[i].name)}, in the wide column">${badge(i, true)}<span>${snap.comparison.changed[i]}</span></button>`));
    grid.className = `main wide${wide.length} strips${strips.length}`;
    grid.innerHTML = head.join('') + rows((r, hunk) =>
      wide.map((i, n) => cell(i, r, false, n ? '' : hunkMark(hunk))).join('')
      + strips.map(i => `<div class="stripe l${i}${snap.comparison.rows[r].diff[i] ? ' on' : ''}"></div>`).join(''));
  }

  function drawSimple() {
    const shown = slotOr(state.shown, active());
    $('bar').innerHTML = active().map((i, n) =>
      `<button class="pick l${i}${i === shown ? ' on' : ''}" data-show="${i}" aria-pressed="${i === shown}"><kbd>${n + 1}</kbd>${badge(i)}${who(i)}</button>`).join('')
      + (shown === snap.base ? `<span class="pill l${shown}">BASE</span>` : `<button class="act" data-base="${shown}">Make ${LETTERS[shown]} the base</button>`);
    grid.className = 'simple';
    // A differing row holds every file's version, with only one visible, so its height is the same for each.
    grid.innerHTML = rows((r, hunk) => `<div class="stack"${hunkMark(hunk)}>${
      cell(shown, r, true)}${snap.comparison.rows[r].diff.some(Boolean)
        ? active().filter(i => i !== shown).map(i => cell(i, r, true, ' data-hidden aria-hidden="true"')).join('') : ''}</div>`);
  }

  function draw() {
    if (!snap) { return; }
    const two = Boolean(snap.comparison), files = active();
    const reset = snap.key !== state.key;
    if (reset) { Object.assign(state, { key: snap.key, open: [], change: 0, top: 0 }); }
    $('chips').innerHTML = files.map(i => badge(i, true)).join('');
    $('summary').textContent = two ? `${count(files.length, 'file')}, base ${LETTERS[snap.base]}` : '';
    const partial = two ? snap.comparison.partial.map(i => LETTERS[i]) : [];
    $('partial').textContent = partial.length
      ? `${partial.join(' and ')} took too long to line up with the base, so some matching lines may show as changed.` : '';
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
    state.change = Math.min(state.change, Math.max(0, hunks.length - 1));
    showPosition();
    showRange();
  }

  function showPosition() {
    const total = snap.comparison.hunks.length;
    $('position').textContent = total ? `Change ${state.change + 1} of ${total}` : 'No differences';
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
    state.change = (state.change + by + total) % total;
    const head = state.view === 'main' ? grid.firstElementChild.offsetHeight : 0;
    scroller.scrollTop = grid.querySelector(`[data-hunk="${state.change}"]`).offsetTop - head - 16;
    showPosition();
    save();
  }

  const set = change => { Object.assign(state, change); draw(); };
  const switchView = () => set({ view: state.view === 'main' ? 'simple' : 'main' });
  const switchLayout = () => set({ layout: state.layout === 'focus' ? 'all' : 'focus' });

  document.addEventListener('click', e => {
    const el = e.target.closest('button');
    if (!el) { return; }
    const d = el.dataset;
    if (d.view) { set({ view: d.view }); }
    if (d.layout) { set({ layout: d.layout }); }
    if (d.step) { step(Number(d.step)); }
    if (d.fold) { set({ open: [...state.open, Number(d.fold)] }); }
    if (d.focus) { set({ focus: snap.files[d.focus].uri }); }
    if (d.show) { set({ shown: snap.files[d.show].uri }); }
    if (d.base) { vscode.postMessage({ type: 'makeBase', slot: Number(d.base) }); }
  });
  document.addEventListener('change', e => {
    if (e.target.dataset.letter) { vscode.postMessage({ type: 'changeLetter', from: Number(e.target.dataset.letter), to: Number(e.target.value) }); }
  });
  document.addEventListener('keydown', e => {
    if (!snap || !snap.comparison || state.view !== 'simple' || e.ctrlKey || e.metaKey || e.altKey) { return; }
    const slot = /^[1-4]$/.test(e.key) ? active()[Number(e.key) - 1] : undefined;
    if (slot !== undefined) { set({ shown: snap.files[slot].uri }); }
  });
  scroller.addEventListener('scroll', () => { state.top = scroller.scrollTop; showRange(); }, { passive: true });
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
