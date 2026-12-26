# 02: Document pane beside the chat

**Epic:** [0003 Documents beside the chat on large screens](README.md)
**Owner:** Claude
**Status:** Done
**Depends on:** 01
**Size:** L — changes the layout around the chat and everything that floats over it, adds a store and a test flow. Kept whole, because a pane without the corrected chat can't be released.

## User story
As a user on a laptop or tablet, I want a document to open beside the chat, so that I can read it while I follow pi and write.

## Description
On a window at least 1000 px wide, **Open** on a step and a row in **Documents** open the document in a pane on the right. Chat and pane get half the width each. One document is open at a time until story 03: opening another replaces it.

**The pane**
- From top to bottom: a head with the name and "folder · edited 2 min ago", a ✕ ("Close rounding.md"), the note, the text, then Contents, Try again and ⋯, as in the sheet.
- It is a region named after the document, not a dialog: nothing behind it is blocked.
- Its background is `--surface`, with a `--border` line to the chat. The text is limited to `--measure` and centred when the pane is wider.
- It respects the safe areas at the top and bottom, and is as tall as the chat, also while the on-screen keyboard is up.
- It appears without a sliding animation, because moving the chat's width frame by frame would wrap its lines again each time.

**The chat beside it**
- Header, chat, questions and composer fit into the chat's part, down to 400 px.
- The transcript's arrows, the connection banner and the Cite button stay inside the chat's part.
- `vw` sizes (`.model-btn`, `.thumbs.one`) follow the chat's width, not the window's.
- Toasts are centred over the chat, so they don't lie across the line between the two.
- Opening or closing the pane keeps the text at the top of the chat's view there, also in the middle of a long message. If the chat followed the end, it still does.

**Focus**
- Opening moves the focus to the document's title, so a screen reader reads it and Tab goes on from there.
- ✕ and Escape, pressed while the focus is in the pane, close it. The focus goes back to what opened it, or to the session button in the header if that is gone.
- Escape in an open popover only closes the popover. Escape elsewhere, such as in the message box, leaves the pane open.

**When it closes by itself**
- When another session comes on screen, for any reason: you switched, a notification opened it, or the session left and the app chose another.
- It stays while the session on screen reconnects or starts a new session (`/new`). The note then says what is no longer possible.
- When the window gets narrower than 1000 px. Story 05 replaces this with moving it into the sheet.

A document sheet that is open while the window gets wider stays a sheet, until story 05.

## Acceptance criteria
- [x] Given a 1280 px window, when choosing **Open** on a step, then the document shows on the right, no sheet opens, and the chat can be scrolled, a question answered and a message sent.
- [x] Given a 1280 px window, when choosing a document in **Documents**, then the list closes and the document shows in the pane.
- [x] Given a 999 px window, when choosing **Open**, then the sheet opens as before.
- [x] Given the pane at 1000 px, then nothing in header, chat or composer is cut off or overlaps, also with a long model name and a question from pi.
- [x] Given an open pane, when the arrows, the connection banner or Cite show, then each lies completely within the chat's part. The same goes for a toast.
- [x] Given a chat scrolled to the middle, when the pane opens or closes, then the text at the top of the view is still within one line of the top, also when a long paragraph starts above the view. Given a chat at its end while pi writes, then it still follows.
- [x] Given an open pane, when another session comes on screen, then the pane closes. When the same session starts again with `/new`, then it stays and its text can still be read.
- [x] Given an open document, when pi edits or deletes it, then the text stays in place and the offer or note shows, as in the sheet.
- [x] Given the focus in the pane, when pressing Escape, then the pane closes and the focus is on the **Open** button. Given the focus in the message box, then Escape leaves the pane open.
- [x] Given a request that ends after its document was closed, then nothing changes and no error shows.
- [x] The shots at 390 and 320 px show no changes.

