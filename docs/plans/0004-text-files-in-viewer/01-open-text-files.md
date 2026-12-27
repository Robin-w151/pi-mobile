# 01: Open every text file

**Epic:** [0004 Text files and coloured code in the document viewer](README.md)
**Owner:** Claude
**Status:** Done
**Depends on:** –
**Size:** M — a small change on the computer, a second way to draw a document, and many existing checks that count documents

## User story
As a user away from my computer, I want to open any text file pi wrote or edited, so that I can read the code and not only the plans.

## Description
**On the computer:** `documentPaths` returns every path a write or edit names, except paths whose ending is known to be binary: images other than SVG, audio, video, fonts, archives, PDF and Office files, and compiled files or databases. What slips through is still refused by the NUL byte check when it is opened.

**In the app:** the file's name decides how it is drawn.

| Kind | Which files | How |
|---|---|---|
| Markdown | `.md`, `.markdown`, `.mdown`, `.mdx` | As today |
| Text | `.txt`, `.text`, `.log`, `.rst`, `.adoc`, and names without an ending that hold prose: `LICENSE`, `README`, `NOTICE`, `AUTHORS`, `CHANGELOG` | `--mono`, lines wrap |
| Source | Everything else | `--mono`, lines never wrap, tabs are 4 wide |

- Case doesn't matter in names and endings.
- **Source scrolls in `.doc-body` in both directions**, not in the `<pre>`. Otherwise its horizontal scroll bar is at the end of the file, out of reach with a mouse. The page itself never scrolls sideways.
- Source has no code box (border, background) around it, as it fills the whole view.
- In full width, source uses the width up to `--wide`. Text keeps to `--measure`.
- **Contents** shows only for Markdown, as other files have no headings.
- Cite, Copy, tabs, "Updated · Show latest", deleted files and "Only the start" work as for Markdown.
- **Download** keeps the file's name. Only Markdown is saved as `text/markdown`; the rest as `application/octet-stream`, so that a browser doesn't add an ending.
- An empty file says so, as today.
- Text shown must be exactly the file's text, apart from line ends (`\r\n` becomes `\n`) and a byte order mark, which is dropped.
- The empty list says "Files pi writes in this session appear here." The line under **Documents** in the menu says "Text files pi wrote in this session".

## Acceptance criteria
- [x] Given pi wrote `src/app.ts`, when its step is done, then the step has **Open**, and the file is in **Documents**.
- [x] Given a step that wrote `logo.png`, then it has no **Open** and isn't in the list.
- [x] Given a file named `data` with a NUL byte, when opened, then the view says it is not a text file.
- [x] Given a source file with a line of 300 characters at 390 px, then the line doesn't wrap, the text scrolls sideways, and the page doesn't.
- [x] Given a `.log` file with such a line, then it wraps.
- [x] Given a file with `<script>`, `&` and `# title`, then it shows exactly these characters.
- [x] Given a source file in a tab, when switching tabs, moving the divider or turning to the sheet and back, then the line at the top stays.
- [x] Given selected code, when choosing **Cite**, then the quote has the file's path and keeps the indentation.
- [x] Given `Makefile` or `app.ts`, when downloading, then Chrome saves it under that name.
- [x] Given a request with a path instead of a tool call's ID, then it is refused as today.
- [x] Markdown documents look and behave as before: pictures of an open one are unchanged. Pictures of the chat and the list differ only by the added files and the menu's new line.
- [x] `node test/ui/perf.mjs <before> <after>` reports at most 10 % more for `open` and for `long`.

## Technical notes
- `src/documents.ts`: replace `MARKDOWN` with a check for binary endings. Update the comments there, in `src/protocol.ts` (`docs`) and `src/bridge.ts`.
- **No new entry in `features`:** an older pi keeps listing only Markdown, which the app shows as before.
- New `web/src/lib/documents/kind.ts` without runes, with `Kind` as a const object (`AGENTS.md`: no unions of string literals) and `kindOf(name)`.
- New `web/src/lib/documents/Source.svelte`: one `<pre>` with one text node, drawn without `{@html}`.
- `Document.svelte` picks the component by `kindOf(reader.name)`.
- `Reader.mark` and `Reader.goBack` look for `.md`. Give Markdown and source a shared mark, e.g. `.doc-text`, and look for that. `placeOf` counts the blocks inside it, so it must contain the `<pre>`.
- `Contents.svelte` looks for `:scope > .md > h1…`, which finds nothing in source. Adjust it if the wrapper changes.
- CSS in `web/src/app.css` next to `.doc-body`, and the rules for `.workspace.full`. Use only tokens and the two radii.
- `Actions.svelte` calls `downloadText`, which already takes a type.
- `test/documents.test.ts` expects that `a.ts` is left out: change that on purpose.
- `test/ui/fixture.ts`: add files to `docEntries` and to steps: `src/report.ts` with a line of 300 characters, `notes/run.log` with such a line, `web/report.html`, `Makefile` and an empty `notes/empty.txt`. The final test names them. Its steps carry `docs` by hand. `shots.mjs` checks the exact list of Open buttons and rows (step `documents`), and `live.mjs` counts `.tool-open`.
  The fixture's steps get `docs` from `documentPaths` where it matters, so `perf.mjs` with the same `fixture.ts` in both folders compares a session with and without the new Open buttons. `doc code` has pi edit `src/report.ts`.

## Testing
- **Unit:** `test/documents.test.ts` (which files, binary endings, a refused binary without an ending), a new `test/document-kind.test.ts`, and the document test in `test/extension.test.ts` with a source file.
- **`live.mjs`:** a source file in pane and sheet: place, Cite, change on disk, sideways scrolling.
- **Shots:** source and text file in `app` at 390 and 320 px, and in `split`, also in full width.
- `docs/ui.md` §4 (Open a document, Documents), `README.md` line on documents. A minor changeset that says to update pi-mobile on all computers.

## Out of scope
- Colours (story 03) and sorting and searching the list (story 06).
