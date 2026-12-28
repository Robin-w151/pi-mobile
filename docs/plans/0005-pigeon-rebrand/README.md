# Epic 0005: pi-mobile becomes Pigeon

**Status:** Planned
**Created:** 2026-12-28

## Summary
pi-mobile gets a new name: **Pigeon**. "Mobile" no longer fits, because the app also runs beside your editor on a laptop or tablet, connects several computers and has a voice mode. Pigeon starts with "pi", carries sealed messages home, and isn't tied to a device. Everything people see changes, with a new icon. What computers and phones store or say to each other keeps its name, so nobody has to pair again because of the update.

## Goals
- G1: Everything a user reads in the app, the terminal and the current docs says Pigeon. "pi-mobile" appears there only as the former name, or in a path or setting that keeps it.
- G2: The package is `@robin-w151/pigeon`, its command is `pigeon`, and the repository is `Robin-w151/pigeon`.
- G3: After the switch, paired phones, settings, notifications and attached files work as before, without pairing again.
- G4: Computers and pi processes that still run pi-mobile work together with those that run Pigeon.
- G5: Whoever installs Pigeon beside pi-mobile is told what to remove, and nothing runs twice meanwhile.
- G6: The app has a new icon that fits the name.

## Non-goals
- Changing what the app does, its colours or its layout.
- Renaming `/remote`: it describes the action, and people know it.
- Renaming `pi-speech`: it is an extension of its own, and its name still fits.
- Moving the state folder, or renaming internal names (see "What stays").
- A last release of `@robin-w151/pi-mobile` that announces the change. The old package stays installable as it is.
- A website, a domain, npmjs.com or app stores.
- Rewriting history: old `CHANGELOG.md` entries, older epics, `plans/`, `specs/` and research notes stay.

## Background & context
- **Where the name is.** The app: `web/static/manifest.json`, `web/src/app.html`, the menu and the header, and hints such as "Update pi-mobile in that pi". The terminal: notices and panels in `src/index.ts`, errors in `src/hub.ts`, `src/link.ts`, `src/bridge.ts` and `bin/pi-mobile.mjs`. The package: `package.json`, `package-lock.json`, `CHANGELOG.md`'s heading.
- **`bin/pi-mobile.mjs` reads the package's name** from `package.json`, so `/remote add` runs `npx -y <new name>@<version> enrol` on the other computer by itself.
- **The release workflow publishes any version the registry doesn't have, once `main` has no changesets.** Under a new name no version exists yet. So the rename and its changeset must reach `main` in the same merge, or `@robin-w151/pigeon@0.11.0` is published at once, without a changelog entry.
- **pi treats Pigeon as another package.** Updating pi-mobile never leads to it, and both can be installed at once. pi then loads both, and names the commands `/remote:1` and `/remote:2`.
- **The repository is a fork** of `jkeskikangas/pi-mobile`. A name of its own also sets it apart. License and author stay.
- **Decided with the user on 2026-12-28:** the name is Pigeon.

### Name check on 2026-12-28
On npm, plain `pigeon` belongs to an old mail library. That doesn't matter for `@robin-w151/pigeon`. `@dev-crowagent/pigeon-coding-agent` has the same description as pi itself. A web search found no other phone app for coding agents called Pigeon. Trademarks and app stores were not checked.

## Proposed approach
**One feature branch, merged once.** Stories 01 to 06 go on one branch. `main` never holds a half-renamed app, and the new package name arrives together with its changeset.

### How the name is written
| Where | Name |
|---|---|
| Prose, titles, Home Screen | Pigeon |
| Package | `@robin-w151/pigeon` |
| Command | `pigeon` (`bin/pigeon.mjs`) |
| Repository | `Robin-w151/pigeon` |
| Short description | "Your pi sessions, wherever you are." |

### What stays
| Name | Why |
|---|---|
| The folder `~/.pi/agent/pi-mobile/` | It holds pairings, push keys, the link secret and attached files. A running older pi would create it again with a new secret. Paths to its `inbox/` are in old sessions (`ATTACHED_LINE` in `src/protocol.ts`) and in users' permission rules. |
| `pi-mobile-link` and `x-pi-mobile-secret` (`src/hub.ts`, `src/link.ts`) | Older and newer pi processes on one computer share a hub. |
| `pi-mobile-…` keys in the browser's storage | Pairings and settings on phones. |
| `Symbol.for("pi-mobile.…")` | Shared with an older copy loaded in the same pi, and kept over `/reload`. |
| `pi-mobile.web-search` (`src/websearch.ts`) | It is written into sessions. |
| `PI_MOBILE_…` variables | Tests and scripts set them, and `PI_MOBILE_SPAWN` goes from one version to another. |
| `window.PiMobile`, `migrateFromPiMobile`, the version name in `web/vite.config.js`, port 7878 | No user sees them, or, for the port, it isn't a name. |

