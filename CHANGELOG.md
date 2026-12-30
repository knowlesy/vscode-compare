# Changelog

## 0.1.2 - 2026-12-29

- **Security:** a file or folder name could put a clickable command link into one of the extension's messages. Names are now shown as plain text.
- Differences are much easier to see. An edited line is now tinted from edge to edge, with **~** beside it and a stronger mark on the words that changed.
- The base's own lines are never marked: changes show in the other files. Where another file has a line that the base doesn't, the base now has a hatched gap beside it.
- Text you select stays in the file you started in. **Select All** takes the file you last clicked in.
- Copying gives you one file's lines, folded ones too, without line numbers or signs.
- Line numbers, signs and notes are easier to read on tinted lines, and selected text uses your theme's colours.
- Files with the same text but different bytes are no longer called identical, and a file that isn't valid in its encoding gets a warning.
- Deleting, renaming or moving a folder unticks the files that were in it.
- Folds you open stay open when a file changes.
- A bad `files.exclude` pattern is skipped instead of emptying the pane, and no pattern can stall it.
- Simple view names the spacing the base has, instead of saying "nothing here".
- Screen readers are told which lines are changed or added.
- A file of exactly 20,000 lines with a final line break can be ticked.
- Files with the same folder and name can be told apart.
- **Next** starts at the first change when it isn't on screen.
- A short file with a zero byte is no longer compared as text.
- The text "false" or another bad value no longer turns a setting on.

## 0.1.1 - 2026-12-23

- Works in folders you haven't trusted (Restricted Mode).
- MIT licence, screenshots and this changelog.

## 0.1.0 - 2026-12-22

- First release.
