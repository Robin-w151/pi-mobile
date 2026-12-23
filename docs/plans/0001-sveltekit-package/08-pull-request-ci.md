# 08: CI for pull requests

**Epic:** [0001 SvelteKit shell and npm package](README.md)
**Owner:** Claude
**Status:** Todo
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
- [ ] Given a pull request, when opened, then both jobs run and pass.
- [ ] Given a failing test, type error or accessibility violation, when pushed, then the matching job fails.
- [ ] Given a finished shots job, when opening the run, then the screenshots can be downloaded.
- [ ] Given the workflow file, when read, then its permissions are `contents: read`, and every action, GitHub's own included, is pinned to a full commit SHA with its version in a comment.

## Technical notes
- Story 10 makes the jobs `check` and `shots` required on `main`. Keep these names, and don't reuse them in another workflow, because GitHub can't tell equal names apart.
- Node 22, the lowest version in `engines`. `actions/checkout`, `actions/setup-node` and `actions/upload-artifact` are all at v7. Pin each to its full commit SHA: the repository setting from story 07 rejects tags.
- Set `CHROME` to the runner's Chrome. `TODO: confirm` that it starts with its sandbox; otherwise use a wrapper with `--no-sandbox`, written in the workflow.
- `npm test` builds through `pretest`. Avoid building twice where it is simple.
- Some tests use real timers and ports. If one is flaky on the runner, fix the cause. Don't skip or retry it.

## Testing
- Prove the failure cases with temporary commits on the story's own branch, and remove them before merging.
- Add the CI commands to `AGENTS.md`.

## Out of scope
- Publishing (story 09).
- Making the jobs required on `main` (story 10).
- Running every flow, theme and width, and comparing images. Do that locally, see story 02.
