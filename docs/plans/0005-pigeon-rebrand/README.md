# Epic 0005: pi-mobile becomes Pigeon

**Status:** Planned
**Created:** 2026-12-28

## Summary
pi-mobile gets a new name: **Pigeon**. "Mobile" no longer fits, because the app also runs beside your editor on a laptop or tablet, connects several computers and has a voice mode. The name changes everywhere, also inside: package, command, repository, state folder, storage keys, protocol and variables. It is released as **1.0.0**. The project has one user, so there is no code for moving over: the state folder is moved by hand, and the phone pairs once more.

## Goals
- G1: Everything a user reads in the app, the terminal and the current docs says Pigeon.
- G2: The package is `@robin-w151/pigeon`, its command is `pigeon`, and the repository is `Robin-w151/pigeon`.
- G3: Internal names say Pigeon too. "pi-mobile" is left only in the history and the exceptions below.
- G4: The first version is 1.0.0.
- G5: After the switch, everything works as before. Settings, the computer's identity and attached files are kept; the phone pairs once.

## Non-goals
- Working together with pi-mobile 0.11.0 or older, or reading what it stored.
- A new icon: the π stays. It is the "pi" in Pigeon, and it is what you look for on the Home Screen.
- Changing what the app does, its colours or its layout.
- Renaming `/remote`, which describes the action, or `pi-speech`, which is an extension of its own.
- A last release of `@robin-w151/pi-mobile`, a website, npmjs.com or app stores.

## Background & context
- **The release workflow publishes any version the registry doesn't have, once `main` has no changesets.** Under a new name no version exists yet. So the rename and its changeset must reach `main` in the same merge, or `@robin-w151/pigeon@0.11.0` is published at once.
- **pi treats Pigeon as another package.** Updating pi-mobile never leads to it. With both installed, pi loads both.
- **The Home Screen app on iPhone** keeps the name it was added with. To show Pigeon it has to be added again, and then it has its own empty storage. So pairing once more is needed anyway, and new storage keys cost nothing extra.
- **The repository is a fork** of `jkeskikangas/pi-mobile`. License and author stay.
- **Decided with the user on 2026-12-28:** the name is Pigeon; a major release; internal names change too, because the user is the only one who uses it; the icon stays.

### Name and trademark check on 2026-12-28
From search results only. The registers and shop pages couldn't be opened, so nothing here is confirmed, and it is no legal advice.

