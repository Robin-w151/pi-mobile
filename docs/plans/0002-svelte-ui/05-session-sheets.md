# 05: Session, model and menu sheets

**Epic:** [0002 Move the UI to Svelte](README.md)
**Owner:** Claude
**Status:** Todo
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
- [ ] Given an open session list, when a session starts, stops, asks or leaves, then the list updates while the search text and focus stay.
- [ ] Given a search without a match, when typing, then it says so, and a screen reader hears the number of results.
- [ ] Given text in the search field, when pressing Escape, then the first press clears it and the second closes the sheet.
- [ ] Given a chosen sort, when reopening the sheet or the app, then it is remembered.
- [ ] Given a rename or close that ends after the sheet was closed or replaced, when it ends, then nothing else closes or navigates.
- [ ] Given a session that leaves while its sheet is open, when it leaves, then the sheet says so and disables what would fail.
- [ ] The comparison shows no unlisted changes.

## Technical notes
- `AGENTS.md` names a known gap: the session sheet's Rename and Close call `back()` or `closeSheet()` after their request without checking. Fix it here.
- Use keyed lists by session ID, so focus survives updates. The menu's notification rows call functions that move in story 11.
- The menu also opens documents (story 10), computers (story 11) and voices (story 13). Until then it calls the old functions.

## Testing
- Unit tests for `sessions/list/sorting.ts`.
- Shots `app` and `machines`. With `npm run ui`: `many`, `many off`, `renew`, `quit` while a sheet is open.

## Out of scope
- Computers, notifications and voice settings (stories 11 and 13).
