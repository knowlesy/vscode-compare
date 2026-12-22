import * as vscode from 'vscode';
import { compare } from './align';
import { fileName, readLines, shortName, Unreadable } from './files';
import { LETTERS, MAX_FILES, Model } from './model';
import { ComparePanel, FromPage, Snapshot } from './panel';
import { FileTree, Node } from './tree';

const REFRESH_DELAY_MS = 200;

export function activate(context: vscode.ExtensionContext): { model: Model; snapshot: () => Snapshot | undefined } {
  const setting = (): boolean => vscode.workspace.getConfiguration('multiCompare').get('baseTakesLetterA', false);
  const media = vscode.Uri.joinPath(context.extensionUri, 'media');
  const model = new Model(setting());
  const tree = new FileTree(model, media);
  const view = vscode.window.createTreeView('multiCompare.files', { treeDataProvider: tree, manageCheckboxStateManually: true });
  const panel = new ComparePanel(media, onPageMessage);
  let latest: Snapshot | undefined;
  let watchers: vscode.Disposable[] = [];
  let timer: NodeJS.Timeout | undefined;
  let run = 0;
  let queue: Promise<unknown> = Promise.resolve();

  const uriAt = (slot: number): vscode.Uri => vscode.Uri.parse(model.slots[slot]!, true);
  const isTicked = (uri: vscode.Uri): boolean => model.slotOf(uri.toString()) >= 0;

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
    const lines = await Promise.all(slots.map(async (file, i) => {
      if (file === null) { return null; }
      try { return await readLines(uriAt(i)); } catch (e) { return e as Error; }
    }));
    if (mine !== run) { return; }

    const failed = lines.flatMap((l, i) => (l instanceof Error ? [{ uri: uriAt(i), reason: l }] : []));
    if (failed.length) {
      for (const { uri, reason } of failed) {
        model.untick(uri.toString());
        void vscode.window.showWarningMessage(`${fileName(uri)} was unticked: it ${why(reason)}.`);
      }
      return update();
    }

    const snapshot: Snapshot = {
      key: `${base}>${slots.join('|')}`,
      files: slots.map((file, i) => file === null ? null : { uri: file, name: shortName(uriAt(i)), path: vscode.workspace.asRelativePath(uriAt(i)) }),
      base,
      comparison: model.active().length > 1 ? compare(lines as (string[] | null)[], base) : undefined,
    };
    latest = snapshot;
    panel.post({ type: 'show', snapshot });
  }

  function redrawSoon(): void {
    clearTimeout(timer);
    timer = setTimeout(() => void redraw(), REFRESH_DELAY_MS);
  }

  /** Follows ticked files on disk. Edits in an open editor arrive as document changes instead. */
  function watchTicked(): void {
    watchers.forEach(w => w.dispose());
    const folders = new Map(model.active().map(i => vscode.Uri.joinPath(uriAt(i), '..')).map(u => [u.toString(), u]));
    watchers = [...folders.values()].map(folder => {
      const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(folder, '*'));
      const check = (uri: vscode.Uri): void => { if (isTicked(uri)) { redrawSoon(); } };
      watcher.onDidChange(check);
      watcher.onDidCreate(check);
      watcher.onDidDelete(check);
      return watcher;
    });
  }

  async function tick(uris: vscode.Uri[]): Promise<void> {
    for (const uri of uris.filter(u => !isTicked(u))) {
      if (model.full) {
        void vscode.window.showWarningMessage(`${fileName(uri)} wasn't ticked: ${MAX_FILES} files is the limit. Untick one first.`);
        break;
      }
      try {
        await readLines(uri);
      } catch (e) {
        void vscode.window.showWarningMessage(`${fileName(uri)} can't be compared: it ${why(e)}.`);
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
    if (message.type === 'changeLetter') { void changeLetter(message.from, message.to); }
  }

  /** The slot a command acts on: the row it was run from, or a file the user picks. */
  async function chooseSlot(node: Node | undefined, title: string, slots: number[]): Promise<number | undefined> {
    if (node?.uri) { return model.slotOf(node.uri.toString()); }
    if (!slots.length) {
      void vscode.window.showInformationMessage(model.active().length ? 'Tick another file first.' : 'Tick a file in the Compare pane first.');
      return undefined;
    }
    const items = slots.map(slot => ({ slot, label: `${LETTERS[slot]} · ${shortName(uriAt(slot))}` }));
    return (await vscode.window.showQuickPick(items, { title }))?.slot;
  }

  async function makeBaseCommand(node?: Node): Promise<void> {
    const slot = await chooseSlot(node, 'Make Base', model.active().filter(i => i !== model.baseSlot()));
    if (slot !== undefined && slot >= 0) { await makeBase(slot); }
  }

  async function changeLetterCommand(node?: Node): Promise<void> {
    const from = await chooseSlot(node, 'Change Letter', model.active());
    if (from === undefined || from < 0) { return; }
    const items = [...LETTERS].flatMap((letter, slot) => (slot === from ? [] : [{
      slot, label: letter, description: model.slots[slot] ? `swap with ${shortName(uriAt(slot))}` : 'free',
    }]));
    const to = await vscode.window.showQuickPick(items, { title: `Change ${LETTERS[from]} · ${shortName(uriAt(from))} to` });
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

const why = (e: unknown): string => (e instanceof Unreadable ? e.message : "couldn't be read");
