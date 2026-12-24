# 13: Voice mode

**Epic:** [0002 Move the UI to Svelte](README.md)
**Owner:** Claude
**Status:** Done
**Depends on:** 05, 12
**Size:** L — the largest script, real-time audio, and realtime calls that the shots don't cover. Its engine only moves, which limits the risk.

## User story
As the user, I want to talk with pi as before, now with the screen drawn by Svelte.

## Description
Split the rest of `voice.js`, in `web/src/lib/voice/`:

- `mode/engine/`: the engine as plain modules. That is the session logic, the realtime engine (WebRTC), the basic engine (voice detection on the phone, recognition on the computer), tools and speech output. **Move the code, don't rewrite it.**
- `mode/VoiceMode.svelte`: the screen (`#voice`) with the orb, captions, question card, Mute and End.
- `mode/voice-mode.svelte.ts`: the store, with the state, the captions and Mute.
- `settings/`: `VoiceSettings.svelte` and `VoicePicker.svelte`: the settings and voices sheets.

The store listens to the connection and transcript stores for pi's events and passes them to the engine. The engine reports through callbacks to the store, and the screen shows the store. The engine is given the stores and functions it needs when it is created, because `get…Store()` doesn't work inside its callbacks.

## Acceptance criteria
- [x] Given each state (connecting, listening, thinking, working, speaking, asking, paused, offline), when previewed, then it looks as before.
- [x] Given a question from pi, when in voice mode, then the same card shows and can be answered by touch and by voice.
- [x] Given pi speaking, when you talk over it, then it goes quiet at once and stops after 800 ms (`BARGE_MS`).
- [x] Given Mute, End, Escape and the circle, when used by touch or keyboard, then they behave as today.
- [x] Given the computer goes offline and comes back, when in voice mode, then it says so once.
- [x] Given voice mode ends in any way, when it ends, then the microphone, the wake lock and the connection are released.
- [x] The comparison shows no unlisted changes in `voice` and `picker`.

## Technical notes
- The timing values (`BARGE_MS`, `GRACE_MS`, `SHORT_TURN_MS`) and their comments move unchanged. Reasons are in `docs/voice-best-practices.md`.
- The orb draws on a canvas with colours from CSS. Keep it a class that gets a canvas.
- `window.PiVoice` (`preview`, `onEvent`, `active`) and `PiVoiceDebug` stay for the tests.
- Cut the engine along the sections already marked in the file: lifecycle, pi events, tools, realtime engine, cascade engine.

### As built (for stories 14 and 15)
- **`voice/mode/engine/`** (no runes): `conversation.ts` holds one run of voice mode (lifecycle, who has the floor) and creates `realtime.ts`, `cascade.ts`, `speech.ts`, `events.ts`, `questions.ts`, `tools.ts` and `phone.ts` (wake lock, headset buttons). It gets the stores and callbacks in `VoiceDeps` (`types.ts`). The store makes a new one each time, and ignores what an ended one still reports.
- **`voice/prefs.ts`** has the settings kept on the phone, `voice/settings/voices.svelte.ts` the voices and their samples. `dictation.yieldTo` keeps dictation from starting during voice mode.
- **The screen stays in the page, hidden,** as before. The orb reads `voiceMode.orb` in every frame.
- **Order on iOS,** as before, all in the tap: audio context, an empty utterance, `getUserMedia`; then the wake lock, the silent audio element and the media session. `talking` checks it.
- **Tests:** `test/voice-mode.test.ts`; `talking`, `basic`, `ending`, `away`, `late` and `voices` in `test/ui/live.mjs`, with a made-up `RTCPeerConnection` in the page and `call on`, `hear <words>`, `speech on` and `push` in the fixture. `talking`, `basic` and `away` pass on the old code too. `ending` does but for the sentence when the session stops. `late` and `voices` fail there because of the bugs below.
- **Changed on purpose:**
  - Ending while something is on its way (the microphone, the wake lock, the call): it is let go of when it comes. Before, the microphone, the timers and the call stayed on.
  - Tapping the circle or the button while it connects starts nothing twice.
  - "That session stopped." is said, as `docs/voice.md` has it. Before, voice mode had already gone to the next session and said nothing.
  - Basic voice speaks again after you talked over it; its speech stayed paused.
  - Changing the session ends the undo window (before, its answer went to the new session) and "pi needs you", if the new one asks nothing.
  - A sample ends with the voices sheet. The settings sheet follows the engine, and what you set by voice. The card and the session's name follow the stores.
  - The undo window goes on when the voice model answers the same question too. Before, that answered no.
  - Open mic chosen during your turn ends the turn in basic voice, which heard nothing after it before.
  - Basic voice keeps the session you talked to: your words, and answers, don't go to one opened meanwhile.
  - Unpaired ends voice mode. The words of the last time no longer show when it opens.
- **As before, and worth a story:** when the microphone ends by itself, the note says "Tap the circle to restart", but a tap only makes a sound. A voice picked while the call connects is ignored until the next call. The focus doesn't move into voice mode, and the page behind it stays reachable. With forced colours the page behind shows through it.
- **Left in `web/src/legacy/` for story 14:** `main.js` (which `test/ui/sw.mjs` appends to), `app.js` (only the tests' hooks) and `state.svelte.ts`. With them go `share()` and the import in `routes/+layout.svelte`, and `loadScripts` in `lib/app/start.ts`: no listener depends on it any more. `old.ts`, `OldSheet.svelte`, `globals.js` and `.sheet-old` are gone already.

## Testing
- Shots `voice` and `picker`, with `--forced` and `--reduced`.
- `test/e2e/turns.mjs` with a scripted microphone, see `docs/voice.md` → Verification. It needs a running pi and an account, so note it if it can't run in the session.

## Out of scope
- New voice features, and the terminal's voice mode in `packages/pi-speech`.
