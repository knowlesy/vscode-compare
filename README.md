# Multi-File Compare

Compare two to four files at once, lined up row by row against one base file.

![Three files ticked, with a second file lined up against base file A](images/main-view.png)

VS Code's built-in compare takes two files and doesn't make clear which side is the reference. Here you tick files in a side pane, one of them is the base, and every other file is compared with it.

## Use it

1. Open the **Compare** pane from its icon in the Activity Bar.
2. Tick two to four files. Clicking a row ticks it too.
3. The compare window opens when the second file is ticked, and updates as you tick, untick or edit files.

Each ticked file gets a letter, A to D, with a fixed colour. The first file you tick is A, and it is the base until you make another file the base.

| To | Do this |
| --- | --- |
| Change the base | **Make Base** on a ticked row, or **Make base** in a column header |
| Change a letter | **Change Letter** on a ticked row, or the letter menu in a column header. Picking a letter that is taken swaps the two files. |
| Untick everything | **Clear Ticked Files** at the top of the pane |

Changing the base never changes a letter, and changing a letter never changes which file is the base.

## Compare window

**Main** view puts the base in the left column. With three or four files you can choose a layout:

- **Focus one** gives the base and one other file wide columns. Each remaining file is a narrow strip, marked where it differs. Click its letter to swap it in.
- **All columns** gives every file an equal column.

**Simple** view shows one file at a time and is meant for small edits. Press **1** to **4** to switch files: only the lines that differ change, and each one shows what the base has there.

![Simple view showing one file, with its changed lines marked](images/simple-view.png)

| You see | It means |
| --- | --- |
| Dimmed text | Same as the base |
| **~** and a tinted line | Edited, with a stronger mark on the words that differ |
| **+** and a tinted line | Only in this file |
| **−** and hatching | Missing from this file |
| A blank row | The line is in another file, not this one or the base |

Colours say which file a line belongs to. They never mean added or removed.

The base's own lines are never marked. Changes show in the other files. Where another file has a line that the base doesn't, the base has a hatched gap beside it.

Text you select stays in one file, the one you started in, and **Select All** takes the whole of the file you last clicked in. Copying gives you that file's own lines, folded ones too, without line numbers or signs.

Long unchanged runs fold up. Click one to open it. **Previous** and **Next** step through the changes, and the strip on the right shows where they are.

## Settings

| Setting | Default | Effect when on |
| --- | --- | --- |
| `multiCompare.baseTakesLetterA` | `false` | A new base also takes the letter A, swapping with the file that had it. |
| `multiCompare.explorerContextMenu` | `false` | Adds **Add to Compare Pane** and **Compare Ticked Files** to the Explorer's right-click menu. |

Every action is also in the Command Palette under **Multi-File Compare**.

## Good to know

- Unsaved edits are included: it compares what is in the editor, not only what is on disk.
- It only reads files. It never changes them.
- Files over 5 MB or 20,000 lines, and files that aren't text, can't be ticked.
- Two long files with the same lines in a very different order may not line up fully. The window says so when that happens.
- Differences in line endings alone aren't shown.
- Ticks aren't kept when you close or reload the window.
- The pane hides what `files.exclude` hides, as the Explorer does.

## Develop

```bash
npm install
npm test
```

Press **F5** to try the extension on the files in `examples`. `npm run package` builds the `.vsix`.

## Licence

[MIT](LICENSE)
