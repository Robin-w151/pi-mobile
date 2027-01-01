# 04: Browse closed sessions on the phone

**Epic:** [0006 Resume closed sessions](README.md)
**Owner:** Claude
**Status:** Done
**Depends on:** 02
**Size:** M — a new sheet with the usual parts, but with loading, errors, several computers and a list that changes while open

## User story
As a user who closed a session, I want to find it again on my phone, so that I can go on with it without a terminal.

## Description
The session list gets a second button, **Resume**, beside **New session**. It opens the sheet **Resume a session** with the closed sessions of one computer.

**The button** shows when a computer with herdr has the feature `resume`. The two buttons share one row, so the list keeps its height. New session stays the first.

**The sheet**
- The subtitle says where pi will start: "Opens in a new herdr tab on laptop".
- With several computers, a control at the top changes the computer, as in New session. It begins with the computer of the session on screen, if it can do this.
- Each row has the name, or the folder's name without one. Under it stand when it was last active, and the first prompt or else the folder: "yesterday · Fix the rounding in the report".
- The latest activity comes first. There is no choice of sorting.
- From 5 sessions on there is a search, "Search closed sessions". It matches every word against name, first prompt and folder, like the search of the session list.
- A session whose folder is gone is listed, can't be tapped, and says "Its folder is gone".
- Under 100 sessions the list is complete. Otherwise its end says "Older sessions: use /resume in pi".

**While it isn't there**

| State | What it says |
|---|---|
| Loading | A spinner with "Looking for closed sessions…" |
| None | "No closed sessions on laptop." |
| Failed | The reason, with **Try again** |
| The hub knows it, but every pi in herdr there is older | "Restart pi on laptop to resume its sessions here." |
| The computer's Pilark is too old | "Update Pilark on laptop to resume its sessions here." |
| No pi in herdr, or offline | The same words as in New session |

**While it is open**
- A session that opens on that computer leaves the list, and one that closes joins it. The search, the scroll position and the focus stay.
- An answer for a computer you have left is dropped.

Until story 05, the rows aren't buttons. Both stories ship together.

## Acceptance criteria
- [x] Given closed sessions, when tapping Resume, then they show with name, time and first prompt, the latest first.
- [x] Given no computer with the feature, then there is no button. Given no herdr, neither button shows.
- [x] Given two computers, when changing the computer, then only its sessions show, also when the first one answers late.
- [x] Given words in the search, then only matching sessions show, and a screen reader hears how many.
- [x] Given Escape with words in the search, then it clears them, and only then closes the sheet.
- [x] Given a session closed in the terminal while the sheet is open, then it appears, and the focus and the scroll position stay.
- [x] Given an error, then Try again loads the list.
- [x] Every state in the table above shows its words.
- [x] At 320 px both buttons are on screen and not cut off, also with 30 sessions in the list.
- [x] A screen reader says a row's name, time, first prompt and folder.

## Technical notes
- New `ClosedSessions.svelte` in `web/src/lib/sessions/list/`, opened by a function in `open.ts` beside `openNewSession`. Words and matching without runes in `closed.ts`; reuse `ago` from `sorting.ts`, `hasWords` from `shared/sheet/words.ts` and `shortPath` from `status.ts`.
- Parts: `.sheet-controls`, `.sheet-list` with `--held`, `Search.svelte`, `Segmented.svelte`, in a sheet with `cls: "col"` (`docs/ui.md` §4, "Sorted and searched list"). `Row.svelte` is a button, so until 05 a row is a `div.row.plain` with the same parts, and the list itself can be focused, to scroll it with the keyboard.
- Changing the computer opens the sheet again for the other one, as New session does, and takes the search along. `computersFor` in `start.ts` gives the choice to both sheets; `offersResume` in `open.ts` says whether the button shows.
- A pi that is too old answers "unknown request": then the next pi in herdr is asked, and the sheet says "Restart pi on …" only when all are too old (`tooOld` in `starterOn`). Asked for by the user after the review.
- A list that is there stays when the computer goes offline or a later request fails; the reason stands under it. The row you read keeps its place by code, because not every browser does that itself.
- The sheet loads again when the set of session IDs on that computer changes, and when the computer comes back. Count the requests and drop late answers, as `web/src/lib/sessions/model/models.svelte.ts` does.
- Also hide, at once, every closed session whose ID is that of a listed one. It covers the time until the new answer.
- The feature check goes into a function like `takesModel` in `sessions/model/default.ts`. Words for errors: see `documentError` in `documents/reading.ts`.
- **Fixture:** `test/ui/fixture.ts` answers `closedSessions` with a few sessions, one unnamed and one without its folder. Commands on its stdin for many, none, an error and a slow answer (`closed …`), and for one that opens and ends (`closed open`, `closed quit`). `resume` is taken there already.

## Testing
- **Unit:** `closed.ts` in a new `test/closed-list.test.ts`.
- **Shots:** in the flow `app`: list, search, no match, none, error, loading. In `machines`: the choice of the computer. Run both with `--width 390,320`, because CI checks only 390 px and doesn't run `machines`. At 320 px, a check like `long session list` in `shots.mjs` makes sure that both buttons are on screen.
- **`live.mjs`:** a session opens and closes under the open sheet, a computer goes offline, a late answer, an old pi (`resumable`, `resumableThere`).
- `docs/ui.md` §4 (Session list) and its list of shots.

## Out of scope
- Starting pi (05).
- Sorting, and remembering the search or the computer.
