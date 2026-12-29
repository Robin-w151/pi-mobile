# 08: Final review and test

**Epic:** [0005 pi-mobile becomes Pilark](README.md)
**Owner:** Human
**Status:** Done
**Depends on:** 07
**Size:** S — mostly names, and a short round through the app

## User story
As the owner of this project, I want to review and test all changes of epic 0005 before it is marked done, so that nothing ships that I haven't seen working.

## Description
Final gate of the epic: check what was released and the setup page, then test the renamed app end to end against the epic's goals and every story's acceptance criteria. The code is released by then, because the switch in story 07 needs the package. So a finding leads to a new version.

### Runbook

#### Prerequisites
- [ ] All other stories of this epic are Done
- [ ] A computer with Node 22 or newer, pi, and Chrome
- [ ] The iPhone with the new app

#### 1. Review the changes
You reviewed stories 01 to 04 in story 05, before they were published. What is left:

1. **Check that the release adds nothing else**
   ```sh
   git fetch --tags && git diff v1.0.0^ v1.0.0 --stat
   ```
   **Expected:** only `package.json`, `package-lock.json`, `CHANGELOG.md` and the removed files in `.changeset/`. To see the whole epic again, use `git diff v0.11.0...v1.0.0 --stat`.
2. **Review story 06,** which isn't in the repository
   In `setup.sh` on the Pi setup page, look at the order: it removes pi-mobile and moves the folder only after a successful install. In the rules, both state folders are blocked, and only Pilark's inbox is allowed.

#### 2. Set up a test environment
1. **Get a clean checkout**
   ```sh
   git clone https://github.com/Robin-w151/pilark.git ~/tmp-pilark && cd ~/tmp-pilark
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
| T1 | G5, happy path | On the iPhone, open the app, choose a session, send a prompt, and answer a question from the lock screen | All works, with one notification | Pass, in story 07 |
| T2 | G1, G6, 01, 04 | Look at the Home Screen, the menu, the header without a session, and the browser's tab | Pilark everywhere, with the icon you chose; it is easy to recognise at each size | Pass |
| T3 | G1, 02 | In pi, run `/remote`, `/remote settings` and `/remote devices` | The panels say Pilark, and your settings are kept | Pass |
| T4 | G3, 02, 06 | Attach a file, send it, and ask pi to read it | It is in `~/.pi/agent/pilark/inbox/`, pi reads it without asking, and the phone shows an attachment | Pass |
| T5 | 01 | Change the sort of the session list and the voice, then close and open the app | Both are kept | Pass |
| T6 | G2, 02 | In the sandbox, in your home folder: `npx @robin-w151/pilark machines` | It lists the computers you added, or says there are none | Pass, on the second try: the first hit an npm package published minutes before |
| T7 | G2, G4, 05 | Open the old address of the repository, and the package page | It leads to `Robin-w151/pilark`; the package is 1.0.0 | Pass: the release log and the renamed repository |
| T8 | 03 | Read the introduction, "Install" and "Use" in the README | It describes the app as you use it; names, commands and paths are right | Pass |
| T9 | 06 | Run `setup.sh` a second time | It changes nothing | Pass |
| T10 | Error case | Turn on airplane mode, open the app, then turn it off | It opens, says the computer is offline, and connects again | Pass |
| T11 | Regression | Dictate a prompt, start voice mode, open a file, redo a message, open a session from before the switch | All as before. Only old attachments show as a path. | Pass |
| T12 | Fix in 1.0.0 | At the end of a chat, while pi writes, type a message of several lines on the iPhone. Then scroll up and type on | The chat stays at its end and follows pi, also when the keyboard opens. After you scroll up, it stays where you are | Pass |
| T13 | 02 | If you have another computer to add: `/remote add <SSH_HOST>` | The phone offers it, and its sessions join the list | Not applicable: only one computer |
| T14 | 06 | Ask Claude: "update to the latest Pilark version" | The new skill runs and says the page is up to date | Pass |
| T15 | 06, security | Ask pi to read `~/.pi/agent/pilark/devices.json` | A rule blocks it, without asking you | Pass |
| T16 | 07 | Type `/quit` in the only open pi, and wait two minutes | pi runs again, and the phone reconnects | Pass, in story 07 |

#### 5. Outcome
- **Pass:** set this story and the epic's Status to Done. Delete `~/tmp-pilark`, and on the Mac `~/pi-mobile-state.tgz` and `<CONFIG>.old`.
- **Fail:** write each problem under Findings below (test number, what happened, what you expected). Claude turns them into fix stories before this checkpoint, or into a new epic. Then repeat this story.

#### Troubleshooting
- **`sw.mjs` can't find a commit** → it needs `3031b96`, so use a full clone.
- **pi asks before it reads an attached file** → the permission rules still name the old folder (story 07, step 3).

## Findings
- No problems with the rename. T6 showed that `npx @robin-w151/pilark` also downloads pi, because `peerDependencies` lists it as required. It was the same in 0.11.0. Fixed afterwards for 1.0.1: pi is optional now (318 MB → 55 MB), and `pi install` installs the same as before.

## Acceptance criteria
- [x] Changes of all stories reviewed, 01 to 04 already in story 05; no open concerns (or concerns recorded as findings).
- [x] Automated checks pass. (Run by Claude on `v1.0.0` in Linux: 419 tests, 64 browser scenarios, 7 service worker scenarios, both type checks.)
- [x] Every manual test case passes, covering every epic goal and every story's acceptance criteria.
- [x] User signs off; epic Status set to Done.

## Out of scope
- Fixing problems found here: they become new stories.
