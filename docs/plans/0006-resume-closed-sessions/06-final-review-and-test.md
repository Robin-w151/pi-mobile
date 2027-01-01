# 06: Final review and test

**Epic:** [0006 Resume closed sessions](README.md)
**Owner:** Human
**Status:** In progress
**Depends on:** 05
**Size:** M — one feature, but eleven cases, two computers, VoiceOver and a changed pi installation

## User story
As the owner of this project, I want to review and test all changes of epic 0006 before it is marked done, so that nothing ships that I haven't seen working.

## Description
Final gate of the epic: review the code changes of all stories, then test the whole feature with a real pi, herdr and phone against the epic's goals and every story's acceptance criteria.

### Runbook

#### Prerequisites
- [x] All other stories of this epic are Done
- [x] Branch: `feature/resume-closed-sessions`
- [ ] A computer with Node 22 or newer, pi, herdr and Chrome, and with Tailscale as usual
- [ ] An iPhone with the Home Screen app, paired with that computer
- [ ] For T9: a second computer
- [ ] `<PILARK_SOURCE>`: Pilark's source exactly as `pi list` shows it now, with its version if it has one, for example `npm:@robin-w151/pilark`. Note it for going back

#### 1. Review the changes
```sh
git fetch && git diff origin/main...origin/feature/resume-closed-sessions --stat
```
| Story | Main files changed | Look closely at |
|-------|--------------------|-----------------|
| 01 List | `src/closed-sessions.ts`, `src/hub.ts`, `src/bridge.ts`, `src/protocol.ts` | No path or message text goes to the phone; what happens when the hub can't say which sessions are open |
| 02 Resume | `src/resume.ts`, `src/bridge.ts`, `src/herdr.ts`, `src/project-trust.ts`, `web/src/lib/connection/fleet.ts` | The checks before a start, when a session counts as starting, `resume` in both lists `ACTIONS`, the order of pi's arguments |
| 03 Trust question | `web/src/lib/sessions/list/` | Only moved, nothing changed |
| 04 Browse | `web/src/lib/sessions/list/` | Late answers are dropped; words for an older pi |
| 05 Resume on the phone | `web/src/lib/sessions/`, `web/src/lib/transcript/transcript.svelte.ts`, `web/src/lib/connection/fleet.ts`, `README.md`, `.changeset/` | When the phone stops waiting for a session; what happens after each `await`; the changeset reads well |

#### 2. Set up a test environment
1. **Get a clean checkout and build it**
   ```sh
   git clone https://github.com/Robin-w151/pilark.git ~/tmp-pilark && cd ~/tmp-pilark
   git switch feature/resume-closed-sessions
   npm ci
   npm run build
   ```
   **Expected:** no errors, and `web/build/` exists.
2. **Use it in pi instead of the installed version**
   ```sh
   pi remove <PILARK_SOURCE>
   pi install ~/tmp-pilark
   ```
   **Expected:** `pi list` shows the checkout.
3. **Quit every pi, then start two in herdr,** in two different projects.
   **Expected:** both are in the session list on the phone. If not, run `/remote`.
4. **Reload the app on the phone.**
   **Expected:** **Resume** stands beside **New session** in the session list.

#### 3. Run automated checks
```sh
npm run typecheck
npm run check
npm test --ignore-scripts
node test/ui/live.mjs
node --experimental-strip-types --no-warnings test/ui/sw.mjs
node test/ui/shots.mjs --only app,machines --width 390,320
```
Set `CHROME=<PATH_TO_CHROME>` first if Chrome isn't in its usual place.

The pictures take more than 10 minutes in both themes; add `--theme dark` for a shorter run.

**Expected:** all succeed. Look at the pictures of Resume in `shots/`, in light and dark.

**Covered by tests, not by hand.** Claude fills in the names while building the stories. Check that each is in the list of passed tests.

