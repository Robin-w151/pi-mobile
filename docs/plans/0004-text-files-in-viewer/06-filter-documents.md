# 06: Find Markdown among many files

**Epic:** [0004 Text files and coloured code in the document viewer](README.md)
**Owner:** Claude
**Status:** Todo
**Depends on:** 01
**Size:** S — one component, with an existing control

## User story
As a user looking for pi's plan, I want to see only the Markdown files of a session, so that I don't have to search among all the source files.

## Description
- **Documents** gets a switch at the top: **All** and **Markdown**. It starts with All.
- The switch shows only when the session has both Markdown and other files.
- The choice is remembered on this device. It has no effect while the switch isn't shown, so the list is never empty without a visible reason.
- The order stays: latest change first.
- The computer sends at most 200 files, newest first. An older plan must not drop out because pi changed many source files later: the limit counts Markdown and other files separately, 200 each.
- When the list changes and the switch goes away while it has the focus, the focus goes to the sheet's title.

## Acceptance criteria
- [ ] Given a session with a plan and source files, when choosing **Markdown**, then only the plan is listed.
- [ ] Given only Markdown or only other files, then there is no switch, and all files are listed.
- [ ] Given **Markdown** was chosen, when opening the list again or reloading the app, then it is still chosen.
- [ ] Given 250 source files changed after a plan, then the plan is still in the list.
- [ ] Given the list is open and pi writes the first source file, then the switch appears, and the focused row keeps its focus.
- [ ] Given a screen reader, then the switch has a name, and says which option is chosen.
- [ ] At 320 px with 200 files, the list scrolls and nothing is cut off.

## Technical notes
- `web/src/lib/documents/Documents.svelte`, with `shared/sheet/Segmented.svelte` as in `sessions/list/Sessions.svelte`, which also remembers its order.
- `kindOf` from story 01 tells Markdown from the rest in the app.
- Declare the options as a const object, not as a union of strings.
- `listDocuments` in `src/documents.ts` has the limit (`LIST_MAX`). It needs to tell Markdown from the rest there too.

## Testing
- **Unit** in `test/documents.test.ts` for the two limits, and for what the list shows if that is a function of its own.
- **`live.mjs`:** the switch appears while the list is open, and the choice survives a reload.
- **Shots:** the list with the switch, in the flow `app`.
- `docs/ui.md` §4 (Documents), `README.md`. A minor changeset.

## Out of scope
- Search, folders and other filters.
