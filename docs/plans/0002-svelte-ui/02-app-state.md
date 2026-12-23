# 02: Reactive app state and services

**Epic:** [0002 Move the UI to Svelte](README.md)
**Owner:** Claude
**Status:** Todo
**Depends on:** 01
**Size:** L — every later story builds on it, and old and new code share it for the whole epic. Not split, because two sources of truth would be worse.

## User story
As the maintainer, I want one reactive state that both the old scripts and Svelte can use, so that areas can move one at a time.

## Description
Move `S`, the fleet and the event handling out of `app.js`:

- `lib/state.svelte.ts`: `S` with the same field names, now reactive, and `device`, `online` and `phase` as derived values.
- `lib/session.svelte.ts`: `loadCurrent`, `loadOlder`, `handleEvent`, `applyAgentEvent`, `resync`, `returned`, `left`. The part that draws calls hooks, which the old code fills in for now.
- `lib/actions.ts`: `call`, `rpc`, `speechCall`, `sendText`, `openAgent`.

Old scripts keep using `S` through `window.PiMobile` and see the same object.

**Rules for sharing, which hold until story 14**
1. Each part of the page has one owner. Old code never changes elements inside a Svelte component, and the other way round.
2. Svelte reads `S` and calls actions. Old code keeps its explicit render calls for the parts it still owns.
3. Guards after an `await` stay, see "Stale views" in `AGENTS.md`.

## Acceptance criteria
- [ ] Given old code that changes `S.current`, `S.agents` or `S.prompts`, when it does, then a Svelte component that shows them updates.
- [ ] Given a session switch during a slow load, when the first answer arrives late, then it is dropped, as today.
- [ ] Given a reset (`/new`, `/tree`, a redo) during loading, when it arrives, then the transcript loads again and no event is lost or shown twice.
- [ ] Given a reload, when the app opens, then the session, mode and sort are remembered under the same `localStorage` keys.
- [ ] Given a long streaming answer, when measured before and after, then the time spent in scripts isn't more than 10 % higher.
- [ ] The comparison with the previous build shows no unlisted changes, in every flow.

## Technical notes
- **Trap: `$state` wraps objects in proxies, so a stored object is no longer `===` the original.** The app relies on identity for its guards, such as `S.view !== view` in `loadCurrent`. Use `$state.raw` for `view` and other objects compared by identity, and signal their changes separately.
- `Map` and `Set` need `SvelteMap` and `SvelteSet`. Their values aren't deeply reactive: replace a session's info instead of changing it in place. Check every place that changes one.
- Token events can arrive many times a second. Keep the 80 ms batching from `scheduleStreamRender`, and don't make each block's text reactive.
- `S.device` and `S.online` are getters today. Keep them on `S`, because the shots read `window.PiMobile.S`.
- Keep the decisions about events (which to queue, drop or apply) in plain TypeScript, so they can be unit-tested.

## Testing
- Unit tests for the event order: events before the snapshot, a reset among them, a late answer for another session.
- All shot flows.
- With `npm run ui`: `slow`, `renew`, `quit`, `back`, `box off` while a sheet is open.

## Out of scope
- Moving any visible part (stories 03 to 13).
