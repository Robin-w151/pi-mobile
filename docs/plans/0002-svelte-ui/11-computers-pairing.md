# 11: Computers, pairing and notifications

**Epic:** [0002 Move the UI to Svelte](README.md)
**Owner:** Claude
**Status:** Done
**Depends on:** 05, 09
**Size:** L — an error here can cost the user a pairing, and it covers three connected features

## User story
As the user, I want to pair, add computers and manage notifications as before, now drawn by Svelte.

## Description
- **Pairing**, in `computers/pairing/`: `pairFromHash`, `unpaired`, `pairLink`, the Connect to pi screen
- **Computers**, in `computers/`: `machineSheet`, `addComputerSheet`, `forgetMachine`, `machineRemovedElsewhere`
- **Scanning**, in `computers/scan/`: `scanSheet`, `qrReader` with `BarcodeDetector` or `qr.js`
- **Notifications**, as actions of the notifications store from story 03: `setPush`, `shareSubscription`, `rotatePushKey`, `notifyLines`, and messages from the service worker
- **Offers from other computers**, in `computers/offers/`: `showOffer`, `acceptOffer`, and a store with `offers` and `accepted` from `S`, which listens to the connection store
- **Startup:** `main()` moves from `app.js` to `lib/app/start.ts`, which the layout calls (setup belongs in the layout, `AGENTS.md`)

## Acceptance criteria
- [x] Given stored data from any version since `3031b96`, when the app opens, then it is still paired, with all computers.
- [x] Given a pairing link by address, QR code or paste, when used, then it pairs. A used, wrong or foreign link gets today's message and a way to retry.
- [x] Given a failed pairing while already paired, when it fails, then the existing pairing stays.
- [x] Given the scan sheet, when it closes or is replaced, then the camera turns off, also while it is still starting.
- [x] Given an offer from another computer, when it arrives, then the sheet names the computer, its address and where it was added from.
- [x] Given Add on a notification, when tapped, then the computer is added without a second tap.
- [x] Given notifications on for several computers, when one is removed, then the others still notify.
- [x] The comparison shows no unlisted changes.

## Technical notes
- `localStorage` keys and formats must not change, above all `pi-mobile-device` and `pi-mobile-machines`.
- Remove the fragment from the address before anything else reads it, as `pairFromHash` does today. The plain `history.replaceState` works with SvelteKit's router.
- iOS asks for notification permission only inside a tap. Don't put an `await` before the request. The old code had three before it.

### As built (for stories 12 to 15)
- **Opening:** `openComputer`, `openAddComputer(stores, { link, paste })`, `openScan` (`computers/open.ts`). `old.ts` has only voice left. `window.PiMobile` no longer has `machineSheet`, `addComputerSheet`, `unpaired` and `setPush`, and `S` no `offers` and `accepted`. `openSheet`, `group`, `row` and `mdNode` stay for stories 12 and 13.
- **`app/start.ts`:** `start(stores, loadScripts)` takes the pairing code and a notification's `?agent=` or `?accept=` out of the address, listens, waits for the old scripts, pairs, connects. Voice (story 13) needs its listeners before `connection.start()`; when no script is left, `loadScripts` goes. It also takes the service worker's messages, because they concern sessions and offers, which the notifications store can't call.
- **Pairing:** `pairing/pair.ts` (`pairByAddress`, `pairByLink`; no runes) and `pairing/connect.ts` (`connect`, `unpaired`). Nothing paired changes before the answer was opened. `computers/remove.ts` is every way a computer leaves: removed here, on another computer, or it revoked this phone.
- **Offers store** (`offers`, after notifications): `isOpen`, `add`, `decline`, `accept`, `clear`. It opens its sheet itself.
- **Notifications store:** `start`, `turnOn`, `turnOff`, `rotateKey`. Setting its fields is private now. `on` counts only computers that are still paired.
- **`copyText(text, toasts, done)`** can say something other than "Copied".
- **Tests:** `test/pairing.test.ts`; `test/fixtures/stored-pairings.json`, written by the code of `3031b96` and of 0.5.1 (invented keys), in `test/fleet.test.ts`; the scenarios `offering`, `computers`, `scanning`, `notifying` and `pairing` in `test/ui/live.mjs`; the fixture's command `box remove`.
- **Changed on purpose:**
  - A computer's sheet follows it while open. One that is away shows no sessions (`docs/ui.md`: never a list of dead sessions), a removed one says so.
  - An offer whose computer is removed meanwhile says so and can't be added. Before, Add stored a pairing that no longer worked. Its key there is revoked.
  - An offer closed without an answer no longer holds up the next one, and Not now closes at once instead of after the other computer answered.
  - Removing a computer that can't be reached says that it is removed on this phone only, as unpairing does.
  - After a key change, the menu doesn't say that a computer notifies this phone before it has the new key. After turning off, or after a failed attempt, notifications can be turned on again with another key without a reload.

## Testing
- Shots `pairing`, `scan`, `machines`.
- `test/fleet.test.ts`, extended with a fixture of stored data from `3031b96`.
- The service worker test from epic 0001, story 06.

## Out of scope
- Changes to the hub's pairing or offers.
