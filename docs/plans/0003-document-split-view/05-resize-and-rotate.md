# 05: Resize and rotate

**Epic:** [0003 Documents beside the chat on large screens](README.md)
**Owner:** Claude
**Status:** Done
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
- [x] Given two tabs, when the window goes from 1280 to 800 px, then the active document is in the sheet, with the text at the top of its view within one line of the top. Back at 1280 px, both tabs are there, with the same one on screen.
- [x] Given a document opened in the sheet at 800 px, when the window gets 1280 px wide, then the sheet is gone and the pane shows the document at the same place.
- [x] Given a newer version is offered, when the window crosses 1000 px, then it is still offered and the text hasn't changed.
- [x] Given two tabs and the menu open, when the window gets narrow, then the menu stays open and no document sheet appears. When the window gets wide again, then the pane is back.
- [x] Given two tabs and the focus in the message box, when the window gets narrow, then no sheet opens, and text, cursor and focus stay. When it gets wide again, then the pane is back and the focus is still in the message box.
- [x] Given two tabs and a running dictation, when the window gets narrow, then no sheet opens and the recording goes on.
- [x] Given the document sheet after getting narrow, when closing it and making the window wide, then no pane opens.
- [x] Given waiting tabs, when another session comes on screen, then they are gone.
- [x] Given the focus in the document, when it moves, then the focus is in the document's new frame.
- [x] Given the window crosses 1000 px several times quickly, then there is one document view, and no error in the console.
- [x] Given a tablet with the on-screen keyboard up, when it opens or closes without rotating, then the pane stays.

## Technical notes
- **In the listener of `matchMedia`, not in an effect:** `sheets.open` and `sheets.close` draw at once with `flushSync` (`shared/sheet/sheet.svelte.ts`). `widen` and `narrow` of the documents store do it.
- **Store:** its interface is the same as before. `tabs` are the open documents, also while they wait or one is in the sheet; `current` is still only what is in the pane, so null on a narrow window. Private: `front` (the tab you read, or would) and `sheet` (the document's sheet with its reader). A document opened in a narrow window is a tab too, unless its session isn't on screen. Every change goes through `draw(front, tabs, wide)`. For full width (story 07): `narrow` and `widen` don't touch what the store holds beside the tabs, so it survives; drop it where `front` becomes null.
- **`sheet.onGone`** also fires when the store itself closes or replaces the sheet. So the store forgets `sheet` first when it moves a document: then `onGone` does nothing. Any other end of the sheet closes the tabs, also a sheet that opens by itself, such as an offer.
- **The same `Reader` moves** between the frames, so text, offered version and place go with it.
- **Place:** when `matchMedia` or `resize` fires, the page is already laid out at the new width, and what is at the top isn't what you read any more. So the `Reader` notes the place while you scroll, at most every 100 ms, with the width it was at. At another width it doesn't measure again, but goes back to what it noted. It keeps the place until you scroll, so several changes don't add up. A `ResizeObserver` does the same when the window changes without crossing 1000 px, and `rewrap` for the divider.
- **The chat's place** is kept when the pane comes or goes, but not when the window's width changes, also below 1000 px: `transcript.scroll.rewrap` measures too late then. That was so before the pane.
- **What is going on** comes from the stores: `sheets.current`, `images.viewing`, `voiceMode.view`, `dictation.recording`. For the focus: any focused `input` or `textarea`, as the pane has none.
- **Focus:** a sheet gives it back to its opener when it closes. It moves to the tab after that, and before the sheet opens it goes back to what opened the document, so closing the sheet ends there.

## Testing
- **`live.mjs`:** scenario `rotate` with `page.setViewport`, for every criterion above, also with an image, voice mode and a question's field. For the keyboard, change only the window's height, and set `html.kb` and `--kb`.
- **Shots** in `split`: 1180 × 820 and 820 × 1180, the two directions of an iPad, and turned back.
- Describe the rules in `docs/ui.md` §4, and add them to the row "Documents". A patch changeset.

## Out of scope
- Tabs in the sheet.
