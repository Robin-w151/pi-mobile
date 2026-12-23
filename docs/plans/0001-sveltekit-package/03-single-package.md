# 03: Single scoped package

**Epic:** [0001 SvelteKit shell and npm package](README.md)
**Owner:** Claude
**Status:** Done
**Depends on:** 01
**Size:** M — many small import changes on a layout that already worked in a prototype

## User story
As the user, I want pi-mobile to be one package with its own name, so that installing it never fetches upstream's code.

## Description
Today `src/` imports `pi-speech`, which npm resolves to the workspace in `packages/pi-speech`. Installed from a registry, it would be upstream's `pi-speech` from npmjs.com, without the fork's changes such as `sttUrl`. Ship the code inside the package instead.

**`package.json`**
- `name`: `@robin-w151/pi-mobile`. GitHub needs a lowercase scope.
- `repository.url`: `git+https://github.com/Robin-w151/pi-mobile.git`. Update `homepage` and `bugs` too. The repository has GitHub issues turned off, so remove `bugs` unless the user turns them on.
- `publishConfig`: `{ "registry": "https://npm.pkg.github.com" }`, so a publish can't go to npmjs.com by accident.
- Remove `workspaces` and the `pi-speech` dependency. Add `werift` and `opusscript` with the ranges from `packages/pi-speech/package.json`.
- `files`: add `packages/pi-speech/src`. It must include `apple-stt.swift`, which `stt.ts` compiles on macOS.
- Keep `author` and `LICENSE`: the MIT licence requires the original notice.

**Imports:** replace `pi-speech/<name>` with relative paths, for example `../packages/pi-speech/src/host.ts`. Affected: `src/hub.ts`, `src/bridge.ts`, `src/index.ts`, `test/ui/fixture.ts`, `test/hub.test.ts`, `test/voice-core.test.ts`, `test/extension.test.ts` (a dynamic import). Leave strings that are state names, such as `Symbol.for("pi-speech.voice")` and `~/.pi/agent/pi-speech/`.

**`packages/pi-speech/package.json`:** set `"private": true`, so it can't be published by accident.

**Adding other computers:** `bin/pi-mobile.mjs:131` runs `npx -y pi-mobile@VERSION enrol` on the other computer, which would fetch upstream's package. Use the new name, read from `package.json`. That computer now needs access to GitHub Packages. When the remote command fails with an authentication or not-found error from npm, say so in plain words and point to the README section. `PI_MOBILE_ENROL` still overrides the command.

**Documents:** the README's install section (registry line, token, `pi install npm:@robin-w151/pi-mobile`), "Several computers", and the `pi install npm:pi-speech` hint, which installs upstream's version. The hint is also in `packages/pi-speech/README.md`.

## Acceptance criteria
- [x] Given the repo, when searching for `from "pi-speech/` or `import("pi-speech/`, then nothing matches.
- [x] Given `npm pack`, when the file is installed into an empty folder with pi's flags (`npm install <file> --prefix <dir> --legacy-peer-deps --no-audit --no-fund`), then no package called `pi-speech` is installed.
- [x] Given that installed package, when pi 1.10.0 (the sandbox's version) loads it, then it registers `--remote` and reports no errors.
- [x] Given `/remote add <host>`, when the command runs over ssh, then it is `npx -y @robin-w151/pi-mobile@<version> enrol`.
- [x] Given a remote npm error (401, 403 or 404), when adding a computer, then the message says that computer needs access to GitHub Packages.
- [x] `npm test` and `npm run typecheck` pass, without new implicit-`any` errors.

## Technical notes
- `npm test` keeps running `packages/pi-speech/test/*.test.ts`.
- Update the check at `test/machines.test.ts:170` and the usage text at the top of `bin/pi-mobile.mjs`. `bin/` stays free of dependencies.
- The prototype showed implicit-`any` errors in `test/ui/fixture.ts`, probably from imports that weren't rewritten. With all imports rewritten there are none.
- pi 1.10.0 is on npmjs.com. Install it in a temporary folder and set `PI_CODING_AGENT_DIR` to another one, so the test leaves no state behind.
- Regenerate `package-lock.json` with `npm install` and check that `node_modules/pi-speech` is gone.
  - No dependency changes version. About 145 entries gain `"dev": true`, because only the workspace's peer dependencies made pi count as a production dependency.
  - `npm install` leaves an extraneous `packages/pi-speech` entry behind; it was removed by hand, and `npm ci` accepts the result.
- Removing `workspaces` is required for story 09. With it, `changeset version` fails with "Found changeset … which is not in the workspace".

## Testing
- Extend `test/pack.test.ts`: the packed files include `src/index.ts`, `packages/pi-speech/src/host.ts` and `packages/pi-speech/src/apple-stt.swift`, and no tests or key files.
- Add a test for the npm error message with the stand-in for ssh in `test/machines.test.ts`.

## Out of scope
- Packing the built web app (story 05) and publishing (stories 09 and 10).
- Moving pi-speech's files into `src/`.
