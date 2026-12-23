# 08: CI for pull requests

**Epic:** [0001 SvelteKit shell and npm package](README.md)
**Owner:** Claude
**Status:** Done
**Depends on:** 06, 07
**Size:** M — two jobs, with some uncertainty about Chrome and timing on the runner

## User story
As the maintainer, I want every pull request checked automatically, so that a broken build or package never reaches `main`.

## Description
Add `.github/workflows/ci.yml`, run on pull requests and on pushes to `main`:

- **check:** `npm ci`, `npm run build`, `npm run typecheck`, `npm run check`, `npm test`. The pack test proves that the package contains the built app.
- **shots:** one screenshot run, `npm run shots -- --only app,pairing --theme dark --width 390`, which took about 3 minutes locally. Upload the PNGs and `report.json`, also when the run fails.
- **Service worker:** the browser test from story 06, in the shots job.

Newer commits cancel older runs of the same pull request. The workflow only needs to read the repository.

## Acceptance criteria
- [x] Given a pull request, when opened, then both jobs run and pass.
- [x] Given a failing test, type error or accessibility violation, when pushed, then the matching job fails.
- [x] Given a finished shots job, when opening the run, then the screenshots can be downloaded.
- [x] Given the workflow file, when read, then its permissions are `contents: read`, and every action, GitHub's own included, is pinned to a full commit SHA with its version in a comment.

## Technical notes
- Story 10 makes the jobs `check` and `shots` required on `main`. Keep these names, and don't reuse them in another workflow, because GitHub can't tell equal names apart.
- Node 22, the lowest version in `engines`. `actions/checkout`, `actions/setup-node` and `actions/upload-artifact` are all at v7. Pin each to its full commit SHA: the repository setting from story 07 rejects tags.
- `CHROME` is the runner's `/usr/bin/google-chrome`, with its sandbox. Ubuntu 24.04 blocks the sandbox of a Chrome that Puppeteer downloads, but has an AppArmor profile that allows it for `/opt/google/chrome/chrome` ([Puppeteer: Troubleshooting](https://pptr.dev/troubleshooting)). Locally, both browser tests pass as a normal user with Chromium's sandbox on. Confirmed on the runner on 23 December 2026.
- Each job builds once: `npm test --ignore-scripts` skips `pretest`, and the browser tests are started with `node` instead of `npm run`.
- The shots job fetches the whole history, because `test/ui/sw.mjs` takes the old app from commit `3031b96`.
- The screenshot step has its own time limit below the job's: reaching the job's limit would cancel the upload too.
- Some tests use real timers and ports. If one is flaky on the runner, fix the cause. Don't skip or retry it.

## Testing
- Prove the failure cases with temporary commits on the story's own branch, and remove them before merging.
- Add the CI commands to `AGENTS.md`.

## CI result
On pull request #28, 23 December 2026:
- `9a61822`: both jobs pass, `check` in 48 seconds and `shots` in 3:38 minutes.
- `93a8790`, with a type error and low contrast on purpose: `check` fails at the type check and `shots` at `color-contrast`. The screenshots are still uploaded.
- `67e881d`, with a failing test on purpose: `check` fails, and only at that test.
- The proofs are reverted. The branch may not be force-pushed, so they stay in its history.
- The `shots` download was listed by GitHub (8.8 MB), but not opened: the build container can't reach its storage host.

## Out of scope
- Publishing (story 09).
- Making the jobs required on `main` (story 10).
- Running every flow, theme and width, and comparing images. Do that locally, see story 02.