| Story | What | Where | Name |
|-------|------|-------|------|
| 01 | More than 100 sessions, broken files, no text, no sessions folder | `test/closed-sessions.test.ts` | "closed sessions: the 100 latest of many, and more"; "closed sessions: broken files, empty sessions and ones without a folder are left out"; "closed sessions: a first prompt with files goes by its words, only files by the first one's name, no text by nothing"; "closed sessions: no sessions folder is an empty list" |
| 01 | A custom session folder beside the default one | `test/closed-sessions.test.ts` | "closed sessions: a custom session folder beside the default one, each session once" |
| 01 | An older hub, and one that can't say what is open | `test/extension.test.ts` | "closed sessions: an older hub still tells which are open, and a hub that can't is an error" |
| 02 | The herdr workspace, and the order of pi's arguments | `test/herdr.test.ts` | "a new session opens a tab in the workspace already in that folder, else a new workspace" |
| 02 | The session file or folder is gone; an unknown ID or a path | `test/extension.test.ts` | "resume: nothing starts without herdr, for a session open elsewhere, or when its file or folder is gone"; "resume: a closed session starts in herdr, in its folder, known only by its ID" |
| 02 | Two requests at once, one during a slow start, a retry after a failure | `test/extension.test.ts` | "resume: one pi for two requests at once, a repeat, and one during a slow start; again after a failure" |
| 04 | An older pi, late answers of another computer, a session that opens or closes under the list | `live.mjs` | `resumable`; `resumableThere` |
| 04 | Both buttons at 320 px, with 30 sessions | `shots.mjs` | "both buttons under 30 sessions" |
| 05 | Two quick taps, a lost connection, a session opened elsewhere during the tap | `live.mjs` | `resuming`; `resumingLost` |
| 05 | The words when you close a session | `test/session-list.test.ts` | "closing names the way back that works there: Resume with a pi in herdr that stays, else /resume" |

#### 4. Manual test cases
| # | Covers | Steps | Expected | Result |
|---|--------|-------|----------|--------|
| T1 | G1, G2, 02, 05 | On the phone, name a session "Resume me" and tell pi a word to remember. Close it from the phone. Tap Sessions → Resume → "Resume me". Ask for the word | A herdr tab opens in the same folder, named after the session. The phone shows the old messages. pi knows the word, and the model is the same as before | |
| T2 | G1, 01, 04 | Quit a pi in the terminal with Ctrl+D. Open Resume | The session is at the top, with its time and first prompt | |
| T3 | G1, 04 | Search for a word of a first prompt, then for a folder | Only matching sessions show. The list is usable with the keyboard open | |
| T4 | G3, 01, 02 | Open Resume on the phone. In a terminal, run `pi --resume` and open one of the sessions | It leaves the list on the phone. Nothing is started twice | |
| T5 | G4, 02, 05 | Close a session in a throwaway folder, and rename the folder. Open Resume | The session says that its folder is gone, and can't be tapped | |
| T6 | G4, 03, 05 | Make a folder with `.pi/extensions/` and an extension file in it. Start pi there, trust it for this session only, send a message, close it. Resume it | The phone asks about trust, and starts nothing before you answer. Back returns to the list. Trust once starts pi | |
| T7 | 01 | Close sessions until one pi is left, then choose Start a new session there. Open Resume | The old session is in the list, and can be resumed | |
| T8 | Regression 03 | Start a New session in a known folder, and in one that needs trust | Works as before, with the default model of the phone | |
| T9 | 04 | With a second computer, change the computer in Resume | Each shows its own sessions. Without an updated Pilark, it says what to update | |
| T10 | 04, 05 | Tap a session, and lock the phone at once. Unlock it after 10 seconds | The phone shows the resumed session. Only one pi runs for it | |
| T11 | 04 | Turn on VoiceOver and go through the list | Each row says name, time, first prompt and folder | |

#### 5. Outcome
- **Pass:** merge the pull request, and set this story and the epic's Status to Done. The release is merging "Version Packages". Once it is published, go back to the published version (below), and restart every pi.
- **Fail:** write each problem under Findings below (test number, what happened, what you expected). Claude turns findings into fix stories before this checkpoint, or into a follow-up epic. Then repeat this story.

#### 6. Go back to the published version
After a pass, or at any time if the test version gets in your way:
```sh
pi remove ~/tmp-pilark
pi install <PILARK_SOURCE>
```
If your source names a version, use the new one after the release. Then quit every pi, start one again and reload the app.

**Expected:** `pi list` shows the published package. Sessions you resumed stay usable.

#### Troubleshooting
- **There is no Resume** → an older pi still hosts the hub. Quit every pi, start one again and reload the app. It also needs a pi that runs in herdr.
- **"Restart pi on …"** → that pi was started before the update.
- **pi doesn't appear after a tap** → look at the new herdr tab: its shell or pi may be waiting for an answer.
- **"Workspace … not found" right after closing a session** → herdr was still closing the old tab. Nothing started: tap again.
- **A session you have open shows as closed** → its pi isn't shared. Run `/remote` in it.

## Findings
- (filled in by the user during review and testing)

## Acceptance criteria
- [ ] Code changes of all stories reviewed; no open concerns (or concerns recorded as findings).
- [ ] Automated checks pass.
- [ ] Every manual test case passes. Together with the automated checks they cover every epic goal (G5 by the review of 01 and the tests of 02) and every story's acceptance criteria.
- [ ] User signs off; epic Status set to Done.

## Out of scope
- Fixing problems found here — they become new stories.
