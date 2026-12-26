# 06: Cite from documents

**Epic:** [0003 Documents beside the chat on large screens](README.md)
**Owner:** Claude
**Status:** Todo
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
- [ ] Given selected text in the pane, when choosing **Cite**, then the message has the file's path and the quote at its end, the cursor is below, and the pane is still open.
- [ ] Given a text already in the message box, when citing, then it stays, with a blank line before the quote.
- [ ] Given selected text in the sheet at 390 px, when choosing **Cite**, then the sheet closes and the quote is in the message.
- [ ] Given a selection at the bottom, at the right edge or under "Updated · Show latest", then the button is fully visible, inside the document's frame and covers neither the selection nor that button.
- [ ] Given the document scrolls, then the button moves with the selection and hides once that is out of view.
- [ ] Given a selection in a document whose session has left, then no button shows.
- [ ] Given the button shows, when changing the tab or choosing **Show latest**, then it is gone.
- [ ] Given the button shows, when moving the divider by keyboard, then it is beside the selection again.
- [ ] Given a selection from the chat into the document, then no button shows.
- [ ] Given a draft is open, when choosing **Cite**, then a toast says why not, and nothing else changes.
- [ ] Citing from the transcript works as before.

## Technical notes
- **One component, mounted once per frame:** in the chat, the pane and the document sheet. Today `transcript/cite/Cite.svelte` has the scroller, the arrows and the chip built in, and hides while any sheet is open. Make them props: the area, its covers, and whether it can be used. Each one shows only for a selection within its own area, so there is never more than one button.
- **IDs:** only the chat's button keeps `#citeBtn`, which the tests use. The others have only the class.
- As two features use it then, move `cite/` to `shared/cite/`. Its tests are in `test/cite.test.ts`.
- **Layers:** `.cite-btn` has `z-index: 3`, the sheet 10. In the sheet it has to be above it, but below toasts (20). Being inside the dialog also makes it reachable for screen readers, as `aria-modal` hides the rest. `.cite-btn` is `position: fixed`, and the panel's `up` animation uses a transform, so check where it lands while the sheet slides in.
- **iOS:** the text field gets the focus only within the tap. `sheets.close` draws at once and gives the focus back to its opener, so close first, then cite, in the same handler.
- `composer.cite(text)` gets an optional source. `appendQuote` in `cite.ts` puts it before the quote. A document in the session's own folder has only its name.
- `cite` returns nothing today. The sheet needs to know whether it worked, before it closes.
- Text in tables and code is selected as in the transcript: `clean` in `cite.ts`.

## Testing
- **Unit** in `test/cite.test.ts`: the source line, positions inside a frame that doesn't start at the window's left edge, and clear of a cover at the top.
- **`live.mjs`:** scenario `citingDocuments`, at 1280 and 390 px. The scenario `citing` stays green.
- **Shots:** in `split` and in `messages`, the button in pane and sheet.
- `docs/ui.md` §4 and `README.md`. A minor changeset.

## Out of scope
- Comments that stay in the document, and citing several places at once.
