# 09: The chat keeps its place when the window changes

**Epic:** [0003 Documents beside the chat on large screens](README.md)
**Owner:** Claude
**Status:** Todo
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
- [ ] Given a chat scrolled to the middle of a paragraph longer than the screen, when the window goes from 1280 to 800 px or from 390 to 844 px, then the text at the top is within one line of the top, with and without the browser's scroll anchoring.
- [ ] Given the same, when the window goes back to its old width without scrolling in between, then the text is within 2 px of where it was.
- [ ] Given an open document that moves between pane and sheet, when the window crosses 1000 px, then the chat keeps its place too, both ways.
- [ ] Given a chat at its end, also while pi writes, when the width changes, then it is still at its end.
- [ ] Given you read further up while pi writes, when the width changes, then the text you read stays, and the chat doesn't jump to the end.
- [ ] Given a change of the width, when the transcript loads again (`/new`, a reconnect), then the rules for that are as before.
- [ ] Given only the height changes, as with the on-screen keyboard, then everything is as before.
- [ ] Opening, closing and moving the pane, and full width, keep the chat's place as before.
- [ ] Scrolling and streaming cost at most 10 % more (`perf.mjs`, scenarios `write` and `long`).

## Technical notes
- **When `resize` or `matchMedia` fires, the page is already laid out at the new width**, so what is at the top then isn't what you read. `Reader` in `documents/reader.svelte.ts` notes the place while you scroll, at most every 100 ms, with the width it was at, and goes back to that at another width. Do the same in `transcript/scroll/scroll.svelte.ts`.
- **The chat changes under you**, unlike a document: pi writes, steps open and close, items arrive, earlier messages load, and a reset replaces every element. A place that was noted before such a change must not pull the view back. `noteTop` and `keepTop` in `documents/place.ts` hold a `Range`, which is only good while its elements stay.
- `rewrap` measures too late for `narrow()` and `widen()` of the documents store. `hide` and `show` (full width) already keep a place over a time without a size: the two must fit together, also when the window changes in full width.
- The scroller already has a `ResizeObserver` in `attach`.
- Measuring the text at the top reads the layout, so not on every scroll event, and not at all while the chat follows its end.

## Testing
- **`live.mjs`:** a scenario `resizing` for the criteria above, and `rotate` checks the chat as well.
- `docs/ui.md`, where it describes scrolling. A patch changeset.

## Out of scope
- Steps and tables that scroll by themselves.
