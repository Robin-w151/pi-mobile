# 07: Merge, rename the repository, release

**Epic:** [0005 pi-mobile becomes Pigeon](README.md)
**Owner:** Human
**Status:** Todo
**Depends on:** 03, 06
**Size:** M — few steps, but the order matters, and publishing can't be undone cleanly

## User story
As the owner, I want the repository and the package to change their names together, so that links, package and code agree. This unblocks stories 08 and 09.

## Description
Merging, repository settings and releasing need your GitHub account. The order below keeps the package linked to the renamed repository and publishes nothing by accident.

### Runbook

#### Prerequisites
- [ ] Stories 01 to 06 are Done, on one branch: `<FEATURE_BRANCH>`
- [ ] A pull request for it (ask Claude to open it), with `check` and `shots` green
- [ ] No open **Version Packages** pull request with other changes. If there is one, release it first.
- [ ] You are signed in to GitHub as the owner

#### Steps
1. **Look at the pull request**
   Under **Files changed**, check that `package.json` says `@robin-w151/pigeon` and that `.changeset/` has a file that names `@robin-w151/pigeon`.
   **Expected:** both. **Don't merge if the changeset is missing:** the merge would publish 0.11.0 under the new name at once.
2. **Merge it**
   Select **Squash and merge**.
   **Expected:** a **Release** run starts in the Actions tab. `version` and `registry` are green, `publish` and `tag` are skipped. A **Version Packages** pull request for 0.12.0 is open. Don't merge it yet.
3. **Rename the repository**
   Go to `Settings → General → Repository name`, enter `pigeon` and select **Rename** ([GitHub's docs](https://docs.github.com/en/repositories/creating-and-managing-repositories/renaming-a-repository)).
   **Expected:** the address is `https://github.com/Robin-w151/pigeon`, and the old one leads there.
4. **Update the description**
   On the repository's page, select the gear next to **About**.
   - Description: `Your pi sessions, wherever you are. End-to-end encrypted, no server needed. Formerly pi-mobile.`

   **Expected:** it shows on the page.
5. **Check that `main` is still protected**
   Open `Settings → Branches`.
   **Expected:** the rule for `main` still requires `check` and `shots`.
6. **Release**
   Open **Version Packages**. In the merge box, select **Approve workflows to run** and wait until the checks are green. Read the entry in `CHANGELOG.md`, then merge.
   **Expected:** in the new **Release** run, `version`, `registry`, `publish` and `tag` are green, and the step **Publish** ends with `+ @robin-w151/pigeon@0.12.0`.
7. **Check the package**
   Open `https://github.com/Robin-w151?tab=packages`, then **pigeon**.
   **Expected:** version 0.12.0, linked to `Robin-w151/pigeon`, and public like pi-mobile. If it is private and you want it public: `Package settings → Danger Zone → Change visibility`. You can't go back to private.
8. **Update your clones**
   In each clone on your computers:
   ```sh
   git remote set-url origin https://github.com/Robin-w151/pigeon.git
   ```
   **Expected:** `git fetch` works. If a clone uses SSH, use `git@github.com:Robin-w151/pigeon.git`.

#### Verify
```sh
git ls-remote --tags https://github.com/Robin-w151/pigeon v0.12.0
```
**Expected:** one line with `refs/tags/v0.12.0`.

#### Rollback
- **Before step 6:** rename the repository back, and revert the merge in a new pull request.
- **After step 6:** leave the package. Your computers still run pi-mobile 0.11.0, which keeps working. Let Claude fix the problem and release the next version.
- **Never create a new repository called `pi-mobile`** in your account: the links from the old address would stop working.

#### Hand back to Claude
- The published version, and whether the package is public.
- Confirmation that the repository is renamed.

#### Troubleshooting
- **`registry` fails with "can't tell whether … is published"** → nothing was published. Send Claude the log.
- **`403` while publishing** → if the package page exists, open `Package settings → Manage Actions access` and give the repository `pigeon` the **Write** role. Then select **Re-run all jobs**.
- **`version` fails and names `@robin-w151/pi-mobile`** → a changeset still has the old name. Claude can fix it in a pull request.
- **0.11.0 was published as Pigeon** → the changeset was missing. Leave it, add the changeset, and release 0.12.0.
- **A Claude session can't reach the repository** → select `Robin-w151/pigeon` for a new session. If it isn't listed, check that the Claude GitHub App has access to it.

## Acceptance criteria
- [ ] Given <https://github.com/Robin-w151/pi-mobile>, when opened, then it leads to `Robin-w151/pigeon`.
- [ ] Given the package page, then 0.12.0 is listed and linked to the renamed repository.
- [ ] Given the tags, then `v0.12.0` is there, and so are the older ones.
- [ ] Given `main`, then both checks are still required.

## Technical notes
- `.github/workflows/release.yml`, `.github/scripts/published.ts`. The first release of a package was done in [epic 0001, story 10](../0001-sveltekit-package/10-first-release.md).
- The old package's page stays, with its last README.

## Out of scope
- Installing the new package (story 09).
