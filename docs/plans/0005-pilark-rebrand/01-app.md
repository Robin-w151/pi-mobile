# 01: Pilark in the app

**Epic:** [0005 pi-mobile becomes Pilark](README.md)
**Owner:** Claude
**Status:** Todo
**Depends on:** –
**Size:** M — simple changes, but the storage keys and the test hook are used in all browser tests

## User story
As a user, I want the app to call itself Pilark, so that what I open and what I installed have the same name.

## Description
**What you read**

| Where | New |
|---|---|
| Manifest: name, short name; page title; Home Screen title on iPhone | Pilark |
| Manifest: description | Your pi sessions, wherever you are |
| Header and tab without a session, menu title | Pilark |
| Hints such as "Update pi-mobile in that pi to redo from the phone" | the same with Pilark |
| "Keep pi mobile on screen; …" | Keep Pilark on screen; … |

**Inside**
- Storage keys start with `pilark-`.
- `window.PiMobile` becomes `window.Pilark`.
- The fixed version name in `web/vite.config.js` becomes `pilark`.
- The single pairing from before several computers (`DEVICE_KEY` in `web/src/lib/connection/fleet.ts`) goes away: nothing can be stored under its new name that would need it.

The icon and its files stay.

## Acceptance criteria
- [ ] Given the app without a session, then header, tab and menu say Pilark.
- [ ] Given a phone, when it pairs and reloads, then its computers and settings are still there, under `pilark-` keys only.
- [ ] Given a phone that still has pi-mobile's storage, when it opens this build, then it shows "Connect to pi" without an error, and pairing works.
- [ ] Given `git grep -niE "pi.?mobile" -- web/src web/static web/vite.config.js`, then nothing is found.
- [ ] Given 320 px, then no text is cut off.

## Technical notes
- Texts: `web/static/manifest.json`, `web/src/app.html`, `web/src/app.css`, and in `web/src/lib/`: `composer/composer.svelte.ts`, `documents/reading.ts`, `menu/open.ts`, `sessions/header/Header.svelte`, `sessions/list/NewSession.svelte`, `transcript/actions/redo.ts`, `transcript/transcript.svelte.ts`, `voice/core.ts`, `voice/draft/draft.svelte.ts`, `voice/mode/engine/conversation.ts`, `voice/settings/open.ts`.
- Keys: `composer.svelte.ts`, `documents/`, `notifications.svelte.ts`, `sessions/`, `voice/prefs.ts`, `voice/settings/voices.svelte.ts`, `connection/fleet.ts`.
- Check who else reads the single pairing before removing it. `test/ui/shots.mjs` does.

## Testing
- `test/fixtures/stored-pairings.json` and its test in `test/fleet.test.ts` guard old pairings: "never change the file to get this green". Here the break is intended. Replace the stored data with what this build writes, remove the case that has only the single pairing, and correct the comment above the test. Keep the test for later versions.
- `test/ui/sw.mjs`, scenarios `old` and `push`: the phone is no longer paired after the update. Check that the new worker takes over, that the app shows "Connect to pi", and that it works after pairing again. Older builds still have `window.PiMobile`.
- `test/pairing.test.ts` expects both the old and the new pairing key in storage: now there is only `pilark-machines`.
- `test/e2e/browser.mjs` and `test/e2e/turns.mjs` set storage keys. CI doesn't run them, so change them by hand and search for keys that are left.
- `test/ui/perf.mjs` compares two builds, so it accepts both hooks.
- Update `test/ui/live.mjs` and `test/ui/shots.mjs`. Run `live.mjs`, `sw.mjs`, and shots of `app` and `pairing` at 320 and 390 px.

## Out of scope
- Texts and names on the computer, and the changeset (story 02).
