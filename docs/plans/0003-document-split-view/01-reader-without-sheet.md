# 01: Free the reader from the sheet

**Epic:** [0003 Documents beside the chat on large screens](README.md)
**Owner:** Claude
**Status:** Done
**Depends on:** –
**Size:** S — a small refactoring in one folder, covered by existing tests

## User story
Technical enabler: the reader can be shown in any frame, not only in a sheet. It unblocks story 02. Users notice nothing.

## Description
`Document.svelte` reaches into the sheet around it in three ways:
- `top()` measures against `.sheet-panel`, to keep the text in place when the note or head grows.
- `again()` (**Try again**) focuses `#sheetTitle`.
- Its layout styles start with `.sheet-panel`, e.g. `.sheet-panel.col #sheetBody > .doc-read`.

Give it a frame instead:
- The reader measures against its frame, an element that the parent marks (e.g. `.doc-frame`) or passes in.
- What gets the focus after **Try again** comes in as a prop.
- The styles depend on the reader's own classes. Its bleed to the edges (`margin: 0 -16px`) depends on the frame's padding, so make that a custom property the frame sets.

Everything else stays: `Reader`, `followSession`, Contents, the actions, and how the sheet looks and behaves.

## Acceptance criteria
- [x] Given `web/src/lib/documents/Document.svelte`, when searching it for `sheetTitle` and `sheet-panel`, then there is no match.
- [x] Given an open document in the sheet, when pi edits or deletes it or its session leaves, then the text stays in place as before.
- [x] Given a document that couldn't be read, when choosing **Try again**, then the sheet's title has the focus, as before.
- [x] `npm run shots:compare` with the commit before this story shows no changes in the document shots.

## Technical notes
- Files: `documents/Document.svelte`, `documents/open.ts`, the `.doc-*` styles in `web/src/app.css`.
- The head of a sheet can get a second line ("Deleted · …"), which moves the text. The scenario `document` in `test/ui/live.mjs` checks that at a width of 280 px.
- The frame is marked `.doc-frame`, a flex column that sets its padding at the sides as `--doc-pad`. `Document.svelte` gets the element to focus after **Try again** as its prop `title`.
- `.sheet-panel.col #sheetBody > *` (`flex: none`) beat any class with its ID, so the ID is in `:where()` now.

## Testing
- `node test/ui/live.mjs --only document` and `--only documentActions`, without changing them.
- Shots `app` and `messages` at 390 and 320 px, compared with the commit before.

## Out of scope
- The pane (story 02) and any visible change.
- A changeset: users notice nothing.
