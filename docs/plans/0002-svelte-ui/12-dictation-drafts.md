# 12: Dictation and drafts

**Epic:** [0002 Move the UI to Svelte](README.md)
**Owner:** Claude
**Status:** Todo
**Depends on:** 09
**Size:** L — gesture, recorder and a live document work together, and only part of it can be tested without a phone

## User story
As the user, I want to dictate short messages and long drafts as before, now drawn by Svelte.

## Description
Split `draft.js` and the dictation part of `voice.js` into engine and screen, in `web/src/lib/voice/`:

- `audio/`: recorder, WAV encoding, cutting at pauses, levels, earcons. Plain modules without page elements.
- `dictation/`: `Mic.svelte` (the button with hold and tap), `DictationBar.svelte` (the strip with its waveform), and the store `dictation.svelte.ts`. Which phase may follow which is in `phases.ts`, without runes.
- `draft/`: `DraftSheet.svelte` and the store `draft.svelte.ts` with the draft's blocks.

## Acceptance criteria
- [ ] Given the mic button, when held, then it records until released. When tapped, it toggles.
- [ ] Given a recording, when sending the message or switching session, then the recording is dropped, as today.
- [ ] Given a long dictation, when it becomes a draft, then blocks update in place, changes glow, and removed text stays struck through for three seconds.
- [ ] Given a draft you scrolled, when it changes, then it doesn't scroll by itself.
- [ ] Given the computer lost the draft, when finishing, then the whole recording becomes a normal dictation.
- [ ] Given reduced motion or forced colours, when a draft changes, then the margin marks show instead of the glow.
- [ ] Given nine minutes of recording, when reached, then the warning shows.
- [ ] The comparison shows no unlisted changes in `draft` and `voice`.

## Technical notes
- Voice mode is still old code until story 13, and uses the same earcons and WAV encoding. Hand them to it through `legacy/globals.js`, don't keep a copy.
- The waveform draws on a canvas in every frame. Keep it out of component state.
- Start the microphone and the audio context inside the tap, or iOS refuses.
- Key draft blocks by their ID. Glow and strike-through depend on the element staying the same.
- `window.PiDraft` and `PiDraftDebug` stay for the shots and for `test/e2e/draft.mjs`.

## Testing
- Unit tests for `phases.ts`, including a release before the microphone has started.
- `test/voice-core.test.ts` already covers `DraftUplink` against the computer's side.
- Shots `draft` and `voice`, with `--forced` and `--reduced`.

## Out of scope
- Voice mode (story 13).
- Changes to recognition or drafting in `packages/pi-speech`.
