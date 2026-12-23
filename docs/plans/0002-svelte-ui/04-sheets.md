# 04: Sheet system and shared rows

**Epic:** [0002 Move the UI to Svelte](README.md)
**Owner:** Claude
**Status:** Todo
**Depends on:** 03
**Size:** M — one central component with strict focus rules, used by both old and new code

## User story
As the maintainer, I want one sheet component that shows both old and new content, so that sheets can move one by one.

## Description
Replace `#sheet` and its helpers with components in `web/src/lib/shared/sheet/`:

- `Sheet.svelte` with the behaviour of `openSheet` and `closeSheet`: title and subtitle, `cls`, `focusSel`, `focusTitle`, `unprompted`, closing by backdrop, grip, × and Escape, focus back to the opener, one sheet at a time, and `sheetGone` when it closes or is replaced.
- `Group.svelte`, `Section.svelte`, `Row.svelte` with the same options as `group`, `section`, `row`.
- `Segmented.svelte`, `Chips.svelte`, `Field.svelte` for the patterns in `docs/ui.md` §4.
- `sheet.svelte.ts`: the sheet store. It knows which sheet is open, and has the actions `open` and `close`. The page creates it together with the toasts store, before the connection store.

New code opens a component with the store's `open`. `openSheet(build, options)` keeps working for old code and calls the same action: `build` fills an empty element that Svelte doesn't touch.

A Svelte sheet reads the stores directly, so it stays true while open. It doesn't need `liveSheet`, which stays for old sheets.

## Acceptance criteria
- [ ] Given an old sheet, when opened through the new system, then it looks and behaves as before.
- [ ] Given a sheet opened by a button, when closed in any way, then focus returns to that button.
- [ ] Given a sheet that opens by itself, when it opens, then focus is on its title.
- [ ] Given a sheet that is replaced by another, when that happens, then the first one's clean-up runs once.
- [ ] Given a request that ends after its sheet was closed or replaced, when it ends, then the sheet now open stays open.
- [ ] Given only a keyboard, when using a sheet, then every row and button is reachable, and Escape closes it.
- [ ] The comparison shows no unlisted changes, in every flow.

## Technical notes
- Rows and the × button use `Icon.svelte` from story 03.
- Draw the title in the same position in the page as today, because `first?.focus()` and the shots depend on the order.
- `placeCite()` runs when a sheet opens or closes. Call it through a hook until story 10.
- Focus must move after Svelte has updated the page (`await tick()`). iOS only raises the keyboard inside the user's tap, so check that a field focused after `tick()` still does so. If not, focus synchronously with `flushSync`.

## Testing
- All shot flows, since every flow uses sheets.
- A keyboard-only pass through the menu and a form sheet.

## Out of scope
- Moving the content of any sheet (stories 05 and 10 to 13).
