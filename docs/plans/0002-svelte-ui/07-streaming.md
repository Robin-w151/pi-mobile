# 07: Streaming and running tools

**Epic:** [0002 Move the UI to Svelte](README.md)
**Owner:** Claude
**Status:** Done
**Depends on:** 06
**Size:** L — the highest risk of the epic: many updates a second while you read, select and scroll

## User story
As the user, I want to read, select and scroll while pi is still writing, without anything jumping or closing.

## Description
Move the live part of the transcript: `scheduleStreamRender`, `renderStream`, `toolStart`, `toolUpdate`, `toolEnd`, `renderCompacting` and the live area. It goes in `web/src/lib/transcript/live/`.

Keep today's method, which works:
- Updates are collected for 80 ms.
- Only blocks whose text grew are drawn again.
- Thinking is plain text that is only added to, and only while it is open.
- When the message is finished, it becomes a normal transcript item, and what was open stays open.

## Acceptance criteria
- [x] Given a streaming answer with several blocks, when text is selected in a finished block, then the selection stays while the last block grows.
- [x] Given an open thinking block that streams, when text arrives, then it stays open, and it is still open in the finished message.
- [x] Given a collapsed thinking block, when it streams, then nothing is drawn for it.
- [x] Given a running tool that you opened, when its output grows or it ends, then it stays open.
- [x] Given a reset or session switch during streaming, when it happens, then the live area is empty and later events of the old message are ignored.
- [x] Given you open a session that is already streaming, when it loads, then the text so far shows and continues.
- [x] Given the `think` scenario of the fixture, when measured with `perf.mjs` before and after, then the time spent in scripts isn't more than 10 % higher.
- [x] The comparison shows no unlisted changes.

## Technical notes
- Update the growing block through a Svelte action or attachment that changes the element directly. Don't pass each new text through a `$state` field.
- Items move from live to finished. If both use the same key and component, the element survives. This is the cleanest way to keep open sections and selections.
- Note both numbers from `perf.mjs` in the pull request.
- From story 06: once Svelte owns the stream, remove the `opened` hook. The seams are under "As built" in 06-transcript.md.

### As built (for stories 08, 10, 13 and 14)
- **One owner:** old code draws nothing in `#scroller` any more. The hooks `drawn` and `opened` are gone. Left are `cleared`, `loaded`, `event`, `moved` and `sessionsChanged`, for the composer and questions (08), and for Cite and the old sheets (10).
- **The message pi is writing** is an entry of the list, a `LiveMessage` (`live/live.svelte.ts`), and stays that entry when it is finished. So its elements stay too, except the words of thinking (formatted at the end) and the row of a tool call (a `ToolStep` takes its place, with what you opened). A message that was loaded is still an `AssistantMessage`.
- **Its text isn't reactive.** The store collects events for 80 ms, then calls `draw()`, `flushSync()`, `hooks.event()` and `scroll.follow()`. For story 08: the work bar's text comes from `transcript.phase`, which is reactive, so `event` without an argument can go.
- **Tools without a step in the list** are `transcript.stepless`, drawn in `#liveTools`. The same `Step` moves into the list when the tool ends. The line while pi compacts is `live/Compacting.svelte`.
- **Events of an old message:** text for a message that isn't on screen is ignored, and so is the finished message when its text went with a reset. pi itself says nothing more about a message after a reset (`reset()` in `src/bridge.ts`).
- **Changed on purpose:** a success closes a running tool, as before, but not one you opened yourself. An open tool call no longer closes while pi writes its arguments, and what was open or selected survives the end of the message.
- **Fixture:** `turn` streams several blocks and runs a tool until `turn end` or `turn fail`. Snapshots now contain what is being written and which tools run, as pi's do.
- **`shots.mjs`:** the check for a finger on text that is redrawn puts the element back afterwards. Before, it relied on old code looking the element up again.
- **Script time, median before → after:** `think` 141 → 125 ms (another run: 117 → 115 ms), `write` 338 → 328 ms (other runs: +7 %, −7 %; the same build twice: −8 %), `open` 336 → 336 ms, `long` 830 → 821 ms.

## Testing
- Browser tests for the first four criteria in `test/ui/live.mjs`, with the fixture's `work`, `think` and `done`.
- Shots `app`, with `--reduced`.

## Out of scope
- Changing how text is grouped or how often it updates.
