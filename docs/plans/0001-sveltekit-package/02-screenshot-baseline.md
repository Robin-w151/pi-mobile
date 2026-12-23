# 02: Screenshot baseline and comparison

**Epic:** [0001 SvelteKit shell and npm package](README.md)
**Owner:** Claude
**Status:** Todo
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

## Acceptance criteria
- [ ] Given two runs of the same commit, when compared, then the tool exits 0. This shows the list of changing shots is complete.
- [ ] Given a deliberate change of one colour token, when compared, then the tool exits 1 and names the affected shots.
- [ ] Given a missing or extra shot, when compared, then the tool names it and exits 1.
- [ ] The result of the full baseline run (every flow, both themes, both widths) and its commit are recorded under Baseline result below.
- [ ] `docs/ui.md` §7 explains the comparison and how to make the baseline.

## Technical notes
- Compare in Chrome through the existing `puppeteer-core` (draw both images on a canvas, read the pixels), so no new dependency is needed.
- Running as root needs a `CHROME` wrapper outside the repo that adds `--no-sandbox`, see `AGENTS.md`.
- Run one flow at a time. If a run is killed, stop its `test/ui/fixture.ts`, or the next run can't get the port.
- Start with a threshold of 0.1 % changed pixels and adjust it after the first two identical runs.

## Testing
- The first three acceptance criteria are the test. The tool needs no unit tests.

## Baseline result
- (filled in during the story: commit, and pass or fail per flow, theme and width)

## Out of scope
- Comparing images in CI. Fonts differ between machines, so the comparison runs on one machine.
