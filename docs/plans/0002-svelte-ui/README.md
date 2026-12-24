# Epic 0002: Move the UI to Svelte

**Status:** Done
**Created:** 2026-12-23

## Summary
Replace the old scripts in the SvelteKit app with Svelte 5 components and typed modules, one area at a time. The app looks and behaves as before. Every story leaves a working app that can be released.

**Needs [epic 0001](../0001-sveltekit-package/README.md) to be Done**, including its test on the real iPhone.

## Goals
- G1: The whole UI is made of Svelte components, and no old script is left.
- G2: Logic without UI is in typed modules with unit tests.
- G3: Views stay true by themselves when the state changes. Sheets no longer need to be refreshed by hand.
- G4: Look, behaviour and accessibility are unchanged, apart from bugs fixed on purpose.
- G5: The iPhone keeps its pairing, settings and notifications through every update.
- G6: The code follows `AGENTS.md`: folders by feature, and shared state in rune stores (classes with `$state` and `$derived`).

## Non-goals
- New features or a new design.
- New routes. The app stays one page.
- Changing the hub, its API, or `packages/pi-speech`.
- Replacing the screenshot harness.

## Background & context
- After epic 0001 the old scripts are in `web/src/legacy/`, started by one SvelteKit page: `app.js` (about 4,000 lines), `voice.js` (about 2,200), `draft.js` (626), and four logic files (1,288).
- They draw by hand. State changes under open views are the main source of bugs, see "Stale views" in `AGENTS.md`. Svelte's reactivity removes most of these cases, but not the checks after an `await`.
- `docs/ui.md` and `docs/design-principles.md` define how the app looks and why. Read both before any story.
- `test/ui/shots.mjs` drives the app through IDs, class names and test hooks (`window.PiMobile`, `PiVoice`, `PiDraft`). `npm run shots:compare` compares two runs.

## Proposed approach
1. **State first.** Logic becomes modules (01), and the shared state moves from `S` into store classes (02). Until story 14, `S` is a thin wrapper around the stores, so old and new code share one state.
2. **Area by area.** Each story replaces one part of the page and deletes the old code for it in the same story.
3. **The riskiest part early.** Transcript, streaming and composer come before the rest, followed by a check on the real iPhone (09).
4. **Voice last.** The audio engine moves as plain modules. Only the screen is rewritten.

**Folders** in `web/src/lib/`, one per feature. Component, store, logic and types of a feature stay together:

| Folder | Content | Stories |
|---|---|---|
| `app/` | The layout's and the page's components, and creating the stores | 08 |
| `connection/` | Talking to the computers: fleet, crypto, connection store, connection chip | 01, 02, 03 |
| `sessions/` | Sessions store, header, session sheets in `list/`, model picker in `model/` | 02, 03, 05 |
| `transcript/` | Transcript store, items in `messages/`, `tools/`, `images/`, `live/` for streaming, `actions/`, `cite/` | 02, 06, 07, 10 |
| `composer/` | Composer store, text field, `commands/`, `questions/`, `keyboard/` | 08 |
| `documents/` | List of documents, and the reader | 10 |
| `computers/` | Computers, `pairing/`, `offers/`, `scan/` | 05, 11 |
| `notifications/` | Notifications store, the offer to turn them on, setup | 03, 11 |
| `voice/` | Shared decisions, `audio/`, `dictation/`, `draft/`, `mode/`, `settings/` | 01, 12, 13 |
| `menu/` | The menu | 05 |
| `shared/` | Only what several features use: `sheet/`, `toasts/`, `icon/`, `markdown/`, `attachments/`, `storage.ts` | 01, 03, 04, 06, 08 |

**Stores** follow the pattern in `AGENTS.md`, "Svelte stores":
- The layout creates every store once with `set…Store()` (`web/src/lib/app/stores.ts`). Components get them with `get…Store()`.
- A store that needs another one gets it in a field, like `private connection = getConnectionStore()`. The layout therefore creates them in this order: first the stores that need no other (toasts, sheet), then connection, sessions, transcript, then the other features.
- A store only calls stores created before it. Later stores, such as notifications, offers and voice mode, listen to the events of the connection and transcript stores instead.
- The story whose components first need a store creates it. Fields that no component needs yet stay plain values in `S`.
- Rules that need unit tests go in a plain `.ts` file beside the store. The store calls them.

Rules for every story:
- Each part of the page has one owner, old code or Svelte, never both.
- IDs, class names, ARIA attributes and test hooks stay the same.
- `app.css` stays one global stylesheet with the design tokens. Components don't get their own styles in this epic, because this would change which rules win.
- Code that needs unit tests contains no runes, because Node can't run them.
- A story that moves something named in `AGENTS.md` updates that line. Story 14 only does the larger rewrites.
- New files go in their feature's folder. No `components/`, `stores/`, `sheets/` or `utils/` folders.
- Scripts may take at most 10 % more time than before (decided by the user). The stories that touch loading and streaming (02, 06, 07) measure it with `test/ui/perf.mjs` from story 02.
- **Before merging:** `npm test`, `npm run check`, the story's shot flows, and a comparison with the build before the story.

