# 06: Transcript

**Epic:** [0002 Move the UI to Svelte](README.md)
**Owner:** Claude
**Status:** Todo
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
- [ ] Given an opened tool step or thinking block, when other items arrive, then it stays open.
- [ ] Given text selected in a finished message, when new items arrive, then the selection stays.
- [ ] Given you scrolled up, when new content arrives, then the position doesn't move. At the end, the transcript follows.
- [ ] Given Load earlier messages, when tapped, then what's on screen stays in place.
- [ ] Given a session switch or a reset, when it happens, then no item of the old session stays.
- [ ] Given a failed tool step, when shown, then it is open.
- [ ] Given the fixture's `long` session, when opening it and loading all earlier messages, then `perf.mjs` shows at most 10 % more script time than before.
- [ ] `data-ts`, item IDs, class names and ARIA attributes are unchanged. The comparison shows no unlisted changes.

## Technical notes
- **`{@html}` replaces its content when the value changes, which loses the selection and open sections.** Render each finished message's Markdown once, and key items so they are never rebuilt.
- Live items get temporary IDs until a reload. A user message must also be found by `ts` (`findUserMessage`).
- `mdNode` makes `pre` and `table` focusable. Do it in one Svelte action in `shared/markdown/`, because stories 07, 10 and 12 reuse it.
- `view` stays raw (story 02), so give the item list its own field in the transcript store.
- `shared/markdown/md.ts` escapes everything first. It stays the only source of `{@html}` in the app. Say so in `docs/ui.md`.
- Noticed in story 02 (read in the code, not tested, older than this epic): opening a session the phone doesn't know yet, e.g. from a notification, puts it on screen, but nothing loads it when its info arrives. Check it while moving the transcript.

## Testing
- Shots `app`, both themes and widths, with `--forced`.
- With `npm run ui`: `long`, `renew`, `compact`, `compact fail`, `slow`, `doc`.
- Browser tests in a new file, `test/ui/live.mjs`: the selection and an open tool step while new items arrive, and the scroll position after Load earlier messages. Run it in the CI job `shots`.

## Out of scope
- Streaming text and running tools (story 07).
- The Cite button and your message's actions (story 10).
