# 04: Movable divider

**Epic:** [0003 Documents beside the chat on large screens](README.md)
**Owner:** Claude
**Status:** Todo
**Depends on:** 03
**Size:** M — a new component with pointer and keyboard control, and lines that wrap again while you drag

## User story
As a user, I want to decide how much room the document gets, so that wide tables or a long chat fit.

## Description
The line between chat and pane becomes a divider.
- **Pointer:** drag it with mouse, pen or finger. The line is 1 px, and a mouse can grab it 12 px wide along its whole height, without covering the chat's scroll bar. For touch, a small grip halfway up the line has a target of 44 × 44 px, so the rest of the line doesn't block text. The cursor shows that it moves sideways.
- **Limits:** the chat keeps at least 400 px, the document at least 420 px. The divider stops there.
- **Double click** goes back to half and half.
- **Keyboard:** it can be focused. ← and → move it by 24 px, Home and End go to the limits, Enter goes back to half and half.
- **Remembered** as a share of the window, not in pixels, so it fits other window sizes. The limits apply again whenever the window changes.
- **Your place** in chat and document stays while you drag, and a chat at its end stays there.
- Dragging doesn't select text.

## Acceptance criteria
- [ ] Given an open pane, when dragging the divider 100 px to the left, then the pane is 100 px wider and the chat 100 px narrower.
- [ ] Given a drag past a limit, then the chat has 400 px, or the document 420 px.
- [ ] Given a moved divider, when closing the pane or reloading the page and opening a document, then it has the same share of the window.
- [ ] Given a share that would break a limit in a smaller window of at least 1000 px, then the limit wins, and the larger window gets the remembered share again.
- [ ] Given a document and a chat scrolled to the middle, when dragging, then the text at the top of each view is within one line of the top after the drag.
- [ ] Given the focus on the divider, then the keys above work, and a screen reader reads its name and position.
- [ ] Given storage that is blocked or holds something broken, then the pane opens at half the width.
- [ ] Given a drag that the browser cancels, then the divider stays where it was last and nothing keeps following the pointer.
- [ ] Given a chat with 500 items, all of them loaded, and an open document, when dragging, then no frame takes longer than 50 ms.
- [ ] Given a touch screen, then the grip's target is at least 44 × 44 px, and text beside the line can still be selected.

## Technical notes
- `documents/pane/Divider.svelte`, `role="separator"` with `aria-orientation="vertical"`, `aria-valuenow`, `aria-valuemin`, `aria-valuemax` and a label.
- Pointer events with `setPointerCapture`, `touch-action: none`. Set `--pane` once a frame.
- **Too slow?** `--pane` is on the root element, and every step wraps the whole chat again. If the 50 ms aren't met, only move a line while dragging, and lay out once on release. Note in the story which way it was built.
- The limits are a function without a page in `documents/pane/width.ts`, with unit tests. At 1000 px the document can have 420 to 600 px.
- Remember it with `store` in `shared/storage.ts`, key `pi-mobile-document-width`.
- Keep the document's place with `place.ts` (story 03), and the chat's with what story 02 built.
- `position: fixed` elements follow `--pane` from story 02. The Cite button moves on `resize` and scroll only, so it needs to hear of the divider too. Story 06 mounts it in the pane as well.

## Testing
- **Unit:** limits, share to pixels, broken stored values.
- **`live.mjs`:** scenario `divider`: drag, limits, keyboard, places, reload, and the longest frame during a drag with 500 items. For that, use the fixture's `resume`, then `doc`: the session of `long` has no documents.
- **Shots** in `split`: at both limits, the divider focused, and the grip. `--forced`.
- `docs/ui.md` §4: the divider. A minor changeset.

## Out of scope
- Closing the pane by dragging it to the edge.
