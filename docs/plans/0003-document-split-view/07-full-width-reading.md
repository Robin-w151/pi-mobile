# 07: Full-width reading

**Epic:** [0003 Documents beside the chat on large screens](README.md)
**Owner:** Claude
**Status:** Done
**Depends on:** 05, 06
**Size:** M — a small layout change, but what the chat must still tell you needs a new bar and rules

## User story
As a user with a long document, I want it to take the full width for a while, so that I can read without distraction and still notice when pi needs me.

## Description
A button in the pane's head, before the ✕, hides the chat and gives the document the whole window.
- Its label is **Full width**, and **Show chat** while it is on.
- The text stays at `--measure` (720 px) and is centred. Tables and code blocks may use up to 1100 px.
- Tabs, Contents, ⋯ and "Updated · Show latest" work as before. Changing tabs stays in full width.
- Your place in document and chat stays, both ways.

**Back to the split view**
- **Show chat**, or Escape.
- **Cite**, because the message box is there.
- Closing the last document.
- A window narrower than 1000 px. When it is wide again, the split view shows.
- Opening the pane again always starts in the split view.

**What needs you comes first** (`docs/design-principles.md` §2). While the chat is hidden, a bar at the top of the document says what waits:
- pi asks something in this session: "pi asks: Allow file change?". A tap goes back to the split view and to the question.
- Other sessions need you: the same words and the same action as the attention bar.
- The session's computer can't be reached: "Reconnecting…", with the banner's words. Nothing happens on a tap.
- If several are true, the first in this list shows.

The bar pushes the text down, so scroll by the same height: the lines you read stay where they are.

**Not while you dictate.** The button is disabled while the microphone records, because the recorder would be hidden. Its title says "Finish your dictation first".

## Acceptance criteria
- [x] Given an open pane, when choosing **Full width**, then the chat is gone, also for keyboard and screen readers, and the document has the whole window.
- [x] Given full width, when choosing **Show chat** or pressing Escape, then the split view is back with the divider where it was, and the button has the focus.
- [x] Given a document and chat scrolled to the middle, when going to full width and back, then both show the same lines as before.
- [x] Given a chat at its end, when pi writes during full width and you go back, then the chat is at its end.
- [x] Given full width, when pi asks a question, then the bar shows it within a second and a screen reader hears it, and the lines being read don't move. A tap leads to the question.
- [x] Given that question is answered elsewhere, then the bar goes away and the lines don't move.
- [x] Given another session needs you, when tapping the bar, then that session opens, and the documents close.
- [x] Given full width, when the connection is lost, then the bar says "Reconnecting…", and it goes away once it is back. A question that was already waiting still shows instead.
- [x] Given selected text in full width, when choosing **Cite**, then the split view is back and the quote is in the message.
- [x] Given a running dictation, then the button is disabled.
- [x] Given full width, when the window gets narrow, then the document is in the sheet. Wide again, the split view shows.

## Technical notes
- **Store:** `full`, `fill()` and `showChat(to?)` of the documents store. `width` stays what the pane takes beside the chat; `Pane.svelte` writes the whole window's width to `--pane` meanwhile. Every change goes through `draw`, which drops `full` whenever no document is in the pane: closed, narrow or another session. So unlike story 05 expected, it doesn't survive a narrow window.
- **The hidden chat:** `#app` gets `hidden`. Its scroller has no size then, so the transcript's scroll store has `hide(draw)` and `show(draw)`. In between, what would scroll it (following the end, a reconnect, a compaction) is only remembered, and done once it shows. The place is the text at the top (`noteTop` in `documents/place.ts`), or the message if the transcript loaded again.
- **The bar** is `documents/pane/Waiting.svelte`. For other sessions it draws `Attention.svelte` itself. The banner's words are `reconnecting` of the connection store now, which the chip uses too.
- **Lines that stay:** the bar is in `.doc-frame`, and `Document.svelte` hears of it through `above`. At a text's very end the browser scrolls by itself as soon as the bar goes, so the pane calls `hold()` before.
- **Escape** also works when nothing has the focus (Safari doesn't focus a button you click), but not under a sheet, an image or voice mode.
- **The microphone** may come on after you chose full width, while the browser still asks for it. Then the chat comes back.
- **Tables and code** grow to both sides from the text's column. Code inside a list keeps the text's width.
- **Toasts** are centred over the document (`.workspace.full ~ .toasts`).
- Icons: `widen` and `split`.
- Voice mode and sheets cover the window as usual. Afterwards, full width is still on.

## Testing
- **`live.mjs`:** scenario `fullWidth`: places, streaming meanwhile, a question that comes and goes (`ask`), another session's question, a lost connection, Cite, narrow and wide.
- **Shots** in `split`: full width, with the bar (question, another session, reconnecting), with a wide table. `--forced`, `--reduced`.
- `docs/ui.md` §4, `docs/design-principles.md` §2, `README.md`. A minor changeset.

## Out of scope
- The browser's own full-screen mode, and full width for the chat.