Alternative considered: rewriting the app in one step beside the old one. Rejected, because 8,000 lines with many iOS details can't be reviewed or tested at once.

## Stories
| # | Story | Owner | Size | Depends on | Status |
|---|-------|-------|------|------------|--------|
| 01 | [Logic as typed modules](01-logic-modules.md) | Claude | M | – | Done |
| 02 | [Shared state in rune stores](02-rune-stores.md) | Claude | L | 01 | Done |
| 03 | [Header, banners and toasts](03-header-banners.md) | Claude | M | 02 | Done |
| 04 | [Sheet system and shared rows](04-sheets.md) | Claude | M | 03 | Done |
| 05 | [Session, model and menu sheets](05-session-sheets.md) | Claude | M | 04 | Done |
| 06 | [Transcript](06-transcript.md) | Claude | L | 03 | Done |
| 07 | [Streaming and running tools](07-streaming.md) | Claude | L | 06 | Done |
| 08 | [Composer and questions](08-composer.md) | Claude | L | 04, 06 | Done |
| 09 | [iPhone check of transcript and composer](09-iphone-check.md) | Human | S | 05, 07, 08 | Done |
| 10 | [Message actions, documents and Cite](10-message-actions.md) | Claude | L | 05, 09 | Done |
| 11 | [Computers, pairing and notifications](11-computers-pairing.md) | Claude | L | 05, 09 | Done |
| 12 | [Dictation and drafts](12-dictation-drafts.md) | Claude | L | 09 | Done |
| 13 | [Voice mode](13-voice-mode.md) | Claude | L | 05, 12 | Done |
| 14 | [Remove old scripts and update docs](14-remove-old-scripts.md) | Claude | M | 10, 11, 13 | Done |
| 15 | [Final review and test](15-final-review-and-test.md) | Human | M | 14 | Done |

**Size overview:** 1×S, 6×M, 8×L. Claude: 5×M, 8×L. Human: 1×S, 1×M. Largest risks: 07 (reading while text streams), 02 (shared by everything), 11 (could cost a pairing) and 13 (real-time audio).

## Story order
```mermaid
flowchart TD
  S01["01 Logic modules - M"] --> S02["02 Rune stores - L"]
  S02 --> S03["03 Header and banners - M"]
  S03 --> S04["04 Sheet system - M"]
  S04 --> S05["05 Session sheets - M"]
  S03 --> S06["06 Transcript - L"]
  S06 --> S07["07 Streaming - L"]
  S04 --> S08["08 Composer - L"]
  S06 --> S08
  S05 --> S09["09 iPhone check - S"]
  S07 --> S09
  S08 --> S09
  S05 --> S10["10 Message actions - L"]
  S09 --> S10
  S05 --> S11["11 Computers and pairing - L"]
  S09 --> S11
  S09 --> S12["12 Dictation and drafts - L"]
  S05 --> S13["13 Voice mode - L"]
  S12 --> S13
  S10 --> S14["14 Remove old scripts - M"]
  S11 --> S14
  S13 --> S14
  S14 --> S15["15 Final review and test - M"]
  classDef claude fill:#e8f0fe,stroke:#4a6fd1,color:#1a1a1a
  classDef human fill:#fff4e5,stroke:#d18a00,color:#1a1a1a
  class S01,S02,S03,S04,S05,S06,S07,S08,S10,S11,S12,S13,S14 claude
  class S09,S15 human
```

## Risks & open questions
- **Streaming in place.** Drawing Markdown again loses selections and open sections. Story 07 keeps today's method, and story 09 tests it on the phone.
- **Identity.** `$state` wraps objects in proxies, which breaks checks like `S.view !== view`. Story 02 sets the rule.
- **The wrapper around `S`.** It could let old code change a store without its actions. Story 02 changes the places that do, and story 14 removes the wrapper.
- **Old and new side by side.** Two owners of one element would cause bugs that are hard to find, hence the ownership rule.
- **iOS only.** Keyboard, permission prompts and audio need a real tap. They can only be tested on the phone (stories 09 and 15).
- **Offers from other computers.** `/remote add` needs Tailscale, which the sandbox doesn't use. The final test pairs the second computer with a link instead, so offers are only covered by the `machines` shots.
- **Realtime voice** isn't covered by the shots. It needs `test/e2e/` with a real account, or the phone. Story 15 finished without it: untested with a real call since the move.
- Open question: components could get their own styles later. Decide after this epic.

## Assumptions
- The user has a second computer to test with (confirmed), and the iPhone can reach it over HTTPS (story 15).
- Line numbers and sizes are from `3031b96` and will have moved.
- Releases can happen after any story. The only one planned is before story 09.

## Definition of done
- All stories are done, and the final checkpoint ([15 Final review and test](15-final-review-and-test.md)) is passed and signed off by the user.
- `web/src/legacy/` and the wrapper around `S` are gone, the code follows the folders above, and the documents describe the new code.
- CI is green, and the sandbox runs a release with the whole epic.
