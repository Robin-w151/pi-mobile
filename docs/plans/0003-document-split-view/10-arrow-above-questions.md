# 10: The down arrow stays above pi's question

**Epic:** [0003 Documents beside the chat on large screens](README.md)
**Owner:** Claude
**Status:** Done
**Depends on:** 08
**Size:** XS — one style rule that exists already, used everywhere

## User story
As a user who has scrolled up, I want to read and answer pi's question without an arrow lying over it.

## Description
When you have scrolled up and pi asks something, the arrow down lies over the question's card. Beside an open document it already stays above the card (story 02). Do the same everywhere: on phones, and on wide windows without a document.

When there is little room, such as a phone in landscape or with the keyboard up, the arrow must not end up over the header or the arrow up.

## Acceptance criteria
- [x] Given a chat scrolled up at 390 px, when pi asks something, then the arrow down lies above the card and covers no part of it. The same goes for 320 px, and for 1280 px without a document.
- [x] Given the question is answered, then the arrow is back above the composer.
- [x] Given several questions, or a card so tall that there is no room above it, then the arrow doesn't lie over the header or the arrow up, and doesn't cover the card's buttons.
- [x] Given no question, then the arrow is where it was, with two exceptions the user agreed to on 2026-12-27: with an iPhone's keyboard up it shows above the composer instead of under the keyboard, and it hides where the chat is lower than 56 px.
- [x] Of the shots at 390 and 320 px, only those with a question and the arrow change, and `13e-keyboard`, which has the keyboard up.

## Technical notes
- In `web/src/app.css`, `.workspace.split .jump:not(.prev)` adds `--prompts-h`, which `composer/questions/Questions.svelte` measures at all times. Move it into `.jump`, and correct the comments there and in `Questions.svelte`.
- `look()` in `transcript/scroll/scroll.svelte.ts` hides the arrow up when the transcript is lower than 140 px. It now also hides the arrow down when the transcript is lower than 56 px: its 44 px and the gap below it. The transcript never gets lower than its own padding (44 px), as the questions shrink and scroll first, so you can still swipe to the end.
- **The keyboard on iPhones** covers the page instead of shrinking it, so the arrow was under it, and would have come up over a tall question. `.jump` now also adds `--kb`. So with the keyboard up the arrow shows above the composer without a question too: this changes the shot `13e-keyboard`. The story didn't plan that; the user decided to keep it.
- `--composer-h` missed a change of the composer's padding alone, which the keyboard makes: `Composer.svelte` now observes the border box.
- Cite stays clear of the arrows by itself (`beside`).

## Testing
- **`live.mjs`:** extend a scenario with questions: the arrow at both sizes, before and after the answer.
- **Shots** `app` and `messages` at 390 and 320 px, compared with those from before.
- `docs/ui.md`, where it describes the arrows. A patch changeset.

## Out of scope
- Other changes to the arrows.
