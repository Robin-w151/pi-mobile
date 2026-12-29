# 05: Merge, rename the repository, release 1.0.0

**Epic:** [0005 pi-mobile becomes Pilark](README.md)
**Owner:** Human
**Status:** Todo
**Depends on:** 03, 04
**Size:** M — a review and a few steps, but the order matters, and publishing can't be undone cleanly

## User story
As the owner, I want the repository and the package to change their names together, so that links, package and code agree. This unblocks stories 06 and 07.

## Description
Merging, repository settings and releasing need your GitHub account. This order keeps the package linked to the renamed repository and publishes nothing by accident.

### Runbook

#### Prerequisites
- [ ] You are fine with the name after reading the epic's "Name and trademark check". After this story it is published.
- [x] Stories 01 to 04 are Done, on the branch `claude/fervent-heisenberg-vakxpr`
- [ ] Pull request [#74](https://github.com/Robin-w151/pi-mobile/pull/74), with `check` and `shots` green. Its title and description cover the whole change: step 2 uses them for the commit.
- [ ] No open **Version Packages** pull request with other changes. If there is one, release it first.

#### Steps
1. **Review the pull request**
   After step 6 this is published, so review it now. Open **Files changed**, or in a clone:
   ```sh
   git fetch && git diff origin/main...origin/claude/fervent-heisenberg-vakxpr --stat
   ```

   | Story | Main files changed | Look closely at |
   |-------|--------------------|-----------------|
   | 01 App | `web/static/manifest.json`, `web/src/`, `test/` | The tests for stored pairings and the service worker changed on purpose; no other check got looser |
   | 02 Package and computer | `package.json`, `bin/pilark.mjs`, `src/`, `packages/pi-speech/`, `.changeset/` | `package.json` says `@robin-w151/pilark`; a changeset says `"@robin-w151/pilark": major`; `stateDir()` is the same in `src/store.ts` and `bin/pilark.mjs` |
   | 03 Docs | `README.md`, `PRIVACY.md`, `AGENTS.md`, `docs/` | The introduction; the privacy promises are the same; the new rule for versions |
   | 04 Icon | `test/ui/icon.mjs`, `web/static/` | It is the icon you chose, and no other draft is in the repository |
   | Not in a story: the chat stays at its end while you type | `composer.svelte.ts` and `scroll.svelte.ts` in `web/src/lib/`, `.changeset/follow-end.md` | The only change to how the app behaves. Type a message of several lines at the end of a chat; when you scroll up, the chat must stay where you are |

   **Expected:** nothing you want changed. **Don't merge if the changeset is missing:** the merge would publish 0.11.0 under the new name at once.
2. **Merge it**
   Select **Squash and merge**. Keep the title `feat!: pi-mobile becomes Pilark`, and replace the text below it with the pull request's description: GitHub fills in the messages of all commits there.
   **Expected:** in the **Release** run in the Actions tab, `version` and `registry` are green, `publish` and `tag` are skipped. A **Version Packages** pull request for 1.0.0 is open. Don't merge it yet.
3. **Rename the repository**
   Go to `Settings → General → Repository name`, enter `pilark` and select **Rename** ([GitHub's docs](https://docs.github.com/en/repositories/creating-and-managing-repositories/renaming-a-repository)).
   **Expected:** the address is `https://github.com/Robin-w151/pilark`, and the old one leads there.
4. **Update the description**
   On the repository's page, select the gear next to **About** and enter: `Your pi sessions, wherever you are. End-to-end encrypted, no server needed. Formerly pi-mobile.`
   **Expected:** it shows on the page.
5. **Check that `main` is still protected**
   Open `Settings → Rules → Rulesets → Protect main`.
   **Expected:** it is active, and requires the status checks `check` and `shots`.
6. **Release**
   Open **Version Packages**, select **Approve workflows to run** in the merge box, and wait until the checks are green. Check that the version is **1.0.0**, then merge.
   **Expected:** in the new **Release** run, `version`, `registry`, `publish` and `tag` are green, and the step **Publish** ends with `+ @robin-w151/pilark@1.0.0`.
7. **Check the package**
   Open `https://github.com/Robin-w151?tab=packages`, then **pilark**.
   **Expected:** version 1.0.0, linked to `Robin-w151/pilark`. Public or private both work with your token.
8. **Update your clones**
   In each clone:
   ```sh
   git remote set-url origin https://github.com/Robin-w151/pilark.git
   ```
   **Expected:** `git fetch` works. If the clone uses SSH, use `git@github.com:Robin-w151/pilark.git`.

#### Verify
```sh
git ls-remote --tags https://github.com/Robin-w151/pilark v1.0.0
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
- **`403` while publishing** → if the package page exists, open `Package settings → Manage Actions access` and give the repository `pilark` the **Write** role. Then select **Re-run all jobs**.
- **`version` fails and names `@robin-w151/pi-mobile`** → a changeset still has the old name. Claude can fix it.
- **0.11.0 was published as Pilark** → the changeset was missing. Leave it, add the changeset, and release 1.0.0.
- **A Claude session can't reach the repository** → select `Robin-w151/pilark` for a new session. If it isn't listed, check that the Claude GitHub App has access to it.

## Acceptance criteria
- [ ] Given the pull request, then you reviewed stories 01 to 04 before merging it.
- [ ] Given <https://github.com/Robin-w151/pi-mobile>, when opened, then it leads to `Robin-w151/pilark`.
- [ ] Given the package page, then 1.0.0 is listed and linked to the renamed repository.
- [ ] Given the tags, then `v1.0.0` is there, and so are the older ones.
- [ ] Given `main`, then both checks are still required.

## Technical notes
- `.github/workflows/release.yml`, `.github/scripts/published.ts`. For the first release of a package, see [epic 0001, story 10](../0001-sveltekit-package/10-first-release.md).

## Out of scope
- Installing the new package (story 07).
