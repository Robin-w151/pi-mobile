# 13: Voice mode

**Epic:** [0002 Move the UI to Svelte](README.md)
**Owner:** Claude
**Status:** Todo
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
- [ ] Given each state (connecting, listening, thinking, working, speaking, asking, paused, offline), when previewed, then it looks as before.
- [ ] Given a question from pi, when in voice mode, then the same card shows and can be answered by touch and by voice.
- [ ] Given pi speaking, when you talk over it, then it goes quiet at once and stops after 800 ms (`BARGE_MS`).
- [ ] Given Mute, End, Escape and the circle, when used by touch or keyboard, then they behave as today.
- [ ] Given the computer goes offline and comes back, when in voice mode, then it says so once.
- [ ] Given voice mode ends in any way, when it ends, then the microphone, the wake lock and the connection are released.
- [ ] The comparison shows no unlisted changes in `voice` and `picker`.

## Technical notes
- The timing values (`BARGE_MS`, `GRACE_MS`, `SHORT_TURN_MS`) and their comments move unchanged. Reasons are in `docs/voice-best-practices.md`.
- The orb draws on a canvas with colours from CSS. Keep it a class that gets a canvas.
- `window.PiVoice` (`preview`, `onEvent`, `active`) and `PiVoiceDebug` stay for the tests.
- Cut the engine along the sections already marked in the file: lifecycle, pi events, tools, realtime engine, cascade engine.

## Testing
- Shots `voice` and `picker`, with `--forced` and `--reduced`.
- `test/e2e/turns.mjs` with a scripted microphone, see `docs/voice.md` → Verification. It needs a running pi and an account, so note it if it can't run in the session.

## Out of scope
- New voice features, and the terminal's voice mode in `packages/pi-speech`.
