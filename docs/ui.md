# Phone UI: the design system

The phone app is a SvelteKit app in `web/`, built to static files with `npm run build`: the page is `web/src/lib/app/SessionPage.svelte`, what lies around and over it `AppLayout.svelte` beside it, the styles in `web/src/app.css`, the stores, components and logic in `web/src/lib/`. This page is the source of truth for **how it looks and how to change it**: foundations, components, patterns, the mistakes already made once, and the checks. [design-principles.md](design-principles.md) explains **why** (who holds the phone, the voice surfaces, motion, copy) and what "done" means. Read both before changing anything in `web/`.

The bar is a first-party iOS app: calm, legible at a glance, one obvious action per state, identical in light and dark, fully usable by keyboard and screen reader. A change that is correct but looks bolted on is not done.

## 1. Rules that keep it consistent

1. **Tokens only.** Every colour, radius, shadow, easing and font comes from `:root` in `web/src/app.css`. No raw values in components, except `#1b1203` (text on amber), `#fff` on red, and the forced-colours keywords.
2. **Both themes, always.** A new colour token gets a light value in `:root`, a dark value as `--d-<name>` beside the other `--d-*`, and a line mapping it in the `prefers-color-scheme: dark` block. Look at both themes before calling it done.
3. **Reuse before you add.** Build with the components and classes in §4. A new component is a design-system change: add it here, in the same commit.
4. **A colour means one thing everywhere** (§2.3). Never pick a colour because it looks nice next to another.
5. **Every state, every size.** Each new state goes into the fixture (`test/ui/fixture.ts`) and the screenshot harness (`test/ui/shots.mjs`), and passes §7.

## 2. Foundations

### 2.1 Type

System fonts (`--sans`, `--mono`); base 16 px / 1.5. A small, fixed scale; pick the role, not a size.

| Size | Weight | Role | Examples |
|---|---|---|---|
| clamp(24–30) | 650 | Voice-mode state | "Listening", "pi needs you" |
| 20–21 | 700 | Sheet and empty-state titles | `.sheet-head h2`, `.empty h2` |
| 19 | 500 | pi's voice caption | `.v-cap.pi` |
| 17 | 650 | Primary names and questions | `.session-name`, `.prompt .ptitle` |
| 16 | 400–650 | Body, row titles, inputs, buttons | `.md`, `.row .title`, `.btn` |
| 14–15 | 550–600 | Compact UI text | tool rows, toasts, chips, attention bar |
| 13 | 500–650 | Secondary lines, section labels, notes | `.session-sub`, `.row .sub`, `.section`, `.note` |
| 12 | 600–700 | Eyebrows and tiny labels | `.prompt .eyebrow` ("pi asks") |

Weights are 500/550/600/650/700. Titles get `letter-spacing: -.01em`. Numbers that tick (timers, counts) use `font-variant-numeric: tabular-nums`. Inputs are never below 16 px (iOS zooms the page). Code and paths are `--mono` at 13 px.

### 2.2 Space and size

- A 4 px grid. The usual steps are 4, 6, 8, 10, 12, 14, 16, 20 and 24.
- Gutters: 16 px on the transcript and in sheets, 12 px for cards and bars under the header. Reading width is capped at `--measure` (720 px). Sheets are capped at 640 px and voice mode at 560 px.
- Touch targets are at least 44 px:

  | Element | Height |
  |---|---|
  | Icon buttons | 44 |
  | List rows | 52 |
  | Answer buttons | 48 |
  | Full-width buttons | 50 |
  | Voice-mode buttons | 68–72 |

  Never shrink a target to fit a narrow screen; drop a label instead. For example, `.stop-btn` loses its text at 360 px. Below 300 px (page zoom on a phone gets there) the header drops the model chip and the menu shows a **Model** row instead, so the session name keeps the room; nothing may scroll sideways (`shots` fails on it). Check narrow work with `npm run shots -- --width 244,275,320`.
- Every fixed edge adds `--safe-t` / `--safe-b`, except the composer while the on-screen keyboard is up (`html.kb`, set by `watchKeyboard()` in `web/src/lib/composer/keyboard/keyboard.ts` from `visualViewport`): iOS keeps `safe-area-inset-bottom` at 34 px with the keyboard open, so the app shrinks to the visible height (`--kb`) and the composer sits 8 px above the keyboard, also when the field was focused from code (after a dictation), when WebKit wouldn't scroll it into view. The empty-session greeting steps aside meanwhile. Nothing relies on the keyboard's Done: a swipe down on the transcript puts the keyboard away, as do sending and the web blurring the field. `shots` checks all of it with an emulated 34 px inset and a simulated keyboard.

### 2.3 Colour

| Role | Tokens | Meaning |
|---|---|---|
| Surfaces | `--bg`, `--surface`, `--panel-2`, `--fill-2`, `--code-bg`, `--seg-on` | page, raised card, grouped fill, pressed fill, code, the selected segment |
| Text | `--text`, `--text-2`, `--muted` | primary, secondary, tertiary (`--muted` is ≥ 4.5:1 on `--panel-2`) |
| Lines | `--border`, `--border-strong` | hairlines, input borders |
| **You** | `--you` = `--accent`, `--accent-soft`, `--accent-ink`, `--accent-text`, `--user`, `--glow` | you and what you can tap: primary buttons, your messages, links, the recorder, listening; `--glow` (derived from `--you` and `--surface`, so it follows the theme) is the tint on what your dictation just changed in a draft |
| **pi working** | `--busy`, `--busy-2`, `--busy-soft` | violet: running steps, the working dot, distilling |
| **pi speaking** | `--speak`, `--speak-2`, `--speak-soft` | teal |
| **pi needs you** | `--needs` = `--warn-dot`, `--warn`, `--warn-soft`, `--warn-line`, `--needs-2` | amber: questions, badges, the attention bar |
| Done | `--ok`, `--ok-soft` | green ticks |
| Stop, failure, irreversible | `--err`, `--err-soft`, `--danger`, `--danger-text` | red: failed steps, errors, destructive answers, End |
| Off | `--off` | grey: idle voice, gone sessions |
| Diff | `--add`, `--add-ink`, `--del`, `--del-ink` | |
| Dark palette | `--d-*` | defined once; mapped in dark mode; the voice orb uses these vivid colours in both themes |

Colour never carries meaning alone: a word, an icon or a sound says the same thing.

### 2.4 Shape and elevation

There are two corner radii, the larger twice the smaller. Don't add a third. `test/radii.test.ts` checks `app.css`, and lists the calculations and the `999px` selectors that are allowed:

