# 03: Docs

**Epic:** [0005 pi-mobile becomes Pilark](README.md)
**Owner:** Claude
**Status:** Todo
**Depends on:** 02
**Size:** S — known files, almost only words

## User story
As someone who reads the project, I want docs that say Pilark, so that every command and path I copy is right.

## Description
- **`README.md`:** name, commands, paths and links. One sentence says that Pilark was called pi-mobile until 0.11.0 and is a fork of `jkeskikangas/pi-mobile`.
- **`PRIVACY.md`:** the name and the date. What it promises stays the same.
- **`AGENTS.md`:** names, paths and variables. Its rule for changesets is for 0.x. From 1.0.0: patch for a fix, minor for a feature, major for a breaking change.
- **Guides:** `docs/ui.md`, `docs/voice.md`, `docs/design-principles.md`, `designs/`, `packages/pi-speech/README.md`.

## Acceptance criteria
- [ ] Given the README, when a new user follows "Install" and "Use", then every command and path is right.
- [ ] Given `git grep -niE "pi.?mobile"` over the whole repository, then only the epic's exceptions are left.
- [ ] Given every link to this repository in the files above, then it names `Robin-w151/pilark`.
- [ ] Given old entries in `CHANGELOG.md`, epics 0001 to 0004, `plans/`, `specs/` and the research notes, then they are unchanged.

## Technical notes
- Other people's packages in the README's comparison keep their names.
- Links inside the README, such as `#access-to-github-packages`, must still work.
- The pictures in `docs/img/` show sessions, not the name. Look at them again.

## Testing
- `npm test` (`pack` checks what ships), and read the README once as a new user.

## Out of scope
- The Pi setup page and the skill (story 05), the description on GitHub (story 04).
