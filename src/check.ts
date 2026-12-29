// Checks on names and on a file's bytes. Kept apart from the editor so that tests can load them.

/**
 * A name made safe for text that VS Code draws with links and icons, such as a message or a list.
 * An invisible character breaks up "](", which makes a link, and "$(", which makes an icon.
 */
export const plain = (name: string): string => name.replace(/\](?=\()/g, ']\u2060').replace(/\$(?=\()/g, '$\u2060');

/** Each path's last two parts, or as many more as it takes to tell it from the others. */
export function shortNames(paths: string[]): string[] {
  const tail = (path: string, n: number): string => path.split('/').slice(-n).join('/');
  return paths.map(path => {
    const parts = path.split('/').length;
    let n = 2;
    while (n < parts && paths.some(other => other !== path && tail(other, n) === tail(path, n))) { n++; }
    return tail(path, n);
  });
}

/** Lines as an editor numbers them, without the empty one after a final line break. */
export const lineCount = (lines: string[]): number => lines.length - (lines[lines.length - 1] === '' ? 1 : 0);

export type Mark = '' | 'utf8' | 'utf16le' | 'utf16be';

/** Which byte-order mark a file starts with. */
export function byteOrderMark(bytes: Uint8Array): Mark {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) { return 'utf8'; }
  if (bytes[0] === 0xff && bytes[1] === 0xfe) { return 'utf16le'; }
  return bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf16be' : '';
}

/** A zero byte means it isn't text, unless a byte-order mark says it is UTF-16. */
export const isBinary = (bytes: Uint8Array): boolean => !byteOrderMark(bytes).startsWith('utf16') && bytes.includes(0);

/** The file as numbers, one for each byte, or for each pair of bytes in UTF-16. */
function units(bytes: Uint8Array): ArrayLike<number> {
  const mark = byteOrderMark(bytes);
  if (!mark.startsWith('utf16')) { return bytes; }
  const low = mark === 'utf16le' ? 0 : 1;
  return Array.from({ length: Math.ceil(bytes.length / 2) }, (_, i) => (bytes[2 * i + low] ?? 0) | (bytes[2 * i + 1 - low] ?? 0) << 8);
}

/** True when two files differ by more than their line endings. */
export function bytesDiffer(a: Uint8Array, b: Uint8Array): boolean {
  if (byteOrderMark(a) !== byteOrderMark(b)) { return true; }
  const x = units(a), y = units(b);
  /** The unit at `k`, with a carriage return read as a line feed. */
  const at = (of: ArrayLike<number>, k: number): number => (of[k] === 13 ? 10 : of[k]);
  let i = 0, j = 0;
  while (i < x.length && j < y.length) {
    if (at(x, i) !== at(y, j)) { return true; }
    i += x[i] === 13 && x[i + 1] === 10 ? 2 : 1;
    j += y[j] === 13 && y[j + 1] === 10 ? 2 : 1;
  }
  return i < x.length || j < y.length;
}

/** True when the editor shows a replacement character where the bytes hold none: they aren't valid in its encoding. */
export function badlyEncoded(text: string, bytes: Uint8Array): boolean {
  let shown = 0;
  for (let i = text.indexOf('\ufffd'); i >= 0; i = text.indexOf('\ufffd', i + 1)) { shown++; }
  if (!shown) { return false; }
  const all = units(bytes), wide = byteOrderMark(bytes).startsWith('utf16');
  let held = 0;
  for (let i = 0; i < all.length; i++) {
    if (wide ? all[i] === 0xfffd : all[i] === 0xef && all[i + 1] === 0xbf && all[i + 2] === 0xbd) { held++; }
  }
  return shown > held;
}
