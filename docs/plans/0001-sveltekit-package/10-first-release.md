# 10: First release

**Epic:** [0001 SvelteKit shell and npm package](README.md)
**Owner:** Human
**Status:** Todo
**Depends on:** 09
**Size:** S — a few clicks and one settings page. A published version can't be changed, only followed by a newer one.

## User story
As the owner, I want to protect `main`, release the first version and check it, so that the sandbox has something to install (story 11).

## Description
Merging the version pull request publishes under your name, so you decide when. You also make the CI checks required, which only works after they have run once.

### Runbook

#### Prerequisites
- [ ] Story 09 is merged to `main`
- [ ] Its release workflow run finished without errors

#### Steps
1. **Open the version pull request**
   Go to <https://github.com/Robin-w151/pi-mobile/pulls> and open **Version Packages**.
   **Expected:** it changes `package.json`, `package-lock.json` and `CHANGELOG.md` to 0.5.0.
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
   **Expected:** it is green, and its publish step names `@robin-w151/pi-mobile@0.5.0`.
6. **Check the package page**
   Open `https://github.com/Robin-w151?tab=packages`, then **pi-mobile**.
   **Expected:** version 0.5.0, linked to the repository `Robin-w151/pi-mobile`.
7. **Check the visibility**
   The package page shows whether it is private or public. `TODO: confirm` which one it starts with: GitHub's docs say both that new packages are private, and that packages published by a workflow take over the repository's visibility, which is public here.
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

#### Troubleshooting
- **No version pull request** → check that story 07's pull request permission is ticked, then re-run the release workflow.
- **`403` while publishing** → on the package page, `Package settings → Manage Actions access`, give this repository the **Write** role, then re-run.
- **`check` or `shots` can't be found in step 3** → they must have run in this repository recently. Finish step 2 first.
- **A later pull request waits for checks forever** → the job names in `ci.yml` have changed. Edit the rule.
- **CI never starts on the pull request** → look for the approval banner in the merge box.

## Acceptance criteria
- [ ] Given the package page, when opened, then version 0.5.0 is listed and linked to the repository.
- [ ] Given the repository tags, when opened, then `v0.5.0` exists.
- [ ] Given a pull request with a failed or missing check, when you open it, then GitHub doesn't let you merge it.
- [ ] Given the release workflow, when re-run, then it succeeds without publishing again.

## Technical notes
- [Working with the npm registry](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-npm-registry)
- [Managing a branch protection rule](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/managing-a-branch-protection-rule)

## Out of scope
- Installing the package (story 11).
