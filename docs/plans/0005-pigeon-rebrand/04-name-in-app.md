# 04: Pigeon in the app

**Epic:** [0005 pi-mobile becomes Pigeon](README.md)
**Owner:** Claude
**Status:** Todo
**Depends on:** –
**Size:** S — only words, in about 15 places and their tests

## User story
As a user, I want the app to call itself Pigeon, so that what I open and what I installed have the same name.

## Description
| Where | Now | New |
|---|---|---|
| Manifest: name, short name | pi mobile | Pigeon |
| Manifest: description | Control your pi coding-agent sessions from your phone | Your pi sessions, wherever you are |
| Page title, Home Screen title on iPhone | pi mobile | Pigeon |
| Header and tab title without a session, menu title | pi mobile | Pigeon |
| Can't send files | … runs an older pi-mobile; update it to send files | … runs an older version; install the latest Pigeon there to send files |
| Can't read files | Update pi-mobile in that pi to read its files on the phone. | Install the latest Pigeon in that pi to read its files here. |
| Can't redo | Update pi-mobile in that pi to redo from the phone | Install the latest Pigeon in that pi to redo from here |
| Can't choose a voice | Update pi-mobile on the computer to choose a voice. | Install the latest Pigeon on the computer to choose a voice. |
| Default model (two texts in `NewSession.svelte`) | … update pi-mobile there / on … | … install the latest Pigeon there / on … |
| Different versions | … runs a different pi-mobile version; update it to use it here | … runs a different version; install the latest Pigeon there to use it here |
| Microphone paused | Keep pi mobile on screen; … | Keep Pigeon on screen; … |

**Why "install the latest" and not "update":** an older computer has pi-mobile. There is no Pigeon to update there, and updating pi-mobile doesn't help.

**What stays:** storage keys, `window.PiMobile`, and the version name in `vite.config.js` (see the epic, "What stays"). `start_url` and `scope` stay too, because browsers recognise an installed app by them.

## Acceptance criteria
- [ ] Given the app without a session, then header, tab and menu say Pigeon.
- [ ] Given a phone paired with pi-mobile, when it loads this build, then its computers, settings and last session are still there.
- [ ] Given a computer with an older version, when you try each action in the table, then the text says to install the latest Pigeon there.
- [ ] Given `git grep -niE "pi.?mobile" -- web/src web/static`, then only internal names and code comments about old versions are left.
- [ ] Given 320 px, then no new text is cut off, and no control wraps where it didn't before.

## Technical notes
- `web/static/manifest.json`, `web/src/app.html`, `web/src/app.css` (comment), and in `web/src/lib/`: `composer/composer.svelte.ts`, `documents/reading.ts`, `menu/open.ts`, `sessions/header/Header.svelte`, `sessions/list/NewSession.svelte`, `transcript/actions/redo.ts`, `transcript/transcript.svelte.ts`, `voice/mode/engine/conversation.ts`, `voice/settings/open.ts`.
- The title of the page without a build is in `src/hub.ts` (story 05).
- Don't touch the patterns that recognise an older computer's errors, such as `/unknown request redo/`.

## Testing
- Update the texts in `test/ui/live.mjs`, `test/ui/shots.mjs` and the unit tests (`reading`, `hub`). No check may be dropped.
- **Unit:** `test/fixtures/stored-pairings.json` and its test stay as they are: they prove that old storage still loads.
- **Browser:** `node test/ui/live.mjs`; shots of `app` and `pairing` at 320 and 390 px.

## Out of scope
- Texts from the computer (story 05), the icon (story 03), the changeset (story 05).
