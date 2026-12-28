# 09: Every step in the test fixture has its own ID

**Epic:** [0004 Text files and coloured code in the document viewer](README.md)
**Owner:** Claude
**Status:** Done
**Depends on:** 04
**Size:** S — one function in the test fixture

## User story
As the owner of this project, I want `live.mjs` to pass on a fast computer too, so that a failure means that the app is broken.

## Description
Found in story 08: `longFiles` failed on a Mac with "Waiting failed: 10000ms exceeded", while a file opened.

The scenario sends `doc languages`, `doc source` and `doc long` at once, and the fixture runs them side by side. Each step's ID was only the time in milliseconds. On a fast computer, two files got the same ID, so **Open** showed the other file, and the scenario waited for a text that never came. The app is not affected: a real pi gives each tool call an ID of its own.

## Acceptance criteria
- [x] Given steps written in the same millisecond, then each has its own ID, and **Open** shows its own file.
- [x] `longFiles` passes with a clock that only moves every 20 ms, with which it failed before in the same place as on the Mac.
- [x] `live.mjs` passes in full.

## Technical notes
- `stepId()` in `test/ui/fixture.ts` adds a counter to the time. All `doc …` commands use it.
- The wait of 5 ms between files stays: it gives each its own time, by which the list sorts.

## Testing
- `live.mjs`, and `longFiles` once more with the coarse clock, set with `NODE_OPTIONS="--import …"` for the fixture's process only.
- No changeset: only tests change.

## Out of scope
- The app and `src/`.
