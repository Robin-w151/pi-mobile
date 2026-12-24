# 15: Final review and test

**Epic:** [0002 Move the UI to Svelte](README.md)
**Owner:** Human
**Status:** Done
**Depends on:** 14
**Size:** M — every area of the app on a real iPhone, voice included

## User story
As the owner of this project, I want to review and test all changes of epic 0002 before it is marked done, so that nothing stays live that I haven't seen working.

## Description
Final gate of the epic. The app must feel the same as before, on the real phone.

### Runbook

#### Prerequisites
- [x] All other stories of this epic are Done
- [x] The last commit on `main` before story 01: `4062a83`
- [x] Version 0.5.2, the release with story 14, runs in the sandbox, installed as in [story 09](09-iphone-check.md), steps 1 to 3
- [x] The iPhone with the existing Home Screen app
- [x] A Mac with Node 22 or newer, and Chrome
- [x] A second computer with pi and the same pi-mobile version, installed as in [epic 0001, story 11](../0001-sveltekit-package/11-switch-sandbox.md). The iPhone can reach it over HTTPS.

#### 1. Review the changes
```zsh
git fetch && git diff 4062a83...origin/main --stat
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
| T1 | G4, 03, 06–08 | Open a session, send a message, watch the reply, answer a question, send another | Works and looks as before | Pass |
| T2 | G5, 11 | Check the computers, session sort, and voice settings | Nothing was lost, no new pairing | Pass |
| T3 | 07 | Select text and open a tool step while pi writes | Both stay | Pass |
| T4 | 08 | Type, attach a photo and a file, use a slash command | Works, no jump around the keyboard. That the header moves off the screen is accepted (story 09) | Pass |
| T5 | G3, 05 | Keep the session list open while a session starts, works and ends | The list follows by itself | Pass |
| T6 | G3, 10 | Open Edit and redo on a message, run `/new` in the terminal | The sheet says it's no longer possible and keeps your text | Pass |
| T7 | 10 | Redo a message, quote selected text, open a document and its Contents | As before | Pass |
| T8 | 12 | Dictate a short message, then talk for over a minute | Text first, then a draft that you can change and send | Pass |
| T9 | 13 | Use voice mode: ask, interrupt, answer a question by voice, mute, end | As before, and the microphone indicator goes away at the end | Not tested with realtime |
| T10 | 11 | Don't type in a pi terminal for two minutes. From the phone, give pi a task of at least 30 seconds, lock the phone, let pi finish, tap the notification | It opens that session | Pass in the second try, see Findings |
| T11 | 11 | In Safari: pair by QR code, then unpair | Both work. The Home Screen app stays paired. | Pass |
| T12 | 04 | On the Mac, in Chrome with a small window: use the menu and the session list with the keyboard only | Everything is reachable, Escape closes, focus returns | Pass |
| T13 | G4 | Switch the phone between light and dark | Both look right | Pass |
| T14 | Regression | Flight mode, close the app fully, open it | It opens and says it can't reach pi | Pass |
| T15 | Regression | Restart pi while a session is open | The app reconnects and shows the session | Pass |
| T16 | G1, G2, 01, 02, 14 | On the Mac: `ls web/src` | No `legacy` folder | Pass |
| T17 | G6, 02, 14 | On the Mac: `ls web/src/lib`, then open `web/src/lib/sessions/sessions.svelte.ts` | Only the feature folders from the epic's README. The store is a class like your `audio.svelte.ts`. | Pass |
| T18 | 05 | Rename a session, then close it, both with **⋯** in the session list | The list follows, and nothing else closes | Pass |
| T19 | 06 | In a long session: tap Load earlier messages, scroll up with the arrow, open an image and close it | What's on screen stays in place | Pass |
| T20 | 08 | Type a text and attach a file over 10 MB. Then turn on flight mode and try to send. | A message names the file. Send is disabled or shows an error, and the text stays. | Pass |
| T21 | 11 | Under **⋯**, turn notifications off, then on again. Repeat T10. | The notification arrives | Pass |
| T22 | 13 | Use voice mode, turn on flight mode for a few seconds, then turn it off | It says once that the computer is offline | Not tested with realtime |
| T23 | 13 | In the sandbox, set `"realtime": "off"` in `~/.pi/agent/pi-speech/config.json` and restart pi. Repeat T9. Then undo the change and restart pi. | Voice mode works with the basic engine too | Pass |
| T24 | G5, 11 | On the second computer: `/remote pair`. On the phone: **⋯ → Computers → Add a computer**, then scan the code. | Its sessions join the list, labelled with its name. The first computer stays. | Pass |
| T25 | 03, 11 | Stop pi on the second computer | The app says it can't be reached. The first computer's sessions still work. | Pass |
| T26 | 11 | Start it again, then **⋯ → Computers →** the second computer **→ Remove from this phone**. Repeat T10. | Its sessions are gone, and the first computer still notifies | Pass |
| T27 | G4, 14 | On GitHub, read the comparison with the epic's starting point in the pull request of story 14 | Only shots on the list of exceptions differ | Pass |
| T28 | 10 | Tap one of your messages, then **Edit and redo** | The keyboard comes up with the cursor at the end of the text | Pass |
| T29 | 10 | Hold on a word in pi's answer to select it | **Cite** shows beside the selection, clear of the iPhone's own menu. A tap quotes it in your message. | Pass |
| T30 | 10 | Attach an image, tap into the message box, then remove the image | The keyboard stays | Accepted: the keyboard closes, see Findings |
| T31 | 11 | **⋯ → Computers → Add a computer → Scan QR code**, then **Paste link instead** | The camera's light goes off, and the keyboard comes up in the field | Pass |
| T32 | 12 | In the iPhone's settings for the site, set the microphone to **Ask**. Hold the mic, allow the microphone, then talk. | It records. The strip says how to finish. | Pass |
| T33 | 12 | Dictate for over 30 seconds until the draft shows, finish, then tap **Edit as text** | The keyboard comes up in the draft's text | Pass |
| T34 | 12 | Dictate, let another app take the microphone (e.g. a call), go back and tap ✓ | What you said until then becomes the message | Pass |
| T35 | 12 | Dictate, switch session while recording, then tap ✓ | The recording goes on, and the text lands in the message box | Pass |
| T36 | 13 | Start voice mode. While pi speaks, talk over it, then say "mm-hmm" over its next answer. | Your words make it quiet at once, and it stops. After "mm-hmm" it goes on. | Not tested with realtime |
| T37 | 13 | Repeat T36 with the basic engine (T23) | It stops, and its next answer is spoken again | Pass |
| T38 | 13 | In voice mode, press play/pause on a headset. Then leave the phone alone for two minutes. | The headset works like a tap on the circle, and the screen stays on | Not tested with realtime |
| T39 | 13 | Tap **Voice mode** and end it at once, while it says it is connecting | The iPhone's microphone sign goes off, and nothing speaks afterwards | Not tested with realtime |
| T40 | 12 | Type a few words, dictate, tap ✓, and type on while it says "Understanding what you meant…" | What you typed is still there, together with what you said | Pass |
| T41 | 13 | With the basic engine (T23) and **Push to talk**: tap the circle, talk, then choose **Open mic** in the voice settings | Your words go to pi, and it listens again | Pass |

#### 5. Outcome
- **Pass:** set this story and the epic's Status to Done, and delete `~/tmp-pi-mobile`.
- **Fail:** write each problem under Findings (test number, what happened, what you expected). If the app is unusable, install the previous version as in [story 09](09-iphone-check.md), "Rollback". Claude turns findings into fix stories before this checkpoint. Then repeat it.

#### Troubleshooting
- **The phone shows the old app** → close it fully and open it again.
- **The second computer can't be paired** → open its address in Safari on the iPhone. If the page doesn't load, the phone can't reach it.
- **Notifications don't come back in T21** → look at `~/.pi/agent/pi-mobile/push.log` in the sandbox.
- **`npm run shots` finds no Chrome** → set `CHROME=/path/to/chrome`.

## Findings
Tested with 0.5.2, and reported by the user: the code is reviewed, the automated checks pass, and so do all tests not named here.
- **Realtime voice mode** couldn't be tested on the iPhone. The user decided to finish without it, so T9, T22, T36, T38 and T39 are untested with a real call. The scenarios in `test/ui/live.mjs` only simulate one. A problem found later becomes its own fix.
- **T10:** no push notification arrived in the first try. In the second, with the steps as they are now, it did. The hub sends none in these cases, all older than this epic:
  - You typed in a pi terminal on that computer in the last two minutes (`PRESENCE_MS` in `src/hub.ts`).
  - pi worked for 20 seconds or less, or was aborted (`agentSettled` in `src/bridge.ts`).
  - The phone has no subscription at this computer (**⋯ → notifications**).
  If the push service refused it, `~/.pi/agent/pi-mobile/push.log` says why. The steps of T10 didn't mention the first two; they do now.
- **T30:** removing the image closes the keyboard, because the text field loses the focus. `Attachments.svelte` expects an iPhone to leave the focus in the text after a tap, which isn't so here. The old app didn't keep the keyboard on purpose either: it moved the focus to the next button. The user accepted it as it is.

## Acceptance criteria
- [x] Code changes of all stories reviewed; no open concerns (or concerns recorded as findings).
- [x] Automated checks pass.
- [ ] Every manual test case passes, covering every epic goal and every story's acceptance criteria. Not met in full: realtime voice is untested, and T30 is accepted as it is. The user finishes the epic without them.
- [x] User signs off; epic Status set to Done.

## Out of scope
- Fixing problems found here. They become new stories.
