# 10: First release

**Epic:** [0001 SvelteKit shell and npm package](README.md)
**Owner:** Human
**Status:** Done
**Depends on:** 09
**Size:** S — a few clicks and one settings page. A published version can't be changed, only followed by a newer one.

## User story
As the owner, I want to protect `main`, release the first version and check it, so that the sandbox has something to install (story 11).

## Description
Merging the version pull request publishes under your name, so you decide when. You also make the CI checks required, which only works after they have run once.

### Runbook

#### Prerequisites
- [ ] You have read `.changeset/one-web-app.md`. It becomes the changelog entry of 0.5.0.
- [ ] Pull request [#28](https://github.com/Robin-w151/pi-mobile/pull/28) (stories 01 to 09) is merged to `main`: select **Ready for review**, then **Squash and merge**. Squashing keeps the commits that fail CI on purpose out of `main`.
- [ ] The **Release** run this starts in the Actions tab finished without errors. It publishes nothing: the jobs `version` and `registry` are green, `publish` and `tag` are skipped.

#### Steps
1. **Open the version pull request**
   Go to <https://github.com/Robin-w151/pi-mobile/pulls> and open **Version Packages**.
   **Expected:** it changes `package.json`, `package-lock.json` and `CHANGELOG.md` to 0.5.0, and deletes `.changeset/one-web-app.md`.
2. **Let CI run on it**
   In the merge box, select **Approve workflows to run**.
   **Expected:** all checks turn green.
3. **Protect `main`**
   Open `Settings → Branches` and select **Add classic branch protection rule**.
   - Branch name pattern: `main`
   - Tick **Require status checks to pass before merging**. Search for `check` and `shots` and select both.
   - Untick **Require branches to be up to date before merging**. Otherwise you'd have to update every pull request after each merge.
   - Tick **Do not allow bypassing the above settings**. Without it, the rule doesn't apply to you as the owner.
   - Leave the rest as it is and select **Create**.

   **Expected:** `main` is listed under the branch protection rules, and both checks are marked as required on the pull request.
4. **Merge the version pull request**
   **Expected:** a new release run starts in the Actions tab.
5. **Wait for the release run**
   **Expected:** the jobs `version`, `registry`, `publish` and `tag` are green, and the log of the step **Publish** in `publish` ends with `+ @robin-w151/pi-mobile@0.5.0`.
6. **Check the package page**
   Open `https://github.com/Robin-w151?tab=packages`, then **pi-mobile**.
   **Expected:** version 0.5.0, linked to the repository `Robin-w151/pi-mobile`.
7. **Check the visibility**
   The package page shows whether it is private or public. It is public (23 December 2026). GitHub's docs say both that new packages are private, and that packages published by a workflow take over the repository's visibility, which is public here.
   Either works for the sandbox, and the token is needed in both cases. To make a private package public, use `Package settings → Danger Zone → Change visibility`. You can't go back from public to private.
   **Expected:** you know the visibility and are fine with it.

#### Verify
The tag `v0.5.0` is on <https://github.com/Robin-w151/pi-mobile/tags>, and the package page shows 0.5.0.

#### Rollback
Nothing installs the package yet. Leave a broken version, let Claude fix it, and release the next one. Don't delete and reuse a version number.

To undo the protection, delete the rule under `Settings → Branches`.

#### Hand back to Claude
- The published version number.
- The package's visibility.
- Confirmation that `main` is protected.
- Confirmation that the version pull request was opened by itself, with the changes from step 1. This is the last open criterion of story 09.

#### Troubleshooting
- **No version pull request** → check that story 07's pull request permission is ticked, then re-run the release workflow.
- **`403` while publishing** → on the package page, `Package settings → Manage Actions access`, give this repository the **Write** role, then select **Re-run all jobs**, so the registry is asked again.
- **The job `registry` fails with "can't tell whether … is published"** → nothing was published. The log shows the registry's answer. After a 401 or 403, check the package's Actions access as above; after a 5xx, re-run all jobs later.
- **The job `tag` fails** → the package is published. Re-run all jobs: that only adds the tag. If GitHub refuses the tag again, send Claude the log.
- **Don't re-run an old release run after a newer version is out.** If its version was never published, it would be published as the latest.
- **`check` or `shots` can't be found in step 3** → they must have run in this repository recently. Finish step 2 first.
- **A later pull request waits for checks forever** → the job names in `ci.yml` have changed. Edit the rule.
- **CI never starts on the pull request** → look for the approval banner in the merge box.

## Acceptance criteria
- [x] Given the package page, when opened, then version 0.5.0 is listed and linked to the repository.
- [x] Given the repository tags, when opened, then `v0.5.0` exists.
- [x] Given a pull request with a failed or missing check, when you open it, then GitHub doesn't let you merge it.
- [x] Given the release workflow, when re-run, then it succeeds without publishing again.

## Technical notes
- Result on 23 December 2026: 0.5.0 is published (the workflow's log) and tagged `v0.5.0`. The package is public (confirmed by the user).
- `main` is protected by a repository ruleset instead of the classic rule in step 3. It requires `check` and `shots`, and forbids deleting `main` or force-pushing to it.
- Merging #30 (`97e7c1b`) ran the release workflow again: "0.5.0 is already published", `publish` skipped, "`v0.5.0` is already tagged".
- The package page shows 0.5.0, and the repository's page lists the package under Packages (screenshots from the user).
- [Working with the npm registry](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-npm-registry)
- [Managing a branch protection rule](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/managing-a-branch-protection-rule)

## Out of scope
- Installing the package (story 11).
