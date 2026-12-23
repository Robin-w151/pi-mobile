# 11: Computers, pairing and notifications

**Epic:** [0002 Move the UI to Svelte](README.md)
**Owner:** Claude
**Status:** Todo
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
- **Startup:** `main()` moves from `app.js` to the page component

## Acceptance criteria
- [ ] Given stored data from any version since `3031b96`, when the app opens, then it is still paired, with all computers.
- [ ] Given a pairing link by address, QR code or paste, when used, then it pairs. A used, wrong or foreign link gets today's message and a way to retry.
- [ ] Given a failed pairing while already paired, when it fails, then the existing pairing stays.
- [ ] Given the scan sheet, when it closes or is replaced, then the camera turns off, also while it is still starting.
- [ ] Given an offer from another computer, when it arrives, then the sheet names the computer, its address and where it was added from.
- [ ] Given Add on a notification, when tapped, then the computer is added without a second tap.
- [ ] Given notifications on for several computers, when one is removed, then the others still notify.
- [ ] The comparison shows no unlisted changes.

## Technical notes
- `localStorage` keys and formats must not change, above all `pi-mobile-device` and `pi-mobile-machines`.
- Remove the fragment from the address before anything else reads it, as `pairFromHash` does today. Use SvelteKit's `replaceState` only if the plain call causes problems with its router.
- iOS asks for notification permission only inside a tap. Don't put an `await` before the request.

## Testing
- Shots `pairing`, `scan`, `machines`.
- `test/fleet.test.ts`, extended with a fixture of stored data from `3031b96`.
- The service worker test from epic 0001, story 06.

## Out of scope
- Changes to the hub's pairing or offers.
