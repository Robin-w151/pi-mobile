# 05: Session, model and menu sheets

**Epic:** [0002 Move the UI to Svelte](README.md)
**Owner:** Claude
**Status:** Done
**Depends on:** 04
**Size:** M — seven sheets on finished parts, one of them with sorting and searching

## User story
As the user, I want the session list, the menu and the model picker to work as before, now drawn by Svelte.

## Description
Move these sheets to components in `web/src/lib/`, each in its feature's folder:

- `sessions/list/`: `sessionsSheet`: sorting, searching, the scrolling list, New session
- `sessions/list/`: `sessionSheet`: rename, close, start a new session on a computer's last pi
- `sessions/list/`: `newSessionSheet`: a new session through herdr
- `sessions/model/`: `modelSheet`: models and thinking levels, with a store for `models`
- `menu/`: `menuSheet`
- `computers/pairing/`: `pairSheet`, `devicesSheet`

Put the rules for sorting, matching and "x min ago" (`sessionSort`, `ago`, `sessionMatches`, `urgency`, `sortedAgents`) in `sessions/list/sorting.ts`, with unit tests.

## Acceptance criteria
- [x] Given an open session list, when a session starts, stops, asks or leaves, then the list updates while the search text and focus stay.
- [x] Given a search without a match, when typing, then it says so, and a screen reader hears the number of results.
- [x] Given text in the search field, when pressing Escape, then the first press clears it and the second closes the sheet.
- [x] Given a chosen sort, when reopening the sheet or the app, then it is remembered.
- [x] Given a rename or close that ends after the sheet was closed or replaced, when it ends, then nothing else closes or navigates.
- [x] Given a session that leaves while its sheet is open, when it leaves, then the sheet says so and disables what would fail.
- [x] The comparison shows no unlisted changes.

## Technical notes
- `AGENTS.md` names a known gap: the session sheet's Rename and Close call `back()` or `closeSheet()` after their request without checking. Fix it here.
- Use keyed lists by session ID, so focus survives updates. The menu's notification rows call functions that move in story 11.
- The menu also opens documents (story 10), computers (story 11) and voices (story 13). Until then it calls the old functions.

**As built** (what differs from or adds to the plan; each interface is documented in its file)
- **Opening.** Each folder has an `open.ts` with plain functions that get the stores: `openSessions`, `openSession(stores, agent, onback)`, `openNewSession`, `openModels`, `openMenu`, `openPairing`, `openDevices`. Header and attention bar call them, so their callbacks are gone, and old code calls them with `stores`.
- **`legacy/old.ts`** is the one place for what Svelte still calls in the old scripts: `old(name, …)` and `oldPersona()`. A story that moves one of these functions removes it there and in `window.PiMobile`: `documentsSheet` in 10; `machineSheet`, `addComputerSheet`, `unpaired`, `setPush` in 11; `voiceSheet`, `startVoiceMode`, `oldPersona` in 13; `underChip` in 06.
- **Rules:** `urgency` and the order by it stay in `sessions/rules.ts`, because the store, the header and the attention bar use them. `sorting.ts` has `sessionSort`, `sessionGroups`, `sessionMatches` and `ago`. The document sheets use `ago` too (story 10).
- `sessions.unavailable(agent)` says why nothing can be asked of a session now (it left, reconnects, its computer is away), empty while it can. Show it in a `.note.sheet-gone` and disable what would fail.
- **Models store** (`models`): `list`, `load(agent)`, `setModel`, `setThinking`. `S.models` is gone. The picker belongs to the session it was opened for, also when another one comes on screen.
- `sessions/list/close.ts` (`closeText`, `closeSession`), `connection/away.ts` (`awayLine`), `dotState` in `sessions/status.ts` and `notifications/NotifyLines.svelte` (was `notifyLines`, planned for story 11).
- **Focus in the list:** keyed rows aren't enough, because a row that moves in the page loses the focus. `Sessions.svelte` gives it back.
- The shots set a field's `value` without an `input` event. `SessionActions.svelte` therefore reads the name from the field.
- **Changed on purpose:** the menu, the session sheet, the picker and New session now follow their session and computer while open. New session keeps the first prompt when you pick another computer, and doesn't start on one that can't be reached. Revoking this device in Manage devices closes the sheet.

## Testing
- Unit tests for `sessions/list/sorting.ts`.
- Shots `app` and `machines`. With `npm run ui`: `many`, `many off`, `renew`, `quit` while a sheet is open.

## Out of scope
- Computers, notifications and voice settings (stories 11 and 13).
