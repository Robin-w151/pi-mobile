# 10: Message actions, documents and Cite

**Epic:** [0002 Move the UI to Svelte](README.md)
**Owner:** Claude
**Status:** Todo
**Depends on:** 05, 09
**Size:** L — three features with their own rules, two of them in long sheets that must stay true while open

## User story
As the user, I want to redo, edit, quote and read documents as before, now drawn by Svelte.

## Description
- **Your message's actions**, in `transcript/actions/`: `messageSheet`, `editMessageSheet`, `redoMessage`, `whyNotRedo`, `canRedo`
- **Documents**, in `documents/`: `documentsSheet`, `documentSheet` with Contents, `loadedSheet`
- **Cite**, in `transcript/cite/`: the floating button (`citeRange`, `placeCite`, `wireCite`) and `citeText`

These sheets read the stores directly, so `liveSheet` can go once no old sheet uses it.

## Acceptance criteria
- [ ] Given an open edit sheet, when the session renews or leaves, then it says why sending isn't possible, disables it, and keeps the typed text and files.
- [ ] Given a message that got its final ID while its sheet was open, when choosing Redo, then it still works.
- [ ] Given an open document, when pi edits it, then the text doesn't move and "Updated · Show latest" appears.
- [ ] Given an open document, when it is deleted or its session leaves, then the text stays and the note says so.
- [ ] Given Contents, when a heading is tapped, then the document scrolls there and focuses it, also in browsers that don't close popovers themselves.
- [ ] Given selected text in the transcript, when it changes, scrolls or is hidden by a sheet, then the Cite button follows the rules in `docs/ui.md` §4.
- [ ] Given a hub without `redo` or `documents`, when opening a session, then these actions don't show.
- [ ] The comparison shows no unlisted changes.

## Technical notes
- `AGENTS.md`, "Stale views", describes these cases. `messageHere` and `findUserMessage` hold the rules for finding a message again.
- Move the position rules of `placeCite` to `transcript/cite/position.ts`, a plain module that takes rectangles and returns a position, so they can be unit-tested.
- `placeCite()` no longer needs the hook from story 04: the Cite button reads the sheet store.
- Reuse the attachments component from story 08 and the Markdown action from story 06.
- Noticed in story 05, older than this epic: the `documents` shot step fails at width 280. Look at it while moving the documents.
- From story 08: removing the last attachment in the composer leaves the focus nowhere (older than this epic). `Attachments.svelte` is shared with the edit sheet, so fix it for both.

## Testing
- Unit tests for the Cite position: below, above, at the edge, beside the arrows, under the connection chip.
- Shots `app`. With `npm run ui`: `renew`, `quit`, `back`, `old pi`, `doc`, `doc two`, `doc delete` while a sheet is open.

## Out of scope
- New message actions.
