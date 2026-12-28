# 03: The new icon in the app

**Epic:** [0005 pi-mobile becomes Pigeon](README.md)
**Owner:** Claude
**Status:** Todo
**Depends on:** 02
**Size:** S — one drawing in a known place, and the script for the PNGs exists

## User story
As a user, I want an icon that fits the name, so that I find Pigeon on my Home Screen.

## Description
The icon chosen in story 02 replaces the π everywhere: the browser tab, the Home Screen, notifications, and the app's empty states ("Connect to pi", "No sessions yet").

File names stay. The service worker, the manifest and installed apps already ask for them.

## Acceptance criteria
- [ ] Given a build, then `icon.svg`, `icon-192.png`, `icon-512.png` and `apple-touch-icon.png` show the chosen icon.
- [ ] Given the PNGs, then they fill the square and have no transparency, as before.
- [ ] Given an app that was open before the update, when the new service worker takes over, then `/icon.svg` is the new one, also offline.
- [ ] Given the empty states at 320 and 390 px, in light and dark, then the icon is clear and the layout hasn't moved.

## Technical notes
- Draw it in `test/ui/icon.mjs`, then run `npm run icons` (`CHROME=` if Chrome isn't in its usual place). Never edit `web/static/icon.svg` by hand.
- If the chosen icon isn't one line, take out the code that cuts the line into pieces, and update the comments in `icon.mjs` and `icons.mjs`.
- Shown by `web/src/lib/transcript/Empty.svelte`, `web/src/app.html`, `web/static/manifest.json` and `web/src/sw.js`.
- Check `docs/ui.md` and `docs/design-principles.md` for a description of the icon.

## Testing
- `npm test` (`snapshot`, `sw` and `pack` check the files) and `npm run test:sw`.
- `npm run shots -- --only app,pairing --width 390`, then look at the PNGs.

## Out of scope
- Colours and logos elsewhere in the app, and the voice orb.
