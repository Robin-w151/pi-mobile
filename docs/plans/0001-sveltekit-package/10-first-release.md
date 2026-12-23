# 10: First release

**Epic:** [0001 SvelteKit shell and npm package](README.md)
**Owner:** Human
**Status:** Todo
**Depends on:** 09
**Size:** S — a few clicks. A published version can't be changed, only followed by a newer one.

## User story
As the owner, I want to release the first version and check it, so that the sandbox has something to install (story 11).

## Description
Merging the version pull request publishes under your name, so you decide when. You also choose who can see the package.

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
3. **Merge it**
   **Expected:** a new release run starts in the Actions tab.
4. **Wait for the release run**
   **Expected:** it is green, and its publish step names `@robin-w151/pi-mobile@0.5.0`.
5. **Check the package page**
   Open `https://github.com/Robin-w151?tab=packages`, then **pi-mobile**.
   **Expected:** version 0.5.0, linked to the repository `Robin-w151/pi-mobile`.
6. **Choose the visibility**
   On the package page: `Package settings → Danger Zone → Change visibility`. New packages start private. Private is fine for the sandbox.
   A public package can't be made private again, and installing it still needs a token.
   **Expected:** the page shows the visibility you want.

#### Verify
The tag `v0.5.0` is on <https://github.com/Robin-w151/pi-mobile/tags>, and the package page shows 0.5.0.

#### Rollback
Nothing installs the package yet. Leave a broken version, let Claude fix it, and release the next one. Don't delete and reuse a version number.

#### Hand back to Claude
- The published version number.
- The visibility you chose.

#### Troubleshooting
- **No version pull request** → check that story 07's pull request permission is ticked, then re-run the release workflow.
- **`403` while publishing** → on the package page, `Package settings → Manage Actions access`, give this repository the **Write** role, then re-run.
- **CI never starts on the pull request** → look for the approval banner in the merge box.

## Acceptance criteria
- [ ] Given the package page, when opened, then version 0.5.0 is listed and linked to the repository.
- [ ] Given the repository tags, when opened, then `v0.5.0` exists.
- [ ] Given the release workflow, when re-run, then it succeeds without publishing again.

## Technical notes
- [Working with the npm registry](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-npm-registry)

## Out of scope
- Installing the package (story 11).
