// Reading files for comparison, and the names shown for them.

import * as vscode from 'vscode';
import { splitLines } from './align';

const MAX_BYTES = 5_000_000;
const MAX_LINES = 20_000;

/** Why a file can't be compared, worded to follow its name. */
export class Unreadable extends Error {}

/** The editor's text for a file, including unsaved edits, as lines. */
export async function readLines(uri: vscode.Uri): Promise<string[]> {
  const open = vscode.workspace.textDocuments.find(d => d.uri.toString() === uri.toString());
  const stat = await vscode.workspace.fs.stat(uri).then(s => s, () => undefined);
  // VS Code can hold on to a deleted file's text, so only unsaved edits count as still having the file.
  if (!stat && !open?.isDirty) { throw new Unreadable('is no longer there'); }
  if (stat && stat.size > MAX_BYTES) { throw new Unreadable(`is larger than ${MAX_BYTES / 1_000_000} MB`); }
  let text: string;
  try {
    text = (open ?? await vscode.workspace.openTextDocument(uri)).getText();
  } catch {
    throw new Unreadable("isn't a text file VS Code can open");
  }
  if (text.includes('\0')) { throw new Unreadable("isn't a text file"); }
  const lines = splitLines(text);
  if (lines.length > MAX_LINES) { throw new Unreadable(`has more than ${MAX_LINES.toLocaleString('en')} lines`); }
  return lines;
}

export const fileName = (uri: vscode.Uri): string => uri.path.slice(uri.path.lastIndexOf('/') + 1);

/** The file name with its parent folder. */
export function shortName(uri: vscode.Uri): string {
  return vscode.workspace.asRelativePath(uri).split('/').slice(-2).join('/');
}
