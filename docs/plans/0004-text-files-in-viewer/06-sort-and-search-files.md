# 06: Sort and search the files

**Epic:** [0004 Text files and coloured code in the document viewer](README.md)
**Owner:** Claude
**Status:** Todo
**Depends on:** 01
**Size:** M — follows the session list closely, but shares its search field, changes the sheet's layout and touches the computer's limit

## User story
As a user looking for one of the files pi changed, I want to sort and search the list as I do with my sessions, so that I find a plan among many source files.

## Description
The list of files (**Documents**, renamed in story 07) gets the same controls as the session list, in the same place and with the same look: the sort, and under it a search field.

**Sort**

| Option | Order |
|---|---|
| **Recent** (default) | One list, latest change first, as today |
| **Name** | One list by name, numbers in order ("plan 9" before "plan 10"), then by folder |
| **Type** | Sections with a count: Markdown, Code, Text. Empty ones are left out. In each, latest change first. |

- The types are the kinds of story 01: "Code" is everything drawn as source, also with an unknown ending.
- The sort shows from 2 files, and is remembered on this device for all sessions.

**Search**
- The field says "Search files".
- It shows from 5 files, or while it has words in it.
- Every word typed must be in the file's name or folder, case ignored. The two count as one path, so `plans/round` finds `docs/plans/rounding.md`, and `.md` finds the Markdown files.
- It filters while you type, and works together with every sort.
- When nothing matches: "No file matches “…”."
- The search is not remembered. It is empty when the list opens again.
- Escape with words in the field clears them, and only then closes the sheet.

**Both**
- The controls stay on screen, and the list scrolls under them. The sheet's top doesn't jump while you type.
- Changing the sort or the words scrolls the list to its start.
- When pi changes a file while the list is open, it updates in the chosen order, and the search stays. The focus follows its row, also into another section.

**On the computer:** the list has at most 200 files, newest first. An older plan must not drop out because pi changed many source files later. So Markdown and other files count separately, 200 each.

## Acceptance criteria
- [ ] Given a plan and later source files, when choosing **Type**, then the plan is at the top, in the section Markdown.
- [ ] Given **Name**, then the files are sorted by name, and two with the same name by folder.
- [ ] Given a sort was chosen, when opening the list again, also in another session or after a reload, then it is still chosen.
- [ ] Given 5 files, when typing part of a name or folder, then only matching files show, in the chosen order.
- [ ] Given a search without a match, then the list says so, and Escape brings all files back without closing the sheet.
- [ ] Given 1 file, then there are no controls. Given 4 files, then there is only the sort.
- [ ] Given a search, when pi changes a matching file, then the search and the focus stay, and the list updates.
- [ ] Given the session leaves, then the listed files stay, can't be opened, and can still be sorted and searched.
- [ ] Given 250 source files changed after a plan, then the plan is still in the list.
- [ ] Given a screen reader, then sort and search have names, and it says how many files a search found.
- [ ] At 320 px with 200 files, also with the keyboard open, the controls stay on screen and nothing is cut off.
- [ ] The session list looks and works as before.

## Technical notes
- **Model:** `web/src/lib/sessions/list/Sessions.svelte`, and `sorting.ts` beside it. Follow them for the thresholds, the remembered sort, `height` against jumping, Escape, and the hidden `role="status"`.
- New `web/src/lib/documents/sorting.ts` without runes: the sort as a const object, groups and matching. `kindOf` from story 01 gives the type.
- Remember the sort under a key of its own, e.g. `pi-mobile-document-sort`.
- `shared/sheet/Segmented.svelte` is shared already. Move the search field (`.sheet-search`) from `Sessions.svelte` into `shared/sheet/`, and use it in both. Use `Section.svelte` for the types.
- The controls and the scrolling list need the layout of `.sessions-controls` and `.sessions-list`. Give the two lists shared classes instead of copying the CSS. `shots.mjs` and `live.mjs` look for the present names.
- `openDocuments` in `documents/open.ts` opens the sheet, and may need the same `cls` as the session list.
- `Documents.svelte` already keeps the focus on its row by `data-key`. Check it with sections and search, where the row may be gone: then the search field gets it, if you were typing, and otherwise the row that takes its place.
- `listDocuments` in `src/documents.ts` has the limit (`LIST_MAX`).

## Testing
- **Unit:** new `test/document-list.test.ts` for order, sections, matching and the remembered sort, like `test/session-list.test.ts`. The two limits in `test/documents.test.ts`.
- **`live.mjs`:** pi changes files while you search, the focus, the session that leaves, the sort after a reload.
- **Shots:** in the flow `app`, the list by Type, a search, and no match, with at least 5 files.
- `docs/ui.md` §4 (Documents, Session list), `README.md`. A minor changeset.

## Out of scope
- Searching the text of files, and remembering a search.
