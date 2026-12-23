# 02: Shared state in rune stores

**Epic:** [0002 Move the UI to Svelte](README.md)
**Owner:** Claude
**Status:** Todo
**Depends on:** 01
**Size:** L — every later story builds on it, and old and new code share it for the whole epic. The three stores aren't split into stories, because one event often changes all of them. The other stores come with their features.

## User story
As the maintainer, I want the shared state in rune stores that both the old scripts and Svelte can use, so that areas can move one at a time.

## Description
Split `S`, the fleet and the event handling out of `app.js` into three store classes, as described in `AGENTS.md`, "Svelte stores":

| Store | State, from today's `S` | Actions |
|---|---|---|
| `lib/connection/connection.svelte.ts` | The fleet and each computer's state, `features`, `voiceOff`; derived: `device`, `online` | `call`, `rpc`, `speechCall`, and a way to listen for the computers' events |
| `lib/sessions/sessions.svelte.ts` | `agents`, `prompts`, `current`, `leaving`, `closing`, `spawning`; derived: the session on screen, its questions | Changing the lists and the session on screen, `returned` |
| `lib/transcript/transcript.svelte.ts` | `view`, `compacted`, the kind of the last streaming block, the running tool; derived: `phase` | `loadCurrent`, `loadOlder`, `openAgent`, `resync`, `left`, `handleEvent`, `applyAgentEvent` |

- A store only calls stores created before it, see the [README](README.md), "Stores". `openAgent`, `resync` and `left` therefore belong to the transcript store, because they also load the transcript again.
- The parts of these actions that draw or show a notice call hooks, which the old code fills in for now.
- The connection and transcript stores have a way to listen for events. Old code uses it for what later stores will do: notifications, offers, and telling voice mode (`PiVoice.onEvent`, `onMachine`).
- `test/ui/perf.mjs` measures the time spent in scripts. It takes two builds and a scenario, runs both builds several times in turn, and compares the medians.
- The page creates the stores before it starts the old scripts.
- `sendText` stays old code until story 08. The other fields of `S` stay plain values until the story that needs them: `push`, `pushKeys`, `notifyOn`, `notifyWhy` (03), `models` (05), `mode`, `sending`, `attachments`, `commands` (08), `offers`, `accepted` (11).

**The wrapper for old scripts:** `web/src/legacy/state.svelte.ts` builds an `S` with the same field names. Reading a field reads the store. Setting one, like `S.current = agent`, calls the store's action. Where old code changes `S.agents` or `S.prompts` directly (unpairing, renaming, removing a computer), change it to call an action. Old scripts keep using it through `window.PiMobile`, and story 14 deletes it.

**Rules for sharing, which hold until story 14**
1. Each part of the page has one owner. Old code never changes elements inside a Svelte component, and the other way round.
2. Components read the stores through their interfaces and change them only through actions. They never use `S`. Old code keeps its explicit render calls for the parts it still owns.
3. Guards after an `await` stay, see "Stale views" in `AGENTS.md`.

## Acceptance criteria
- [ ] Given old code that changes `S.current`, `S.agents` or `S.prompts`, when it does, then a Svelte component that shows them updates.
- [ ] Given a second question for a session that already has one, when it arrives, then a component that counts questions updates.
- [ ] Given a component that sets a store's field directly, when running `npm run check`, then it fails, because the interface is read-only.
- [ ] Given an answer that goes from thinking to a tool to writing, when it does, then `phase` changes each time.
- [ ] Given the old scripts, when searching for direct changes of `S.agents` and `S.prompts`, then none are left.
- [ ] Given the same build twice, when compared with `perf.mjs`, then the difference is well below 10 %. The result is in the pull request.
- [ ] Given a session switch during a slow load, when the first answer arrives late, then it is dropped, as today.
- [ ] Given a reset (`/new`, `/tree`, a redo) during loading, when it arrives, then the transcript loads again and no event is lost or shown twice.
- [ ] Given a reload, when the app opens, then the session, mode and sort are remembered under the same `localStorage` keys.
- [ ] Given a long streaming answer, when measured with `perf.mjs` before and after, then the time spent in scripts isn't more than 10 % higher.
- [ ] The comparison with the previous build shows no unlisted changes, in every flow.

## Technical notes
- **Trap: `$state` wraps objects in proxies, so a stored object is no longer `===` the original.** The app relies on identity for its guards, such as `S.view !== view` in `loadCurrent`. Use `$state.raw` for `view` and other objects compared by identity, and signal their changes separately.
- **Trap: `view` is changed in place** (`view.stream`, `view.start`), which nothing notices when it is raw. `phase()` also reads the running tool from the page today. Both need their own `$state` fields.
- `Map` and `Set` need `SvelteMap` and `SvelteSet`. Their values aren't deeply reactive (tested in Chromium on 23 December 2026): replace a session's info instead of changing it in place.
- **Trap: the `prompts` handler in `app.js` changes a session's inner `Map` and then sets the same `Map` again.** Setting the same object doesn't count as a change. Create a new inner `Map` each time.
- The wrapper was tried out in the same test: a write through a setter on `S` updates a component, and a `$state.raw` object keeps its identity.
- `get…Store()` works only while the page or a component initialises. Old scripts, timers and event handlers use the wrapper, or a store they were given.
- Token events can arrive many times a second. Keep the 80 ms batching from `scheduleStreamRender`, and don't make each block's text reactive.
- `S.device` and `S.online` are getters today and stay on the wrapper. `test/ui/shots.mjs` also calls `PiMobile.S.agents.set(…)`, so `S.agents` must hand out the store's map itself. Only this test may change it directly. The interface shows it as `ReadonlyMap`.
- Keep the decisions about events (which to queue, drop or apply) in plain TypeScript beside the store, e.g. `transcript/events.ts`, so they can be unit-tested.

## Testing
- Unit tests for the event order: events before the snapshot, a reset among them, a late answer for another session.
- All shot flows.
- With `npm run ui`: `slow`, `renew`, `quit`, `back`, `box off` while a sheet is open.

## Out of scope
- Moving any visible part (stories 03 to 13).
