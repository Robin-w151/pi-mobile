# 04: Sheet system and shared rows

**Epic:** [0002 Move the UI to Svelte](README.md)
**Owner:** Claude
**Status:** Done
**Depends on:** 03
**Size:** M — one central component with strict focus rules, used by both old and new code

## User story
As the maintainer, I want one sheet component that shows both old and new content, so that sheets can move one by one.

## Description
Replace `#sheet` and its helpers with components in `web/src/lib/shared/sheet/`:

- `Sheet.svelte` with the behaviour of `openSheet` and `closeSheet`: title and subtitle, `cls`, `focusSel`, `focusTitle`, `unprompted`, closing by backdrop, grip, × and Escape, focus back to the opener, one sheet at a time, and `sheetGone` when it closes or is replaced.
- `Group.svelte`, `Section.svelte`, `Row.svelte` with the same options as `group`, `section`, `row`.
- `Segmented.svelte`, `Chips.svelte`, `Field.svelte` for the patterns in `docs/ui.md` §4.
- `sheet.svelte.ts`: the sheet store. It knows which sheet is open, and has the actions `open` and `close`. The layout creates it together with the toasts store, before the connection store.

New code opens a component with the store's `open`. `openSheet(build, options)` keeps working for old code and calls the same action: `build` fills an empty element that Svelte doesn't touch.

A Svelte sheet reads the stores directly, so it stays true while open. It doesn't need `liveSheet`, which stays for old sheets.

## Acceptance criteria
- [x] Given an old sheet, when opened through the new system, then it looks and behaves as before.
- [x] Given a sheet opened by a button, when closed in any way, then focus returns to that button.
- [x] Given a sheet that opens by itself, when it opens, then focus is on its title.
- [x] Given a sheet that is replaced by another, when that happens, then the first one's clean-up runs once.
- [x] Given a request that ends after its sheet was closed or replaced, when it ends, then the sheet now open stays open.
- [x] Given only a keyboard, when using a sheet, then every row and button is reachable, and Escape closes it.
- [x] The comparison shows no unlisted changes, in every flow.

## Technical notes
- Rows and the × button use `Icon.svelte` from story 03.
- Draw the title in the same position in the page as today, because `first?.focus()` and the shots depend on the order.
- `placeCite()` runs when a sheet opens or closes. Call it through a hook until story 10.
- Focus must move after Svelte has updated the page (`await tick()`). iOS only raises the keyboard inside the user's tap, so check that a field focused after `tick()` still does so. If not, focus synchronously with `flushSync`.

**As built** (what differs from or adds to the plan; each interface is documented in its file)
- **Order in the page:** toasts, sheet, connection, … The store is `getSheetStore()`, in old code `sheets` of `stores`.
- **`open(Component, props, options)`** returns the opened sheet, and its content gets the same object as the prop `sheet`: `isOpen`, `close()` (only this one) and `onGone(listener)`, which replaces `sheetGone`. After an `await`, use this one, not the store's `close`. `title` and `subtitle` can be functions, so they stay true.
- **Focus moves inside the tap.** `open` and `close` call `flushSync`, so there is no `tick()` to test on the phone: the sheet is drawn and focused before `open` returns, as before. Don't call them in an effect. A field that should raise the keyboard goes in `focusSel`, because `Sheet.svelte` moves the focus after the content's own effects.
- **Old sheets:** `openSheet` opens `legacy/OldSheet.svelte`, whose element `.sheet-old` has `display: contents`, so its children lie in `#sheetBody` as before. The rules for `.sheet-panel.col` name both. Story 14 deletes both, and `setSubtitle`, which only the old document sheet uses.
- The content leaves the page when the sheet closes. Before, it stayed there hidden.
- **Escape** is handled on the window, after the document's listeners. What is open over or in a sheet calls `preventDefault()` to keep the sheet open, as the image viewer does. Story 06 must keep that.
- `sheets.setHooks({ changed })` calls `placeCite` until story 10.
- `Segmented` and `Chips` have `label`, `options`, `value` and `onselect` (called also for the option already chosen). `Row` passes other attributes on, e.g. `aria-pressed` or `disabled`.
- Header, attention bar and offer still open old sheets through their callbacks (stories 05 and 11).
- **Fixed on the way:** a late answer closed or replaced a sheet opened meanwhile (rename, close session, start pi, model, thinking, devices, pairing link, voices, pairing, offers). Escape in the voice settings also ended voice mode.

## Testing
- All shot flows, since every flow uses sheets.
- A keyboard-only pass through the menu and a form sheet.

## Out of scope
- Moving the content of any sheet (stories 05 and 10 to 13).
