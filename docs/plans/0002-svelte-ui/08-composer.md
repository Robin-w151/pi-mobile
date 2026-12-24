# 08: Composer and questions

**Epic:** [0002 Move the UI to Svelte](README.md)
**Owner:** Claude
**Status:** Todo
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
- [ ] Given text in the field, when a session updates in any way, then the text, cursor and focus stay.
- [ ] Given a message on its way, when sending takes a while, then the button says "Sending…", the text is read-only, and an error keeps everything.
- [ ] Given files over 10 MB each or 20 MB together, when added, then the message names the file that doesn't fit.
- [ ] Given a hub without the `files` feature, when sending a file, then an error shows and nothing is sent.
- [ ] Given a question from pi, when answered in the terminal, then the card goes away on the phone.
- [ ] Given two questions, when one is answered, then text typed into the other stays.
- [ ] Given `/` in the field, when typing, then commands show and can be chosen by touch and by keyboard.
- [ ] Given Send or Voice mode, when the text changes, then exactly one of them shows, and focus moves with the swap.
- [ ] The comparison shows no unlisted changes, also in `draft` and `voice`.
- [ ] A changeset for stories 01 to 08 exists, so story 09 has something to release.

## Technical notes
- Old code writes to `#input` directly and then calls `autosize` and `updateSend`. Read the element's value, or listen for changes from both sides. `bind:value` alone misses writes from outside.
- `html.kb` and `--kb` drive the layout with the keyboard open. Move `watchKeyboard` to `composer/keyboard/keyboard.ts` unchanged.
- `renderAttachments` is also used by the sheet that edits a message (story 10). Make it a component that takes a list, in `shared/attachments/` with the rules for sizes and scaling.
- The shots read `window.PiMobile.autosize` and `PiDraft.open`.
- From story 07: the transcript hook `event` without an argument only refreshes the work bar text. `transcript.phase` is reactive, so it can go.

## Testing
- Unit tests for the attachment limits.
- Shots `app`, `draft`, `voice`, with `--forced`.
- With `npm run ui`: `ask`, `pick`, `work`, `done`, and a file called `fail.csv`, whose sending the fixture makes fail.

## Out of scope
- Dictation, drafts and voice mode (stories 12 and 13).
