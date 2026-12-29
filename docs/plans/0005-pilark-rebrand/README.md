# Epic 0005: pi-mobile becomes Pilark

**Status:** In progress
**Created:** 2026-12-28

## Summary
pi-mobile gets a new name: **Pilark**. "Mobile" no longer fits, because the app also runs beside your editor on a laptop or tablet, connects several computers and has a voice mode. Pilark is pi plus lark, a bird that sings while it flies. The name changes everywhere, also inside: package, command, repository, state folder, storage keys, protocol and variables. It is released as **1.0.0**. The project has one user, so there is no code for moving over: the state folder is moved by hand, and the phone pairs once more.

## Goals
- G1: Everything a user reads in the app, the terminal and the current docs says Pilark.
- G2: The package is `@robin-w151/pilark`, its command is `pilark`, and the repository is `Robin-w151/pilark`.
- G3: Internal names say Pilark too. "pi-mobile" is left only in the history and the exceptions below.
- G4: The first version is 1.0.0.
- G5: After the switch, everything works as before. The computer's settings, its identity and attached files are kept. The phone pairs once and starts with default settings.
- G6: The app has a new icon, chosen by the user, on the Home Screen, in the browser's tab and in notifications.

## Non-goals
- Working together with pi-mobile 0.11.0 or older, or reading what it stored.
- Changing what the app does, or the colours and layout inside it.
- Renaming `/remote`, which describes the action, or `pi-speech`, which is an extension of its own.
- A last release of `@robin-w151/pi-mobile`, a website, npmjs.com or app stores.

## Background & context
- **The release workflow publishes any version the registry doesn't have, once `main` has no changesets.** Under a new name no version exists yet. So the rename and its changeset must reach `main` in the same merge, or `@robin-w151/pilark@0.11.0` is published at once.
- **pi treats Pilark as another package.** Updating pi-mobile never leads to it. With both installed, pi loads both.
- **The Home Screen app on iPhone** keeps the name it was added with. To show Pilark it has to be added again, and then it has its own empty storage. So pairing once more is needed anyway, and new storage keys cost nothing extra.
- **The repository is a fork** of `jkeskikangas/pi-mobile`. The license stays MIT and keeps Jarno Keskikangas' copyright notice, as MIT requires, with Robin Wunderbaldinger's below it. Robin is the package's author, Jarno a contributor.
- **Decided with the user on 2026-12-28:** the name is Pilark, after a trademark check ruled out Pigeon; a major release; internal names change too, because the user is the only one who uses it; the app gets a new icon (at first it was to stay); the repository is renamed too; pairing once more and losing the phone's settings is fine.

### Name and trademark check on 2026-12-28
| Where | Result for "pilark" |
|---|---|
| EUIPO eSearch | No entries |
| USPTO trademark search | No entries |
| npm | `pilark` and `pi-pilark` are free |
| Web search | No software with this name found |

Not checked: national marks such as Austrian and German ones, as TMview and WIPO's database showed no results, and marks that only sound similar. "Lark" is also the name of a team chat app. This is no legal advice.

