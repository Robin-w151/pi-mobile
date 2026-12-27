# Epic 0003: Documents beside the chat on large screens

**Status:** In progress
**Created:** 2026-12-26

## Summary
On a wide window, documents open in a pane to the right of the chat instead of in a sheet over it. You can read a plan while you scroll the chat, answer pi and write your next message. Several documents stay open in tabs, selected text can be quoted in your message, and one button gives the document the full width. Phones and narrow windows keep the sheet.

## Goals
- G1: On a window at least 1000 px wide, a document opens in a pane on the right, and the chat beside it stays fully usable.
- G2: Several documents can be open in tabs. Switching keeps your place in each.
- G3: The divider between chat and document can be moved, by pointer and keyboard, and its position is remembered.
- G4: Text selected in a document can be cited in your message, in the pane and in the sheet.
- G5: A document can take the full width, without hiding that pi asks something.
- G6: Switching to another session closes all documents in the pane.
- G7: Resizing the window or rotating a tablet keeps the open documents and your place.
- G8: Below 1000 px, everything works as before, apart from Cite in the document sheet, the chat's place when the width changes, and the down arrow, which no longer covers pi's question or hides under the iPhone's keyboard.

## Non-goals
- A permanent document or file panel, or documents that open by themselves.
- Two documents side by side.
- Editing documents, or other files than the Markdown files pi wrote or edited.
- Remembering open tabs per session, or after a reload.
- A switch that always shows the latest version ("follow pi"), or a mark on tabs whose file changed in the background.
- Other changes for large screens, such as a permanent session list.
- Changes to the hub, the bridge or the protocol.

## Background & context
- **No wide layout exists.** `#app` is one column over the whole window (`web/src/lib/app/SessionPage.svelte`), with its text limited to `--measure` (720 px).
- **Documents** are in `web/src/lib/documents/`. `openDocument` and `openDocuments` (`open.ts`) open modal sheets. **Open** on a tool step (`transcript/tools/DocumentStep.svelte`) and **Documents** in the menu (`menu/Menu.svelte`) call them.
- **Most of the reader can be reused.** `Reader` (`reader.svelte.ts`) holds the text and a newer version, and `followSession` loads it again when the session moves on. Only `Document.svelte` knows the sheet: it looks for `.sheet-panel` and `#sheetTitle`, and some styles need `.sheet-panel`.
- **Floating parts of the chat measure the window.** `.jump` is 16 px from the window's right edge, `.banner` is centred in the window, `citePosition` gets `window.innerWidth`, and `.model-btn` and thumbnails use `vw`. Beside a pane all of them would be wrong.
- **Cite** (`transcript/cite/Cite.svelte`) only knows selections in `#scroller` and hides while a sheet is open.
- **The browser tests use a phone-sized window** (`test/ui/shots.mjs`, `test/ui/live.mjs`).
- Decided with the user: a docked pane, documents in tabs, always closed on a session switch, Cite from documents, full-width reading.

## Proposed approach

```
┌ session ▾ ─────── model  ⋯ ┬ plan.md │ export.md    ⤢  ✕ ┐
│ chat                       │ docs/plans · edited 2 min ago │
│                            │                               │
│                            │ # Round totals once           │
│ ▸ Wrote plan.md     [Open] ┃ …                             │
│                            │                               │
│ [ Message pi…         ● ]  │ Contents                   ⋯  │
└────────────────────────────┴───────────────────────────────┘
```

- **A documents store** (`documents/documents.svelte.ts`) holds the open documents, the active one, and whether the window is wide. `openDocument` goes through it: a wide window gets a tab, a narrow one the sheet. It is created last in `app/stores.ts`, because it asks the sheet, image, dictation and voice mode stores what is going on.
- **One reader, two frames.** `Document.svelte` stays the only reader. The sheet and the new `documents/pane/Pane.svelte` put it in their own frame.
- **Layout.** `SessionPage.svelte` puts `#app` and the pane next to each other. A custom property `--pane` on the root element holds the width the pane takes, 0 without one. The chat's floating parts subtract it. With `--pane: 0px` nothing changes on phones.
- **Breakpoint: 1000 px, width only.** That covers laptops and landscape iPads (1024 px and more), but no phone in landscape. No minimum height, because the on-screen keyboard changes the height and would close the pane.
- **Widths.** Half each at first. The chat gets at least 400 px, the document at least 420 px.
- **Only the active document is mounted.** Each tab has its own `Reader`, which keeps its text and any newer version. A tab loads when you open it or go back to it, so background tabs cost no requests.
- **Your place is a position in the text, not in pixels.** Lines wrap differently at another width, and a long paragraph can start far above the view. So `documents/place.ts` keeps which character of which block is at the top of the view. The rule for chat and document: the text at the top stays within one line of it. Tabs, the divider, rotating and full width all use it.

| Situation | What happens |
|---|---|
| Open a document that is already open | Its tab comes to the front |
| pi edits the document you read | The text stays, "Updated · Show latest" appears, as today |
| pi edits a document in another tab | You see the same offer when you go to that tab |
| Another session comes on screen, for any reason | All tabs close |
| pi starts a new session in the same terminal (`/new`) | The same session stays on screen, so the tabs stay, and the note says what is no longer possible |
| A sheet, voice mode or an image opens | It covers chat and pane. The pane is unchanged afterwards. |
| The window gets narrow while you write or dictate | The documents wait, and come back once it is wide |
| The connection is lost in full width | A bar over the document says so |
| The page reloads | No document is open. The divider's position is remembered. |

