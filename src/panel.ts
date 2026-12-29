// The compare window: one webview panel, redrawn from a snapshot of the ticked files.

import * as vscode from 'vscode';
import { Comparison } from './align';

export interface Snapshot {
  /** Changes when the file set, a letter or the base does, which resets folds and scrolling. */
  key: string;
  files: (SnapshotFile | null)[];
  base: number;
  /** Absent until two files are ticked. */
  comparison?: Comparison;
  /** Ranges of base lines, numbered from 1, in folds the user has opened. */
  open: [number, number][];
}

export interface SnapshotFile {
  uri: string;
  name: string;
  path: string;
  /** How the file differs from the base when its text is the same. */
  differs?: string;
  /** The bytes aren't valid in the encoding VS Code read them with. */
  invalid?: boolean;
}

export type ToPage =
  | { type: 'show'; snapshot: Snapshot }
  | { type: 'step'; by: 1 | -1 }
  | { type: 'switchView' }
  | { type: 'switchLayout' };

export type FromPage =
  | { type: 'ready' }
  | { type: 'makeBase'; slot: number }
  | { type: 'openFold'; from: number; to: number }
  | { type: 'changeLetter'; from: number; to: number };

export class ComparePanel {
  private panel?: vscode.WebviewPanel;
  private ready = false;

  constructor(
    private readonly media: vscode.Uri,
    private readonly onMessage: (message: FromPage) => void,
  ) {}

  get isOpen(): boolean { return this.panel !== undefined; }

  /** Opens the window, or brings it forward. Leaves focus where it is. */
  open(): void {
    if (this.panel) { this.panel.reveal(undefined, true); return; }
    const panel = this.panel = vscode.window.createWebviewPanel(
      'multiCompare.window', 'Compare', { viewColumn: vscode.ViewColumn.Active, preserveFocus: true },
      { enableScripts: true, localResourceRoots: [this.media] },
    );
    panel.onDidDispose(() => { this.panel = undefined; this.ready = false; });
    panel.webview.onDidReceiveMessage((message: FromPage) => {
      if (message.type === 'ready') { this.ready = true; }
      this.onMessage(message);
    });
    panel.webview.html = this.html(panel.webview);
  }

  /** Dropped until the page has loaded. The page asks for a snapshot once it has. */
  post(message: ToPage): void {
    if (this.ready) { void this.panel?.webview.postMessage(message); }
  }

  dispose(): void { this.panel?.dispose(); }

  private html(webview: vscode.Webview): string {
    const file = (name: string): vscode.Uri => webview.asWebviewUri(vscode.Uri.joinPath(this.media, name));
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; script-src ${webview.cspSource};">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Compare</title>
<link rel="stylesheet" href="${file('compare.css')}">
</head>
<body>
<header id="head"><span id="chips"></span><span id="summary"></span><span id="partial" role="status"></span></header>
<div id="tools">
  <span class="group">View<span class="seg" role="group" aria-label="View"><button data-view="main">Main</button><button data-view="simple">Simple</button></span></span>
  <span class="group" id="layouts">Layout<span class="seg" role="group" aria-label="Layout"><button data-layout="all">All columns</button><button data-layout="focus">Focus one</button></span></span>
  <span class="group"><span class="seg" role="group" aria-label="Jump between changes"><button data-step="-1">Previous</button><button data-step="1">Next</button></span><span id="position" role="status"></span></span>
</div>
<div id="bar"></div>
<div id="body">
  <div id="scroll" tabindex="0" role="region" aria-label="Compared files"><div id="grid"></div></div>
  <div id="map" aria-hidden="true"></div>
</div>
<div id="empty"></div>
<script src="${file('text.js')}"></script>
<script src="${file('compare.js')}"></script>
</body>
</html>`;
  }
}
