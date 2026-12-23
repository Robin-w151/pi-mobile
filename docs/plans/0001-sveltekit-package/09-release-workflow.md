# 09: Release workflow

**Epic:** [0001 SvelteKit shell and npm package](README.md)
**Owner:** Claude
**Status:** Done
**Depends on:** 08
**Size:** M — one workflow and Changesets, but publishing can only be proven for real in story 10

## User story
As the maintainer, I want to release by merging a pull request, so that versions, the changelog and the package always match.

## Description
**Changesets:** add `@changesets/cli` (3.2.0) and `.changeset/config.json` with `baseBranch: main`. Add a `version` script that runs `changeset version` and then `npm install --package-lock-only`, because Changesets doesn't update the lockfile.

**`.github/workflows/release.yml`**, on every push to `main`, one run at a time and never cancelled halfway:
1. If there are changesets, `changesets/action` opens or updates the "Version Packages" pull request.
2. If there are none, compare the version in `package.json` with the registry:
   - Already published: don't publish.
   - Not published: build, test, `npm publish`.
3. If the published version has no tag `v<version>`, push it. This is a separate check, so a tag that failed once is added by the next run.

The workflow runs `npm publish` itself. The user has had `changeset publish` fail before.

**Include a changeset for this epic** (minor) in this story's pull request. Without one, merging the workflow would publish 0.4.0 at once.

## Acceptance criteria
- [x] Given a changeset on `main`, when the workflow runs, then it opens a pull request that updates `package.json`, `package-lock.json` and `CHANGELOG.md`, and publishes nothing.
- [x] Given `main` without changesets and a new version, when the workflow runs, then it publishes once and pushes the tag.
- [x] Given a version that is already published, when the workflow runs, then it succeeds without publishing.
- [x] Given a published version without its tag, when the workflow runs again, then it only pushes the tag.
- [x] Given an error other than "not found" while asking the registry, when the workflow runs, then it fails instead of publishing.
- [x] Given failing tests, when a release would run, then nothing is published.
- [x] Given the package to publish, when checked in the workflow, then it contains `web/build/index.html`.
- [x] `AGENTS.md` says when to add a changeset (`npx changeset`) and how a release works.

## Technical notes
- A later run may be on a newer commit. Tag the commit that set the version in `package.json`, not the newest one.
- `changesets/action` is at v2.2.0, for Changesets 3. Pin it, and every other action, to its full commit SHA: the repository setting from story 07 rejects tags. Check that `changesets/action` itself doesn't call another action by tag. In v2 the input is `version-script` and the output `has-changesets`, not the names from v1. The `GITHUB_TOKEN` environment variable doesn't configure it.
- `actions/setup-node` with `registry-url: https://npm.pkg.github.com` and `scope: '@robin-w151'`, so only the user's scope uses GitHub and other packages still come from npmjs.com. Pass `GITHUB_TOKEN` as `NODE_AUTH_TOKEN` only to the steps that need it.
- Four jobs, each with only its own permissions: `version` (the pull request), `registry` (is it published?), `publish` and `tag`. `publish` needs a clear "no changesets" and a clear "not published". The scripts of `registry` and `tag` are in `.github/scripts/`.
- The version check needs the token too. For a package that was never published, GitHub Packages answers 404 with `{"error":"npm package \"pi-mobile\" does not exist under owner \"robin-w151\""}`. For one that exists, without a token or with a wrong one, it answers 401. Confirmed on 23 December 2026. A 404 only counts as "not published" with such an answer, and everything unclear fails the run.
- The publish job builds once. It packs the tested files with `--ignore-scripts` and publishes that file, which runs no `prepack`.
- If a run on a newer commit publishes a version whose first run failed, the package holds the newer commit, while the tag is on the commit that set the version.
- **CI on the version pull request waits for approval.** GitHub creates runs for pull requests opened with `GITHUB_TOKEN` in an approval-required state. The user selects **Approve workflows to run** on the pull request ([GitHub docs](https://docs.github.com/en/actions/concepts/security/github_token)).

## Testing
- Run `npx changeset version` locally on a scratch copy and check all three files.
- Put the version check in a small script with tests for three cases: published, not published, and registry error.
- Run `npm publish --dry-run` locally.

## Simulated result
23 December 2026. The steps of `release.yml` ran in order in scratch clones, with the real `changesets/action` at its pinned commit, a stand-in registry, a stand-in for GitHub's API and a bare git remote. The error cases rest on this, not on a run on GitHub:
- With this epic's changeset, the action opened "Version Packages" for 0.5.0 and updated it on the next push. It changes `package.json`, `package-lock.json` (only the version) and `CHANGELOG.md`, and deletes the changeset. Nothing was published.
- After merging it, 0.5.0 was published once and tagged on the merge commit. The published `web/build` was the one tested.
- The next run published nothing. With the tag deleted, a run on a later commit put it back on the same commit.
- The registry answering 401, 403, 500 or 503, a failing test, and a package without `web/build/index.html` each failed the run, and nothing was published.

## Result on GitHub
23 December 2026:
- Merging #28 (`76336bc`) opened "Version Packages" (#29) for 0.5.0 with the expected files. `publish` and `tag` were skipped.
- Merging #29 (`9508baf`) published 0.5.0 once (69 files, including `web/build/index.html`) and pushed `v0.5.0` on that commit.

## Out of scope
- The first real release (story 10).
- GitHub release pages and publishing to npmjs.com.
