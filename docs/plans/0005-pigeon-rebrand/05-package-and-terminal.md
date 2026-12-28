# 05: Package, command and terminal

**Epic:** [0005 pi-mobile becomes Pigeon](README.md)
**Owner:** Claude
**Status:** Todo
**Depends on:** –
**Size:** M — many small text changes, plus new behaviour when both packages are loaded

## User story
As someone who uses pi-mobile, I want to install Pigeon in its place and carry on, so that the new name costs me nothing.

## Description
**The package.** `@robin-w151/pigeon`, with the new description and the new repository's address. The command becomes `pigeon`, in `bin/pigeon.mjs`. There is only one command, because `npx` has to know which one to run.

**The terminal.** Notices, panels, usage texts and errors say Pigeon. Errors about an older pi say "install the latest Pigeon there", for the same reason as in story 04.

**Both packages at once.** pi loads both, so without a check the phone would see one pi through two bridges. pi-mobile is already released and can't know about Pigeon, so Pigeon steps back:

- When a session starts, Pigeon looks for a `/remote` command that comes from the pi-mobile package.
- If there is one, Pigeon doesn't share this pi. pi-mobile goes on as before, so the phone stays connected.
- It says once per session: "Pigeon replaces pi-mobile, but both are installed. Run `pi remove npm:@robin-w151/pi-mobile`, then restart pi." The source in the command is the one pi reports.
- Pigeon's own `/remote` says the same and does nothing else.

**The changeset.** Minor. It says that pi-mobile is now Pigeon, that you have to install it and remove pi-mobile, with both commands, and that pairings, settings and files stay. It also mentions the new command and the new icon.

## Acceptance criteria
- [ ] Given `npm pack`, then the package is `@robin-w151/pigeon` and its only command is `pigeon`.
- [ ] Given `/remote add box`, then the other computer runs `npx -y @robin-w151/pigeon@<version> enrol`.
- [ ] Given a state folder written by 0.11.0, when Pigeon starts, then devices, settings, push keys and offers are used as they are, and no second folder is made.
- [ ] Given a hub hosted by 0.11.0, when a pi with Pigeon starts, then it joins, and the other way round.
- [ ] Given pi-mobile from npm or git in the same pi, in either load order, then Pigeon doesn't share, prompts and events reach the phone once, and the notice shows once.
- [ ] Given a second copy that isn't pi-mobile, such as `pi -e ./src/index.ts` beside an installed Pigeon, then nothing changes from today.
- [ ] Given the changeset, when `npx changeset status` runs, then it lists `@robin-w151/pigeon` with a minor bump.
- [ ] Given `git grep -niE "pi.?mobile" -- src bin packages .github package.json package-lock.json`, then only the names under "What stays" in the epic, the check for the old package and comments about old versions are left.

## Technical notes
- **Package:** `package.json` (`name`, `description`, `repository`, `homepage`, `bin`), `package-lock.json` through `npm install --package-lock-only`, and `packages/pi-speech/package.json` (`repository`, `homepage`). `author` and `LICENSE` stay.
- **`CHANGELOG.md`:** change only the heading in line 1. This is an exception to the rule that nobody edits it by hand. Check with `npm run version` on a throwaway copy that the new entry goes under the heading, and don't commit that run.
- **Command:** `git mv bin/pi-mobile.mjs bin/pigeon.mjs`. It is imported in `src/index.ts`, `test/machines.test.ts` and `test/ui/fixture.ts`.
- **Texts:** `src/index.ts`, `src/bridge.ts`, `src/hub.ts` (also the title and `APP_MISSING`), `src/link.ts`, `bin/pigeon.mjs`. `VAPID_SUBJECT` in `src/webpush.ts` gets the new address; it is only a contact and doesn't affect subscriptions.
- **Finding the old package:** `pi.getCommands()` at `session_start`. Take entries with `source === "extension"` and a name like `remote` or `remote:2`, and compare `sourceInfo.source` with `npm:@robin-w151/pi-mobile`, `npm:pi-mobile` and `git:github.com/…/pi-mobile`, each with or without a version. pi's docs name `sourceInfo` as the way to tell where a command comes from. The check belongs in `shouldShare`.
- **TODO: confirm** with a real pi that `sourceInfo.source` has this form. If it hasn't, use what it reports.
- **Release:** the package name and the changeset must be in the same merge to `main` (see the epic's background). If `main` gets changesets for `@robin-w151/pi-mobile` meanwhile, change the name in them, or `changeset version` fails.

## Testing
- `test/extension.test.ts`: the old package is there (npm, git, both load orders), and another copy that isn't it. The fake pi's `getCommands` has no `sourceInfo` yet.
- `test/machines.test.ts`: the new package and the texts for 401, 403 and 404.
- `test/hub.test.ts` keeps `pi-mobile-link` and `x-pi-mobile-secret` written out, so a rename there fails.
- By hand, with a temporary `PI_CODING_AGENT_DIR` and port: `git worktree add` the tag `v0.11.0`, build it, and run it beside this branch in two pis, then both in one pi.
- `npm run typecheck`, `npm run check`, `npm test`.

## Out of scope
- README and guides (story 06), publishing (story 07).
