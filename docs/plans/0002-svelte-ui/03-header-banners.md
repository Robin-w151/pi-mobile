# 03: Header, banners and toasts

**Epic:** [0002 Move the UI to Svelte](README.md)
**Owner:** Claude
**Status:** Todo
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
- `shared/toasts/toasts.svelte.ts` with the action `show`. The page creates it first, so every other store can use it. It replaces the hook for notices from story 02. Old code keeps `window.PiMobile.toast()`, which calls it.
- `notifications/notifications.svelte.ts` with `push`, `pushKeys`, `notifyOn` and `notifyWhy` from `S`. It listens to the connection store to learn what each computer says after a reconnect. Turning notifications on stays old code until story 11.

The document title (`updateTitle`) follows the state too.

## Acceptance criteria
- [ ] Given each status (idle, working, waiting, compacting, offline, gone), when it applies, then the header says it in the same words.
- [ ] Given a running turn, when time passes, then the elapsed time counts up without redrawing the rest of the header.
- [ ] Given two computers, when shown, then the computer's name appears as today. With one computer it doesn't.
- [ ] Given the connection chip over the first message, when it shows, then the transcript makes room and what's on screen doesn't jump.
- [ ] Given an error toast, when it appears, then it has `role="alert"`.
- [ ] IDs, class names and ARIA attributes are unchanged. The comparison shows no unlisted changes.

## Technical notes
- The chip changes the transcript's padding and scroll position (`#scroller.under-chip`, `--scroller-top`). Keep that in one place, because story 06 takes over the scroller.
- Voice mode's header reuses `statusLine` through `window.PiMobile`. Move it to `sessions/status.ts` as a plain function with unit tests, and keep it exported there.
- Svelte removes an element with `{#if}`, while today's code sets `hidden`. The shots look elements up by ID, so keep them in the page with `hidden`.

## Testing
- Unit tests for `sessions/status.ts`.
- Shots `app` and `machines`, also with `--forced` and `--reduced`.
- With `npm run ui`: `work`, `ask`, `done`, `compact`, `box off`.

## Out of scope
- The sheets that the header opens (stories 04 and 05).
