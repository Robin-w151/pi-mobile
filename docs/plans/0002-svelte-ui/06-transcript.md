# 06: Transcript

**Epic:** [0002 Move the UI to Svelte](README.md)
**Owner:** Claude
**Status:** Done
**Depends on:** 03
**Size:** L — the largest visible area, with many item types and scroll rules. Streaming is already split off into story 07.

## User story
As the user, I want finished messages, tool steps and images to look and scroll as before, now drawn by Svelte.

## Description
Move everything in the transcript that no longer changes to `web/src/lib/transcript/`, with subfolders `messages/`, `tools/` (diffs in `tools/diff/`) and `images/`:

- User and assistant messages, thinking, extension messages (`customNode`), errors
- Tool steps with results, diffs and the Open button for documents (`toolCard`, `fillToolResult`, `withOpen`)
- Images and the image viewer (`thumbs`, `openViewer`)
- The compaction line with its summary (`compactMark`), and the notice and highlight after a compaction (`showCompacted`)
- Empty and loading states (`showEmpty`), and Load earlier messages
- Scrolling: follow the end, keep the position when older messages load, both arrows (`updateNav`)

For the tests, add a command `long` to `test/ui/fixture.ts`: a session with 500 items that load in parts. Today the fixture always sends everything at once, so Load earlier messages never shows.

The transcript becomes a keyed list of items. The live area (`renderStream`, `#liveTools`) stays old code in its own element until story 07.

## Acceptance criteria
- [x] Given an opened tool step or thinking block, when other items arrive, then it stays open.
- [x] Given text selected in a finished message, when new items arrive, then the selection stays.
- [x] Given you scrolled up, when new content arrives, then the position doesn't move. At the end, the transcript follows.
- [x] Given Load earlier messages, when tapped, then what's on screen stays in place.
- [x] Given a session switch or a reset, when it happens, then no item of the old session stays.
- [x] Given a failed tool step, when shown, then it is open.
- [x] Given the fixture's `long` session, when opening it and loading all earlier messages, then `perf.mjs` shows at most 10 % more script time than before.
- [x] `data-ts`, item IDs, class names and ARIA attributes are unchanged. The comparison shows no unlisted changes.

## Technical notes
- **`{@html}` replaces its content when the value changes, which loses the selection and open sections.** Render each finished message's Markdown once, and key items so they are never rebuilt.
- Live items get temporary IDs until a reload. A user message must also be found by `ts` (`findUserMessage`).
- `mdNode` makes `pre` and `table` focusable. Do it in one place in `shared/markdown/`, because stories 07, 10 and 12 reuse it (`scrollable`, see As built).
- `view` stays raw (story 02), so give the item list its own field in the transcript store.
- `shared/markdown/md.ts` escapes everything first. It stays the only source of `{@html}` in the app. Say so in `docs/ui.md`.
- Noticed in story 02 (read in the code, not tested, older than this epic): opening a session the phone doesn't know yet, e.g. from a notification, puts it on screen, but nothing loads it when its info arrives. Check it while moving the transcript.

### As built (for stories 07, 08, 10, 13 and 14)
- **Items:** `transcript.pages` holds the items that loaded together, each a list of entries (`items.svelte.ts`: `plain`, `message`, `step`, `stream`). An entry is its own key and is never rebuilt. Only a tool step changes, in its `Step` object (`tools/step.svelte.ts`: `state`, `output`, `result`, `open`). `ItemList` puts results into their steps, whichever comes first.
- **Story 07:** a tool that runs inside a finished message is already Svelte's (`start`, `say`, `end` of `ItemList`): one owner per part. Left in old code are what is in the `stream` entry's element (`#i-<key>`, drawn by Svelte, empty) and `#liveTools`. For them the store has the hooks `cleared`, `drawn` (tools without a step), `event` (`stepless` says so) and `opened` (which thinking the reader has open when the message finishes). Set `Part.open` from the stream's own state and `opened` can go.
- **Scrolling:** `transcript.scroll` (`scroll/scroll.svelte.ts`). After drawing something, `flushSync()` and then `follow()`; `keepPlace(draw)` for what comes above the view. Its `moved` hook only serves the Cite button.
- **Story 08:** `shared/attachments/FileChip.svelte` shows a name; add the size there. `images.load()` (the images store) gets an image as a data URL.
- **Story 10:** `old("messageSheet" | "documentsSheet" | "documentSheet")` are the calls to replace. `canRedo` is in `transcript/actions/redo.ts`. The Cite button is in `lib/app/SessionPage.svelte`, as a child of `<Transcript>`.
- **Markdown:** `<Markdown text render>`. `scrollable(html)` makes code and tables focusable in the HTML itself: an attachment for each text cost time.
- **Hundreds of components:** a component, an `{#if}` or a watched value for each step shows in `perf.mjs --scenario long`. Read what never changes once, outside the template (`tools/Result.svelte`).
- **Script time, median before → after:** `long` 813 → 669 ms (other runs: −8 to −12 %), `open` 425 → 394 ms, `write` 281 → 287 ms, `think` 141 → 132 ms. Svelte alone cost about 10 % more in `long`. The gain is one CSS rule that styled the whole transcript again for each page (`docs/ui.md` §6).
- **Changed on purpose:** a failed step from a loaded session is open (it was closed, against `docs/ui.md`), and a session opened before the phone knew it shows Loading and loads when its info arrives (it left the old session's items on screen).

## Testing
- Shots `app`, both themes and widths, with `--forced`.
- With `npm run ui`: `long`, `renew`, `compact`, `compact fail`, `slow`, `doc`.
- Browser tests in a new file, `test/ui/live.mjs`: the selection and an open tool step while new items arrive, and the scroll position after Load earlier messages. Run it in the CI job `shots`.

## Out of scope
- Streaming text and running tools (story 07).
- The Cite button and your message's actions (story 10).
