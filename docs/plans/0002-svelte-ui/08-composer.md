# 08: Composer and questions

**Epic:** [0002 Move the UI to Svelte](README.md)
**Owner:** Claude
**Status:** Done
**Depends on:** 04, 06
**Size:** L — many small behaviours around focus, the keyboard and sending, partly specific to iOS

## User story
As the user, I want to write, attach, steer and answer pi exactly as before, now drawn by Svelte.

## Description
Move the bottom of the app to `web/src/lib/composer/`:

- The text field with automatic height, and the Send and Voice mode buttons (`updateSend`, `autosize`, `sending`)
- The work bar: state, Steer or Queue, Stop
- Attachments: images scaled down, files, limits, chips (`addFiles`, `readFiles`, `downscale`, `renderAttachments`)
- Slash commands (`suggest`), in `commands/`
- pi's questions (`renderPrompts`, `promptNode`): confirm, choose, text, in `questions/`
- The on-screen keyboard (`keyboard`, `watchKeyboard`), in `keyboard/`

`composer.svelte.ts` is the store. It holds `mode`, `sending`, `attachments` and `commands` from `S`, and has `sendText` as an action. The questions stay in the sessions store.

`draft.js` and `voice.js` use the composer through `window.PiMobile` (`input`, `autosize`, `updateSend`, `images`, `files`, `clearAttachments`, `attachmentsRead`). Keep these functions until story 13. They call the store. The elements they own (`#draftSheet`, `#dictBar`, `#draftHint`, `#micBtn`) stay untouched by Svelte.

## Acceptance criteria
- [x] Given text in the field, when a session updates in any way, then the text, cursor and focus stay.
- [x] Given a message on its way, when sending takes a while, then the button says "Sending…", the text is read-only, and an error keeps everything.
- [x] Given files over 10 MB each or 20 MB together, when added, then the message names the file that doesn't fit.
- [x] Given a hub without the `files` feature, when sending a file, then an error shows and nothing is sent.
- [x] Given a question from pi, when answered in the terminal, then the card goes away on the phone.
- [x] Given two questions, when one is answered, then text typed into the other stays.
- [x] Given `/` in the field, when typing, then commands show and can be chosen by touch and by keyboard.
- [x] Given Send or Voice mode, when the text changes, then exactly one of them shows, and focus moves with the swap.
- [x] The comparison shows no unlisted changes, also in `draft` and `voice`.
- [x] A changeset for stories 01 to 08 exists, so story 09 has something to release.

## Technical notes
- Old code writes to `#input` directly and then calls `autosize` and `updateSend`. Read the element's value, or listen for changes from both sides. `bind:value` alone misses writes from outside.
- `html.kb` and `--kb` drive the layout with the keyboard open. Move `watchKeyboard` to `composer/keyboard/keyboard.ts` unchanged.
- `renderAttachments` is also used by the sheet that edits a message (story 10). Make it a component that takes a list, in `shared/attachments/` with the rules for sizes and scaling.
- The shots read `window.PiMobile.autosize` and `PiDraft.open`.
- From story 07: the transcript hook `event` without an argument only refreshes the work bar text. `transcript.phase` is reactive, so it can go.

### As built (for stories 09, 10, 12 and 13)
- **The text belongs to `#input`.** Svelte never writes it. The store keeps a copy (`autosize` and `refresh` read it) for what depends on it: `something`, `ready`, `suggestions`. After writing the field from code, call `composer.autosize()`. It draws at once (`flushSync`), so what shows and the focus have changed when it returns. Don't call it in an effect.
- **Order in the page:** the composer store comes last, after notifications. `setHooks({ draft, sendDraft, stopDictation, sending })` is what it needs from the old scripts: `draft` and `sendDraft` go in story 12, `stopDictation` and `sending` (it disables `#micBtn`) when dictation moves. draft.js reports a change of its state with `updateSend`, which is `refresh`.
- **Shared elements in `Composer.svelte`:** `#draftSheet`, `#dictBar`, `#draftHint`, `#micBtn`, the class `drafting` on `#composer` and `onclick` of `#voiceBtn` are the old scripts'. Svelte has no class on the footer and no handler on that button, so it can't overwrite them.
- **`S`** still reads `attachments` and `sending`, for draft.js and voice.js. `mode` and `commands` are gone from it.
- **Attachments:** an `AttachmentList` holds them, `Attachments.svelte` draws them, `files.ts` has the limits and the reading. For story 10: the edit sheet already uses its own list and mounts the component by hand (`editMessageSheet`). As a Svelte sheet it needs neither `mount` nor the list's `changed`.
- **Commands** are loaded once for each view of the transcript, so a session that loads again is asked again, and the list of another session never shows.
- **Transcript hooks** left: `cleared`, `event`, `moved`, for Cite and the old sheets, and `loaded` and `sessionsChanged`, which only refresh open sheets. `event` always has an argument.
- **Changed on purpose:** a question's text stays when another question comes or goes, and when the transcript loads again. A message goes to the session you tapped Send in, also when you open another while a file is still being read (a draft too). Files show one by one as they are read.
- **As before:** pressing Send with the keyboard loses the focus if sending takes longer than a frame, because the disabled button can't keep it.
- **Fixture:** `type` asks for a text, `answer` answers the oldest question in the terminal, and questions add up. It prints what the phone answers.
- **Script time, median before → after:** `think` 144 → 119 ms, `write` 387 → 371 ms.

## Testing
- Unit tests for the attachment limits.
- Shots `app`, `draft`, `voice`, with `--forced`.
- With `npm run ui`: `ask`, `pick`, `work`, `done`, and a file called `fail.csv`, whose sending the fixture makes fail.

## Out of scope
- Dictation, drafts and voice mode (stories 12 and 13).
