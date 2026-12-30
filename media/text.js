// What the page works out from text alone. Kept apart from the page so that tests can load it too.
(function () {
  'use strict';

  /** One file's text between two places, each a row and a column. Rows where the file has no line add nothing. */
  function textBetween(rows, slot, from, to) {
    const lines = [];
    for (let r = from.row; r <= to.row && r < rows.length; r++) {
      const text = rows[r].text[slot];
      if (text !== null) { lines.push(text.slice(r === from.row ? from.column : 0, r === to.row ? to.column : undefined)); }
    }
    return lines.join('\n');
  }

  const MIN_FOLD = 4;

  /**
   * The parts of a fold to keep closed, as first row and length. `open` holds ranges of base lines that the user
   * has opened, so that they stay open when a file changes. A short part isn't worth a bar.
   */
  function closedParts(rows, base, fold, open) {
    const parts = [], end = fold.row + fold.length;
    let start = -1;
    for (let r = fold.row; r <= end; r++) {
      const line = r < end ? rows[r].line[base] : 0;
      const shut = r < end && !open.some(([from, to]) => line >= from && line <= to);
      if (shut && start < 0) { start = r; }
      if (!shut && start >= 0) {
        if (r - start >= MIN_FOLD) { parts.push({ row: start, length: r - start }); }
        start = -1;
      }
    }
    return parts;
  }

  /** The base lines on show around a closed part: from the closed part above it to the one below. */
  function shownAround(rows, base, parts, k) {
    const from = k ? parts[k - 1].row + parts[k - 1].length : 0, to = k + 1 < parts.length ? parts[k + 1].row : rows.length;
    const lines = rows.slice(from, to).map(row => row.line[base]).filter(n => n);
    return [lines[0], lines[lines.length - 1]];
  }

  const api = { textBetween, closedParts, shownAround };
  if (typeof module === 'object') { module.exports = api; } else { window.compareText = api; }
})();
