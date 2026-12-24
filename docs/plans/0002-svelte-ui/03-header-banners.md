# 03: Header, banners and toasts

**Epic:** [0002 Move the UI to Svelte](README.md)
**Owner:** Claude
**Status:** Done
**Depends on:** 02
**Size:** M — five small components with many states, and the first real use of the shared state

## User story
As the user, I want the header and the notices to look and react as before, now drawn by Svelte.

## Description
Replace these parts with components in `web/src/lib/`:

- `sessions/header/Header.svelte`: session button, status dot and line, badge for other sessions, model pill, menu button (`setHeader`, `statusLine`, `workLine`, `shortModel`)
- `connection/Banner.svelte`: the connection chip
- `sessions/attention/Attention.svelte`: another session's question (`renderAttention`)
- `notifications/Onboard.svelte`: the offer to turn on notifications (`maybeOnboard`)
- `shared/toasts/Toasts.svelte`: the notices
- `shared/icon/Icon.svelte`: replaces `icon()` in components. The sprite stays in the page.

Two new stores:
- `shared/toasts/toasts.svelte.ts` with the action `show`. The layout creates it first, so every other store can use it. It replaces the hook for notices from story 02. Old code keeps `window.PiMobile.toast()`, which calls it.
- `notifications/notifications.svelte.ts` with `push`, `pushKeys`, `notifyOn` and `notifyWhy` from `S`. It listens to the connection store to learn what each computer says after a reconnect. Turning notifications on stays old code until story 11.

The document title (`updateTitle`) follows the state too.

## Acceptance criteria
- [x] Given each status (idle, working, waiting, compacting, offline, gone), when it applies, then the header says it in the same words.
- [x] Given a running turn, when time passes, then the elapsed time counts up without redrawing the rest of the header.
- [x] Given two computers, when shown, then the computer's name appears as today. With one computer it doesn't.
- [x] Given the connection chip over the first message, when it shows, then the transcript makes room and what's on screen doesn't jump.
- [x] Given an error toast, when it appears, then it has `role="alert"`.
- [x] IDs, class names and ARIA attributes are unchanged. The comparison shows no unlisted changes.

## Technical notes
- The chip changes the transcript's padding and scroll position (`#scroller.under-chip`, `--scroller-top`). Keep that in one place, because story 06 takes over the scroller.
- Voice mode's header reuses `statusLine` through `window.PiMobile`. Move it to `sessions/status.ts` as a plain function with unit tests, and keep it exported there.
- Svelte removes an element with `{#if}`, while today's code sets `hidden`. The shots look elements up by ID, so keep them in the page with `hidden`.

**As built** (what differs from or adds to the plan; each interface is documented in its file)
- **Order in the page:** toasts, connection, sessions, transcript, notifications. The toasts store has `items` and `show(text, level)`. `transcript.setHooks` lost `notice`, because the store calls `toasts.show` itself. `sessionsChanged` stays for the composer, the questions and open sheets. In `app.js`, `refreshSession()` is what is left of `setHeader()`: the composer and the compacting row (stories 06 and 08).
- **Opening sheets.** Components get callbacks (`onsessions`, `onmodel`, `onmenu`, `onturnon`), which the page passes on to `window.PiMobile` with `old()`. Stories 04, 05 and 11 replace them.
- **`Banner.svelte` calls `onshow(shown)`** when the chip comes or goes, and only `underChip()` in `app.js` changes the scroller for it (story 06). `--scroller-top` is still set by the `ResizeObserver` in `wire()`. The chip now follows the state at any time, not only when a computer's state changes.
- **`sessions/status.ts`:** `statusLine(info, question?, now?)`, `workLine(info, phase, now?)`, `elapsed`, `shortPath`, `shortModel`. `question` is the session's oldest one, e.g. `sessions.questions[0]`. `PiMobile.statusLine(info)` looks it up for old code (story 13).
- **`sessions/clock.ts`:** `everySecond(listener)` is one tick for all elapsed times, so the header and the work bar change together. Use it for the work bar (08) and voice mode (13).
- The label of the session button doesn't count along, as before: a screen reader would read it again every second.
- `sessions.elsewhere`: the sessions that need you and aren't on screen, used by the header, the attention bar and the offer.
- **Notifications store:** `push` (`key`, `on`, `fromSub`), `pushKeys`, `notifyOn`, `notifyWhy`, `on` (at least one computer notifies this phone) and `offer`. Changes: `setPush`, `setKey`, `setNotifies`, `answerOffer`. It learns what each computer says from `transcript.listen`'s `synced`, not from the connection store. These fields are gone from `S`. `setPush(on)`, `shareSubscription` and `rotatePushKey` in `app.js` are story 11's.
- `<svelte:head>` in `Header.svelte` sets the document's title.
- `test/ui/shots.mjs` removes toasts one by one. Emptying `#toasts` also removes the place where Svelte adds the next one.
- **Fixed on the way:** with several computers, the computer's name left the header after the first second of a run, when the time first counted up. The offer to turn on notifications stayed on screen after turning them on in the menu, or after unpairing.

## Testing
- Unit tests for `sessions/status.ts`.
- Shots `app` and `machines`, also with `--forced` and `--reduced`.
- With `npm run ui`: `work`, `ask`, `done`, `compact`, `box off`.

## Out of scope
- The sheets that the header opens (stories 04 and 05).
