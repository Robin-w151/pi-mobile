# 04: Merge, rename the repository, release 1.0.0

**Epic:** [0005 pi-mobile becomes Pigeon](README.md)
**Owner:** Human
**Status:** Todo
**Depends on:** 03
**Size:** M — few steps, but the order matters, and publishing can't be undone cleanly

## User story
As the owner, I want the repository and the package to change their names together, so that links, package and code agree. This unblocks stories 05 and 06.

## Description
Merging, repository settings and releasing need your GitHub account. This order keeps the package linked to the renamed repository and publishes nothing by accident.

### Runbook

#### Prerequisites
- [ ] You are fine with the name after reading the epic's "Name and trademark check". This is the last cheap moment to change it.
- [ ] Stories 01 to 03 are Done, on one branch
- [ ] A pull request for it (ask Claude to open it), with `check` and `shots` green
- [ ] No open **Version Packages** pull request with other changes. If there is one, release it first.

#### Steps
1. **Look at the pull request**
   Under **Files changed**, check that `package.json` says `@robin-w151/pigeon` and that a file in `.changeset/` says `"@robin-w151/pigeon": major`.
   **Expected:** both. **Don't merge if the changeset is missing:** the merge would publish 0.11.0 under the new name at once.
2. **Merge it**
   Select **Squash and merge**.
   **Expected:** in the **Release** run in the Actions tab, `version` and `registry` are green, `publish` and `tag` are skipped. A **Version Packages** pull request for 1.0.0 is open. Don't merge it yet.
3. **Rename the repository**
   Go to `Settings → General → Repository name`, enter `pigeon` and select **Rename** ([GitHub's docs](https://docs.github.com/en/repositories/creating-and-managing-repositories/renaming-a-repository)).
   **Expected:** the address is `https://github.com/Robin-w151/pigeon`, and the old one leads there.
4. **Update the description**
   On the repository's page, select the gear next to **About** and enter: `Your pi sessions, wherever you are. End-to-end encrypted, no server needed. Formerly pi-mobile.`
   **Expected:** it shows on the page.
5. **Check that `main` is still protected**
   Open `Settings → Branches`.
   **Expected:** the rule for `main` still requires `check` and `shots`.
6. **Release**
   Open **Version Packages**, select **Approve workflows to run** in the merge box, and wait until the checks are green. Check that the version is **1.0.0**, then merge.
   **Expected:** in the new **Release** run, `version`, `registry`, `publish` and `tag` are green, and the step **Publish** ends with `+ @robin-w151/pigeon@1.0.0`.
7. **Check the package**
   Open `https://github.com/Robin-w151?tab=packages`, then **pigeon**.
   **Expected:** version 1.0.0, linked to `Robin-w151/pigeon`. Public or private both work with your token.
8. **Update your clones**
   In each clone:
   ```sh
   git remote set-url origin https://github.com/Robin-w151/pigeon.git
   ```
   **Expected:** `git fetch` works. If the clone uses SSH, use `git@github.com:Robin-w151/pigeon.git`.

#### Verify
```sh
git ls-remote --tags https://github.com/Robin-w151/pigeon v1.0.0
```
**Expected:** one line with `refs/tags/v1.0.0`.

#### Rollback
- **Before step 6:** rename the repository back, and revert the merge in a new pull request.
- **After step 6:** leave the package. Your computers still run pi-mobile 0.11.0. Let Claude fix the problem and release the next version.
- **Never create a new repository called `pi-mobile`** in your account: the links from the old address would stop working.

#### Hand back to Claude
- Confirmation that 1.0.0 is published and the repository is renamed.

#### Troubleshooting
- **`registry` fails with "can't tell whether … is published"** → nothing was published. Send Claude the log.
- **`403` while publishing** → if the package page exists, open `Package settings → Manage Actions access` and give the repository `pigeon` the **Write** role. Then select **Re-run all jobs**.
- **`version` fails and names `@robin-w151/pi-mobile`** → a changeset still has the old name. Claude can fix it.
- **0.11.0 was published as Pigeon** → the changeset was missing. Leave it, add the changeset, and release 1.0.0.
- **A Claude session can't reach the repository** → select `Robin-w151/pigeon` for a new session. If it isn't listed, check that the Claude GitHub App has access to it.

## Acceptance criteria
- [ ] Given <https://github.com/Robin-w151/pi-mobile>, when opened, then it leads to `Robin-w151/pigeon`.
- [ ] Given the package page, then 1.0.0 is listed and linked to the renamed repository.
- [ ] Given the tags, then `v1.0.0` is there, and so are the older ones.
- [ ] Given `main`, then both checks are still required.

## Technical notes
- `.github/workflows/release.yml`, `.github/scripts/published.ts`. For the first release of a package, see [epic 0001, story 10](../0001-sveltekit-package/10-first-release.md).

## Out of scope
- Installing the new package (story 06).
