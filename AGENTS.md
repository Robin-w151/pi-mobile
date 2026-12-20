# pi-mobile

A pi extension: an end-to-end encrypted hub inside pi plus a no-build phone web app (`web/`), with voice input and voice mode. Overview and usage: `README.md`.

## Commands

- `npm install`, `npm test` (node test runner, `test/*.test.ts`), `npm run typecheck`.
- Try it: `pi -e ./src/index.ts`, then `/remote`.
- Browser end-to-end checks (need a running pi and Playwright): `test/e2e/` (see `docs/voice.md` → Verification).

## Testing

- One file: `PI_MOBILE_TAILSCALE=off node --experimental-strip-types --no-warnings --test test/<name>.test.ts` (the env var is what `npm test` sets).
- `npm test` reports two relay tests (`relay send…`, `attention reaches relay caps…`) as cancelled in the full run, also on `main`; `test/relay.test.ts` passes on its own. Anything else not ok is real.
- Bridge behaviour is tested in `test/extension.test.ts` with a fake pi host and a test phone speaking the real protocol. pi's session-changing calls (`navigateTree`, `newSession`, `waitForIdle`) exist only on a command's context: test a command by calling its handler with a stub context (see the `/close` and `/redo` tests).
- `npm run shots` is slow (a few minutes per theme and width): while working, narrow it, e.g. `npm run shots -- --only app --theme dark --width 320`, then look at the PNGs. It needs Chrome via `CHROME=`; as root (cloud containers) Chrome also needs `--no-sandbox`, so point `CHROME` at a wrapper script outside the repo that adds it (`exec /path/to/chrome --no-sandbox "$@"`). If a run is killed, stop the `test/ui/fixture.ts` it started, or the next one can't get the port.
- Under `--forced`, axe flags toast text contrast (`.toast > span`); that predates current work.
- A state that only lasts while waiting (a spinner, "Going back…") won't show up in the screenshots unless the fixture's handler takes a moment (`test/ui/fixture.ts`, e.g. `redo` waits 1.5 s).

## Adding a phone action

A request from the phone that changes a session touches several places; miss one and it fails only at run time:

- `src/bridge.ts`: handle it in `dispatch`, and add it to `ACTIONS` (idempotency) if it changes the session. Mirror `ACTIONS` in `web/fleet.js`.
- Gate the UI on a hub feature: add it to `features` in `src/hub.ts` (and the assertion in `test/hub.test.ts`), check it with `S.features` in `web/app.js`. A pi older than its hub still answers `unknown request <m>`, so turn that into "update pi-mobile" wording.
- If it needs a command's context, register a pi command and have the bridge send `/<name>` to itself, found by its description because pi renames duplicates (`src/close.ts`, `src/redo.ts`).
- Answer it in `test/ui/fixture.ts` as pi would, and add its states to `test/ui/shots.mjs` (`docs/ui.md` §1.5).

## Read before changing

- **Any UI in `web/`**: `docs/ui.md` (the design system: tokens, components, patterns, past mistakes; `npm run ui` and `npm run shots` checks) and `docs/design-principles.md` (why it works this way, dictation and voice surfaces, motion, copy, what "done" means).
- **Voice** (`packages/pi-speech/`, its own pi extension and npm package that pi-mobile depends on and bundles; `web/voice*.js`): `docs/voice.md` (design, verification), `docs/voice-best-practices.md` (each practice, why, references) and the research notes `docs/voice-research.md`, `docs/voice-research-2.md`.
- **Multi-machine work** (`web/fleet.js`, `bin/pi-mobile.mjs`, offers in `src/hub.ts`): `specs/`, `designs/`, `plans/multi-machine.md`. `bin/` stays dependency-free JavaScript: it runs via `npx` on a fresh box.
- **Native apps** (`native/`): `plans/native-apps.md` and `docs/native-research.md`.