## Technical notes
- **Store:** `documents/documents.svelte.ts`, as in `AGENTS.md`, "Svelte stores". Create it last in `setStores()` in `app/stores.ts`, after `voiceMode`: a store only gets those created before it, and stories 05 and 07 need the image, dictation and voice mode stores. It decides between pane and sheet in one place, so opening keeps one meaning for its callers. Built with this interface: `wide`, `current` (the `Reader` in the pane, or null), `open(doc, agent)` and `close()`. `open` replaced `openDocument`; `openDocuments` (the list) stays in `open.ts`. A document of a session that isn't on screen opens in the sheet, also on a wide window.
- **Drawing the pane** goes through the store's private `draw`, which wraps the change in `transcript.scroll.rewrap` and fits the message box to its text again. `Pane.svelte` sets `--pane` (`50vw`) and focuses its title (`#docTitle`) for each `Reader`; the store gives the focus back.
- **`documents/place.ts`:** `topOf(view)` is a `Range` around the character at the top of a view, `keepTop(view, draw)` keeps it there while `draw` changes the width. Both need the same elements before and after, so story 03 has to turn the range into a block and a character. Table headers are skipped, because they stay in view by themselves.
- **Breakpoint:** `matchMedia("(min-width: 1000px)")` in the store, with a listener. Keep the number in one place: CSS follows a class or `--pane`, not a media query of its own.
- **Closing on a switch:** follow `sessions.current` (an agent ID), not `transcript.view`, which every reset replaces.
- **Layout:** `app/SessionPage.svelte` gets a container for `#app` and `documents/pane/Pane.svelte`. The height rules of `#app` and `html.kb #app` in `app.css` move to it.
- **Don't position or transform `#app`.** `transcript/scroll/scroll.svelte.ts` reads `offsetTop` and counts on it, and a transform would change what `position: fixed` means inside it. Use `--pane` instead: `.jump { right: calc(var(--pane, 0px) + 16px) }`, and the same for `.banner` and `.toasts`.
- **Cite:** `citePosition` gets `screen: window.innerWidth`. It uses the transcript's edges (`view`) instead, so `screen` is gone.
- **The chat's place:** `place()` and `restore()` in `scroll.svelte.ts` find a message again, but keep its top in pixels. That is wrong for a long paragraph once it wraps differently, so measure the text at the top of the view, e.g. with `caretPositionFromPoint` or a `Range`. Put what doesn't depend on the chat where story 03 can use it for documents (`documents/place.ts`). If the chat follows the end, call `toEnd` after the change: its `ResizeObserver` only updates the arrows.
- **`Contents` and `Actions`** use the fixed IDs `docContents` and `docActions`, so never mount two readers at once.
- **The arrow down** lay over pi's question when you read further up. Beside a document it stays above it (`--prompts-h`, `.workspace.split`). On phones it is as before, as this story changes nothing there.
- **`DocumentStep.svelte`** has `aria-haspopup="dialog"`, which is only true when a sheet opens.
- **Several documents in one step:** Open shows the list, as today.
- **Stale views:** go through the list in `AGENTS.md`. Requests go to the document's own session, `reader.agent`.

## Testing
- **`test/ui/live.mjs`:** a new scenario `split` at 1280 × 800: open, edit (`doc`), delete (`doc delete`), new session (`renew`), switch session, `quit`, scroll positions, following the end while pi writes, Escape and focus. Also with the on-screen keyboard, by setting `html.kb` and `--kb`: the pane is as tall as the chat, and its bottom buttons are above the keyboard.
- **`test/ui/shots.mjs`:** a new flow `split` that sets its own window sizes, 1280 × 800 and 1000 × 700, whatever `--width` says, and names its shots accordingly. It runs once per theme, not once per width. Shots: the pane, with a question, with the attention bar, reconnecting, a long table, a document that can't be read.
- **CI:** add `split` to the `messages` half in `.github/workflows/ci.yml`. If that half gets close to its 8 minutes, move flows between the halves.
- **By hand:** `--forced`, `--reduced`, and keyboard only.
- **Performance:** `node test/ui/perf.mjs <before> <after> --scenario write`, at most 10 % more.
- **Docs:** `docs/ui.md` §3, §4 and §7 (layout, pane, flow), `docs/design-principles.md` (large screens, and checks at 1280 and 1000 px), `AGENTS.md` (the flows in "CI"), `README.md` (the line about documents).
- A minor changeset.

## Out of scope
- Tabs (story 03), the divider (04), moving between pane and sheet (05), Cite in documents (06), full width (07).
