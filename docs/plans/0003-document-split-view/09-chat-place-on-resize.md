# 09: The chat keeps its place when the window changes

**Epic:** [0003 Documents beside the chat on large screens](README.md)
**Owner:** Claude
**Status:** Done
**Depends on:** 07
**Size:** M — little code, but in the chat's scrolling, which also changes while pi writes and after resets

## User story
As a user who rotates the tablet or phone, or resizes the window, I want the chat to stay where I was reading, as documents do.

## Description
When the window's width changes, the lines of the chat wrap differently, and the text you read moves away. In the middle of a very long paragraph it moved by 170 to 240 px. Documents already keep their place (story 05), and goal G7 promises the same for the chat.

After a change of the window's width, at any size and with or without a document open:
- The text at the top of the chat is still within one line of the top.
- A chat at its end is still at its end, also while pi writes.
- Changing back brings back the old place.

## Acceptance criteria
- [x] Given a chat scrolled to the middle of a paragraph longer than the screen, when the window goes from 1280 to 800 px or from 390 to 844 px, then the text at the top is within one line of the top, with and without the browser's scroll anchoring.
- [x] Given the same, when the window goes back to its old width without scrolling in between, then the text is within 2 px of where it was.
- [x] Given an open document that moves between pane and sheet, when the window crosses 1000 px, then the chat keeps its place too, both ways.
- [x] Given a chat at its end, also while pi writes, when the width changes, then it is still at its end.
- [x] Given you read further up while pi writes, when the width changes, then the text you read stays, and the chat doesn't jump to the end.
- [x] Given a change of the width, when the transcript loads again (`/new`, a reconnect), then the rules for that are as before.
- [x] Given only the height changes, as with the on-screen keyboard, then everything is as before.
- [x] Opening, closing and moving the pane, and full width, keep the chat's place as before.
- [x] Scrolling and streaming cost at most 10 % more (`perf.mjs`, scenarios `write` and `long`).

## Technical notes
- **When `resize` or `matchMedia` fires, the page is already laid out at the new width**, so what is at the top then isn't what you read. `Reader` in `documents/reader.svelte.ts` notes the place while you scroll, at most every 100 ms, with the width it was at, and goes back to that at another width. `transcript/scroll/scroll.svelte.ts` does the same (`note`, `goBack`).
- **The chat changes under you**, unlike a document: pi writes, steps open and close, items arrive, earlier messages load, and a reset replaces every element. A place that was noted before such a change must not pull the view back. The note is a `Range`, only good while its elements stay (`Kept` in `shared/place.ts`; `keep`, `moved` and `goBack` replaced `noteTop` and `keepTop`). Whenever something may have moved, the note follows its text at once, which reads one rectangle, and at most every 100 ms the text at the top is looked for again. So it is never out of date. Whatever scrolls the chat from code to somewhere else drops it.
- `rewrap` measures too late for `narrow()` and `widen()` of the documents store. `hide` and `show` (full width) already keep a place over a time without a size: the two must fit together, also when the window changes in full width.
- **The message box** gets its height anew when the window changes its width (`attach` in `composer.svelte.ts`). That was missing before the epic too.
- The scroller already has a `ResizeObserver` in `attach`. A scroll event can come before it at the new width, or after the view went back: neither changes whether the chat follows its end. So at the end of a text that got shorter, the old width brings back the old place. But once something new comes there, it is followed (`ended`): at first it wasn't, and pi's answer ran off the screen, as there is nothing to scroll and no arrow at the end. Found in the code review.
- **From 752 px on the chat's text is as wide as it gets** (`--measure`), so without a pane only changes below that wrap its lines anew.
- Measuring the text at the top reads the layout, so not on every scroll event, and not at all while the chat follows its end.

## Testing
- **`live.mjs`:** a scenario `resizing` for the criteria above, and `rotate` checks the chat as well.
- `docs/ui.md`, where it describes scrolling. A patch changeset.

## Out of scope
- Steps and tables that scroll by themselves.
