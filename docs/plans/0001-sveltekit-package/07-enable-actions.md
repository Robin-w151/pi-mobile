# 07: Enable GitHub Actions

**Epic:** [0001 SvelteKit shell and npm package](README.md)
**Owner:** Human
**Status:** Done
**Depends on:** –
**Size:** S — two settings pages, easy to undo

## User story
As the owner of the repository, I want Actions to run and to be allowed to open pull requests, so that CI (story 08) and releases (story 09) can work.

## Description
Repository settings can only be changed by you. Claude can't read them from its session either.

### Runbook

#### Prerequisites
- [ ] Signed in to GitHub as the owner of `Robin-w151/pi-mobile`

#### Steps
1. **Enable workflows on the fork**
   Open <https://github.com/Robin-w151/pi-mobile/actions>. If GitHub says that workflows aren't being run on this fork, select the button to enable them.
   **Expected:** the page shows "Get started with GitHub Actions" or an empty list of workflows.
2. **Check that Actions are allowed**
   Open `Settings → Actions → General`. Under **Actions permissions**, select **Allow all actions and reusable workflows**, then **Save**. The user also ticked **Require actions to be pinned to a full-length commit SHA**.
   **Expected:** the option stays selected after reloading.
3. **Let workflows open pull requests**
   On the same page, under **Workflow permissions**:
   - Keep **Read repository contents and packages permissions**. The workflows ask for more where they need it.
   - Tick **Allow GitHub Actions to create and approve pull requests**.
   - Select **Save**.

   **Expected:** the box stays ticked after reloading.

#### Verify
Reload `Settings → Actions → General`.
**Expected:** both settings are as above.

#### Rollback
Select **Disable actions** and untick the box on the same page.

#### Hand back to Claude
- Confirmation that both settings are saved. No secret is needed: publishing uses the built-in `GITHUB_TOKEN`.

#### Troubleshooting
- **The pull request box is greyed out** → an organization controls it. This doesn't apply to a personal account, so check that you are in the right repository.

## Acceptance criteria
- [x] Given the Actions tab, when opened, then no message says that workflows are disabled.
- [x] Given the workflow permissions, when opened, then Actions may create pull requests.

## Technical notes
- Confirmed by the user on 23 December 2026. Because of the full-SHA setting, a workflow that refers to any action by tag or branch fails, GitHub's own actions included (stories 08 and 09).
- [Managing GitHub Actions settings for a repository](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository). For personal accounts, creating pull requests is off by default.

## Out of scope
- The workflows themselves (stories 08 and 09).