| Found | What it is | How close |
|---|---|---|
| [Pigeon - Voice to AI](https://apps.apple.com/us/app/pigeon-voice-to-ai/id6759759291), New York Artificial Intelligence, LLC | Phone app that records voice notes for AI agents, Claude Code among them | **Close:** a phone app, voice, coding agents |
| [Pigeon](https://devhunt.org/tool/pigeon) by AndreVianna | Open-source tool that lets two AI coding sessions message each other, listed on 1 December 2026 | **Close:** same audience |
| [Pigeon: Agentic To Do App](https://apps.apple.com/us/app/pigeon-agentic-to-do/id6760581883?mt=12) | Inbox for you and your AI agents | Some |
| [US application 88665291](https://uspto.report/TM/88665291), Pigeon Platform, LLC, 2019 | Software for messaging and calls | Some. Its current status is unknown. |
| [EU trade mark 018562957](https://www.trademarkers.lu/eu/018562957), Luxembourg Institute of Science and Technology, registered in January 2022 | Software for monitoring cities and reading satellite images, classes 9 and 42 | Little: another field |
| Pigeon Corporation and others | Baby products, cosmetics, food | None |

No registered mark for a tool like this one was found. Austrian national marks were not covered. The name is not unique among AI tools, so it would be hard to find in a search. For a free package under `@robin-w151` with one user that matters little; before publishing it widely or selling it, have the name checked properly.

## Proposed approach
**One feature branch, merged once.** Stories 01 to 03 go on one branch, so `main` never holds a half-renamed app, and the package name arrives together with its changeset.

**A clean cut.** Nothing reads old names, and code that carried over even older data goes away too.

| What | Now | New |
|---|---|---|
| Prose, titles, Home Screen | pi mobile, pi-mobile | Pigeon |
| Package | `@robin-w151/pi-mobile` | `@robin-w151/pigeon` |
| Command | `pi-mobile`, `bin/pi-mobile.mjs` | `pigeon`, `bin/pigeon.mjs` |
| Repository | `Robin-w151/pi-mobile` | `Robin-w151/pigeon` |
| State folder | `~/.pi/agent/pi-mobile/` | `~/.pi/agent/pigeon/` |
| Link between pi and hub | `pi-mobile-link`, `x-pi-mobile-secret` | `pigeon-link`, `x-pigeon-secret` |
| Browser storage | `pi-mobile-…` | `pigeon-…` |
| Global symbols, session entry | `pi-mobile.…` | `pigeon.…` |
| Variables | `PI_MOBILE_…` | `PIGEON_…` |
| Test hook, main function | `window.PiMobile`, `piMobile` | `window.Pigeon`, `pigeon` |

**Exceptions, which keep "pi-mobile"**
- History: entries in `CHANGELOG.md`, epics 0001 to 0004 and this one, `plans/`, `specs/`, research notes.
- One sentence in the README on the former name.
- Test data where the words matter: `packages/pi-speech/test/` checks that a spoken "pi mobile" finds a project with that name, although "pi" is also a kind of session.
- `test/ui/sw.mjs` and `test/ui/perf.mjs` where they open older builds.

**What gets lost**
- The pairing, and what the phone remembers: sort orders, default model, voice settings, the divider's position.
- In sessions from before: attachments show as a line with a path, and a web search that was switched off is on again.

**Alternatives considered**
- **Keeping internal names** needs no pairing, but leaves two names in the code forever.
- **Moving data over in code** would be written, tested and later removed for one move of one folder.

## Stories
| # | Story | Owner | Size | Depends on | Status |
|---|-------|-------|------|------------|--------|
| 01 | [Pigeon in the app](01-app.md) | Claude | M | – | Todo |
| 02 | [Package, terminal and computer](02-package-and-computer.md) | Claude | M | 01 | Todo |
| 03 | [Docs](03-docs.md) | Claude | S | 02 | Todo |
| 04 | [Merge, rename the repository, release 1.0.0](04-rename-and-release.md) | Human | M | 03 | Todo |
| 05 | [Pi setup page and update skill](05-setup-page-and-skill.md) | Claude | S | 04 | Todo |
| 06 | [Switch your computers and phone](06-switch-computers.md) | Human | S | 05 | Todo |
| 07 | [Final review and test](07-final-review-and-test.md) | Human | S | 06 | Todo |

**Size overview:** 4×S, 3×M. Claude: 2×S, 2×M. Human: 2×S, 1×M. No L stories. Largest risks: story 04, because a published package and a renamed repository are hard to take back, and story 06, because the state folder moves.

## Story order
```mermaid
flowchart TD
  S01["01 Pigeon in the app - M"] --> S02["02 Package, terminal and computer - M"]
  S02 --> S03["03 Docs - S"]
  S03 --> S04["04 Merge, rename the repository, release 1.0.0 - M"]
  S04 --> S05["05 Pi setup page and update skill - S"]
  S05 --> S06["06 Switch your computers and phone - S"]
  S06 --> S07["07 Final review and test - S"]
  classDef claude fill:#e8f0fe,stroke:#4a6fd1,color:#1a1a1a
  classDef human fill:#fff4e5,stroke:#d18a00,color:#1a1a1a
  class S01,S02,S03,S05 claude
  class S04,S06,S07 human
```

## Risks & open questions
- **The name is shared** with other AI tools (see the check above). Is that fine for you? Changing it is cheap until story 04.
- **The registers were not opened.** The status of the US application is unknown.
- **Permission rules and `setup.sh`** on the Pi setup page name the old folder. Until story 05 has changed them, pi can't use attached files without asking.
- **Claude sessions and environments** that name the old repository may need the new one selected after story 04.

## Assumptions
Not confirmed yet:
- **The repository is renamed too,** not only the package.
- **Pairing the phone once more is fine,** and so is what gets lost.

## Definition of done
- All stories done, including the final human checkpoint ([07 Final review and test](07-final-review-and-test.md)) passed and signed off by the user.
- CI is green: `check` and `shots`.
- `@robin-w151/pigeon@1.0.0` is published and tagged, and runs on your computers instead of pi-mobile.
