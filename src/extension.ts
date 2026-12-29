import * as vscode from 'vscode';
import { compare, moveRanges } from './align';
import { bytesDiffer, byteOrderMark, plain } from './check';
import { fileName, FileText, namesFor, readText, Unreadable } from './files';
import { LETTERS, MAX_FILES, Model } from './model';
import { ComparePanel, FromPage, Snapshot } from './panel';
import { FileTree, Node } from './tree';

const REFRESH_DELAY_MS = 200;

export function activate(context: vscode.ExtensionContext): { model: Model; snapshot: () => Snapshot | undefined } {
  // Only a real true turns it on: the text "false" is a bad value, not a yes.
  const setting = (): boolean => vscode.workspace.getConfiguration('multiCompare').get<unknown>('baseTakesLetterA') === true;
  const media = vscode.Uri.joinPath(context.extensionUri, 'media');
  const model = new Model(setting());
  const tree = new FileTree(model, media);
  const view = vscode.window.createTreeView('multiCompare.files', { treeDataProvider: tree, manageCheckboxStateManually: true });
  const panel = new ComparePanel(media, onPageMessage);
  let latest: Snapshot | undefined;
  /** The folds opened in the comparison with this key, as lines of the base it then had. */
  let folds: { key: string; base: string[]; open: [number, number][] } = { key: '', base: [], open: [] };
  let watchers: vscode.Disposable[] = [];
  let timer: NodeJS.Timeout | undefined;
  let run = 0;
  let queue: Promise<unknown> = Promise.resolve();

  const uriAt = (slot: number): vscode.Uri => vscode.Uri.parse(model.slots[slot]!, true);
  const isTicked = (uri: vscode.Uri): boolean => model.slotOf(uri.toString()) >= 0;
  /** True for a ticked file, and for a folder that holds one. */
  const holdsTicked = (uri: vscode.Uri): boolean => model.active().some(i => {
    const file = uriAt(i);
    return file.scheme === uri.scheme && (file.path === uri.path || file.path.startsWith(`${uri.path}/`));
  });
  /** The ticked files' names, by slot. */
  const names = (): string[] => {
    const slots = model.active(), list = namesFor(slots.map(uriAt)), bySlot: string[] = [];
    slots.forEach((slot, i) => { bySlot[slot] = list[i]; });
    return bySlot;
  };
  const warn = (uri: vscode.Uri, rest: string): void => void vscode.window.showWarningMessage(`${plain(fileName(uri))} ${rest}`);

  /** Runs changes to the ticked files one at a time, in the order the user made them. Reading a file takes a moment. */
  const inOrder = <T>(change: () => Promise<T>): Promise<T> => {
    const result = queue.then(change);
    queue = result.catch(() => undefined);
    return result;
  };

  /** Redraws the pane and the window after the ticked files, a letter or the base changed. */
  async function update(): Promise<void> {
    const count = model.active().length;
    view.title = `${count} of ${MAX_FILES} ticked`;
    void vscode.commands.executeCommand('setContext', 'multiCompare.anyTicked', count > 0);
    tree.refresh();
    watchTicked();
    await redraw();
  }

  /** Re-reads the ticked files and sends the comparison to the window. */
  async function redraw(): Promise<void> {
    if (!panel.isOpen) { return; }
    const mine = ++run;
    const slots = [...model.slots], base = model.baseSlot();
    const read = await Promise.all(slots.map(async (file, i) => {
      if (file === null) { return null; }
      try { return await readText(uriAt(i)); } catch (e) { return e as Error; }
    }));
    if (mine !== run) { return; }

    const failed = read.flatMap((f, i) => (f instanceof Error ? [{ uri: uriAt(i), reason: f }] : []));
    if (failed.length) {
      for (const { uri, reason } of failed) {
        model.untick(uri.toString());
        warn(uri, `was unticked: it ${why(reason)}.`);
      }
      return update();
    }

    const texts = read as (FileText | null)[];
    const lines = texts.map(f => f?.lines ?? null);
    const comparison = model.active().length > 1 ? compare(lines, base) : undefined;
    const key = `${base}>${slots.join('|')}`;
    const baseLines = lines[base] ?? [];
    folds = { key, base: baseLines, open: key === folds.key ? moveRanges(folds.open, folds.base, baseLines) : [] };
    const label = names();
    const snapshot: Snapshot = {
      key,
      files: slots.map((file, i) => file === null ? null : {
        uri: file, name: label[i], path: vscode.workspace.asRelativePath(uriAt(i)),
        differs: comparison && i !== base && !comparison.changed[i] ? difference(texts[i]!, texts[base]!) : undefined,
        invalid: texts[i]!.invalid,
      }),
      base,
      comparison,
      open: folds.open,
    };
    latest = snapshot;
    panel.post({ type: 'show', snapshot });
  }

  function redrawSoon(): void {
    clearTimeout(timer);
    timer = setTimeout(() => void redraw(), REFRESH_DELAY_MS);
  }

  /**
   * Follows ticked files on disk. Edits in an open editor arrive as document changes instead. Each folder up to
   * the workspace's is watched, because deleting or renaming one is only reported by the folder above it.
   */
  function watchTicked(): void {
    watchers.forEach(w => w.dispose());
    const folders = new Map<string, vscode.Uri>();
    for (const i of model.active()) {
      const top = vscode.workspace.getWorkspaceFolder(uriAt(i))?.uri.path;
      let folder = vscode.Uri.joinPath(uriAt(i), '..');
      folders.set(folder.toString(), folder);
      // A file outside the workspace has its own folder and the one above watched.
      while (folder.path !== '/' && folder.path !== top) {
        folder = vscode.Uri.joinPath(folder, '..');
        folders.set(folder.toString(), folder);
        if (top === undefined) { break; }
      }
    }
    watchers = [...folders.values()].map(folder => {
      const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(folder, '*'));
      const check = (uri: vscode.Uri): void => { if (holdsTicked(uri)) { redrawSoon(); } };
      watcher.onDidChange(check);
      watcher.onDidCreate(check);
      watcher.onDidDelete(check);
      return watcher;
    });
  }

  async function tick(uris: vscode.Uri[]): Promise<void> {
    for (const uri of uris.filter(u => !isTicked(u))) {
      if (model.full) {
        warn(uri, `wasn't ticked: ${MAX_FILES} files is the limit. Untick one first.`);
        break;
      }
      try {
        await readText(uri);
      } catch (e) {
        warn(uri, `can't be compared: it ${why(e)}.`);
        continue;
      }
      model.tick(uri.toString());
    }
    if (model.active().length > 1) { panel.open(); }
    await update();
  }

  const makeBase = (slot: number): Promise<void> => inOrder(() => { model.makeBase(slot); return update(); });
  const changeLetter = (from: number, to: number): Promise<void> => inOrder(() => { model.changeLetter(from, to); return update(); });

  function onPageMessage(message: FromPage): void {
    if (message.type === 'ready') { void redraw(); }
    if (message.type === 'makeBase') { void makeBase(message.slot); }
    if (message.type === 'openFold') { folds.open.push([message.from, message.to]); }
    if (message.type === 'changeLetter') { void changeLetter(message.from, message.to); }
  }

  /** The slot a command acts on: the row it was run from, or a file the user picks. */
  async function chooseSlot(node: Node | undefined, title: string, slots: number[]): Promise<number | undefined> {
    if (node?.uri) { return model.slotOf(node.uri.toString()); }
    if (!slots.length) {
      void vscode.window.showInformationMessage(model.active().length ? 'Tick another file first.' : 'Tick a file in the Compare pane first.');
      return undefined;
    }
    const label = names();
    const items = slots.map(slot => ({ slot, label: `${LETTERS[slot]} · ${plain(label[slot])}` }));
    return (await vscode.window.showQuickPick(items, { title }))?.slot;
  }

  async function makeBaseCommand(node?: Node): Promise<void> {
    const slot = await chooseSlot(node, 'Make Base', model.active().filter(i => i !== model.baseSlot()));
    if (slot !== undefined && slot >= 0) { await makeBase(slot); }
  }

  async function changeLetterCommand(node?: Node): Promise<void> {
    const from = await chooseSlot(node, 'Change Letter', model.active());
    if (from === undefined || from < 0) { return; }
    const label = names();
    const items = [...LETTERS].flatMap((letter, slot) => (slot === from ? [] : [{
      slot, label: letter, description: model.slots[slot] ? `swap with ${plain(label[slot])}` : 'free',
    }]));
    const to = await vscode.window.showQuickPick(items, { title: `Change ${LETTERS[from]} · ${plain(label[from])} to` });
    if (to) { await changeLetter(from, to.slot); }
  }

  const command = (id: string, fn: (...args: any[]) => unknown): vscode.Disposable => vscode.commands.registerCommand(`multiCompare.${id}`, fn);
  const show = (): void => panel.open();
  const structure = vscode.workspace.createFileSystemWatcher('**/*', false, true, false);
  let treeTimer: NodeJS.Timeout | undefined;
  const refreshTree = (): void => {
    clearTimeout(treeTimer);
    treeTimer = setTimeout(() => tree.refresh(), REFRESH_DELAY_MS);
  };
  structure.onDidCreate(refreshTree);
  structure.onDidDelete(refreshTree);

  context.subscriptions.push(
    view, panel, structure,
    { dispose: () => { clearTimeout(timer); clearTimeout(treeTimer); watchers.forEach(w => w.dispose()); } },
    view.onDidChangeCheckboxState(({ items }) => inOrder(async () => {
      const on = items.filter(([, state]) => state === vscode.TreeItemCheckboxState.Checked).map(([node]) => node.uri);
      for (const [node, state] of items) {
        if (state === vscode.TreeItemCheckboxState.Unchecked) { model.untick(node.uri.toString()); }
      }
      await tick(on);
    })),
    vscode.workspace.onDidChangeTextDocument(e => { if (isTicked(e.document.uri)) { redrawSoon(); } }),
    vscode.workspace.onDidChangeWorkspaceFolders(refreshTree),
    vscode.workspace.onDidChangeConfiguration(e => {
      if (e.affectsConfiguration('files.exclude')) { tree.refresh(); }
      if (e.affectsConfiguration('multiCompare.baseTakesLetterA')) {
        void inOrder(() => { model.setBaseTakesA(setting()); return update(); });
      }
    }),
    command('makeBase', makeBaseCommand),
    command('changeLetter', changeLetterCommand),
    command('clear', () => inOrder(() => { model.clear(); return update(); })),
    command('show', show),
    command('nextChange', () => panel.post({ type: 'step', by: 1 })),
    command('previousChange', () => panel.post({ type: 'step', by: -1 })),
    command('switchView', () => panel.post({ type: 'switchView' })),
    command('switchLayout', () => panel.post({ type: 'switchLayout' })),
    command('addToPane', (uri: vscode.Uri, selected?: vscode.Uri[]) => inOrder(() => tick(selected?.length ? selected : [uri]))),
    command('compareTicked', show),
    command('toggle', (uri: vscode.Uri) => inOrder(() => {
      if (!isTicked(uri)) { return tick([uri]); }
      model.untick(uri.toString());
      return update();
    })),
  );
  void update();
  return { model, snapshot: () => latest };
}

/** How two files with the same text differ, or undefined when they don't. */
function difference(mine: FileText, base: FileText): string | undefined {
  if (!mine.bytes || !base.bytes) { return 'with unsaved edits'; }
  if (!bytesDiffer(mine.bytes, base.bytes)) { return undefined; }
  return byteOrderMark(mine.bytes) !== byteOrderMark(base.bytes) ? 'different byte-order mark' : 'different bytes (encoding)';
}

const why = (e: unknown): string => (e instanceof Unreadable ? e.message : "couldn't be read");
