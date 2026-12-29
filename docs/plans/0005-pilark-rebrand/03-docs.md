# 03: Docs

**Epic:** [0005 pi-mobile becomes Pilark](README.md)
**Owner:** Claude
**Status:** Done
**Depends on:** 02
**Size:** S — known files and almost only words, with a new introduction for the README

## User story
As someone who reads the project, I want docs that say Pilark, so that every command and path I copy is right.

## Description
- **`README.md`:** name, commands, paths and links, and these parts, which the name alone doesn't fix:
  - **Introduction:** it speaks only of the phone. Say that Pilark is for the phone and also runs beside your editor on a laptop or tablet. Keep it as short as it is.
  - **"What you get":** add a point on reading the files pi writes, beside the chat on a wide window. Today it is only under "Use".
  - **Former name:** one sentence says that Pilark was called pi-mobile until 0.11.0 and is a fork of `jkeskikangas/pi-mobile`.
  - **Commands under "Use":** the list lacks `/remote add <ssh-host>` and `/remote remove <name>`, which are only explained further down.
  - **Voice, settings:** remove "copied once from the older `"voice"` section…", because story 02 removes that copying.
  - **Voice, fallback:** it says `voice.ttsUrl`, but the setting is `ttsUrl` in `~/.pi/agent/pi-speech/config.json`.
- **`PRIVACY.md`:** the name and the date. What it promises stays the same.
- **`AGENTS.md`:** names, paths and variables. Its rule for changesets is for 0.x. From 1.0.0: patch for a fix, minor for a feature, major for a breaking change.
- **Guides:** `docs/ui.md`, `docs/voice.md`, `docs/design-principles.md`, `designs/`, `packages/pi-speech/README.md`.

## Acceptance criteria
- [x] Given the README, when a new user follows "Install" and "Use", then every command and path is right.
- [x] Given the README's introduction, then it names the phone and the wide window, and the former name appears in one sentence only.
- [x] Given the settings the README names, then the code reads each of them under that name.
- [x] Given `git grep -niE "pi.?mobile"` over the whole repository, then only the epic's exceptions are left.
- [x] Given every link to this repository in the files above, then it names `Robin-w151/pilark`.
- [x] Given old entries in `CHANGELOG.md`, epics 0001 to 0004, `plans/`, `specs/` and the research notes, then they are unchanged.

## Technical notes
- Other people's packages in the README's comparison keep their names. The comparison is from October 2026: change only our own column's name, and don't give it a new date without checking it again.
- `PRIVACY.md` was not in the package until this epic: `files` in `package.json` now lists it.
- Links inside the README, such as `#access-to-github-packages`, must still work.
- The pictures in `docs/img/` show sessions, neither the name nor the icon.

## Testing
- `npm test` (`pack` checks what ships), and read the README once as a new user.

## Out of scope
- The Pi setup page and the skill (story 06), the description on GitHub (story 05).
