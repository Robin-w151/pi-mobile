# 10: Message actions, documents and Cite

**Epic:** [0002 Move the UI to Svelte](README.md)
**Owner:** Claude
**Status:** Done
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
- [x] Given an open edit sheet, when the session renews or leaves, then it says why sending isn't possible, disables it, and keeps the typed text and files.
- [x] Given a message that got its final ID while its sheet was open, when choosing Redo, then it still works.
- [x] Given an open document, when pi edits it, then the text doesn't move and "Updated · Show latest" appears.
- [x] Given an open document, when it is deleted or its session leaves, then the text stays and the note says so.
- [x] Given Contents, when a heading is tapped, then the document scrolls there and focuses it, also in browsers that don't close popovers themselves.
- [x] Given selected text in the transcript, when it changes, scrolls or is hidden by a sheet, then the Cite button follows the rules in `docs/ui.md` §4.
- [x] Given a hub without `redo` or `documents`, when opening a session, then these actions don't show.
- [x] The comparison shows no unlisted changes.

## Technical notes
- `AGENTS.md`, "Stale views", describes these cases. `messageHere` and `findUserMessage` hold the rules for finding a message again.
- Move the position rules of `placeCite` to `transcript/cite/position.ts`, a plain module that takes rectangles and returns a position, so they can be unit-tested.
- `placeCite()` no longer needs the hook from story 04: the Cite button reads the sheet store.
- Reuse the attachments component from story 08 and the Markdown action from story 06.
- Noticed in story 05, older than this epic: the `documents` shot step fails at width 280. Look at it while moving the documents.
- From story 08: removing the last attachment in the composer leaves the focus nowhere (older than this epic). `Attachments.svelte` is shared with the edit sheet, so fix it for both.

### As built (for stories 11 to 14)
- **Opening:** `openMessage`, `openEdit` (`transcript/actions/open.ts`), `openDocuments`, `openDocument`, `hasDocuments` (`documents/open.ts`). `old.ts` and `window.PiMobile` no longer have the three old functions.
- **Rules with unit tests:** `transcript/actions/message.ts` (finding a message again: `presence`), `documents/reading.ts` (what an answer changes while you read), `transcript/cite/position.ts`.
- **`followSession(agent, load)`** in `documents/` replaces `loadedSheet`: it loads again when the session or its computer moves on, one at a time, and a second after a load during which something happened. `whyNotRedo` in `transcript/actions/` is `sessions.unavailable` plus "no longer in the session".
- **Cite** follows `transcript.scroll.listen`. `composer.cite(text)` quotes, because the composer store owns the field.
- **Gone:** `liveSheet`, the hooks of the transcript and sheet stores, `setSubtitle`, the `changed` of `AttachmentList`, and the globals `PiCite` and `PiMd`. An old sheet that must stay true has to be moved, not refreshed. `mdNode` stays for `draft.js`, `openSheet`, `group` and `row` for stories 11 and 13.
- `Attachments.svelte` has the prop `next`: what gets the focus after the last one. It moves the focus only if a remove button had it: on an iPhone a tap leaves it in the text, with the keyboard.
- `Row.svelte` has no spaces between its parts any more, so its `textContent` is exactly its words. `shared/clipboard.ts` copies text and says how it went.
- **Tests:** the scenarios `message`, `document` and `citing` in `test/ui/live.mjs`, and the fixture's command `saved` (your sent messages get their final IDs).
- **Changed on purpose:** both message sheets also say "Reconnecting…" and that a computer can't be reached. A file still being read goes with an edit, unless you close the sheet meanwhile. Citing while a message is on its way leaves only the quote in the message box. Open on a tool step also needs the hub's `documents` feature. After removing the last attachment with a mouse or in Chrome, + has the focus, so the message box shows its focus ring (shots `13b-attachment-file`, `13c-composer-voice`).
- **The `documents` step at width 280** failed because "Deleted · …" gives the sheet's head a second line, which moved the text by 19 px. The text is now kept in place for that too.

## Testing
- Unit tests for the Cite position: below, above, at the edge, beside the arrows, under the connection chip.
- Shots `app`. With `npm run ui`: `renew`, `quit`, `back`, `old pi`, `doc`, `doc two`, `doc delete` while a sheet is open.

## Out of scope
- New message actions.
