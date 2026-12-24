# 14: Remove old scripts and update docs

**Epic:** [0002 Move the UI to Svelte](README.md)
**Owner:** Claude
**Status:** Todo
**Depends on:** 10, 11, 13
**Size:** M — mostly deletion and documentation, but the last bridges between old and new go here

## User story
As the maintainer, I want no old script left and documents that match the code, so that the next change is easy.

## Description
- Delete `web/src/legacy/` and every bridge to it: `globals.js`, `state.svelte.ts` (the wrapper around `S`), the drawing hooks from story 02, `liveSheet`, and the support for old sheets in `openSheet`.
- Reduce the test hooks to one documented file, `lib/shared/testing.ts`. It is given the stores by the page. Keep what the shots and `test/e2e/` use: `PiMobile.S` (now only `agents`), `loadCurrent`, `autosize`, `PiVoice`, `PiDraft`, `PiVoiceDebug`, `PiDraftDebug`. Remove the rest.
- Remove CSS rules that nothing uses.
- Check the folders against the [README](README.md), and move what ended up in the wrong one.
- Update the documents:
  - `docs/ui.md`: §2.5 icons, §4 components (component names instead of helper functions), §5, §7.
  - `docs/design-principles.md`: the introduction and §7.
  - `AGENTS.md`: "Stale views" rewritten for Svelte state (what reactivity solves, what guards after `await` are still for, the identity trap), and "Adding a phone action". Point "Svelte stores" to a store of this app as the example.
  - `docs/voice.md`, `docs/voice-best-practices.md`, `designs/multi-machine.md`: file names.

## Acceptance criteria
- [ ] Given the repo, when searching for `legacy`, `PiMd`, `PiCite`, `PiFleet` or `PiVoiceCore` outside `docs/plans/`, then nothing matches.
- [ ] Given `web/src/`, when searching for `svelte/store` and for folders called `components`, `stores`, `sheets` or `utils`, then nothing matches.
- [ ] Given every file in `lib/shared/`, when checking its imports, then at least two features use it (except `testing.ts`).
- [ ] Given `npm run check`, when run, then all of `web/src/` is checked in strict mode without errors or warnings.
- [ ] Given every file path in the documents above, when checked, then it exists.
- [ ] Given a full run of all flows, themes and widths, plus `--forced` and `--reduced`, when compared with the epic's starting point, then nothing changed beyond the listed exceptions.
- [ ] Given the packed file, when compared with the epic's starting point, then its size is noted in the pull request, and any growth over 20 % is explained.
- [ ] The result of this comparison is in the pull request, because story 15 reads it.
- [ ] A changeset for the stories since 09 exists.

## Technical notes
- `qr.js` stays: it is a vendored library, not an old script.
- Search for a class in components, `shared/markdown/md.ts` and the shots before removing its CSS. Some class names are put together from parts.
- `test/ui/shots.mjs` keeps finding elements by ID and class. Changing that is not worth it.
- `connection.watch` (reconnecting frozen connections) and its `visibilitychange` listener are still in `app.js` after story 02. They need a home before the file goes.
- `#othersBadge` in `Header.svelte` (with `.others` in `app.css`) has never been shown, not even before this epic. Remove it, or ask whether it should count the other sessions that need you.
- Left over from story 04: delete `legacy/OldSheet.svelte`, `.sheet-old` in `app.css`, `setSubtitle` in the sheet store, and `PiMobile.sheetNow`.
- What Svelte still calls in the old scripts goes through `legacy/old.ts`, which names the story that removes each function. It must be empty by now.
- From story 06: a session opened from a notification that never arrives stays on "Loading the conversation…" until you pick another one or the phone resyncs. Consider a time limit with a message.
- From story 06: Load earlier messages has no screenshot; only `test/ui/live.mjs` covers it.
- From story 07 (read in the code, not reproduced, older than this epic): a snapshot leaves out empty blocks, but later text uses pi's own block numbers, so opening a session mid-answer can split one text in two until the message is finished. The fix is in `src/bridge.ts`: send the block number in `streaming`.

## Testing
- Everything: `npm test`, `npm run typecheck`, `npm run check`, all shots, the service worker test.

## Out of scope
- Redesigning anything.
