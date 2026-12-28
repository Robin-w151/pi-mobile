# 07: Final review and test

**Epic:** [0005 pi-mobile becomes Pigeon](README.md)
**Owner:** Human
**Status:** Todo
**Depends on:** 06
**Size:** S — mostly names, and a short round through the app

## User story
As the owner of this project, I want to review and test all changes of epic 0005 before it is marked done, so that nothing ships that I haven't seen working.

## Description
Final gate of the epic: review the code changes of all stories, then test the renamed app end to end against the epic's goals and every story's acceptance criteria. The code is released by then, because the switch in story 06 needs the package. So a finding leads to a new version.

### Runbook

#### Prerequisites
- [ ] All other stories of this epic are Done
- [ ] A computer with Node 22 or newer, pi, and Chrome
- [ ] The iPhone with the new app

#### 1. Review the changes
```sh
git fetch --tags && git diff v0.11.0...v1.0.0 --stat
```
| Story | Main files changed | Look closely at |
|-------|--------------------|-----------------|
| 01 App | `web/static/manifest.json`, `web/src/`, `test/` | The tests for stored pairings and the service worker changed on purpose; no other check got looser |
| 02 Package and computer | `package.json`, `bin/pigeon.mjs`, `src/`, `packages/pi-speech/` | `stateDir()` is the same in `src/store.ts` and `bin/pigeon.mjs` |
| 03 Docs | `README.md`, `PRIVACY.md`, `AGENTS.md`, `docs/` | The privacy promises are the same; the new rule for versions |
| 05 Page and skill | not in the repository | `setup.sh` removes and moves only after a successful install |

#### 2. Set up a test environment
1. **Get a clean checkout**
   ```sh
   git clone https://github.com/Robin-w151/pigeon.git ~/tmp-pigeon && cd ~/tmp-pigeon
   git switch --detach v1.0.0
   npm ci
   ```
   **Expected:** no errors.

#### 3. Run automated checks
```sh
export CHROME=<PATH_TO_CHROME>
npm run build
npm run typecheck
npm run check
npm test --ignore-scripts
node test/ui/live.mjs
node --experimental-strip-types --no-warnings test/ui/sw.mjs
```
- `<PATH_TO_CHROME>`: leave the first line out on a Mac with Chrome in its usual place.

**Expected:** all succeed.

Then look for the old name:
```sh
git grep -liE 'pi.?mobile'
```
**Expected:** only files from the epic's "Exceptions".

#### 4. Manual test cases
| # | Covers | Steps | Expected | Result |
|---|--------|-------|----------|--------|
| T1 | G5, happy path | On the iPhone, open the app, choose a session, send a prompt, and answer a question from the lock screen | All works, with one notification | |
| T2 | G1, 01 | Look at the Home Screen, the menu, the header without a session, and the browser's tab | Pigeon everywhere, with the π icon | |
| T3 | G1, 02 | In pi, run `/remote`, `/remote settings` and `/remote devices` | The panels say Pigeon, and your settings are kept | |
| T4 | G3, 02, 05 | Attach a file, send it, and ask pi to read it | It is in `~/.pi/agent/pigeon/inbox/`, pi reads it without asking, and the phone shows an attachment | |
| T5 | 01 | Change the sort of the session list and the voice, then close and open the app | Both are kept | |
| T6 | G2, 02 | `npx @robin-w151/pigeon machines` | It lists the computers you added, or says there are none | |
| T7 | G2, G4, 04 | Open the old address of the repository, and the package page | It leads to `Robin-w151/pigeon`; the package is 1.0.0 | |
| T8 | 03 | Read "Install" and "Use" in the README | Names, commands and paths are right | |
| T9 | 05 | Run `setup.sh` a second time | It changes nothing | |
| T10 | Error case | Turn on airplane mode, open the app, then turn it off | It opens, says the computer is offline, and connects again | |
| T11 | Regression | Dictate a prompt, start voice mode, open a file, redo a message, open a session from before the switch | All as before. Only old attachments show as a path. | |

#### 5. Outcome
- **Pass:** set this story and the epic's Status to Done. Delete `~/tmp-pigeon`, `~/pi-mobile-backup` in the sandbox and `setup.sh.old`.
- **Fail:** write each problem under Findings below (test number, what happened, what you expected). Claude turns them into fix stories before this checkpoint, or into a new epic. Then repeat this story.

#### Troubleshooting
- **`sw.mjs` can't find a commit** → it needs `3031b96`, so use a full clone.
- **pi asks before it reads an attached file** → the permission rules still name the old folder (story 06, step 2).

## Findings
- (filled in by the user during review and testing)

## Acceptance criteria
- [ ] Code changes of all stories reviewed; no open concerns (or concerns recorded as findings).
- [ ] Automated checks pass.
- [ ] Every manual test case passes, covering every epic goal and every story's acceptance criteria.
- [ ] User signs off; epic Status set to Done.

## Out of scope
- Fixing problems found here: they become new stories.
