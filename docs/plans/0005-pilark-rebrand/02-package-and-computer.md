# 02: Package, terminal and computer

**Epic:** [0005 pi-mobile becomes Pilark](README.md)
**Owner:** Claude
**Status:** Done
**Depends on:** 01
**Size:** M — many small changes in several places, and the package name decides what gets published

## User story
As the owner, I want package, command and code to say Pilark, so that there is one name everywhere.

## Description
Everything in the epic's table "A clean cut" that isn't in the app:

- **Package:** `package.json` (`name`, `description`, `repository`, `homepage`, `bin`), `package-lock.json`, `packages/pi-speech/package.json`. `author` is Robin Wunderbaldinger, with Jarno Keskikangas in `contributors`; `LICENSE` keeps Jarno's copyright line and has Robin's below it. The description is `Your pi sessions, wherever you are: end-to-end encrypted, no server needed, answer any extension's dialogs, lock-screen notifications.`
- **Command:** `pilark` in `bin/pilark.mjs`.
- **Texts:** notices, panels, usage and errors, also the title of the page without a build.
- **State folder** `~/.pi/agent/pilark/`, in `src/store.ts` and `bin/pilark.mjs`, and the inbox pattern `ATTACHED_LINE` in `src/protocol.ts`.
- **Link, symbols, session entry, variables, function names.**
- **Removed:** `migrateFromPiMobile` in `packages/pi-speech/src/config.ts`, and the older variables `PI_MOBILE_MIC` and `PI_MOBILE_FFMPEG`. `PI_SPEECH_MIC` and `PI_SPEECH_FFMPEG` do the same.

**The changeset is major**, for 1.0.0. It says that pi-mobile is now Pilark, and how to switch: install the new package, remove the old one, move the folder, pair again. It names what gets lost. It also names the new icon (story 04), which an iPhone shows once the app has been added again.

## Acceptance criteria
- [x] Given `npm pack`, then the package is `@robin-w151/pilark` and its only command is `pilark`.
- [x] Given a throwaway copy, when `npm run version` runs, then the version is 1.0.0 and the entry is under the new heading of `CHANGELOG.md`.
- [x] Given a state folder from 0.11.0 moved to `~/.pi/agent/pilark/`, when pi starts, then settings, the computer's ID and name, and paired devices are used.
- [x] Given an empty agent folder, when pi starts, then only `pilark/` is made, not `pi-mobile/`.
- [x] Given an attached file, then it is saved in `~/.pi/agent/pilark/inbox/` and shows as an attachment on the phone.
- [x] Given `/remote add box`, then the other computer runs `npx -y @robin-w151/pilark@<version> enrol`.
- [x] Given `git grep -niE "pi.?mobile"` over the whole repository, then only the epic's exceptions and the files of story 03 are left.

## Technical notes
- `git mv bin/pi-mobile.mjs bin/pilark.mjs`. It is imported in `src/index.ts`, `test/machines.test.ts` and `test/ui/fixture.ts`.
- Symbols: `src/bridge.ts`, `src/link.ts`, `src/index.ts`. Session entry: `src/websearch.ts`. Link: `src/hub.ts`, `src/link.ts`. `VAPID_SUBJECT`: `src/webpush.ts`.
- `PI_MOBILE_TAILSCALE` is also in the scripts of `package.json` and in `AGENTS.md`. Tests that miss the new name would set up a real Tailscale Serve, so check that none is left.
- `CHANGELOG.md`: change only the heading in line 1, as an exception to the rule that nobody edits it by hand.
- **Release:** the package name and the changeset must be in the same merge to `main` (see the epic's background). If `main` gets changesets for `@robin-w151/pi-mobile` meanwhile, change the name in them, or `changeset version` fails.

## Testing
- Update `machines`, `hub`, `extension`, `split` and the others that name files, headers or variables. Only the tests of removed code go.
- By hand: `pi -e ./src/index.ts --remote` with a temporary `PI_CODING_AGENT_DIR` and another port, then pair and send a file.
- `npm run typecheck`, `npm run check`, `npm test`, `live.mjs`, `sw.mjs`.

## Out of scope
- README and guides (story 03), publishing (story 05).
