# 07: Full-width reading

**Epic:** [0003 Documents beside the chat on large screens](README.md)
**Owner:** Claude
**Status:** Todo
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
- [ ] Given an open pane, when choosing **Full width**, then the chat is gone, also for keyboard and screen readers, and the document has the whole window.
- [ ] Given full width, when choosing **Show chat** or pressing Escape, then the split view is back with the divider where it was, and the button has the focus.
- [ ] Given a document and chat scrolled to the middle, when going to full width and back, then both show the same lines as before.
- [ ] Given a chat at its end, when pi writes during full width and you go back, then the chat is at its end.
- [ ] Given full width, when pi asks a question, then the bar shows it within a second and a screen reader hears it, and the lines being read don't move. A tap leads to the question.
- [ ] Given that question is answered elsewhere, then the bar goes away and the lines don't move.
- [ ] Given another session needs you, when tapping the bar, then that session opens, and the documents close.
- [ ] Given full width, when the connection is lost, then the bar says "Reconnecting…", and it goes away once it is back. A question that was already waiting still shows instead.
- [ ] Given selected text in full width, when choosing **Cite**, then the split view is back and the quote is in the message.
- [ ] Given a running dictation, then the button is disabled.
- [ ] Given full width, when the window gets narrow, then the document is in the sheet. Wide again, the split view shows.

## Technical notes
- State in the documents store. Hide `#app` with `hidden`, so it leaves the focus order. `[hidden]` is `display: none` in `app.css`.
- **A hidden scroller has no size.** Check the transcript's scroll store (`transcript/scroll/scroll.svelte.ts`): its `ResizeObserver` and follow mode must survive a size of 0, and streaming must go on. The composer's observer sets `--composer-h` to 0 meanwhile.
- **The bar:** take the words from `Attention.svelte` and `connection/Banner.svelte` rather than copying them. Extend them, or move their logic to modules that both use.
- **Toasts** are centred over the chat with `--pane` (story 02). In full width there is no chat, so centre them over the document.
- `dictation.recording` says whether the microphone is on.
- The sprite has no fitting icon: add one for "full width" and one for the way back, as in `docs/ui.md` §2.5.
- Voice mode and sheets cover the window as usual. Afterwards, full width is still on.

## Testing
- **`live.mjs`:** scenario `fullWidth`: places, streaming meanwhile, a question that comes and goes (`ask`), another session's question, a lost connection, Cite, narrow and wide.
- **Shots** in `split`: full width, with the bar (question, another session, reconnecting), with a wide table. `--forced`, `--reduced`.
- `docs/ui.md` §4, `docs/design-principles.md` §2, `README.md`. A minor changeset.

## Out of scope
- The browser's own full-screen mode, and full width for the chat.
