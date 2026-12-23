# 08: Composer and questions

**Epic:** [0002 Move the UI to Svelte](README.md)
**Owner:** Claude
**Status:** Todo
**Depends on:** 04, 06
**Size:** L — many small behaviours around focus, the keyboard and sending, partly specific to iOS

## User story
As the user, I want to write, attach, steer and answer pi exactly as before, now drawn by Svelte.

## Description
Move the bottom of the app:

- The text field with automatic height, and the Send and Voice mode buttons (`updateSend`, `autosize`, `sending`)
- The work bar: state, Steer or Queue, Stop
- Attachments: images scaled down, files, limits, chips (`addFiles`, `readFiles`, `downscale`, `renderAttachments`)
- Slash commands (`suggest`)
- pi's questions (`renderPrompts`, `promptNode`): confirm, choose, text
- The on-screen keyboard (`keyboard`, `watchKeyboard`)

`draft.js` and `voice.js` use the composer through `window.PiMobile` (`input`, `autosize`, `updateSend`, `images`, `files`, `clearAttachments`, `attachmentsRead`). Keep these functions until story 13. The elements they own (`#draftSheet`, `#dictBar`, `#draftHint`, `#micBtn`) stay untouched by Svelte.

## Acceptance criteria
- [ ] Given text in the field, when a session updates in any way, then the text, cursor and focus stay.
- [ ] Given a message on its way, when sending takes a while, then the button says "Sending…", the text is read-only, and an error keeps everything.
- [ ] Given files over 10 MB each or 20 MB together, when added, then the message names the file that doesn't fit.
- [ ] Given a hub without the `files` feature, when sending a file, then an error shows and nothing is sent.
- [ ] Given a question from pi, when answered in the terminal, then the card goes away on the phone.
- [ ] Given two questions, when one is answered, then text typed into the other stays.
- [ ] Given `/` in the field, when typing, then commands show and can be chosen by touch and by keyboard.
- [ ] Given Send or Voice mode, when the text changes, then exactly one of them shows, and focus moves with the swap.
- [ ] The comparison shows no unlisted changes, also in `draft` and `voice`.

## Technical notes
- Old code writes to `#input` directly and then calls `autosize` and `updateSend`. Read the element's value, or listen for changes from both sides. `bind:value` alone misses writes from outside.
- `html.kb`, `--kb` and `--kb-ms` drive the layout with the keyboard open. Move `watchKeyboard` to `lib/keyboard.ts` unchanged.
- `renderAttachments` is also used by the sheet that edits a message (story 10). Make it a component that takes a list.
- The shots read `window.PiMobile.autosize` and `PiDraft.open`.

## Testing
- Shots `app`, `draft`, `voice`, with `--forced`.
- With `npm run ui`: `ask`, `pick`, `work`, `done`, and a file called `fail.csv`, whose sending the fixture makes fail.

## Out of scope
- Dictation, drafts and voice mode (stories 12 and 13).
