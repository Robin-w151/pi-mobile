# 03: Document tabs

**Epic:** [0003 Documents beside the chat on large screens](README.md)
**Owner:** Claude
**Status:** Todo
**Depends on:** 02
**Size:** M — new logic with several edge cases and an accessible tab strip, in one area

## User story
As a user reading several documents, I want them open in tabs, so that I can switch between them without looking for them again.

## Description
**The strip** replaces the name in the pane's head. The line "folder · edited 2 min ago" stays below it, for the document on screen.
- A new document gets a tab at the end and comes to the front.
- A tab shows the file's name, shortened with "…" when it is long. Two documents with the same name also show their folder: "README.md · docs/plans".
- When the tabs don't fit, the strip scrolls sideways, and the active tab is always in view.
- The strip also shows with a single document, so nothing jumps when a second one opens.
- One ✕ at the end of the strip, outside the scrolling part, closes the document on screen. A middle click closes any tab.
- ⋯ gets **Close all documents** when more than one is open.
- After closing, the tab to the right comes to the front, else the one to the left. Closing the last one closes the pane.

**One tab per file.** Opening a document that is already open brings its tab to the front and loads it again. A step only knows the file's name, not its folder. So whether it is an open one can become clear only once it has loaded: then the new tab goes away, and the existing one comes to the front.

The existing tab then asks with the newest tool call, not the one it was first opened from. After `/new` the old call is gone, so the old reference would only give an error.

**Your place.** Each tab remembers where you were and its newer version. Going back shows the same text at the same place, then checks for a newer one and offers it with "Updated · Show latest".

**Keyboard.** The strip is a tab list: one Tab stop, ← and → change the document, Home and End go to the first and last, Delete closes. After closing, the focus goes to the tab that came to the front.

**Focus and Escape** change from story 02, as the title is gone:
- Opening a document, and **Try again**, focus the active tab.
- Escape in the pane closes the document on screen. The other tabs stay. An open popover still goes first.
- After the last document, the focus goes back as in story 02.

## Acceptance criteria
- [ ] Given one open document, when opening another, then there are two tabs and the new one is on screen.
- [ ] Given an open document, when opening it again from another step or from the list, then there is still one tab for it, and it is on screen.
- [ ] Given two different files with the same name, then they get two tabs that show their folders.
- [ ] Given a document scrolled to a section, when going to another tab and back, then the same line is at the top, within 2 px, as the width is the same.
- [ ] Given pi edited a document in a background tab, when going to that tab, then the old text shows at its place and "Updated · Show latest" appears.
- [ ] Given three tabs with the middle one on screen, when closing it, then the third is on screen. Given only the last is left, when closing it, then the pane closes.
- [ ] Given more tabs than fit, when choosing one by keyboard, then it scrolls into view. The ✕ always stays on screen.
- [ ] Given open tabs, when another session comes on screen, then all of them close.
- [ ] Given an open document and a new session after `/new`, when pi writes the same file again and you open it, then its one tab offers the new text, and no error shows.
- [ ] Given two tabs, when pressing Escape in the pane, then only the document on screen closes and the focus is on the other tab.
- [ ] Given a document that can't be read, when choosing **Try again**, then its tab has the focus.
- [ ] Given a tab that is still loading, when closing it or changing to another, then its answer doesn't change what is on screen.
- [ ] The strip works by keyboard as described, and axe finds nothing.

## Technical notes
- **Logic without runes** in `documents/tabs.ts`, with unit tests: adding, finding a duplicate, which tab follows after closing, labels.
- **Identity:** `folder/name`, as `keyOf` in `Documents.svelte` does. Before the first load, compare `id` and `i`. `readDocument` in `src/documents.ts` always answers with the folder and name.
- **Opening again:** `Reader` keeps its `doc` for good today. Let it take a new reference, and load with that.
- **Place:** `documents/place.ts` holds which block of `.doc-body > .md` is at the top of the view and which character of it, measured as in story 02. Stories 04, 05 and 07 use it too, at other widths. The latest text of a changed document starts where you were, as today.
- **Only the active reader is mounted**, inside a `{#key}` for its tab, as `Document.svelte` reads `reader.agent` once.
- **Close button:** a button inside `role="tab"` isn't allowed in ARIA, which is one reason for the single ✕. Delete does the same from the tab.
- **Targets** are at least 44 px high (`docs/ui.md` §2.2).
- New component: describe it in `docs/ui.md` §4.

## Testing
- **Unit:** `test/document-tabs.test.ts` for `tabs.ts` and what in `place.ts` works without a page.
- **`live.mjs`:** scenario `documentTabs`: two documents (the fixture has `rounding.md`, `CHANGELOG.md` and `notes/first-look.md`; `doc two` edits two of them in one step), a duplicate, a change in the background, closing, a switch during loading.
- **Fixture:** a second file with a name that already exists, in another folder.
- **Shots** in `split`: two tabs, many tabs, equal names. Light and dark, `--forced`.
- A minor changeset.

## Out of scope
- Changing the order of tabs by dragging.
- Marking tabs whose file changed in the background, and remembering tabs after a reload or per session.
