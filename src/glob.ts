// Minimal VS Code-style glob matching for files.exclude / search.exclude patterns.

/** A point in a pattern: it can take one character, or move on without one. */
interface State { takes?: (c: string) => boolean; to?: State; free: State[] }

const MAX_PATTERN = 1000;
const state = (): State => ({ free: [] });
const notSlash = (c: string): boolean => c !== '/';
const any = (): boolean => true;
const cache = new Map<string, ((path: string) => boolean) | null>();

/** Turns a pattern into states. Throws when it isn't a pattern. */
function build(glob: string): { first: State; last: State } {
  const fold = process.platform === 'linux' ? (s: string) => s : (s: string) => s.toLowerCase();
  const first = state();
  let at = first;
  const groups: { start: State; end: State }[] = [];
  const take = (takes: (c: string) => boolean): void => { at.takes = takes; at = at.to = state(); };
  /** Any number of characters, none included. */
  const run = (takes: (c: string) => boolean): void => {
    const loop = state(), next = state();
    loop.takes = takes;
    loop.to = loop;
    loop.free.push(next);
    at.free.push(loop);
    at = next;
  };
  const branch = (): void => { const next = state(); groups[groups.length - 1].start.free.push(next); at = next; };
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i], group = groups[groups.length - 1];
    if (c === '*' && glob[i + 1] === '*' && glob[i + 2] === '/') {
      // Any number of whole folders, or none.
      const before = at;
      run(any);
      take(x => x === '/');
      before.free.push(at);
      i += 2;
    } else if (c === '*') {
      if (glob[i + 1] === '*') { run(any); i++; } else { run(notSlash); }
    } else if (c === '?') {
      take(notSlash);
    } else if (c === '{') {
      groups.push({ start: at, end: state() });
      branch();
    } else if (c === '}' && group) {
      at.free.push(group.end);
      at = group.end;
      groups.pop();
    } else if (c === ',' && group) {
      at.free.push(group.end);
      branch();
    } else if (c === '[' && glob.indexOf(']', i + 1) >= 0) {
      const end = glob.indexOf(']', i + 1);
      let cls = glob.slice(i + 1, end).replace(/\\/g, '\\\\');
      if (cls.startsWith('!')) { cls = '^' + cls.slice(1); }
      // One character against one class, so there is nothing to backtrack over.
      const one = new RegExp(`^[${cls}]$`, process.platform === 'linux' ? '' : 'i');
      take(x => one.test(x));
      i = end;
    } else {
      const want = fold(c);
      take(x => fold(x) === want);
    }
  }
  if (groups.length) { throw new Error('unclosed {'); }
  return { first, last: at };
}

/** Adds a state and all those it can reach without a character. */
function reach(from: State, into: Set<State>): void {
  const todo = [from];
  for (let s = todo.pop(); s; s = todo.pop()) {
    if (into.has(s)) { continue; }
    into.add(s);
    todo.push(...s.free);
  }
}

/**
 * A test for one pattern, or null for a bad one. It follows every possibility at once, so no pattern or name
 * makes it take long, which a regular expression can.
 */
export function globMatcher(glob: string): ((path: string) => boolean) | null {
  let test = cache.get(glob);
  if (test !== undefined) { return test; }
  try {
    if (glob.length > MAX_PATTERN) { throw new Error('too long'); }
    const { first, last } = build(glob);
    test = path => {
      let here = new Set<State>();
      reach(first, here);
      for (let i = 0; i < path.length && here.size; i++) {
        const next = new Set<State>();
        for (const s of here) { if (s.takes?.(path[i])) { reach(s.to!, next); } }
        here = next;
      }
      return here.has(last);
    };
  } catch {
    test = null;
  }
  cache.set(glob, test);
  return test;
}

export type ExcludeConfig = Record<string, boolean | { when?: string }>;

/**
 * First pattern that hides `relPath` or one of its parent folders, or undefined.
 * `siblingExists` checks `when` conditions such as "$(basename).ts".
 */
export function matchExclude(
  relPath: string, config: ExcludeConfig | undefined, siblingExists: (dir: string, name: string) => boolean,
): string | undefined {
  if (!config || typeof config !== 'object' || !relPath) { return undefined; }
  const segments = relPath.split('/');
  for (const [pattern, value] of Object.entries(config)) {
    // A bad pattern or value is skipped. (The Explorer applies a pattern whose value is bad.)
    const when = typeof value === 'object' && value !== null ? value.when : undefined;
    if (value !== true && typeof when !== 'string') { continue; }
    const matches = globMatcher(pattern.replace(/^\.\//, ''));
    if (!matches) { continue; }
    for (let n = 1; n <= segments.length; n++) {
      const candidate = segments.slice(0, n).join('/');
      if (!matches(candidate)) { continue; }
      if (when !== undefined) {
        const name = segments[n - 1];
        const base = name.includes('.') ? name.slice(0, name.lastIndexOf('.')) : name;
        const dir = segments.slice(0, n - 1).join('/');
        if (!siblingExists(dir, when.replace(/\$\(basename\)/g, base))) { continue; }
      }
      return pattern;
    }
  }
  return undefined;
}
