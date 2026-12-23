# 04: Hub support for a built app

**Epic:** [0001 SvelteKit shell and npm package](README.md)
**Owner:** Claude
**Status:** Done
**Depends on:** 01
**Size:** S — two small additions in one file, with an approach that already worked in a prototype

## User story
As the maintainer, I want the hub to serve a built app safely and say clearly when it is missing, so that story 05 only has to change the folder.

## Description
**Script hashes.** The hub sends `default-src 'self'`, which blocks SvelteKit's inline start script and leaves a blank page. When the hub loads its files, compute the SHA-256 of each inline script in `index.html` and send `script-src 'self' 'sha256-…'`. Never allow `'unsafe-inline'` for scripts. An `index.html` without inline scripts, like today's, gets `script-src 'self'`.

**Missing app.** A fresh checkout will have no built app. Today `snapshotWeb()` fails silently and every page is a bare 404. Instead:
- `GET /` answers 503 with a short plain page: the phone app isn't built, run `npm run build` in the pi-mobile folder, then restart pi.
- `/remote` in pi shows the same sentence as a warning, before anything else. Without an HTTPS address, `/remote` shows only its Tailscale panel, so the warning must not depend on that.
- The API keeps working.

## Acceptance criteria
- [x] Given an `index.html` with two inline scripts, when requested, then `script-src` contains `'self'` and both correct hashes, and no `'unsafe-inline'`.
- [x] Given scripts with a `src`, when computing hashes, then they are skipped.
- [x] Given files that change on disk while the hub runs, when requested, then the page and its hashes both stay the old ones.
- [x] Given a missing or empty web folder, when opening `/`, then the answer is 503 with the build instruction, and `/api/rpc` still works.
- [x] Given a missing web folder and no Tailscale, when running `/remote`, then the build instruction still shows.
- [x] All other parts of the policy (`img-src`, `media-src`, `style-src`, `connect-src`, `frame-ancestors`) are unchanged.

## Technical notes
- Code: `WEB_DIR`, `snapshotWeb` and `serveStatic` in `src/hub.ts`; the warning in `src/index.ts`.
- Compute the hashes once per snapshot, not per request. Tests pass their own snapshot through the `web` option, so the hashes must follow that snapshot.
- Hash the exact bytes between the tags, including whitespace.
- The missing app is reported by the hub (`appMissing` in the replies to `status` and `pair`), because another pi process may be the one serving the phone. `/remote pair` warns too.
- `snapshotWeb` returns a snapshot without `/index.html` for a missing folder, instead of throwing.

## Testing
- Extend `test/snapshot.test.ts` with the cases above, and `test/extension.test.ts` with the warning.
- Run `npm run shots -- --only app --theme dark --width 390` to confirm that today's app still runs under the explicit `script-src`.

## Out of scope
- Changing `WEB_DIR` and removing `/nacl.js` (story 05).