**Names considered before.** Pigeon was the first choice. It was dropped because of an EU application for the same word, filed on 4 December 2026 for software that includes messaging and remote control ([019459917](https://euipo.europa.eu/eSearch/#details/trademarks/019459917), Valitool GmbH), and because other AI tools have that name. Pinest is already a remote control for pi.

## Proposed approach
**One feature branch, merged once.** Stories 01 to 04 go on one branch, so `main` never holds a half-renamed app, and the package name arrives together with its changeset.

**A clean cut.** Nothing reads old names, and code that carried over even older data goes away too.

| What | Now | New |
|---|---|---|
| Prose, titles, Home Screen | pi mobile, pi-mobile | Pilark |
| Package | `@robin-w151/pi-mobile` | `@robin-w151/pilark` |
| Command | `pi-mobile`, `bin/pi-mobile.mjs` | `pilark`, `bin/pilark.mjs` |
| Repository | `Robin-w151/pi-mobile` | `Robin-w151/pilark` |
| State folder | `~/.pi/agent/pi-mobile/` | `~/.pi/agent/pilark/` |
| Link between pi and hub | `pi-mobile-link`, `x-pi-mobile-secret` | `pilark-link`, `x-pilark-secret` |
| Browser storage | `pi-mobile-…` | `pilark-…` |
| Global symbols, session entry | `pi-mobile.…` | `pilark.…` |
| Variables | `PI_MOBILE_…` | `PILARK_…` |
| Icon | a looping π, `test/ui/icon.mjs` | a lark whose legs form a π, same files |
| Test hook, main function | `window.PiMobile`, `piMobile` | `window.Pilark`, `pilark` |

**Exceptions, which keep "pi-mobile"**
- History: entries in `CHANGELOG.md`, epics 0001 to 0004 and this one, `plans/`, `specs/`, research notes.
- One sentence in the README on the former name.
- Test data where the words matter: `packages/pi-speech/test/` checks that a spoken "pi mobile" finds a project with that name, although "pi" is also a kind of session. The comment in `packages/pi-speech/src/herdr-targets.ts` that explains this keeps its example.
- `test/ui/sw.mjs` and `test/ui/perf.mjs` where they open older builds.
- The changeset that explains the switch, until the release moves it into `CHANGELOG.md`.

**What gets lost**
- The pairing, and what the phone remembers: sort orders, default model, voice settings, the divider's position.
- In sessions from before: attachments show as a line with a path, and a web search that was switched off is on again.

**Alternatives considered**
- **Keeping internal names** needs no pairing, but leaves two names in the code forever.
- **Moving data over in code** would be written, tested and later removed for one move of one folder.

## Stories
| # | Story | Owner | Size | Depends on | Status |
|---|-------|-------|------|------------|--------|
| 01 | [Pilark in the app](01-app.md) | Claude | M | – | Done |
| 02 | [Package, terminal and computer](02-package-and-computer.md) | Claude | M | 01 | Done |
| 03 | [Docs](03-docs.md) | Claude | S | 02 | Done |
| 04 | [New icon](04-new-icon.md) | Claude | M | – | Done |
| 05 | [Merge, rename the repository, release 1.0.0](05-rename-and-release.md) | Human | M | 03, 04 | Done |
| 06 | [Pi setup page and update skill](06-setup-page-and-skill.md) | Claude | S | 05 | Done |
| 07 | [Switch your computers and phone](07-switch-computers.md) | Human | S | 06 | Done |
| 08 | [Final review and test](08-final-review-and-test.md) | Human | S | 07 | In progress |

**Size overview:** 4×S, 4×M. Claude: 2×S, 3×M. Human: 2×S, 1×M. No L stories. Largest risks: story 05, because a published package and a renamed repository are hard to take back, and story 07, because the state folder moves.

## Story order
```mermaid
flowchart TD
  S01["01 Pilark in the app - M"] --> S02["02 Package, terminal and computer - M"]
  S02 --> S03["03 Docs - S"]
  S03 --> S05["05 Merge, rename the repository, release 1.0.0 - M"]
  S04["04 New icon - M"] --> S05
  S05 --> S06["06 Pi setup page and update skill - S"]
  S06 --> S07["07 Switch your computers and phone - S"]
  S07 --> S08["08 Final review and test - S"]
  classDef claude fill:#e8f0fe,stroke:#4a6fd1,color:#1a1a1a
  classDef human fill:#fff4e5,stroke:#d18a00,color:#1a1a1a
  class S01,S02,S03,S04,S06 claude
  class S05,S07,S08 human
```

## Risks & open questions
- **Permission rules and scripts** on the Pi setup page name the old folder. So story 07 copies them before Pilark starts. The old folder stays blocked, because it holds pairing keys if a switch fails halfway.
- **The LaunchAgent on the Mac starts pi again every minute.** Story 07 stops it before the state folder moves.
- **Claude sessions and environments** that name the old repository may need the new one selected after story 05.
- **The new icon is in the repository before the new name.** If its pull request is merged on its own, the next release of pi-mobile already has the lark.

## Assumptions
- Your Mac runs pi as the Pi setup page describes: with the LaunchAgent `local.pi-harness`, the sandbox `pi-main` and `restart-pi.sh`. Story 07 names what to do if it differs.

## Definition of done
- All stories done, including the final human checkpoint ([08 Final review and test](08-final-review-and-test.md)) passed and signed off by the user.
- CI is green: `check` and `shots`.
- `@robin-w151/pilark@1.0.0` is published and tagged, and runs on your computers instead of pi-mobile.
