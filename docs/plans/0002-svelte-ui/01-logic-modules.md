# 01: Logic as typed modules

**Epic:** [0002 Move the UI to Svelte](README.md)
**Owner:** Claude
**Status:** Done
**Depends on:** –
**Size:** M — known code with tests, but every test that loads a script changes

## User story
As the maintainer, I want the logic without UI as typed ES modules, so that Svelte components and tests can import it. This unblocks all other stories.

## Description
Move the logic that never touches the page from `web/src/legacy/` to `web/src/lib/`, as TypeScript modules with named exports, each in its feature's folder (see the [README](README.md), "Folders"):

| Today | New module | Content |
|---|---|---|
| `md.js` | `lib/shared/markdown/md.ts` | `chat`, `doc`, `depths` |
| `cite.js` | `lib/transcript/cite/cite.ts` | `clean`, `quote`, `appendQuote` |
| `fleet.js` | `lib/connection/fleet.ts` | `createFleet`, `pairingLink`, `Unauthorized` and the other exports |
| `voice-core.js` | `lib/voice/core.ts` | All decisions of voice mode and drafts |
| `app.js`, storage and crypto parts | `lib/shared/storage.ts`, `lib/connection/crypto.ts` | `store`, `seal`, `open`, `b64u`, `unb64u` |

A small file, `legacy/globals.js`, sets `window.PiMd`, `PiCite`, `PiFleet` and `PiVoiceCore` from these modules, so the remaining old scripts run unchanged. `tweetnacl` becomes a normal import in `crypto.ts`.

Also add a development mode: `npm run dev` starts Vite with hot reload and passes `/api` to the scripted hub from `npm run ui`.

## Acceptance criteria
- [x] Given the logic tests, when run, then they import the modules directly, and every existing case still passes.
- [x] Given messages sealed by the hub, when opened by `lib/connection/crypto.ts`, then they match, and the vectors in `test/fixtures/crypto-vectors.json` pass against it.
- [x] Given `npm run check`, when run, then `web/src/lib/` is checked in strict mode without errors.
- [x] Given `npm run dev` beside `npm run ui`, when a component changes, then the page updates without a rebuild.
- [x] The comparison with the previous build shows no unlisted changes.

## Technical notes
- Tests run with Node's type stripping. Use only erasable TypeScript, and write imports with the `.ts` ending.
- **Keep runes out of these files.** Node can't run `$state`, so anything that needs a unit test stays plain TypeScript. This rule holds for the whole epic.
- Take shared types from `src/protocol.ts` with `import type`. Check that nothing from the hub ends up in the bundle.
- Affected tests: `test/cite.test.ts`, `md.test.ts`, `fleet.test.ts`, `voice-core.test.ts`, and `qr.test.ts` (it uses `pairingLink`). New: `test/phone-crypto.test.ts`, `test/storage.test.ts`.
- `app.js` imports `store` and the crypto functions directly; only the four logic files need globals.
- In `npm run dev`, a change to the page's own markup or to the scripts in `src/legacy/` reloads the page, because those scripts set the page up once (`legacy/main.js`). Other components and the styles update in place.

## Testing
- All unit tests, plus new ones for storage (broken JSON, storage that throws) and crypto.
- `npm run shots` for `app`, `draft` and `machines`.

## Out of scope
- Rune stores (story 02).
- Changing any logic, or `qr.js`, which stays as it is.
