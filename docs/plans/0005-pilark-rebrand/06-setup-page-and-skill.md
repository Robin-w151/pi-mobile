# 06: Pi setup page and update skill

**Epic:** [0005 pi-mobile becomes Pilark](README.md)
**Owner:** Claude
**Status:** In progress
**Depends on:** 05
**Size:** S — one script and some words on a page, plus one skill; both live outside this repository

## User story
As the owner, I want my setup guide and my update skill to know Pilark, so that a rebuilt sandbox and the next update get the right package.

## Description
**The "Pi setup" page**
- `setup.sh` installs `@robin-w151/pilark`. When that has worked, it removes `npm:@robin-w151/pi-mobile`, together with the older sources it already removes.
- After a successful install, it moves `~/.pi/agent/pi-mobile` to `~/.pi/agent/pilark`, if the old folder is there and the new one isn't. Only then does it write settings into the new folder.
- If Pilark can't be installed and pi-mobile is there, it says why, skips everything for Pilark and finishes as usual, so pi starts with pi-mobile. It must not create `pilark/` then, or the next run would never move the old folder.
- The configuration folder `pi-mobile/` becomes `pilark/`. If only the old one is there, `setup.sh` stops and says to rename it. It checks this before it deletes `.setup-done`, because `start-pi.sh` doesn't start pi without that file.
- The permission rules for the inbox name the new path. The pairing data beside it stays blocked, and so does everything in the old folder: `"~/.pi/agent/pi-mobile/*": "deny"` stays under `path`.
- `start-pi.sh` waits for the web app only if `~/.pi/agent/pilark/config.json` is there, and the backup command under "Replace the sandbox" saves `.pi/agent/pilark`.
- The guide's text says Pilark.

**The skill `update-pi-mobile-pin`** becomes `update-pilark`, with the new package, repository and tags. It expects a fixed version on the page, but the page's script uses `latest` by now. Correct that with it.

## Acceptance criteria
- [x] Given a sandbox with pi-mobile 0.11.0, when the new `setup.sh` runs, then `pi list` shows Pilark and no pi-mobile, and the state is in `~/.pi/agent/pilark`.
- [x] Given pi-mobile is installed and the registry can't be reached, when it runs, then package and folder stay as they were, `pilark/` isn't created, `.setup-done` is there, and `start-pi.sh` starts pi.
- [x] Given that failed run, when it runs again with the registry back, then the switch completes.
- [x] Given only the old configuration folder, when it runs, then it stops with the rename to do, and pi can still be started.
- [x] Given a second run, then nothing changes.
- [x] Given the page, then "pi-mobile" is left only in the lines that switch from it and in the rule that blocks the old folder.
- [x] Given the new rules, then pi can read `~/.pi/agent/pilark/inbox/`, and neither `devices.json` next to it nor anything in `~/.pi/agent/pi-mobile/`.
- [ ] Given "update to the latest Pilark version", then the new skill is found, and the old one is gone.

## Technical notes
- Read the page first and change it with single edits, so changes made meanwhile are kept. It is private and stays so.
- Search the whole page, also the parts its script fills in (`data-gen`, such as the permission rules and `machine.json`) and the troubleshooting section.
- Keep the page's address and its token names: stored secrets depend on them.
- If the skill can't be saved from the session, give the user the finished file and say where it goes.

## Testing
- Run `setup.sh` in a scratch folder with stand-ins for `pi` and `npm`: fresh, with pi-mobile, with Pilark, with a failing `npm view`, with a failing `pi install`, and again after each failure. Check it with `bash -n`, and `start-pi.sh` too.

## Out of scope
- Running it on your computer (story 07).