| Token | Size | Used for |
|---|---|---|
| `--r-s` | 10 | Controls and what sits in the page or a card: buttons (`.btn`, `.pill`, `.stop-btn`, `.model-btn`), `.seg`, `.chips`, inputs, rows, tool rows and their icon tiles, code, tables, images, the attention bar and the notification offer (`.onboard`), Cite (a button, though it floats), the "Context compacted" label |
| `--r-l` | 20 | What holds other things or floats: sheets, the composer, `.prompt`, `.group`, `.suggest`, the draft, the dictation strip, your messages, toasts, the connection chip, the scan view, voice mode's stage, the logo |

- **Inside a padded control,** subtract the padding, so the two curves run parallel: the selected part of a `.seg` is `calc(var(--r-s) - 3px)`, the button in `.onboard` `calc(var(--r-s) - 4px)`. Rows inside a card or popover (`.suggest`, `.popover`) keep `--r-s`.
- **Marks as small as text** (inline code, a task's checkbox) take `calc(var(--r-s) / 2)`: the whole radius would make them round.
- **Round things are round,** not cornered: `50%` for dots, spinners and round icon buttons, `999px` for the switch, the count badge, the sheet's grip and progress bars. A button with words is never a pill, even though its class is called `.pill`.

There are two levels of elevation:
- `--shadow-1` for things resting on the page: the composer, the selected segment, the onboarding card.
- `--shadow-2` for things floating above it: pi's question card, sheets, toasts, slash suggestions, popovers, the transcript's two arrow buttons.

Flat fills (`--panel-2`) group things; shadows are for what floats. Never use both on one element.

### 2.5 Icons

The sprite lives in `web/src/lib/shared/icon/Sprite.svelte` as `<symbol id="i-…">`. Each icon is drawn on a 24 px grid with round 1.9 px strokes and no fills. Use `<Icon name class />` (`web/src/lib/shared/icon/Icon.svelte`) in components.

| Class | Size |
|---|---|
| `.i` | 22 px (default) |
| `.i.md` | 18 px |
| `.i.sm` | 16 px |

Current set: `chev-down chev-right more plus arrow-up arrow-down stop mic-off mic wave file pencil terminal search globe bolt check x alert bell compact refresh voice sliders phone link eye logout folder sparkle star lock image chip copy quote list share download widen split qr`. To add one, draw it in the same style, and give the icon an `aria-label` whenever it is the only content of a button.

### 2.6 Motion

- Timing: `--ease` at 120–300 ms. One exception: a draft's dictated change fades from `--glow` over 3 s with `--ease-fade` (it holds, then goes). Named keyframes:

  | Keyframe | Used for |
  |---|---|
  | `rise` | cards appear |
  | `up` | sheets slide in |
  | `drop` | toasts appear |
  | `fade` | backdrops |
  | `ring` | live status dots |
  | `spin` | spinners |

- Only live states loop.
- The global `prefers-reduced-motion` block cuts every animation. Anything drawn on a canvas (the orb, the dictation waveform) checks the preference itself.
- The rules are in design-principles.md §5.

## 3. Layout of the app

```
.statusbar-cover solid --bg under the status bar, iOS Home Screen app only (z 5, over the header)
header#top      session button (dot · name · status line) · model button · menu
.attention      another session's question (amber bar)        ← under the header
main#scroller   transcript (.msg.user bubbles, .msg.assistant flush, .tool rows)
#prompts        pi's question card(s) above the composer      ← what needs you, in the thumb zone
footer#composer work bar (state · Stop · Steer/Queue) · dictation strip · compose box (+ · text · mic · voice mode or Send)
.toasts         drop in under the header (in full width, under the bar that says what waits), never over controls
.sheet          bottom sheet over everything; voice mode (#voice) is a full-screen layer
```

On a window at least 1000 px wide, an open document takes the right part, half at first, and all of the above but sheets and voice mode is in the left one:

```
.workspace
├ #app            the chat: header, transcript, questions, composer
└ .doc-pane       the document: .doc-divider (the line to the chat) · .doc-head (tabs · full width · ✕) · .doc-waits (only in full width) · folder, when · note · text · Contents, Try again, ⋯
```

- **`--pane`** on the root element is the width the document takes, `0px` without one. What is `position: fixed` over the chat subtracts it (`.jump`, `.banner`, `.toasts`), and so does what is sized by the chat's width: write `(100vw - var(--pane))`, never `vw` alone. In full width it is the whole window; toasts are centred over the document then.
- **Full width** hides `#app` with `hidden` (`.workspace.full`). The chat goes on without a size: what measures or scrolls the transcript goes through its scroll store, which remembers where to go between `hide` and `show`. Measure nothing else of the chat while the documents store says `full`.
- **The width's owner is the documents store:** `width` is what the pane takes, from the share of the window you chose (`resize`, `halve`) and the limits in `pane/width.ts` (400 px for the chat, 420 px for the document). `Pane.svelte` only copies it to `--pane`; don't set that anywhere else.
- **The breakpoint** is in the documents store only. CSS has no media query for it. When the window crosses it, the store moves the document between pane and sheet (§4, "Documents beside the chat").
- **Don't position or transform `#app`**: `scroll.svelte.ts` measures from the page, and a transform would catch what is `fixed` in it.
- **Drawing something that changes the chat's width** goes through `rewrap` of the transcript's scroll store: the text at the top of the view stays there, or the end if the chat follows it. For a document it is `rewrap` of its `Reader`. When the window changes, both do the same by themselves: they note the place as you scroll, because at a resize the text may be laid out anew already. Then, and as the divider moves (`on` of `rewrap`), both go by the same text each time until you scroll, so several steps don't add up, and the old width brings back the old place. A document notes which character of which block it is; the chat holds the text itself (`keep` and `goBack` in `shared/place.ts`), follows it when something above it grows, and forgets it when it leaves the page, e.g. when the transcript loads again.

Primary actions live at the bottom; status lives at the top; nothing important hides behind a scroll.

## 4. Components

| Component | Build with | Rules |
|---|---|---|
| Icon | `Icon.svelte` in `web/src/lib/shared/icon/` | No `{@html}` with data; text goes in as text |
| Bottom sheet | `open(Component, props, { title, subtitle, cls, focusSel, focusTitle, unprompted })` and `close()` of the sheet store (`web/src/lib/shared/sheet/`), drawn by `Sheet.svelte` | Focus moves to the first row or field on open (or to `focusSel`, e.g. the first session rather than the search field, which would raise the keyboard) and returns to the opener on close; `cls: "col"` makes the sheet a column whose `.sessions-list` scrolls by itself; Escape and the backdrop close it; titled sheets get `aria-labelledby`. One sheet at a time: opening another replaces its body. After an `await`, close the sheet that asked (the content's prop `sheet`: `sheet.close()`), never whichever is open by then. A Svelte sheet reads the stores and stays true; give a title that can change as a function |
| Grouped list | `Section`, `Group` and `Row` in `web/src/lib/shared/sheet/` | Rows are buttons, 52 px tall, separated by an inset hairline. Selection is `aria-pressed` plus a trailing `check` icon (hidden when false). `.row.current` marks where you are; `.row.danger` is a destructive action |
| Session list | `openSessions()`, `Sessions.svelte` in `web/src/lib/sessions/list/` (order and search in `sorting.ts`): `.sessions-controls` (a `.seg.wide` Status · Recent · Name, then `.sheet-search`), `.sessions-list`, New session | Sorted by status (Needs you → Working → Idle sections, the default; in each the most recently active first, but Working by when the run started, so busy sessions don't swap places), recent activity (one list, each row says "9 min ago" from pi's `active`; a new session without messages counts from its start) or name; the sort is remembered on the phone (`pi-mobile-session-sort`), the search is not, except when you come back from a session's sheet and it still finds that session. When the session on screen closes, the app opens the first in the status order, whichever sort is chosen. The sort shows from 2 sessions, the search from 5; it matches every word against name, task, folder (its last two parts, as the row shows it), last reply and computer, and says "No session matches …" when nothing does (Offline rows hide while searching). A visually hidden `role="status"` (`.sr-only`) tells screen readers what a search found ("3 sessions"); Escape with words in the field clears them, and only then closes the sheet. The list scrolls inside the sheet, so New session stays on screen; it keeps two rows' room, and below that the whole sheet scrolls. It follows the stores (Recent's "9 min ago" also every minute); its rows are keyed by session, and the focus follows its session when a row moves, or goes to the row that takes its place when the session leaves. Searching pins the list's height so the sheet doesn't jump |
| Row with actions | `div.row-wrap` > `.row` + `button.row-more` (`more` icon, 48 px) | A second action beside a row that opens something, as a sibling button (never nested in the row). The model picker uses it with a `star` as a toggle (`aria-pressed`, filled when on): the default for new sessions (`web/src/lib/sessions/model/default.ts`). Session rows use it: ⋯ opens `SessionActions.svelte` (`openSession()`: rename, empty for the folder name; Close session, or Start a new session on a computer's last pi, red, after Save). It opens focused on its title (`focusTitle`), so the keyboard doesn't cover Close. When the session leaves or can't be reached, a `.note.sheet-gone` says so (`sessions.unavailable(agent)`) and both buttons are disabled. Save and Close session come back to the list where you were (search, scroll, focus on that row); a closing session says Closing… there, under Idle, until it leaves. Start a new session goes to that session instead. The menu's Session section (`Menu.svelte` in `web/src/lib/menu/`) offers the same two for the session on screen (`closeSession()` in `sessions/list/close.ts`) |
| Switch | `Row` with `role="switch"`, `aria-checked` and `<span class="switch">` as its trail | Something that is on or off and applies at once, with the sheet left open (the menu's Web search). It shows what pi reports, not the tap: `aria-busy` dims it until pi has answered, and the second line says why it is disabled. The title names the thing, never the action |
| Two-way choice | `Segmented.svelte` (in sheets): `.seg` with `button[aria-pressed]`; `.seg.wide` in sheets | Exactly two or three short options; the selected one uses `--seg-on` + `--shadow-1` |
| Several choices | `Chips.svelte` in `web/src/lib/sessions/model/`: `.chips` | A short set of equal options, e.g. thinking levels |
| pi's question | `Question.svelte` in `web/src/lib/composer/questions/`: `.prompt` (`.eyebrow` "pi asks", `.ptitle`, `.pmsg`, `.pact`, `.pfoot`) | The same card above the composer and in voice mode (`QuestionCard.svelte` in `web/src/lib/voice/mode/`). One for each question, keyed by it, so what you type in one stays when another comes or goes. Two answers side by side; more go in a column (`.pact.col`). Primary is accent; irreversible is `.danger` and names the action ("Yes, do it") |
| Buttons | `.btn` / `.btn.primary` (full width), `.pill` / `.pill.primary`, `.icon-btn`, `.stop-btn`, `.send.ready` | At most one primary per view. Icon-only buttons need `aria-label` |
| Composer's last button | `#voiceBtn.send.voice-go` ("Voice mode", waveform) and `#sendBtn.send` ("Send") in one spot; `Composer.svelte` in `web/src/lib/composer/` shows exactly one (`something` of the composer store; change the text from code with its `write`) | Empty composer: voice mode, the primary (accent fill). Text, an image or a draft: Send. Focus moves with the swap. While dictating, voice mode hides and keeps its place (`visibility: hidden`): the recorder's ✓ and ✕ are the actions, and the mic doesn't move under the finger. While a message is on its way (`sending` of the store; large attachments take a while) Send shows a spinner in its own colour and is labelled "Sending…"; the text is read-only and +, the mic and the attachments' × are disabled until pi has it (a draft's Keep as text, Edit as text and its text too), then what was sent leaves the composer (an error keeps it all). Send turns the mic off: a dictation still recording is thrown away. Another session on screen doesn't: the recording goes on. A file still being read when you tap Send goes with the message: Send's spinner waits for it, and the message goes to the session you tapped Send in, also when you open another meanwhile. Composer buttons are 40 px discs with a 44 px touch area. The menu's Voice section also has **Voice mode** |
| Status | `.dot.idle/.working/.waiting/.gone`, `.badge`, `.session-sub.waiting/.working` | Always next to words |
| Banners | `.attention` (another session asks), `.banner` (connection), `.onboard` (one-time offer): `Attention.svelte` in `web/src/lib/sessions/attention/`, `Banner.svelte` in `connection/`, `Onboard.svelte` in `notifications/` | Under the header, one line, the whole bar is the target. `.banner` is a chip floating centred over the transcript's top edge (`--scroller-top`), raised like the transcript arrows (`--surface`, `--border`, `--shadow-2`, z 3): it covers only itself, never the row. While it shows, the transcript gets room at its top (`#scroller.under-chip`), so the first message can be read under it; what's on screen doesn't jump (the scroll position moves with the padding, except at the very top: `underChip()` in `transcript/scroll/scroll.svelte.ts`) |
| Tool step | `ToolStep.svelte` in `web/src/lib/transcript/tools/`: `details.tool` > `summary` (`.ticon` · `.tname` · `.ttitle` · `.tstate`), its result in `Result.svelte`, a diff in `diff/`; the state is a `Step` (`step.svelte.ts`) | One quiet row; output on tap. The first output of a running tool opens it, and a success closes it again, unless you opened it yourself. Failures open by themselves, also in a session you open again. While pi writes the call it is `LiveCall.svelte` (`transcript/live/`), and what you opened in it stays open in the step |
| Open a document | `DocumentStep.svelte`: `.tool-wrap` > the `.tool` card + `button.tool-open` ("Open") | Beside the summary, never in it. Only on a step that wrote or edited Markdown (`docs` in its block), and only once it succeeded |
| Documents | `openDocuments()` (menu row "Documents") and `open(doc, agent)` of the documents store (`documents.svelte.ts`), which shows a document in the pane or in a sheet and moves it between them when the window gets narrow or wide (see the next row), in `web/src/lib/documents/`: `Documents.svelte`, `Document.svelte` (in any frame marked `.doc-frame`, which sets its padding at the sides as `--doc-pad`; the pane, or a sheet with `cls: "col doc doc-frame"`: `.doc-note`, `.doc-read` > `.doc-fresh` over `.doc-body`, `.doc-actions`), `Contents.svelte` and `Actions.svelte`. `followSession(agent, load)` loads them again when the session moves on; what an answer changes is in `reading.ts` (tested in `test/reading.test.ts`) | The phone names a tool call, never a path (`src/documents.ts`). A change underneath never moves the text: "Updated · Show latest" offers it. Deleted, or its session left: the text stays and the note says so. **Contents** (from two headings on) opens a popover, `.doc-toc`, above its button and over the text: the headings, indented by `depths` of `md.ts`, long ones wrapping, the section you are reading `.current` with a check and focused. A tap goes to the heading and focuses it; Contents again, a tap outside, Escape (which leaves the sheet open) or turning the phone closes it. The other actions are in the popover of **⋯** ("Document actions", at the row's end): All documents, Copy to clipboard, Download file. Copy and Download take the text on screen, not a newer one that is only offered, and say "Only the start" of a document that was cut |
| Documents beside the chat | `Pane.svelte` in `web/src/lib/documents/pane/`: `section#docPane.doc-pane`, named after the document on screen, with the tabs and ✕ in `.doc-head`, and `#docPanel.doc-frame` with the line "folder · edited 2 min ago" and `Document.svelte` | From 1000 px on. A region, not a dialog: the chat stays usable. `--surface`, with a `--border` line to the chat; the text keeps to `--measure`, centred. It appears without motion, as the chat wraps again. Opening focuses the tab. ✕, and Escape while the focus is in it (an open popover goes first), close the document on screen only; after the last one the focus goes back to what opened it, else to the session button. **Close all documents** is in ⋯ when several are open. All close when another session comes on screen, and stay when the session reconnects or starts anew (`/new`). **When the window gets narrower than 1000 px**, e.g. as you turn a tablet, the document on screen goes into the sheet, with its text, its offered version and its place, and the other tabs wait. All of them wait, and no sheet opens, while another sheet, voice mode or an image is open, a text field has the focus or the microphone records. Closing the sheet, or going from it to another one, closes them all; one opened meanwhile joins them. **When it gets wide again**, the document in the sheet goes beside the chat, with the tabs that waited; one of a session that isn't on screen stays in the sheet. The focus goes with the document The list of documents stays a sheet |
| Full width | `#docFull.icon-btn` before ✕ (`widen`, "Full width"; `split`, "Show chat"); `fill` and `showChat` of the documents store; the bar is `Waiting.svelte` in `web/src/lib/documents/pane/` (`.doc-waits` > `.attention`) | The document has the window, the chat is hidden, and both keep your place. The text stays at `--measure`, centred; tables and code blocks grow to both sides up to 1100 px. Tabs, Contents and ⋯ work as before. Show chat, Escape (after an open popover, before closing a document), Cite, closing the last document and a window under 1000 px end it, and a document always opens beside the chat. Disabled while the microphone records ("Finish your dictation first"). **What waits in the chat** shows in a bar under the tabs, as wide as the text, the first of: "pi asks: …" (a tap shows the chat, with the focus on the question), the attention bar for other sessions, "Reconnecting…" (`.offline`, grey, not a button). It is a live region, `assertive` for a question. It pushes the text down, which scrolls as far, so the lines stay: what takes room above the text goes into `above` of `Document.svelte`, with `hold()` before it changes |
| Divider | `Divider.svelte` in `web/src/lib/documents/pane/`: `#docDivider.doc-divider` (`role="separator"`) > `.grip`; the limits are in `width.ts` (tested in `test/document-width.test.ts`) | The `--border` line between chat and document. A mouse grabs it 12 px wide from the line to the right, never over the chat's scroll bar; it turns `--muted` under the mouse. A finger only moves it by the grip halfway up (`--muted`, 44 × 44 px target, half over the chat; on a computer with mouse and touch it lies beside the scroll bar), so nothing moves by accident. While you drag, only the line moves, 3 px in `--accent`, and both sides are laid out once you let go: wrapping 500 items takes 50 ms and more. The same line shows the keyboard focus. ← and → move it by 24 px, Home and End to the limits, Enter or a double click to half and half. A screen reader hears "Chat 50 %, document 50 %". Remembered as a share of the window (`pi-mobile-document-width`), so a limit that wins in a small window is gone in a larger one |
| Document tabs | `Strip.svelte` in `web/src/lib/documents/pane/`: `.doc-tabs` (`role="tablist"`) > `button.doc-tab` (`role="tab"`, the one on screen is `#docTab`); the rules are in `tabs.ts` (tested in `test/document-tabs.test.ts`) | One tab for each file, also with a single one. 44 px high, the one on screen filled with `--panel-2`. Long names end in "…"; equal names show their folder in `--muted`. What doesn't fit scrolls sideways without a scroll bar (a wheel scrolls it too), the tab on screen always in view, ✕ outside of it. One Tab stop: ← and → change the document at once and go round the ends, Home and End, Delete closes; a middle click closes any. No ✕ in a tab: a `tab` can't hold a button. A tab keeps its text, its newer version and the place in it, and looks for a newer text when you come back. A step knows only its file's name, so a tab that turns out to be a file that is open already gives way to the first one |
| Popover | `Popover.svelte` in `web/src/lib/shared/popover/` (`.popover`, `end` to align it with its button's right edge), with `Row`s in it | A few choices about what is on screen, from a button at the bottom of a sheet or of the document beside the chat. It opens above its button, raised like the slash suggestions, and focuses its `[aria-current]` or first row; call its `close()` when a row is chosen. Its button again, a tap outside, Escape (which leaves the sheet open) or turning the phone closes it. It is the browser's own popover (`popover="auto"`; iOS before 18.3 doesn't close one on a tap outside, so the component does). A browser without popovers (iOS before 17, which isn't supported) shows neither the button nor its rows |
| Text | `Markdown.svelte` (`web/src/lib/shared/markdown/`): `.md`; `.msg.user`, `.err-line`, `details.thinking` in `web/src/lib/transcript/messages/` | Rendered by `md.ts` beside it, which escapes everything first, so it is the only source of `{@html}` in the app: never use `{@html}` with anything else (`DraftSheet.svelte` does the same for a draft's blocks, and `transcript/live/` for the text pi is writing). `{@html}` replaces what it drew when the text changes, with the reader's selection, so a finished message is drawn once. In the message pi is writing only what changed is drawn (`redraw.ts` in `transcript/live/`), so what is above it, and a table that gets rows, keep their elements, selection and sideways scroll; thinking is plain text that is only added to, while it is open. The finished message keeps those elements (`LiveMessage.svelte`). `scrollable` (`scrollable.ts`) makes code and tables in that HTML focusable (`chat` for messages, where a line break stays one; `doc` for documents, where hard-wrapped lines flow; `test/md.test.ts`). Assistant text flush on the page; tables and code scroll sideways inside themselves. A table's columns are at least 120 px wide, and its header stays at the top while you scroll past the table: a scroll-driven animation in `app.css`, because `position: sticky` can't leave a box that scrolls sideways. Browsers without `view-timeline` (Safari before 26) scroll the header away |
| Attachments | `Attachments.svelte` in `web/src/lib/shared/attachments/`, for an `AttachmentList` (`attachments.svelte.ts`; limits and reading in `files.ts`, tested in `test/attachments.test.ts`): the `#attachments` strip of `.att` (an image thumbnail, or `FileChip.svelte` with a size for any other file) with `.att-x`; `.file-chips` of `FileChip.svelte` in a `.msg.user` | An image is downscaled to a JPEG; any other file goes as it is, up to 10 MB each and 20 MB together with images (an error toast names the file that doesn't fit; a computer whose hub lacks the `files` feature gets an error instead of a message without its files). A file chip is 64 px tall in the composer, like a thumbnail: `file` icon, ellipsized name, size. pi's computer saves the file in `pi-mobile/inbox/` and pi gets its path; the transcript shows the name as a chip, never the path |
| Your message's actions | `button.utext` (the words of a `.msg.user`, shown only when the session's computer has the `redo` feature; a message of only attachments gets `button.umore`, a 44 px ⋯ at the end of its last strip, "Redo or edit this message") → `openMessage()` in `web/src/lib/transcript/actions/`, `MessageActions.svelte` (Redo from here, Edit and redo, Cite, Copy, then the note on what going back keeps) → `openEdit()`, `EditMessage.svelte` (a `.field` textarea, focused with the cursor at the end; the message's files and images in the composer's `.attachments` strip (`.edit-atts`, the same `Attachments.svelte`, with an `AttachmentList` of its own), each with its remove ×, then a 44 px `.pill.att-add` "Add image or file" (an image or file pasted into the words is added too, as in the composer, unless there is text with it); one `.btn.primary`, "Send from here", or "Stop pi and send" while it works) | The sheet's subtitle is the message's first line, or what it carries ("monthly-report.pdf", "An image and a file"), and Cite and Copy only show with words (`message.ts`, tested in `test/message.test.ts`). When the message or its session is gone, or can't be reached, a `.note.sheet-gone` says so and both ways to redo are disabled; an edit keeps its words and files. The words keep the bubble's look: no border, chevron or hint; a press dims them. Images and file chips stay their own buttons beside it, never inside. An edit starts with the message's images and files; removing one drops it from what is sent (it stays on pi's computer), and added ones follow the composer's limits (10 MB a file, 20 MB together; the message's own don't count, they are there already). While pi stops and goes back, the row's second line or the button reads "Going back…" with a `.spinner`, and an edit holds still (words read-only, attachments and "Add image or file" disabled); while pi waits for an answer, Redo says "Answer pi's question first" (pi refuses until then). Sends `redo` (`src/redo.ts`): pi goes back as `/tree` does, then sends it |
| Cite | `.cite-btn` (`quote` icon, "Cite"), `Cite.svelte` in `web/src/lib/shared/cite/`, with the quoting in `cite.ts` and where the button goes in `position.ts` (tested in `test/cite.test.ts`). It is there twice: `transcript/CiteTranscript.svelte` (`#citeBtn`) and `documents/CiteDocument.svelte` say what it covers, what it stays clear of and when it can be used; `cite(text, source)` of the composer store, and `cite(reader, text)` of the documents store; a **Cite** row in your message's sheet | Text selected anywhere in the transcript (pi's replies, tool output, extension messages) gets a 44 px button floating under the selection's end, raised like the transcript arrows (`--surface`, `--shadow-2`, z 3). A page can't add to the phone's own selection menu (Copy, Look Up), which sits above the selection, so the button goes below: 28 px below on a touch screen, clear of Android's teardrop handle, 14 px with a mouse. Above the start when there's no room, else on the transcript's bottom edge; never outside the transcript's view, never under its arrows (it moves to their left) or the connection chip (it stays below it), and hidden once the selection scrolls away. It follows scrolling, streaming and size changes (`scroll.listen` of the transcript store), measuring only the selection's two ends (the text is read once per selection change), and goes when the selection does, on a reload (`loadCurrent()`), while a sheet is open (back when it closes) and without a composer. Cite puts the text at the end of the message box as a Markdown quote (`> ` on each line, after what is typed, a blank line between) and leaves the cursor on a new line after it, focused; citing again adds another quote. The text is read when the button is placed, since a touch on the button can clear the selection before its click. With a draft open (the message box is under it), Cite says to send or keep the draft first. Your own words are a button, so they can't be selected: their sheet's Cite row quotes the whole message. **In a document**, beside the chat or in the sheet, it is the same button in the document's frame: inside the text's edges and below "Updated · Show latest". The quote names the file in a line above it ("From docs/plans/rounding.md:"), as pi can't tell where it is from. The pane stays open; the sheet closes, unless a draft is open. No button while the document's session isn't the one on screen, has left or is closing. It goes with another tab and with the latest text. Text selected across chat and document has none |
| Extension message | `.msg.custom` (`CustomMessage.svelte` in `web/src/lib/transcript/messages/`): a `details` card when the text is longer than one short line | Collapsed like pi's terminal shows it: the source (`.tag`, with a chevron) and the start of the text as plain words, two lines at most (`.preview`); the whole card is the 44 px tap target and opens the rendered Markdown. One short line stays a plain card |
| Compaction | `Compaction.svelte` in `web/src/lib/transcript/messages/` (`.compact-mark` > `.compact-rule` "Context compacted · 14:02", then pi's summary as an extension message card, "pi's summary of the messages above"); `Compacting.svelte` in `transcript/live/` (`#compactingRow`, `.compact-mark.pending` in `#liveTools`); `.old` on items; the transcript store says it is done (`fresh`) | The bridge puts a compaction's summary where its kept messages start (`firstKeptEntryId`), so the rule is the real context line, and marks every item before the latest one `old`: still there to read, in `--muted` (your bubbles on `--panel-2`), with all their actions. While pi compacts (from the menu, `/compact` or by itself), the header and the work bar say "Compacting context · 0:12" (violet, Steer/Queue and Stop hidden between runs: nothing to stop) and the transcript ends in a still, dashed violet line with a note; no spinner there (design-principles.md §5). When it's done the transcript reloads, a toast gives the size ("was 182k tokens"), the view moves to the new line only for a compaction you asked for (pi's own come right after a run, while you read its answer, or mid-run), and the line is green (`--ok`, `--ok-soft`) for a moment. A failure is an error toast with pi's reason. Voice mode says the same ("Pi is compacting its context…"). A pi older than this answers `compact` without `reports: true`, and the menu then says "Compacting…" instead. Lines are borders, so forced colours keep them |
| Transcript arrows | `#prevBtn` (`.jump.prev`, arrow up, "Go to your previous message") and `#jumpBtn` (`.jump`, arrow down, "Go to the end"); `Arrows.svelte` and `scroll.svelte.ts` in `web/src/lib/transcript/scroll/`, in the transcript store as `scroll` | 44 px round buttons floating at the right, `NAV_GAP` (12 px, `--nav-gap`) from the edges: the up arrow under the transcript's top edge (`--scroller-top`, its `offsetTop`, so it follows the attention bar and the keyboard and not iOS scrolling the page), the down arrow above pi's questions, or else the composer (`--composer-h`, `--prompts-h`, and `--kb` for the keyboard that iOS draws over the page). The up arrow shows while one of your messages starts above the view and puts it `NAV_GAP` under the top; each tap steps one message further back (a message that starts on screen is skipped). It gives way on a transcript under 140 px tall, so the two never overlap. Under 56 px the down arrow gives way too (tall questions in landscape or over the keyboard), so it never lies over the header or a question; it is back once there is room. The down arrow shows while you are more than 120 px from the end and follows the end again. Both are re-checked on scroll, pi's events, a reload and any size change of the transcript or its content (cards opening, images loading, rotating), and hide with no session on screen. Rotating, or any other change of the width, neither ends following nor starts it; but where it leaves you at the end, what is new is followed. A focused arrow that hides itself hands focus to the other one, else (keyboard use) to the message field. They pop in (180 ms) and out (120 ms) from their own edge, a short slide with a scale: `display` transitions discretely and `@starting-style` gives the first frame, and a leaving arrow takes no taps |
| Feedback | `show(text, "info"|"warning"|"error")` of the toasts store (`web/src/lib/shared/toasts/`), `.note`, `.sheet .sub-note` | Prefer an inline line next to the cause; a toast for things that happened elsewhere; errors use `role="alert"` |
| Fields | `Field.svelte`: `.field` (label span + input/textarea) | Label above, 48 px, 16 px text, focus turns the border accent |
| Dictation strip | `#dictBar[data-kind=rec/busy/info/done/error]`, `DictationBar.svelte` in `web/src/lib/voice/dictation/`; the mic is `Mic.svelte` beside it | Replaces itself in place; the store draws the waveform on its canvas in every frame, outside the page's state. While a draft forms (`.drafting`) the time shows against the limit ("6:42 / 10:00", `--warn` from 9:00) and the hint gives way |
| Draft sheet | `#draftSheet.draft[data-ui=forming/checking/changing/ready/text]` in the composer: `DraftSheet.svelte` in `web/src/lib/voice/draft/` (`.draft-head` eyebrow "Draft", title, state; `.draft-body.md` of `.draft-block`s; `.draft-text`; `.draft-hearing`; `.draft-note`; `.draft-actions` pills); the composer gets `.drafting` and `#draftHint` replaces the text field | A long dictation as a rendered Markdown document that rests on the page like the composer (`--r-xl`, `--shadow-1`). Blocks are keyed by id and updated in place; a dictated change gets `.glow` then `.fade` (`--glow` to nothing over 3 s), removed text stays struck through for 3 s, typed text never glows. Without motion or in forced colours: `.marked`, a `--you` bar in the left margin until you touch the draft. The body scrolls (≤ 34dvh) and follows the latest change unless you scrolled it. States say themselves in words: Listening (live dot), Checking… / Changing… (violet spinner), Ready to send, Editing. Send (the composer's) is the one primary; Keep as text and Edit as text are 44 px pills |
| Voice mode | `#voice` with `.v-*` classes | design-principles.md §4; every voice class starts with `v-` |
| Computers | the connection store (`web/src/lib/connection/connection.svelte.ts`, on `fleet.ts`), a computer's sheet (`Computer.svelte`) and Add a computer (`AddComputer.svelte`) in `web/src/lib/computers/`, the offers store and its sheet (`offers/`), and **Add** on the offer's notification (`web/src/sw.js`; Android only, iPhone web notifications have no buttons) | Name a computer only when there are two or more (`several` of the store): as a prefix on session rows and the header line ("hetzner-box · Working · 0:42"), and in the attention bar. A computer that can't be reached is one row, "Offline since 14:02", never a list of dead sessions. A computer's sheet lists its sessions by recent activity (`byRecency` in `web/src/lib/sessions/list/sorting.ts`, as the session list's Recent). An offer always names the computer, its address and where it was asked for, in the sheet and on the lock screen, because that tap is the consent. If the computer is removed while the sheet is open, the sheet says so and Add is disabled |
| Pairing | `unpaired()` (the **Connect to pi** screen: steps plus one `.btn.primary`, drawn by `transcript/Empty.svelte`) → `openAddComputer()` without a pairing (title Connect to pi, button Connect) → `pairByLink()` → `connect()`, all in `web/src/lib/computers/` | On iPhone a Home Screen app has none of Safari's storage and no address bar, and the Camera app opens a scanned code in Safari, so the app pairs itself: scan in the app or paste the link. While unpaired, only a link for the computer that serves the app is accepted; it becomes the primary machine and the app connects without reloading. Steps name `/remote pair` and say Safari and the Home Screen app pair separately. A used or expired code, pasted or in the address, says so and leaves a way to retry |
| Scan sheet | `scan/Scan.svelte` in `web/src/lib/computers/`, from **Scan QR code** in Add a computer (`.scan-view` · `.scan-frame` · `.scan-state` · `.scan-hint`); `qrReader()` in `scan/qr.ts` | A camera viewfinder for a pairing QR. It is dark in both themes, like any camera, so it uses the `--d-*` palette. Every state says itself in words: Starting the camera… (spinner), live (frame plus hint), a code that isn't pi's (amber frame, the hint says so), Camera access is off, No camera found, The camera didn't start. **Paste link instead** is always there and becomes the primary button once the camera can't help; Cancel goes back to the form it came from (Connect to pi while unpaired, else Add a computer). Closing or replacing the sheet stops the camera (`onGone`). A pi link goes straight into the paste flow (`openAddComputer(stores, { link })`). Decoding: `BarcodeDetector` where it exists, else the vendored jsQR in `web/static/qr.js` (Apache-2.0, `web/static/qr.LICENSE`), loaded on first use. |

## 5. Patterns

- **What needs you comes first.** An open question is pi's question card above the composer, with nothing over it. Another session's question shows as the attention bar. The session list is grouped Needs you → Working → Idle by default; Recent and Name are choices you make, remembered on the phone.
- **Choosing.**
  - On or off, applied at once: a row with a `.switch`.
  - Two modes: `.seg`.
  - A short list where the choice applies at once: rows with a check.
  - A list that opens something: rows with a trailing chevron.
  - A form: `.field` plus one `.btn.primary` at the bottom.
- **Destructive actions** are red, say what they do, and sit after the safe option. In voice mode they also need the action named out loud.
- **Empty, loading and error states** are part of every view:
  - empty: `.empty`, a title and the exact command to run;
  - loading: a word plus `.spinner`, never a bare spinner; an icon-only button that turns into a spinner carries the word in its label (Send: "Sending…"); a session opening says "Loading the conversation…" in `.empty.loading` (`role="status"`), fading in only after 300 ms so a quick load doesn't flash it (fixture: `slow` holds snapshots until `slow off`);
  - error: what happened and what to do next.
- **Focus.**
  - Every control shows `:focus-visible` (2 px accent outline).
  - Inside a `.group`, which clips its corners, the ring is drawn inside the row (`outline-offset: -2px`).
  - Dialogs move focus in and give it back on close. The image viewer traps Tab.
- **Gestures** (the composer mic, the voice circle) use `touch-action: none`, no text selection and no callout. They also:
  - capture the pointer;
  - treat a press of 350 ms or longer as hold-to-talk, and a shorter one as a tap that toggles;
  - swallow the click that follows a press;
  - still work with Enter and Space as plain taps.
- **Several computers** never change the single-computer UI: no chips, sections or wording appear until a second computer is added. Requests go to the session's own computer (`call` of the connection store); speech goes to whichever computer can do it (`speechCall`).
- **Sheets stay true while open.** A Svelte sheet reads the stores. Labels follow pi's state ("Stops pi…", "Answer pi's question first"), and what stopped being possible is disabled with a `.note` saying why, keeping what you typed. A request that finishes after its sheet was closed or replaced doesn't close the sheet now open.
- **A long list in a sheet scrolls by itself**, so the sheet's action (New session) stays below it in reach, and the sheet keeps its height while a search narrows the list.
- **Sheets that open by themselves** (an offer from another computer) pass `unprompted: true` to the sheet store's `open`, so focus lands on the title instead of a pre-selected button.
- **Haptics** happen only inside a user gesture: `navigator.vibrate` where it exists, otherwise the iOS switch trick (design-principles.md §7).

## 6. Mistakes already made once (don't repeat)

| Symptom | Cause | Rule |
|---|---|---|
| A focus ring looked like a blue underline under a row | `.group { overflow: hidden }` clipped the outline | Focus rings inside clipping containers use a negative offset |
| A voice-mode button rendered invisible | A new `.v-icon` collided with an existing class | `rg` the class name before adding one; prefix by surface |
| Mute was smaller than End | A size set on `.v-mute` in a media query outlived the refactor | Size lives on one element (`.v-btn-face`); media queries target that same selector |
| The selected segment vanished in dark mode | Selected = `--surface`, which equals the track in dark | Give selected states their own token (`--seg-on`) with a dark value |
| The orb covered its label while held | Canvas size ignored the text below | Canvas drawings clamp to the room they have |
| Screenshots showed focus rings nobody sees on a phone | Scripted `element.click()` counts as keyboard use | Drive screenshots with real taps (`tap()` in `shots.mjs`) |
| Dark screenshots merged on GitHub's dark page | No edge between screen and page | README images are phone-framed light/dark pairs (§8) |
| Dictation screenshots showed "Too short" instead of the review | Chrome's `--use-file-for-fake-audio-capture` delivers only zeros (Chrome 154, macOS) | Screenshots that need sound use the in-page buzz microphone (`buzzMic()` in `shots.mjs`, into a stream with no output device); the browser always runs with `--mute-audio` |
| An attachment's remove × was cut off at the top and was a 24 px target | `.attachments` scrolls sideways, which clips, and its padding was smaller than the button's overhang | The button is a 44 px target over the thumbnail's corner with a 24 px disc in it; the strip's padding fits the disc |
| The dark error toast was white on `--err` (#f87171), about 2.8:1 | `--err` is the error *text* colour, light in dark mode | `.toast.error` uses `--danger` / `--danger-text`, the fill colours for white text |
| A draft's glow and margin mark were cut off at the left | The scrolling `.draft-body` clips, and the blocks reached past it | Give a scrolling container the room its children's tint and marks need (`.draft-body` reaches 10px past the text) |
| The top of the iOS Home Screen app looked blurry under the status bar (iOS 26/27) | The translucent, `backdrop-filter` header reached up under the status bar, which iOS blurs | In the iOS Home Screen app only, an opaque `.statusbar-cover` (`--bg`, `--safe-t` tall) sits under the status bar and `--safe-t` is at least 8 px |
| The iOS Home Screen icon was a white "P" on black | `apple-touch-icon` pointed at `icon.svg`; iOS ignores SVG there and draws a letter tile | The Home Screen and manifest icons are opaque, full-bleed PNGs made from `icon.svg` with `npm run icons`; `test/hub.test.ts` fails if `apple-touch-icon` isn't a served PNG |
| Loading earlier messages got slower with every page of a long session | `.msg.assistant > * + *`: a sibling rule whose right side matches anything makes Chrome style every item again when one is added before them | `.msg.assistant > :where(:not(:first-child))`, the same elements with the same specificity. Name the element or class on the right of `+` and `~` |

## 7. Checks

`ui`, `shots` and `test:sw` build the app first; `perf.mjs` and `live.mjs` use the build that is there. After a change in `web/`, restart `ui`: the hub serves the app as it was at start. Or keep it running and use `npm run dev`, which shows changes at once (`AGENTS.md`, Commands).

```bash
npm run ui                 # scripted hub on :7979; type work, think, write, turn, ask, pick, type, answer, done, compact, doc, long on its stdin to move states
npm run shots              # every state, light + dark, 390 and 320 px, axe on each → shots/
npm run shots -- --forced  # forced colours        npm run shots -- --reduced   # reduced motion
npm run shots -- --only voice --theme dark --width 390 --out /tmp/s
npm run shots:compare -- <before> <after>   # which shots changed between two runs
node test/ui/perf.mjs <before> <after>      # time two builds spend in scripts (streaming, loading)
node test/ui/live.mjs      # while the session changes: the transcript, your text and its cursor, sending, commands, questions, sheets, computers, dictation, drafts and voice mode (about 2 minutes)
npm run test:sw            # the service worker: offline, slow, update, notifications
npm run icons              # test/ui/icon.mjs → web/static/icon.svg, apple-touch-icon.png, icon-192.png, icon-512.png; run after changing the icon
```

`shots` (`test/ui/shots.mjs`) uses `puppeteer-core` with the local Chrome; set `CHROME=/path` if it is not in the usual place. It covers nine flows:
- **app:** pairing, sessions, a long session list (`many` / `many off` on the fixture's stdin: it scrolls with New session on screen, sorted by Recent and Name, searched, a session leaving while you search, no match, the sort remembered on reopening), a session leaving under its own sheet, transcript, open tools, the transcript arrows (away from the end, back to your previous message, then the end), a long thinking stream (`think` on the fixture's stdin: the collapsed row opens with a tap while it streams, shows the live text, and stays open in the finished message), working, confirm and select questions, menu (also with Web search off), documents (Open on a step's row, the reader, its Contents (also without the browser closing it, and pi editing the document under it), its ⋯ actions, pi editing it and deleting it underneath, the list, a deleted one; `doc`, `doc delete` on the fixture's stdin), compaction (from the menu: compacting, compacted with the history above dimmed, and failing; `compact`, `compact fail`, `uncompact` on the fixture's stdin), models and new session;
- **messages:** slash commands, attachments, Voice mode or Send, sending, the on-screen keyboard, focus rings, including inside a sheet, citing selected text (the button under a selection in pi's reply, the quote in the message box, Cite in your message's sheet, the button gone after a reload, above a selection at the bottom and clear of the down arrow, hidden once scrolled away, and the toast with a draft open), citing from a document in its sheet, your message's actions and an edit sent from there (the fixture logs `redo <agent> "<text>"`), following the end while pi streams, stepping back through two messages (focus kept when the down arrow hides, both arrows hidden when pi starts a new session under them), a document cut to its start and one that can't be read (`doc long`, `doc broken`), an open document as pi starts a new session under it, the pi on screen starting a new session (it stays on screen, empty) then quitting ("Reconnecting…", then let go after 5 s), with what voice mode hears of each (`renew`, `quit` on the fixture's stdin), a session you close ("Closing…", then the next one at once), documents as their session leaves and returns (a batched edit's Open leading to the list, the list disabled and working again, a pi too old to answer; `doc two`, `back`, `old pi`, `old pi off`), and a long session with **Load earlier messages** at its top (`long`);
- **split:** a document beside the chat, at 1280 × 800 and 1000 × 700 whatever `--width` says, so once for each theme: the document and its Contents, Cite in it, a question with long names and another session's, reconnecting, a long table (`doc table`), full width (the bar with another session, reconnecting and a question, the wide table, a toast, and back to the question), tabs with Close all documents, with equal names, more than fit and one focused (`doc more`), the divider at both limits, focused and dragged by its grip, one that can't be read, and a tablet (1180 × 820 and 820 × 1180) that is turned and turned back. It fails when something of the chat reaches over the document, or the other way round;
- **voice:** dictation, every voice-mode state, mute, the settings sheet, push to talk with a real held press;
- **draft:** a long dictation forming into a draft with the real drafting engine and a scripted recogniser and models (`window.PiDraftDebug` shortens the chunks; the microphone is a buzz made in the page): forming, a change glowing, the 9-minute warning, the check, dictating a change, the change (struck through), the same without motion (margin marks), editing as text, sent, kept as text, and lost by the computer while forming (`lose` on the fixture's stdin): the sheet says so, then ✓ makes the whole recording a dictation;
- **picker:** the voice picker from the menu and from voice mode;
- **machines:** a second fixture computer offered and added, one list from both, the Computers menu, the box going offline and coming back then a second offer added from its notification without a sheet (`box`, `box again`, `box off`, `box on` on the fixture's stdin), and a herdr New session started on the box (its folders only; the fixture logs `spawn <computer> <folder>`);
- **scan:** Add a computer, then the scan sheet reading a fake camera that shows a code that isn't pi's (once through `BarcodeDetector`, once through jsQR), camera access off, no camera, and starting;
- **pairing:** an unpaired Home Screen app beside a paired "Safari" in its own browser context: Connect to pi (by keyboard), a used link, not a link, another computer's link, pairing by paste and by scan (stubbed `BarcodeDetector`), staying paired after reload without disconnecting Safari, unpairing and pairing again without a reload (no old sessions left), and a used code in the address offering a retry.

It exits 1 on any axe violation (WCAG 2.2 AA), page error or failed step, and writes `report.json` with the checks it measured.

**Comparing with a baseline.** To check that a change leaves the look alone, take the shots before and after it and compare the folders. The PNGs are never committed: fonts differ between machines, so make both sides on the same one. For the "before" side, check the commit out in a git worktree:

```bash
git worktree add ../pi-mobile-before <commit>
(cd ../pi-mobile-before && npm ci && npm run shots)          # → ../pi-mobile-before/shots
npm run shots
npm run shots:compare -- ../pi-mobile-before/shots shots
git worktree remove --force ../pi-mobile-before
```

- If `test/ui/shots.mjs` changed since that commit, copy the current one into the worktree first, so both runs take the same steps. Use the same `--port` for both: some shots show it.
- `shots:compare` (`test/ui/compare.mjs`) pairs the PNGs by name. It exits 1 and names each shot with more than 0.15 % changed pixels (`--threshold`; one pulsing status dot stays just below that) and each shot that is on one side only. The changed pixels are red in the images in `shots/diff` (`--out`).
- Some shots change by nature (the voice orb, fading glows, clocks, several pulsing dots). They are listed with a reason in `CHANGING` in `compare.mjs`, and are reported without failing the run. **Read those lines too**: a real change in such a shot shows up only there, as a higher percentage or as red in the wrong place. Add a shot to the list only when two runs of the same commit differ.
- A full run takes about 23 minutes. To split it, run `npm run build` once, then call `node test/ui/shots.mjs` directly (`npm run shots` would rebuild `web/build` under the other runs) and run flows, themes or widths side by side (3 at once on 4 cores was fine), each with its own `--out`, its own `--port` at least 2 apart (the second computer uses port + 1) and its own `TMPDIR` (each run rewrites the fake camera clip there), then collect the PNGs in one folder.

**Look at the images.** axe catches contrast and names, not taste. With `window.PiVoiceDebug = []`, `PiVoice.preview(state, { heard, said })` puts voice mode in any state.

A UI change is done when:
- the states it touches look right in both themes at both widths, and at 1280 and 1000 px with a document open if they show beside one;
- `shots` passes, including `--forced` and `--reduced` when the change has colour or motion;
- it works by keyboard alone;
- `npm test` and `npm run typecheck` pass;
- this page is updated if a token, component or pattern changed.

The checks a real phone has to cover are in design-principles.md §8.

## 8. README and gallery images

The README shows phone-framed WebP pairs, `docs/img/<name>-light.webp` and `-dark.webp`, inside a `<picture>` element, so GitHub picks the one matching its own theme. To refresh them:

1. Take 390 px shots with `npm run shots`.
2. Frame each one with `python3 test/ui/frame.py <shot.png> docs/img/<name>-<theme>.webp` (Pillow): rounded corners, a dark bezel with a grey hairline, a transparent outside.
3. Keep each image's alt text describing what the screen shows.
