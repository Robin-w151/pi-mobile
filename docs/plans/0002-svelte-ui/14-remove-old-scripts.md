# 14: Remove old scripts and update docs

**Epic:** [0002 Move the UI to Svelte](README.md)
**Owner:** Claude
**Status:** Done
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
- [x] Given the repo, when searching for `legacy`, `PiMd`, `PiCite`, `PiFleet` or `PiVoiceCore` outside `docs/plans/`, then nothing matches.
- [x] Given `web/src/`, when searching for `svelte/store` and for folders called `components`, `stores`, `sheets` or `utils`, then nothing matches.
- [x] Given every file in `lib/shared/`, when checking its imports, then at least two features use it (except `testing.ts`).
- [x] Given `npm run check`, when run, then all of `web/src/` is checked in strict mode without errors or warnings.
- [x] Given every file path in the documents above, when checked, then it exists.
- [x] Given a full run of all flows, themes and widths, plus `--forced` and `--reduced`, when compared with the epic's starting point, then nothing changed beyond the listed exceptions.
- [x] Given the packed file, when compared with the epic's starting point, then its size is noted in the pull request, and any growth over 20 % is explained.
- [x] The result of this comparison is in the pull request, because story 15 reads it.
- [x] A changeset for the stories since 09 exists.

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

### As built
- **Test hooks:** `web/src/lib/shared/testing.ts` keeps more than the list above, because `live.mjs`, `sw.mjs` and `perf.mjs` use it: `S` with `agents`, `leaving`, `features`, `view`, `device` and `online`, and `rpc`, `openAgent`, `loadCurrent`, `input` and `autosize`. The layout hands it the stores after `start()`.
- **Start:** `lib/app/start.ts` waits one `tick()` before it pairs or connects, because `flushSync` can't run while the page is mounted. The dev server's reload rule moved there from `main.js`.
- **`npm run check`** also checks the service worker, with its own `web/tsconfig.sw.json`: it needs other types than the page.
- **Unions of string literals** in the voice code became const objects (`CommandKind`, `Closed`, `Button`).
- **Moved:** `Chips.svelte` to `sessions/model/`, its only user. `Sheet`, `Toasts` and `Sprite` stay in `shared/`: `AppLayout` draws them once, for every feature.
- **CSS removed:** `.others`, `.model-btn .lvl`, `.icon-btn svg:not(.i)` and `--panel`. Found by recording which selectors match in all flows and `live.mjs`, then searching the rest in the components.
- **New shot:** `20-earlier-messages`, with Load earlier messages.
- **Still open:** the time limit from story 06 and the split text from story 07.
- `plans/multi-machine.md` still names the files from before epic 0001. It is a finished plan, so it stays.

## Result of the comparison
As in the pull request (#34):

> **Screenshots.** All seven flows, in dark and light at 390 and 320 px, plus `--forced` and `--reduced` in both themes at 390 px: the epic's starting point (`4062a83`) against the finished work, with the same steps on both sides. Only listed exceptions changed:
>
> | Shots | What changed | Story |
> |---|---|---|
> | `15a1`, `15a2`, `15a4`, `15a5`, `10c`–`10e` | A failed step of a loaded session is open | 06 |
> | `04`, `11`–`14`, `15a3`, `15d`, `d2`, `d3`, `dr9`, `dr11`, `dr12`, `dr14`, `p1`, `p2` | Lines move by one device pixel, because the open step above them changes the height by a fraction (up to 0.9 % of the pixels) | 06 |
> | `13b-attachment-file`, `13c-composer-voice` | The message box shows its focus ring after the last attachment is removed | 10 |
> | `dr8`, `dr10` at 320 px | The draft keeps its place when a struck-through point goes (Chrome's scroll anchoring) | 12 |
> | `03h-session-left` | Only in the new run: the sheet says that its session left. The starting point can't do this step. | 05 |
> | `20-earlier-messages` | Only in the new run: a new shot | 14 |
>
> To check the causes, a copy of the finished work with a failed step closed and scroll anchoring off was compared too (dark at 390 and 320 px, and `--forced`). The differences of 06, and those of 12 at 320 px, were gone.
>
> Some shots also differ between two runs of the starting point, or by whether a toast is still on screen: the moving orb, pulsing dots, sound waves, the draft while it forms, `m1-offer`, `m9-new-session-box`, and `dr8` and `dr10` with `--forced`. `--forced` reports the contrast of toasts and primary buttons on both sides, as before the epic.
>
> **Package size.** 436.7 kB packed, 401.3 kB at the starting point: +8.8 %. Both have 69 files.
>
> **Time in scripts** (`test/ui/perf.mjs`, median of 5 runs, starting point → finished): `write` 321 → 327 ms (+1.9 %), `open` 495 → 404 ms (−18.5 %), `long` 874 → 773 ms (−11.6 %), `think` 140 → 113 ms (−19.7 %).

## Testing
- Everything: `npm test`, `npm run typecheck`, `npm run check`, all shots, the service worker test.

## Out of scope
- Redesigning anything.
