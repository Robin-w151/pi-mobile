# 05: Resize and rotate

**Epic:** [0003 Documents beside the chat on large screens](README.md)
**Owner:** Claude
**Status:** Todo
**Depends on:** 03
**Size:** M — little code, but several states that meet: sheet, tabs, other sheets, voice mode

## User story
As a tablet user, I want my documents to stay open when I rotate the tablet or resize the window, so that I can go on reading at the same place.

## Description
When the window crosses 1000 px, the open document moves between pane and sheet, with the same text, the same offered version and the same place.

**Getting narrow**
- The document on screen opens in the sheet. The other tabs wait.
- If another sheet, voice mode or an image is open, nothing opens over or instead of it. All tabs wait.
- If the message box, a question's field or a draft's text has the focus, or the microphone records, all tabs wait too: a sheet would cover what you write or say. The focus stays where it is. (Decided by the user.)
- Closing the document sheet, or going from it to **All documents**, closes the waiting tabs too.

**Getting wide**
- An open document sheet closes, and its document is in the pane, with the waiting tabs in their old order.
- If no document sheet is open but tabs wait, the pane comes back.
- A document whose session isn't on screen any more stays in the sheet. This can happen when its session left while you read.

**Opening a document while tabs wait** in a narrow window adds it to them and shows it in the sheet.

A session switch closes waiting tabs as well. As before, a document sheet itself stays when its session leaves.

## Acceptance criteria
- [ ] Given two tabs, when the window goes from 1280 to 800 px, then the active document is in the sheet, with the text at the top of its view within one line of the top. Back at 1280 px, both tabs are there, with the same one on screen.
- [ ] Given a document opened in the sheet at 800 px, when the window gets 1280 px wide, then the sheet is gone and the pane shows the document at the same place.
- [ ] Given a newer version is offered, when the window crosses 1000 px, then it is still offered and the text hasn't changed.
- [ ] Given two tabs and the menu open, when the window gets narrow, then the menu stays open and no document sheet appears. When the window gets wide again, then the pane is back.
- [ ] Given two tabs and the focus in the message box, when the window gets narrow, then no sheet opens, and text, cursor and focus stay. When it gets wide again, then the pane is back and the focus is still in the message box.
- [ ] Given two tabs and a running dictation, when the window gets narrow, then no sheet opens and the recording goes on.
- [ ] Given the document sheet after getting narrow, when closing it and making the window wide, then no pane opens.
- [ ] Given waiting tabs, when another session comes on screen, then they are gone.
- [ ] Given the focus in the document, when it moves, then the focus is in the document's new frame.
- [ ] Given the window crosses 1000 px several times quickly, then there is one document view, and no error in the console.
- [ ] Given a tablet with the on-screen keyboard up, when it opens or closes without rotating, then the pane stays.

## Technical notes
- **Do it in the listener of `matchMedia`, not in an effect:** `sheets.open` and `sheets.close` draw at once with `flushSync` (`shared/sheet/sheet.svelte.ts`).
- **`sheet.onGone`** also fires when the store itself closes the sheet to move the document. Tell the two apart, or getting wide would close the tabs.
- **Use the sheet's own `isOpen` and `close`**, never `close()` of the store.
- **Place:** `place.ts` from story 03, as the lines wrap differently.
- **What is going on** comes from the stores: `sheets.current`, `images.viewing`, `voiceMode.view`, `dictation.recording`. For the focus, look at `document.activeElement` outside the pane.
- **Focus:** a sheet gives it back to its opener when it closes. Move it into the pane after that.

## Testing
- **`live.mjs`:** scenario `rotate` with `page.setViewport`, for every criterion above. For the keyboard, change only the window's height, and set `html.kb` and `--kb`.
- **Shots** in `split`: 1180 × 820 and 820 × 1180, the two directions of an iPad.
- Describe the rules in `docs/ui.md` §4, and add them to the row "Documents". A patch changeset.

## Out of scope
- Tabs in the sheet.
