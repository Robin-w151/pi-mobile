# 02: Screenshot baseline and comparison

**Epic:** [0001 SvelteKit shell and npm package](README.md)
**Owner:** Claude
**Status:** Done
**Depends on:** 01
**Size:** M — one small tool, but full screenshot runs were never tried in this setup and may need fixes

## User story
As the maintainer, I want to compare screenshots before and after a change, so that "looks the same" is checked and not guessed. This unblocks story 05 and all of epic 0002.

## Description
`npm run shots` checks accessibility, page errors and its own steps, but it doesn't compare images. Two things are needed.

1. **Know the baseline.** Run every flow, theme and width once on the state after story 01, and record what passes. So far only `app` and `pairing` in dark at 390 px were run. Fix harness problems caused by the environment. Record real findings in this story without changing the app.
2. **A comparison tool,** `test/ui/compare.mjs`, run as `npm run shots:compare -- <before> <after>`:
   - Pairs PNG files by name and reports files that exist on only one side.
   - Reports the share of changed pixels for each pair, and writes a highlighted difference image for pairs over the threshold.
   - Exits 1 when a file is missing or a pair is over the threshold.
   - Has a short list of shots that change by nature (clocks, spinners, the voice orb), each with a reason. These are reported but don't fail the run.

To make the baseline again later, check out the commit in a git worktree, run `npm ci` and `npm run shots` there, and point the tool at its output. Don't commit the PNGs.

**Check story 01 too.** It edits `app.js` and `voice.js` before this baseline exists, so compare its result with `3031b96` first. Otherwise a mistake there would become the reference for both epics.

## Acceptance criteria
- [x] Given two runs of the same commit, when compared, then the tool exits 0. This shows the list of changing shots is complete.
- [x] Given a deliberate change of one colour token, when compared, then the tool exits 1 and names the affected shots.
- [x] Given a missing or extra shot, when compared, then the tool names it and exits 1.
- [x] Given `3031b96` and the state after story 01, when compared, then nothing changed beyond the listed exceptions.
- [x] The result of the full baseline run (every flow, both themes, both widths) and its commit are recorded under Baseline result below.
- [x] `docs/ui.md` §7 explains the comparison and how to make the baseline.

## Technical notes
- Compare in Chrome through the existing `puppeteer-core` (draw both images on a canvas, read the pixels), so no new dependency is needed.
- As root, Chrome only starts with `--no-sandbox`. `test/ui/icons.mjs` already adds it for root; do the same in `shots.mjs`, and remove the note about the wrapper script from `AGENTS.md`.
- For the run of `3031b96`, copy the current `shots.mjs` into its worktree, so both runs use the same steps.
- Flows can run side by side (3 at once on 4 cores), each with its own `--port` (2 apart: the second fixture computer uses port + 1), `--out` and `TMPDIR` (each run rewrites the fake camera clip there). If a run is killed, stop its `test/ui/fixture.ts`, or the next run can't get the port.
- The threshold is 0.15 % changed pixels. At 0.1 % a single pulsing status dot reached the limit at 320 px (0.10 %).

## Testing
- The first three acceptance criteria are the test. The tool needs no unit tests.

## Baseline result
Commit `6911c14` (the state after story 01), run on 23 December 2026 in a Linux container with Playwright's Chromium 1243 (`shots.mjs` from this story). Every flow passed: no axe violation, page error or failed step. 460 shots.

| Flow | Shots each | dark 390 | dark 320 | light 390 | light 320 |
|---|---|---|---|---|---|
| app | 66 | pass | pass | pass | pass |
| voice | 14 | pass | pass | pass | pass |
| draft | 14 | pass | pass | pass | pass |
| picker | 3 | pass | pass | pass | pass |
| machines | 10 | pass | pass | pass | pass |
| scan | 5 | pass | pass | pass | pass |
| pairing | 3 | pass | pass | pass | pass |

- **Same commit:** three full runs, compared pairwise, all exit 0. The list was made from the first two and the `3031b96` run; the third run then needed no additions.
- **`3031b96` against `6911c14`:** exit 0 against each of the three runs. Only listed shots differ (up to 95 of 460). Nine of them changed more than between runs of the same commit; in their difference images only the orb, glows, sound waves and dots differ.
- **Colour token:** `--accent` changed from `#2459d6` to `#2459cc` in a copy, for machines, scan and pairing in light at 390 px: exit 1, 13 of 18 shots named.
- **Finding, both commits:** `v04-working` shows "pi is on it" in some runs and "Listening" in others. The fixture's pi is idle, so voice mode's own tick can leave the previewed state before the shot. Not an app fault; the shot is in the list.

## Out of scope
- Comparing images in CI. Fonts differ between machines, so the comparison runs on one machine.
- Freezing endless animations, the voice orb and clocks before each shot. It would shrink the list of changing shots, so real changes in voice, draft and session list shots would fail the run. Proposed as its own story, not decided yet.
