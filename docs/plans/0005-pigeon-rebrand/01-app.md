# 01: Pigeon in the app

**Epic:** [0005 pi-mobile becomes Pigeon](README.md)
**Owner:** Claude
**Status:** Todo
**Depends on:** –
**Size:** M — simple changes, but the storage keys and the test hook are used in all browser tests

## User story
As a user, I want the app to call itself Pigeon, so that what I open and what I installed have the same name.

## Description
**What you read**

| Where | New |
|---|---|
| Manifest: name, short name; page title; Home Screen title on iPhone | Pigeon |
| Manifest: description | Your pi sessions, wherever you are |
| Header and tab without a session, menu title | Pigeon |
| Hints such as "Update pi-mobile in that pi to redo from the phone" | the same with Pigeon |
| "Keep pi mobile on screen; …" | Keep Pigeon on screen; … |

**Inside**
- Storage keys start with `pigeon-`.
- `window.PiMobile` becomes `window.Pigeon`.
- The fixed version name in `web/vite.config.js` becomes `pigeon`.
- The single pairing from before several computers (`DEVICE_KEY` in `web/src/lib/connection/fleet.ts`) goes away: nothing can be stored under its new name that would need it.

The icon and its files stay.

## Acceptance criteria
- [ ] Given the app without a session, then header, tab and menu say Pigeon.
- [ ] Given a phone, when it pairs and reloads, then its computers and settings are still there, under `pigeon-` keys only.
- [ ] Given a phone that still has pi-mobile's storage, when it opens this build, then it shows "Connect to pi" without an error, and pairing works.
- [ ] Given `git grep -niE "pi.?mobile" -- web/src web/static web/vite.config.js`, then nothing is found.
- [ ] Given 320 px, then no text is cut off.

## Technical notes
- Texts: `web/static/manifest.json`, `web/src/app.html`, `web/src/app.css`, and in `web/src/lib/`: `composer/composer.svelte.ts`, `documents/reading.ts`, `menu/open.ts`, `sessions/header/Header.svelte`, `sessions/list/NewSession.svelte`, `transcript/actions/redo.ts`, `transcript/transcript.svelte.ts`, `voice/core.ts`, `voice/draft/draft.svelte.ts`, `voice/mode/engine/conversation.ts`, `voice/settings/open.ts`.
- Keys: `composer.svelte.ts`, `documents/`, `notifications.svelte.ts`, `sessions/`, `voice/prefs.ts`, `voice/settings/voices.svelte.ts`, `connection/fleet.ts`.
- Check who else reads the single pairing before removing it. `test/ui/shots.mjs` does.

## Testing
- `test/fixtures/stored-pairings.json` and its test in `test/fleet.test.ts` guard old pairings: "never change the file to get this green". Here the break is intended. Replace the stored data with what this build writes, and keep the test for later versions.
- `test/ui/sw.mjs`, scenarios `old` and `push`: the phone is no longer paired after the update. Check that the new worker takes over, that the app shows "Connect to pi", and that it works after pairing again. Older builds still have `window.PiMobile`.
- `test/ui/perf.mjs` compares two builds, so it accepts both hooks.
- Update `test/ui/live.mjs` and `test/ui/shots.mjs`. Run `live.mjs`, `sw.mjs`, and shots of `app` and `pairing` at 320 and 390 px.

## Out of scope
- Texts and names on the computer, and the changeset (story 02).
