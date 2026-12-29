// The Compare pane: a tree of the workspace with a checkbox beside every file.

import * as vscode from 'vscode';
import { plain } from './check';
import { fileName } from './files';
import { ExcludeConfig, matchExclude } from './glob';
import { LETTERS, Model } from './model';

export interface Node { uri: vscode.Uri; folder: boolean }

export class FileTree implements vscode.TreeDataProvider<Node> {
  private readonly changed = new vscode.EventEmitter<Node | undefined>();
  readonly onDidChangeTreeData = this.changed.event;

  constructor(private readonly model: Model, private readonly media: vscode.Uri) {}

  refresh(): void { this.changed.fire(undefined); }

  async getChildren(parent?: Node): Promise<Node[]> {
    const roots = vscode.workspace.workspaceFolders ?? [];
    if (!parent && roots.length > 1) { return roots.map(r => ({ uri: r.uri, folder: true })); }
    const dir = parent?.uri ?? roots[0]?.uri;
    if (!dir) { return []; }

    // VS Code shows the error in a message, and it holds the folder's name.
    const entries = await vscode.workspace.fs.readDirectory(dir).then(e => e, (e: Error) => { throw new Error(plain(e.message)); });
    const names = new Set(entries.map(([name]) => name));
    const root = vscode.workspace.getWorkspaceFolder(dir)?.uri;
    const exclude = vscode.workspace.getConfiguration('files', dir).get<ExcludeConfig>('exclude');
    return entries
      .map(([name, type]) => ({ uri: vscode.Uri.joinPath(dir, name), folder: (type & vscode.FileType.Directory) !== 0 }))
      .filter(({ uri }) => !root || !matchExclude(uri.path.slice(root.path.length).replace(/^\//, ''), exclude, (_, name) => names.has(name)))
      .sort((a, b) => Number(b.folder) - Number(a.folder)
        || fileName(a.uri).localeCompare(fileName(b.uri), undefined, { numeric: true }));
  }

  getTreeItem({ uri, folder }: Node): vscode.TreeItem {
    const item = new vscode.TreeItem(uri, folder ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None);
    item.id = uri.toString();
    if (folder) {
      const root = vscode.workspace.workspaceFolders?.find(f => f.uri.toString() === item.id);
      if (root) { item.label = plain(root.name); }
      return item;
    }
    const slot = this.model.slotOf(item.id);
    const ticked = slot >= 0, isBase = ticked && slot === this.model.baseSlot();
    item.checkboxState = ticked ? vscode.TreeItemCheckboxState.Checked : vscode.TreeItemCheckboxState.Unchecked;
    item.contextValue = isBase ? 'tickedBase' : ticked ? 'ticked' : 'file';
    item.command = { command: 'multiCompare.toggle', title: 'Tick or Untick', arguments: [uri] };
    if (ticked) {
      const icon = (theme: string): vscode.Uri =>
        vscode.Uri.joinPath(this.media, 'letters', `${LETTERS[slot]}${isBase ? '-base' : ''}-${theme}.svg`);
      item.iconPath = { light: icon('light'), dark: icon('dark') };
      item.description = LETTERS[slot] + (isBase ? ' · base' : '');
    } else {
      item.iconPath = vscode.ThemeIcon.File;
    }
    return item;
  }
}
