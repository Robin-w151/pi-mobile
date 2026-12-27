# 06: Cite from documents

**Epic:** [0003 Documents beside the chat on large screens](README.md)
**Owner:** Claude
**Status:** Done
**Depends on:** 04
**Size:** M — extends an existing feature to a second place, with its own scrolling and covers

## User story
As a user reading a plan, I want to select a sentence and quote it in my message, so that pi knows exactly what I mean.

## Description
Selecting text in a document shows the same **Cite** button as in the transcript. A tap adds the text as a quote at the end of your message, with the cursor below it.

**In the pane**
- The button stays inside the pane, below the selection or above it when there is no room, and clear of "Updated · Show latest".
- The pane stays open, and the text field gets the focus.

**In the sheet, on phones and narrow windows**
- The button shows over the sheet. A tap closes the sheet, so you see the quote and can write.

**In both**
- The quote names the file, because pi can't tell where it is from. The first line is `From docs/plans/rounding.md:`, then a blank line and the quote.
- You can't cite when your message can't go to the document's session: it left, or another one is on screen. Then the button doesn't show.
- With a dictation draft open, the toast says what to do, as in the transcript. The sheet stays open then.
- Text selected across chat and document can't be cited.
- The button goes away when the text does: another tab, **Show latest**, or the document closes. It follows the selection while the divider moves.
- Copying and the device's own menu work as before.

## Acceptance criteria
- [x] Given selected text in the pane, when choosing **Cite**, then the message has the file's path and the quote at its end, the cursor is below, and the pane is still open.
- [x] Given a text already in the message box, when citing, then it stays, with a blank line before the quote.
- [x] Given selected text in the sheet at 390 px, when choosing **Cite**, then the sheet closes and the quote is in the message.
- [x] Given a selection at the bottom, at the right edge or under "Updated · Show latest", then the button is fully visible, inside the document's frame and covers neither the selection nor that button.
- [x] Given the document scrolls, then the button moves with the selection and hides once that is out of view.
- [x] Given a selection in a document whose session has left, then no button shows.
- [x] Given the button shows, when changing the tab or choosing **Show latest**, then it is gone.
- [x] Given the button shows, when moving the divider by keyboard, then it is beside the selection again.
- [x] Given a selection from the chat into the document, then no button shows.
- [x] Given a draft is open, when choosing **Cite**, then a toast says why not, and nothing else changes.
- [x] Citing from the transcript works as before.

## Technical notes
- **One component, mounted twice:** `shared/cite/Cite.svelte` knows no store. Its props say what scrolls the text (`area`), whether it can be used, what the area shows, how to hear that the text moved (`follow`), what lies over it and what happens on a tap. `transcript/CiteTranscript.svelte` fills them in for the chat, `documents/CiteDocument.svelte` for a document. The second is in `Document.svelte`, so pane and sheet have it. Each one shows only for a selection within its own area, so there is never more than one button.
- **IDs:** only the chat's button keeps `#citeBtn`, which the tests use. The others have only the class.
- `cite/` moved to `shared/cite/`. Its tests are in `test/cite.test.ts`.
- **Position:** in a document the button is `position: absolute` in `.doc-read`, not `fixed`. So it goes with the frame, also while the sheet slides in, and it is above the sheet (10) and below toasts (20) without a `z-index` of its own.
- **Moving:** a `ResizeObserver` on the document's body and text hears of the divider, the window, the note above the text and images that load late, so nothing has to follow `documents.width`. Scrolling is heard in the capture phase, also from tables and code that scroll by themselves.
- **What a tap does** is decided in one place, `cite(reader, text)` of the documents store: first the check, then the sheet closes, then the quote. **Story 07:** going back to the split view belongs there too, between check and quote, next to the line that closes the sheet.
- **iOS:** the text field gets the focus only within the tap. `sheets.close` draws at once and gives the focus back to its opener, so the sheet closes first, then it cites, in the same handler. Not tested on a device.
- `composer.canCite()` says whether a quote can go into the field, and shows the toast if a draft is open. So the sheet knows it before it closes, and `cite` still returns nothing.
- `composer.cite(text, source)` names the file. `appendQuote` in `cite.ts` puts it before the quote. The path is `pathOf` in `documents/reading.ts`: a document in the session's own folder has only its name.
- **No button** while the session is closing, as Send refuses then. While its computer can't be reached for a moment it stays, as in the chat: the quote waits in the message box.
- **Three clicks on the last paragraph** select up to the start of the button below the document, so the selection ended outside it. `selectedIn` in `selection.ts` cuts it off where nothing after the text is selected. The chat had the same problem.
- Text in tables and code is selected as in the transcript: `clean` in `cite.ts`.

## Testing
- **Unit** in `test/cite.test.ts`: the source line, positions inside a frame that doesn't start at the window's left edge, and clear of a cover at the top.
- **`live.mjs`:** scenario `citingDocuments`, at 1280 and 390 px. The scenario `citing` stays green.
- **Shots:** in `split` and in `messages`, the button in pane and sheet.
- `docs/ui.md` §4 and `README.md`. A minor changeset.

## Out of scope
- Comments that stay in the document, and citing several places at once.
