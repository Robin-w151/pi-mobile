# 12: Dictation and drafts

**Epic:** [0002 Move the UI to Svelte](README.md)
**Owner:** Claude
**Status:** Done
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
- [x] Given the mic button, when held, then it records until released. When tapped, it toggles.
- [x] Given a recording, when sending the message, then the recording is dropped. When switching session, then it goes on, as today.
- [x] Given a long dictation, when it becomes a draft, then blocks update in place, changes glow, and removed text stays struck through for three seconds.
- [x] Given a draft you scrolled, when it changes, then it doesn't scroll by itself.
- [x] Given the computer lost the draft, when finishing, then the whole recording becomes a normal dictation.
- [x] Given reduced motion or forced colours, when a draft changes, then the margin marks show instead of the glow.
- [x] Given nine minutes of recording, when reached, then the warning shows.
- [x] The comparison shows no unlisted changes in `draft` and `voice`.

## Technical notes
- Voice mode is still old code until story 13, and uses the same earcons and WAV encoding. Hand them to it through `legacy/globals.js`, don't keep a copy.
- The waveform draws on a canvas in every frame. Keep it out of component state.
- Start the microphone and the audio context inside the tap, or iOS refuses.
- Key draft blocks by their ID. Glow and strike-through depend on the element staying the same.
- `window.PiDraft` and `PiDraftDebug` stay for the shots and for `test/e2e/draft.mjs`.

### As built (for stories 13 to 15)
- **Switching session doesn't drop a recording,** and never did: the criterion said otherwise and was corrected (the user's decision). The code before this epic, `docs/voice.md` ("Sessions") and `docs/design-principles.md` agree that the composer, with its recording and draft, is shared by all sessions. It stays so; only sending a message drops a recording. `interrupting` in `test/ui/live.mjs` holds this, and passes on the old code too.
- **`voice/audio/`** (no runes, for both): `context.ts` (`audioContext`, the only one), `microphone.ts` (`MIC`, `micError`), `recorder.ts` (`Recording`: one recording, whole), `capture.ts` and `chunker.ts` (chunks for the computer), `wav.ts`, `levels.ts` (`analyserFor`, `levelOf`, `drawWave`), `earcons.ts`. voice.js gets what it needs as `window.PiVoiceAudio`. `EARCONS` and `Chunker` left `core.ts`; `DraftUplink`, `draftClock` and `markdownBlocks` are still there.
- **Order in the page:** composer, draft, dictation. The composer store has no hooks any more. The draft store gives itself with `composer.setDraft`, and dictation listens to `composer.listen({ send })`. `composer.write(text)`, `value` and `focus()` are for code that changes your text.
- **For voice mode:** call `dictation.makeWay()` before it takes the microphone (`PiMobile.endDictation` in old code).
- **`window.PiDraft` is the draft store.** `open` is a function because the shots replace it. `PiVoice.stopDictation` is gone, and so are `updateSend`, `sendText`, `images`, `files`, `clearAttachments`, `attachmentsRead` and `mdNode` of `PiMobile`, and `attachments` and `sending` of `S`. `icon`, `row`, `group`, `openSheet` stay for story 13.
- **Order on iOS,** as before: `getUserMedia` first in the tap, then the recorder, then the audio context. `dictating` checks it.
- **Focus on the draft's text** moves inside the tap, with `flushSync`. Check on the phone (story 15) that the keyboard comes up.
- **Changed on purpose:**
  - ✓ after another app took the microphone keeps what was said. Before, it waited for ever and the words were lost.
  - Keep as text while you dictate a change: the change becomes a dictation. Before, the strip vanished while the microphone stayed on, and the words were lost.
  - While the phone still asks for the microphone, a second tap does nothing (before: a second microphone), and sending or voice mode cancels the dictation (before: it started afterwards).
  - What you change in a dictation is learned from the message you send, not from the next one, nor after Undo, nor when Enter makes a new line.
  - What you type or send while a dictation is being recognised: the recognised words are distilled again with what is in the box then. Before, they replaced what you typed, and brought back what you had sent. `sent` of the composer store waits for a message on its way.
  - ✕ on a draft that forms: the strip says the draft is in the message box. Before, it was hidden before it showed.
- **Differs in Chrome at width 320** (shots `dr8`, `dr10`, by 20 px of scrolling): when a struck-through point goes while the draft is scrolled to its end, Chrome's scroll anchoring now keeps the text below it in place. Before, it let the text jump. Safari has no such anchoring, or decides for itself.
- **As before, and worth a story:** when recognising fails (the computer is offline, the session is just leaving), the strip says so and the recording is gone. Nothing offers to try again.
- **Tests:** `test/dictation.test.ts`; the scenarios `dictating`, `asking`, `interrupting`, `drafting` and `marking` in `test/ui/live.mjs`.

## Testing
- Unit tests for `phases.ts`, including a release before the microphone has started.
- `test/voice-core.test.ts` already covers `DraftUplink` against the computer's side.
- Shots `draft` and `voice`, with `--forced` and `--reduced`.

## Out of scope
- Voice mode (story 13).
- Changes to recognition or drafting in `packages/pi-speech`.