**Alternatives considered**
- **A drawer over the chat** is less work, but covers part of the chat.
- **A permanent panel with a document list** takes room when there are no documents. Tabs can grow into it later.
- **CSS only, by styling the sheet as a side panel:** the sheet is modal, there is only one, and opening the menu would close the document.

## Stories
| # | Story | Owner | Size | Depends on | Status |
|---|-------|-------|------|------------|--------|
| 01 | [Free the reader from the sheet](01-reader-without-sheet.md) | Claude | S | – | Done |
| 02 | [Document pane beside the chat](02-document-pane.md) | Claude | L | 01 | Done |
| 03 | [Document tabs](03-document-tabs.md) | Claude | M | 02 | Done |
| 04 | [Movable divider](04-movable-divider.md) | Claude | M | 03 | Done |
| 05 | [Resize and rotate](05-resize-and-rotate.md) | Claude | M | 03 | Done |
| 06 | [Cite from documents](06-cite-from-documents.md) | Claude | M | 04 | Done |
| 07 | [Full-width reading](07-full-width-reading.md) | Claude | M | 05, 06 | Done |
| 08 | [Steady keyboard step in the screenshots](08-steady-keyboard-shots.md) | Claude | S | 07 | Done |
| 09 | [The chat keeps its place when the window changes](09-chat-place-on-resize.md) | Claude | M | 07 | Done |
| 10 | [The down arrow stays above pi's question](10-arrow-above-questions.md) | Claude | XS | 08 | Done |
| 11 | [Final review and test](11-final-review-and-test.md) | Human | M | 09, 10 | In progress |

Stories 08 to 10 were added on 2026-12-27, after stories 01 to 07 were built: the user decided to fix these three before the final review.

**Size overview:** 1×XS, 2×S, 7×M, 1×L. Claude: 1×XS, 2×S, 6×M, 1×L. Human: 1×M. Largest risk: story 02, because it changes the layout around the chat, including the parts that float over it.

## Story order
```mermaid
flowchart TD
  S01["01 Free the reader from the sheet - S"] --> S02["02 Document pane beside the chat - L"]
  S02 --> S03["03 Document tabs - M"]
  S03 --> S04["04 Movable divider - M"]
  S03 --> S05["05 Resize and rotate - M"]
  S04 --> S06["06 Cite from documents - M"]
  S05 --> S07["07 Full-width reading - M"]
  S06 --> S07
  S07 --> S08["08 Steady keyboard step in the screenshots - S"]
  S07 --> S09["09 The chat keeps its place when the window changes - M"]
  S08 --> S10["10 The down arrow stays above the question - XS"]
  S09 --> S11["11 Final review and test - M"]
  S10 --> S11
  classDef claude fill:#e8f0fe,stroke:#4a6fd1,color:#1a1a1a
  classDef human fill:#fff4e5,stroke:#d18a00,color:#1a1a1a
  class S01,S02,S03,S04,S05,S06,S07,S08,S09,S10 claude
  class S11 human
```

## Risks & open questions
- **The chat's scroll position when its width changes.** Opening the pane wraps the chat's lines again. Chrome keeps the line you read in place by itself, Safari may not. Story 02 has to handle it without relying on the browser.
- **iPad keyboard.** `html.kb` shortens `#app` while the keyboard is up. The pane must follow, or its bottom buttons lie under the keyboard. Story 02 tests it by setting `html.kb` and `--kb` in Chrome, which doesn't show how iPadOS itself behaves.
- **Not tested on a real iPad**, because the user has none. Touch and rotating are tested in Chrome's device emulation. The iPad's own keyboard, text selection menu and Safari's scrolling stay unverified. A problem found later becomes its own fix.
- **CI time.** A new screenshot flow makes the `messages` half longer. Its step has a limit of 8 minutes.
- **Speed while dragging the divider.** Each step wraps the whole chat again. Story 04 measures it with 500 items, and has a simpler way to fall back on.

## Assumptions
Confirmed by the user on 2026-12-26:
- **One ✕ at the end of the tab strip** closes the document on screen, instead of a small ✕ in every tab. It is easier to hit on a tablet and cleaner for screen readers. A middle click and Delete also close a tab. ⋯ has **Close all documents**.
- **Escape** in the pane first closes an open popover, then leaves full width, then closes the document on screen.
- **All documents** (⋯) and **Documents** (menu) still show the list as a sheet. Choosing one adds a tab.
- **Going back to a tab** shows the text you left there, and offers a newer one.
- **Citing in full width** goes back to the split view, because the message box is there.
- **A quote from a document names its file** in a line above it ("From docs/plans/rounding.md:"), so pi knows where it is from.
- **Cite also works in the document sheet on phones.** It closes the sheet, so you see the quote in your message.
- **Narrow again:** the document on screen moves into the sheet, and the other tabs come back once the window is wide. Closing the sheet closes them all. While you write or dictate, or something else is open, no sheet opens: all documents wait.

## Definition of done
- All stories done, including the final human checkpoint ([11 Final review and test](11-final-review-and-test.md)) passed and signed off by the user.
- CI is green: `check` and `shots`.
- `docs/ui.md`, `docs/design-principles.md`, `AGENTS.md` and `README.md` describe the pane.
- Each story that users notice has a changeset. The release itself is merging "Version Packages", as always.
