# 05: Pi setup page and update skill

**Epic:** [0005 pi-mobile becomes Pigeon](README.md)
**Owner:** Claude
**Status:** Todo
**Depends on:** 04
**Size:** S — one script and some words on a page, plus one skill; both live outside this repository

## User story
As the owner, I want my setup guide and my update skill to know Pigeon, so that a rebuilt sandbox and the next update get the right package.

## Description
**The "Pi setup" page**
- `setup.sh` installs `@robin-w151/pigeon`. When that has worked, it removes `npm:@robin-w151/pi-mobile`, together with the older sources it already removes.
- After a successful install, it moves `~/.pi/agent/pi-mobile` to `~/.pi/agent/pigeon`, if the old folder is there and the new one isn't. If the install fails, it changes nothing and says why, so pi-mobile goes on working.
- The configuration folder `pi-mobile/` becomes `pigeon/`. If only the old one is there, `setup.sh` stops and says to rename it.
- The permission rules for the inbox name the new path. The pairing data beside it stays blocked.
- The guide's text says Pigeon.

**The skill `update-pi-mobile-pin`** becomes `update-pigeon`, with the new package, repository and tags. It expects a fixed version on the page, but the page's script uses `latest` by now. Correct that with it.

## Acceptance criteria
- [ ] Given a sandbox with pi-mobile 0.11.0, when the new `setup.sh` runs, then `pi list` shows Pigeon and no pi-mobile, and the state is in `~/.pi/agent/pigeon`.
- [ ] Given a registry that can't be reached, when it runs, then package and folder stay as they were.
- [ ] Given a second run, then nothing changes.
- [ ] Given the page, then "pi-mobile" is left only in the lines that switch from it.
- [ ] Given the new rules, then pi can read `~/.pi/agent/pigeon/inbox/`, and not `devices.json` next to it.
- [ ] Given "update to the latest Pigeon version", then the new skill is found, and the old one is gone.

## Technical notes
- Read the page first and change it with single edits, so changes made meanwhile are kept. It is private and stays so.
- Search the whole page, also the parts its script fills in (`data-gen`, such as the permission rules and `machine.json`) and the troubleshooting section.
- Keep the page's address and its token names: stored secrets depend on them.
- If the skill can't be saved from the session, give the user the finished file and say where it goes.

## Testing
- Run `setup.sh` in a scratch folder with stand-ins for `pi` and `npm`: fresh, with pi-mobile, with Pigeon, and with a failing `npm view`. Check it with `bash -n`.

## Out of scope
- Running it on your computer (story 06).
