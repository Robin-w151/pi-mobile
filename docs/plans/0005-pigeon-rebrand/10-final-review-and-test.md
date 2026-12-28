# 10: Final review and test

**Epic:** [0005 pi-mobile becomes Pigeon](README.md)
**Owner:** Human
**Status:** Todo
**Depends on:** 09
**Size:** S — mostly words, one new behaviour, and a short round through the app

## User story
As the owner of this project, I want to review and test all changes of epic 0005 before it is marked done, so that nothing ships that I haven't seen working.

## Description
Final gate of the epic: review the code changes of all stories, then test the renamed app end to end against the epic's goals and every story's acceptance criteria. The code is released by then, because the switch in story 09 needs the package. So a finding leads to a new version.

### Runbook

#### Prerequisites
- [ ] All other stories of this epic are Done
- [ ] The pull request from story 07: `<PR_LINK>`
- [ ] A computer with Node 22 or newer, pi, and Chrome
- [ ] The iPhone with the switched app

#### 1. Review the changes
```sh
git fetch && git diff v0.11.0...v0.12.0 --stat
```
| Story | Main files changed | Look closely at |
|-------|--------------------|-----------------|
| 03 Icon | `test/ui/icon.mjs`, `web/static/` | It is the one you chose |
| 04 App | `web/static/manifest.json`, `web/src/` | Storage keys, `start_url` and `scope` are unchanged |
| 05 Package and terminal | `package.json`, `bin/pigeon.mjs`, `src/` | `stateDir()`, `LINK_PROTOCOL` and the `Symbol.for` names are unchanged; when Pigeon steps back |
| 06 Docs | `README.md`, `PRIVACY.md`, `AGENTS.md`, `docs/` | "Moving from pi-mobile"; the privacy promises are the same |
| 08 Page and skill | not in the repository | `setup.sh` removes pi-mobile only after Pigeon is installed |

#### 2. Set up a test environment
1. **Get a clean checkout**
   ```sh
   git clone https://github.com/Robin-w151/pigeon.git ~/tmp-pigeon && cd ~/tmp-pigeon
   git switch --detach v0.12.0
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
git grep -niE 'pi.?mobile' -- README.md PRIVACY.md package.json src bin web/src web/static
```
**Expected:** only the former name, names from the epic's "What stays", the check for the old package, and comments about old versions.

**Covered by tests, not by hand:** old pairings still load (`fleet`), the link between old and new (`hub`), errors of `/remote add` (`machines`), Pigeon stepping back in both load orders (`extension`).

#### 4. Manual test cases
| # | Covers | Steps | Expected | Result |
|---|--------|-------|----------|--------|
| T1 | G1, G3, happy path | On the iPhone, open the app, choose a session, send a prompt, answer a question from the lock screen | All as before, and no pairing was needed | |
| T2 | G1, 04 | Look at the menu, the header without a session, the browser's tab, and a notification | Pigeon everywhere, with the new icon | |
| T3 | G1, 05 | In pi, run `/remote`, `/remote settings` and `/remote devices` | The panels say Pigeon | |
| T4 | G3 | Attach a file and send it. Open a session from before the switch that has an attachment. | pi can read the new file, and the old one still shows as an attachment, not as a path | |
| T5 | G3 | Check the sort of the session list, the default model and the voice | They are as you left them | |
| T6 | G2, 05 | `npx @robin-w151/pigeon machines` | It lists the computers you added, or says there are none | |
| T7 | G4 | If you have a second computer, install pi-mobile 0.11.0 there again and open its session on the phone. Switch it back after. | The session works. Without a second computer, story 05's test by hand covers this. | |
| T8 | G5, 05 | In the sandbox, `pi install npm:@robin-w151/pi-mobile@0.11.0`, start one more pi, and send it a prompt from the phone. Then run the command from the notice and restart. | The notice shows once, the prompt arrives once, and after the restart the notice is gone | |
| T9 | G6, 03 | Look at the icon on the Home Screen, in light and dark | Clear and recognisable | |
| T10 | G2, 07 | Open the old address of the repository, and an old link to a pull request | Both lead to `Robin-w151/pigeon` | |
| T11 | 06 | Read "Install" and "Moving from pi-mobile" in the README | You could follow both without help | |
| T12 | 08 | Run `setup.sh` a second time | It changes nothing | |
| T13 | Regression | Dictate a prompt, start voice mode, open a file, redo a message | All as before | |

#### 5. Outcome
- **Pass:** set this story and the epic's Status to Done. Delete `~/tmp-pigeon` and the backup from story 09.
- **Fail:** write each problem under Findings below (test number, what happened, what you expected). Claude turns them into fix stories before this checkpoint, or into a new epic. Then repeat this story. If Pigeon can't be used at all, roll back as in story 09.

#### Troubleshooting
- **The phone shows the old app** → a pi from before the switch serves it. Restart every pi, then reopen the app.
- **`sw.mjs` can't find a commit** → it needs `3031b96`, so use a full clone.
- **T8 shows two sessions, or a prompt arrives twice** → Pigeon didn't step back. That is a finding; remove pi-mobile meanwhile.

## Findings
- (filled in by the user during review and testing)

## Acceptance criteria
- [ ] Code changes of all stories reviewed; no open concerns (or concerns recorded as findings).
- [ ] Automated checks pass.
- [ ] Every manual test case passes, covering every epic goal and every story's acceptance criteria.
- [ ] User signs off; epic Status set to Done.

## Out of scope
- Fixing problems found here: they become new stories.
