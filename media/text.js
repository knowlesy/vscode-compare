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

  const api = { textBetween };
  if (typeof module === 'object') { module.exports = api; } else { window.compareText = api; }
})();
