# 06: Final review and test

**Epic:** [0006 Resume closed sessions](README.md)
**Owner:** Human
**Status:** Todo
**Depends on:** 05
**Size:** S — one flow with a handful of cases, on one computer with herdr and one phone

## User story
As the owner of this project, I want to review and test all changes of epic 0006 before it is marked done, so that nothing ships that I haven't seen working.

## Description
Final gate of the epic: review the code changes of all stories, then test the whole feature with a real pi, herdr and phone against the epic's goals and every story's acceptance criteria.

### Runbook

#### Prerequisites
- [ ] All other stories of this epic are Done
- [ ] Branch: `<FEATURE_BRANCH>` (TODO: confirm when the epic is built)
- [ ] A computer with Node 22 or newer, pi, herdr and Chrome, and with Tailscale as usual
- [ ] An iPhone with the Home Screen app, paired with that computer
- [ ] For T9: a second computer
- [ ] The version that is installed now, for going back: `pi list` shows it

#### 1. Review the changes
```sh
git fetch && git diff origin/main...origin/<FEATURE_BRANCH> --stat
```
| Story | Main files changed | Look closely at |
|-------|--------------------|-----------------|
| 01 List | `src/closed-sessions.ts`, `src/hub.ts`, `src/bridge.ts`, `src/protocol.ts` | No path or message text goes to the phone; what happens when the hub can't say which sessions are open |
| 02 Resume | `src/bridge.ts`, `src/herdr.ts`, `web/src/lib/connection/fleet.ts` | The checks before a start, `resume` in both lists `ACTIONS`, the order of pi's arguments |
| 03 Trust question | `web/src/lib/sessions/list/` | Only moved, nothing changed |
| 04 Browse | `web/src/lib/sessions/list/` | Late answers are dropped; words for an older pi |
| 05 Resume on the phone | `web/src/lib/sessions/list/`, `README.md`, `.changeset/` | What happens after each `await`; the changeset reads well |

#### 2. Set up a test environment
1. **Get a clean checkout and build it**
   ```sh
   git clone https://github.com/Robin-w151/pilark.git ~/tmp-pilark && cd ~/tmp-pilark
   git switch <FEATURE_BRANCH>
   npm ci
   npm run build
   ```
   **Expected:** no errors, and `web/build/` exists.
2. **Use it in pi instead of the installed version**
   ```sh
   pi remove npm:@robin-w151/pilark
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
node test/ui/shots.mjs --only app,machines --width 390
```
Set `CHROME=<PATH_TO_CHROME>` first if Chrome isn't in its usual place.

**Expected:** all succeed. Look at the pictures of Resume in `shots/`, in light and dark.

These cases are covered by tests, not by hand: old pi or hub, lost answers, two quick taps, more than 100 sessions, broken files, late answers of another computer.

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
- **Pass:** merge the pull request, and set this story and the epic's Status to Done. The release is merging "Version Packages". Then go back to the published version:
  ```sh
  pi remove ~/tmp-pilark
  pi install npm:@robin-w151/pilark
  ```
- **Fail:** write each problem under Findings below (test number, what happened, what you expected). Claude turns findings into fix stories before this checkpoint, or into a follow-up epic. Then repeat this story.

#### Troubleshooting
- **There is no Resume** → an older pi still hosts the hub. Quit every pi, start one again and reload the app. It also needs a pi that runs in herdr.
- **"Restart pi on …"** → that pi was started before the update.
- **pi doesn't appear after a tap** → look at the new herdr tab: its shell or pi may be waiting for an answer.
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