**Alternatives considered**
- **Moving the state folder** with a one-time copy would look tidier. But two versions running side by side would each have their own pairings and secret, and it breaks permission rules and setup scripts that name the folder.
- **Keeping the package's name and changing only the title** avoids reinstalling, but leaves two names forever.
- **A last pi-mobile release that points to Pigeon** needs the release workflow to publish two packages. With so few users, the README and the changelog do.

## Stories
| # | Story | Owner | Size | Depends on | Status |
|---|-------|-------|------|------------|--------|
| 01 | [Icon drafts](01-icon-drafts.md) | Claude | S | – | Todo |
| 02 | [Choose the icon](02-choose-icon.md) | Human | XS | 01 | Todo |
| 03 | [The new icon in the app](03-new-icon.md) | Claude | S | 02 | Todo |
| 04 | [Pigeon in the app](04-name-in-app.md) | Claude | S | – | Todo |
| 05 | [Package, command and terminal](05-package-and-terminal.md) | Claude | M | – | Todo |
| 06 | [Docs and moving guide](06-docs.md) | Claude | S | 04, 05 | Todo |
| 07 | [Merge, rename the repository, release](07-rename-and-release.md) | Human | M | 03, 06 | Todo |
| 08 | [Pi setup page and update skill](08-setup-page-and-skill.md) | Claude | S | 07 | Todo |
| 09 | [Switch your computers and phone](09-switch-computers.md) | Human | S | 08 | Todo |
| 10 | [Final review and test](10-final-review-and-test.md) | Human | S | 09 | Todo |

**Size overview:** 1×XS, 7×S, 2×M. Claude: 5×S, 1×M. Human: 1×XS, 2×S, 1×M. No L stories. Largest risks: story 05, because two versions must work side by side, and story 07, because a published package and a renamed repository are hard to take back.

## Story order
```mermaid
flowchart TD
  S01["01 Icon drafts - S"] --> S02["02 Choose the icon - XS"]
  S02 --> S03["03 The new icon in the app - S"]
  S04["04 Pigeon in the app - S"] --> S06["06 Docs and moving guide - S"]
  S05["05 Package, command and terminal - M"] --> S06
  S03 --> S07["07 Merge, rename the repository, release - M"]
  S06 --> S07
  S07 --> S08["08 Pi setup page and update skill - S"]
  S08 --> S09["09 Switch your computers and phone - S"]
  S09 --> S10["10 Final review and test - S"]
  classDef claude fill:#e8f0fe,stroke:#4a6fd1,color:#1a1a1a
  classDef human fill:#fff4e5,stroke:#d18a00,color:#1a1a1a
  class S01,S03,S04,S05,S06,S08 claude
  class S02,S07,S09,S10 human
```

## Risks & open questions
- **An app already on the Home Screen** may keep its old name and icon, above all on iPhone. Adding it again there means pairing again, because each Home Screen app has its own storage. Story 09 leaves the choice to you.
- **Links to the new repository** don't work until it is renamed in story 07. Nobody sees that before the release.
- **Other people who use pi-mobile** hear of the change only through the repository. Is there anyone you want to tell?
- **Claude sessions and environments** that name the old repository may need the new one selected after story 07.
- **Trademarks:** not checked. For a free tool of this size the risk seems small, but it is your call.

## Assumptions
Not confirmed yet:
- **The state folder and all internal names stay** (see "What stays").
- **The repository is renamed too,** not only the package.
- **The icon changes,** and keeps today's dark tile and colours.
- **The first Pigeon version is 0.12.0:** it continues the numbering, and a breaking change is a minor version while the project is 0.x.

## Definition of done
- All stories done, including the final human checkpoint ([10 Final review and test](10-final-review-and-test.md)) passed and signed off by the user.
- CI is green: `check` and `shots`.
- `@robin-w151/pigeon` is published and tagged, and runs on your computers instead of pi-mobile.
- `AGENTS.md` lists the names that stay, and why.
