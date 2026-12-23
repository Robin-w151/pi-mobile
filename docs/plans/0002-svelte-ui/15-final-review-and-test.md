# 15: Final review and test

**Epic:** [0002 Move the UI to Svelte](README.md)
**Owner:** Human
**Status:** Todo
**Depends on:** 14
**Size:** M — every area of the app on a real iPhone, voice included

## User story
As the owner of this project, I want to review and test all changes of epic 0002 before it is marked done, so that nothing stays live that I haven't seen working.

## Description
Final gate of the epic. The app must feel the same as before, on the real phone.

### Runbook

#### Prerequisites
- [ ] All other stories of this epic are Done
- [ ] `<BASE>`: the last commit on `main` before story 01
- [ ] A release with story 14 runs in the sandbox, installed as in [story 09](09-iphone-check.md), steps 1 to 3
- [ ] The iPhone with the existing Home Screen app
- [ ] A Mac with Node 22 or newer, and Chrome

#### 1. Review the changes
```zsh
git fetch && git diff <BASE>...origin/main --stat
```

Paths are in `web/src/lib/`, unless they start with another folder of the repo.

| Story | Main files changed | Look closely at |
|-------|--------------------|-----------------|
| 01 Logic modules | `connection/`, `shared/`, `voice/core.ts`, `transcript/cite/` | Moved, not changed |
| 02 Rune stores | `connection.svelte.ts`, `sessions.svelte.ts`, `transcript.svelte.ts`, each in its folder | Checks after `await`, order of events, state changes only through actions |
| 03 Header | `sessions/header/`, `shared/toasts/`, `notifications/` | – |
| 04 Sheets | `shared/sheet/` | Focus and clean-up |
| 05 Session sheets | `sessions/list/`, `sessions/model/`, `menu/` | – |
| 06 Transcript, 07 Streaming | `transcript/` | `{@html}` only gets text from `shared/markdown/md.ts` |
| 08 Composer | `composer/`, `shared/attachments/` | An error while sending keeps the text |
| 10 Message actions | `transcript/actions/`, `transcript/cite/`, `documents/` | – |
| 11 Computers, pairing | `computers/`, `notifications/` | Storage keys are unchanged |
| 12 Dictation, 13 Voice | `voice/` | Microphone is released at the end |
| 14 Clean-up | `AGENTS.md`, `docs/` | The documents match the code |

#### 2. Set up a test environment
1. **Get a clean checkout**
   ```zsh
   git clone https://github.com/Robin-w151/pi-mobile.git ~/tmp-pi-mobile && cd ~/tmp-pi-mobile
   npm ci
   ```
   **Expected:** no errors.

#### 3. Run automated checks
```zsh
npm run build
npm test
npm run typecheck
npm run check
npm run shots
```
**Expected:** all succeed. The full screenshot run takes a few minutes per theme and width.

#### 4. Manual test cases
On the iPhone, in the Home Screen app, unless noted.

| # | Covers | Steps | Expected | Result |
|---|--------|-------|----------|--------|
| T1 | G4, 03, 06–08 | Open a session, send a message, watch the reply, answer a question, send another | Works and looks as before | |
| T2 | G5, 11 | Check the computers, session sort, and voice settings | Nothing was lost, no new pairing | |
| T3 | 07 | Select text and open a tool step while pi writes | Both stay | |
| T4 | 08 | Type, attach a photo and a file, use a slash command | Works, no jump around the keyboard | |
| T5 | G3, 05 | Keep the session list open while a session starts, works and ends | The list follows by itself | |
| T6 | G3, 10 | Open Edit and redo on a message, run `/new` in the terminal | The sheet says it's no longer possible and keeps your text | |
| T7 | 10 | Redo a message, quote selected text, open a document and its Contents | As before | |
| T8 | 12 | Dictate a short message, then talk for over a minute | Text first, then a draft that you can change and send | |
| T9 | 13 | Use voice mode: ask, interrupt, answer a question by voice, mute, end | As before, and the microphone indicator goes away at the end | |
| T10 | 11 | Lock the phone, let pi finish, tap the notification | It opens that session | |
| T11 | 11 | In Safari: pair by QR code, then unpair | Both work. The Home Screen app stays paired. | |
| T12 | 04 | On the Mac, in Chrome with a small window: use the menu and the session list with the keyboard only | Everything is reachable, Escape closes, focus returns | |
| T13 | G4 | Switch the phone between light and dark | Both look right | |
| T14 | Regression | Flight mode, close the app fully, open it | It opens and says it can't reach pi | |
| T15 | Regression | Restart pi while a session is open | The app reconnects and shows the session | |
| T16 | G1, G2, 01, 02, 14 | On the Mac: `ls web/src` | No `legacy` folder | |
| T17 | G6, 02, 14 | On the Mac: `ls web/src/lib`, then open `web/src/lib/sessions/sessions.svelte.ts` | Only the feature folders from the epic's README. The store is a class like your `audio.svelte.ts`. | |

#### 5. Outcome
- **Pass:** set this story and the epic's Status to Done, and delete `~/tmp-pi-mobile`.
- **Fail:** write each problem under Findings (test number, what happened, what you expected). If the app is unusable, install the previous version. Claude turns findings into fix stories before this checkpoint. Then repeat it.

#### Troubleshooting
- **The phone shows the old app** → close it fully and open it again.
- **`npm run shots` finds no Chrome** → set `CHROME=/path/to/chrome`.

## Findings
- (filled in by the user during review and testing)

## Acceptance criteria
- [ ] Code changes of all stories reviewed; no open concerns (or concerns recorded as findings).
- [ ] Automated checks pass.
- [ ] Every manual test case passes, covering every epic goal and every story's acceptance criteria.
- [ ] User signs off; epic Status set to Done.

## Out of scope
- Fixing problems found here. They become new stories.
