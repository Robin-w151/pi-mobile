# 06: Docs and moving guide

**Epic:** [0005 pi-mobile becomes Pigeon](README.md)
**Owner:** Claude
**Status:** Todo
**Depends on:** 04, 05
**Size:** S — known files, mostly words, with one new section

## User story
As someone who finds or already uses the project, I want docs that say Pigeon and explain the move, so that I know what to install and what happens to my setup.

## Description
- **`README.md`:** the name, install commands, `npx` commands and the comparison table. One sentence near the top says that Pigeon was called pi-mobile until 0.11.
- **A new section "Moving from pi-mobile"** in the README, next to "Install":
  1. On each computer, `pi install npm:@robin-w151/pigeon`, then `pi remove npm:@robin-w151/pi-mobile`, then restart every pi.
  2. Pairings, settings and files stay, in `~/.pi/agent/pi-mobile/`. The folder keeps its name.
  3. A Home Screen app may keep the old name and icon. On iPhone, adding it again means pairing again.
  4. Scripts that call `npx @robin-w151/pi-mobile` need the new name.
- **`PRIVACY.md`:** the name and the date. What it promises stays the same.
- **`AGENTS.md`:** the name, `bin/pigeon.mjs`, and a short section "Names that stay" with the epic's table, so nobody renames them later by accident.
- **Guides:** `docs/ui.md`, `docs/voice.md`, `designs/multi-machine.md` and `packages/pi-speech/README.md`.

Paths such as `~/.pi/agent/pi-mobile/inbox/` stay in all of them, because they are right.

## Acceptance criteria
- [ ] Given the README, when a new user follows "Install", then every command has the new name.
- [ ] Given the README, when a pi-mobile user follows "Moving from pi-mobile", then nothing else is needed for sessions to show on the phone again.
- [ ] Given `git grep -niE "pi.?mobile"` on the files above, then only the former name, names that stay, and other people's packages are left.
- [ ] Given every link to this repository in the files above, then it names `Robin-w151/pigeon`.
- [ ] Given `CHANGELOG.md` entries, `docs/plans/0001` to `0004`, `plans/`, `specs/` and the research notes, then they are unchanged.

## Technical notes
- The pictures in `docs/img/` don't show the name or the icon. Look at them again; if they do, make new ones as in `docs/ui.md`.
- Links inside the README, such as `#access-to-github-packages`, must still work.
- Follow the tone of the README: short, and about what the user gets.

## Testing
- Read the README once as a new user and once as a pi-mobile user.
- `npm test` (`pack` checks what ships).

## Out of scope
- Your own Pi setup page and the update skill (story 08).
- The repository's description on GitHub (story 07).
