// Reading files for comparison, and the names shown for them.

import * as vscode from 'vscode';
import { splitLines } from './align';
import { badlyEncoded, isBinary, lineCount, shortNames } from './check';

const MAX_BYTES = 5_000_000;
const MAX_LINES = 20_000;

/** Why a file can't be compared, worded to follow its name. */
export class Unreadable extends Error {}

export interface FileText {
  lines: string[];
  /** The bytes on disk, when the text is what is there: undefined with unsaved edits. */
  bytes?: Uint8Array;
  invalid: boolean;
}

/** The editor's text for a file, including unsaved edits, as lines. */
export async function readText(uri: vscode.Uri): Promise<FileText> {
  const open = vscode.workspace.textDocuments.find(d => d.uri.toString() === uri.toString());
  const stat = await vscode.workspace.fs.stat(uri).then(s => s, () => undefined);
  // VS Code can hold on to a deleted file's text, so only unsaved edits count as still having the file.
  if (!stat && !open?.isDirty) { throw new Unreadable('is no longer there'); }
  if (stat && stat.size > MAX_BYTES) { throw new Unreadable(`is larger than ${MAX_BYTES / 1_000_000} MB`); }
  const bytes = stat ? await vscode.workspace.fs.readFile(uri).then(b => b, () => undefined) : undefined;
  // VS Code takes some short files with zero bytes for UTF-16, so the bytes are checked too.
  if (bytes && isBinary(bytes)) { throw new Unreadable("isn't a text file"); }
  let document: vscode.TextDocument;
  try {
    document = open ?? await vscode.workspace.openTextDocument(uri);
  } catch {
    throw new Unreadable("isn't a text file VS Code can open");
  }
  const text = document.getText();
  if (text.includes('\0')) { throw new Unreadable("isn't a text file"); }
  const lines = splitLines(text);
  if (lineCount(lines) > MAX_LINES) { throw new Unreadable(`has more than ${MAX_LINES.toLocaleString('en')} lines`); }
  return { lines, bytes: document.isDirty ? undefined : bytes, invalid: bytes !== undefined && badlyEncoded(text, bytes) };
}

export const fileName = (uri: vscode.Uri): string => uri.path.slice(uri.path.lastIndexOf('/') + 1);

/** Each file's name with its parent folder, or more folders where that is what tells two apart. */
export function namesFor(uris: vscode.Uri[]): string[] {
  const relative = uris.map(uri => vscode.workspace.asRelativePath(uri));
  // Two folders of a workspace can have the same name, so fall back to the whole path.
  const paths = uris.map((uri, i) => (relative.some((other, j) => j !== i && other === relative[i]) ? uri.path : relative[i]));
  return shortNames(paths);
}
