# 07: Documents become Files

**Epic:** [0004 Text files and coloured code in the document viewer](README.md)
**Owner:** Claude
**Status:** Done
**Depends on:** 06
**Size:** S — only words, but in many places, tests and guides

## User story
As a user who opens source code as well as plans, I want the app to call them files, so that the name fits what I find there.

## Description
Everything a user reads or hears says "file" instead of "document". New texts from stories 01 and 06 say so already; this story changes the existing ones.

| Where | Now | New |
|---|---|---|
| Menu | Documents | Files (the line under it is right since story 01) |
| The list's title | Documents | Files |
| The list while loading | Loading documents… | Loading files… |
| ⋯ | All documents, Close all documents | All files, Close all files |
| Name of ⋯ for screen readers | Document actions | File actions |
| Text area, and when pi changed it | Document, Document updated | File, File updated |
| Empty | This document is empty. | This file is empty. |
| Cut at 500 KB | Only the start: this document is too long to show here whole. | Only the start: this file is too long to show here whole. |
| Tabs | Open documents | Open files |
| Divider | Divider between chat and document; Chat 50 %, document 50 % | Divider between chat and file; Chat 50 %, file 50 % |
| A step with several files | Open documents: … | Open files: … |
| Older pi | Update pi-mobile in that pi to read its documents on the phone. | Update pi-mobile in that pi to read its files on the phone. |
| Error from the computer | that document is no longer in this session | that file is no longer in this session |

**What stays**
- **Names in the code:** the folder `documents/`, the stores, components, CSS classes and IDs. Renaming them would make a large change without any use to users.
- **What computers and phones say to each other:** the requests `documents` and `document`, and the feature `documents`. Computers with an older or newer version must still understand each other. The feature `files` exists already and means attachments.
- **What the phone remembers:** the key `pi-mobile-document-width`, or everyone's divider would jump back to the middle.
- Texts about attachments ("Attach image or file") and other uses of the word "document".

## Acceptance criteria
- [x] Given the menu, list, viewer, tabs, divider and ⋯, then nothing a user sees, or a screen reader says, has the word "document".
- [x] Given an error from an older pi ("that document is no longer in this session"), then the app still recognises it: the text stays, and there is no **Try again**.
- [x] Given a computer with the version before this epic, then its files can still be listed and opened.
- [x] Given a divider position from before the update, then it is kept.
- [x] At 320 px, no new text wraps or is cut off where the old one wasn't.

## Technical notes
- In `web/src/lib/`: `menu/Menu.svelte`, `transcript/tools/DocumentStep.svelte`, and in `documents/`: `Actions.svelte`, `Document.svelte`, `Documents.svelte`, `open.ts`, `reading.ts`, `pane/Divider.svelte`, `pane/Strip.svelte`. On the computer: `src/documents.ts`.
- `isLost` in `documents/reading.ts` matches "no longer in this session" and "was deleted", so it knows the old and the new error.
- `documentError` there says "file" for the error of an older pi too, as without a text the app shows it.
- Search once more for `document` in quotes and markup: the table was made on 2026-12-27, before the other stories.
- `web/src/lib/documents/` keeps its name, so say in its entry in `docs/ui.md` that the app calls them files.

## Testing
- Update the words in `test/ui/live.mjs`, `test/ui/shots.mjs` and the unit tests (`reading`, `documents`). No check may be dropped.
- **Unit:** `isLost` with both errors in `test/reading.test.ts`.
- **Shots:** the menu, the list, ⋯ and the pane at 320, 390 and 1280 px.
- `docs/ui.md`, `docs/design-principles.md` where they quote these texts, and `README.md`. A patch changeset that names the menu entry's new name.
- Leave `CHANGELOG.md` and older epics as they are.

## Out of scope
- Renaming code, requests or stored settings.
