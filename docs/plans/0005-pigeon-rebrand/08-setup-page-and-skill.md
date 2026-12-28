# 08: Pi setup page and update skill

**Epic:** [0005 pi-mobile becomes Pigeon](README.md)
**Owner:** Claude
**Status:** Todo
**Depends on:** 07
**Size:** S — one script and some words on a page, plus one skill; both live outside this repository

## User story
As the owner, I want my setup guide and my update skill to know Pigeon, so that a rebuilt sandbox and the next update get the right package.

## Description
**The "Pi setup" page.** Its `setup.sh` installs the newest `@robin-w151/pi-mobile` and removes older forms of it.
- It installs `@robin-w151/pigeon` instead, also through `latest`.
- Only when that has worked, it removes pi-mobile: add `npm:@robin-w151/pi-mobile` to the sources it already removes.
- If the install fails, it keeps what runs, be it an older Pigeon or pi-mobile, and says so.
- `~/.pi/agent/pi-mobile/` and the folder `pi-mobile/` in the configuration keep their names. So do the permission rules for the inbox.
- The guide's text says Pigeon, with one sentence on why the folder is called pi-mobile.

**The skill `update-pi-mobile-pin`.** It becomes `update-pigeon`, with the new package, repository and tags. It also expects a fixed version on the page, but the page's script uses `latest` by now. Correct that with it: the skill then checks whether a release needs changes to the page.

## Acceptance criteria
- [ ] Given a sandbox with pi-mobile 0.11.0, when the new `setup.sh` runs, then `pi list` shows Pigeon and no pi-mobile.
- [ ] Given a registry that can't be reached, when it runs, then pi-mobile stays installed and the script says why.
- [ ] Given a second run, then nothing changes.
- [ ] Given the page, then "pi-mobile" is left only in folder names, in the lines that remove the old package, and where the former name is explained.
- [ ] Given "update to the latest Pigeon version", then the new skill is found, and the old one is gone.

## Technical notes
- Read the page first and change it with single edits, so changes you made meanwhile are kept. It is private and stays so.
- In `setup.sh`, the lines from "Phone access" to `machine.json`: `pi_mobile`, `have`, `want` and the pattern of old sources.
- Search the whole page, also the parts its script fills in (`data-gen`), and the troubleshooting section.
- Keep the page's address and its token names: stored secrets depend on them.
- If the skill can't be saved from the session, give the user the finished file and say where it goes.

## Testing
- Run `setup.sh` in a scratch folder with stand-ins for `pi` and `npm`: fresh, with pi-mobile, with Pigeon, and with a failing `npm view`.
- Check it with `bash -n`.

## Out of scope
- Running it on your computer (story 09).
