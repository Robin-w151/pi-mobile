# 11: Switch the sandbox to the package

**Epic:** [0001 SvelteKit shell and npm package](README.md)
**Owner:** Human
**Status:** Todo
**Depends on:** 10
**Size:** L — a live system, a token, and an install path that nobody has tested yet

## User story
As the user, I want the `pi-main` sandbox to install pi-mobile from GitHub Packages, so that my phone gets released versions with the built app.

## Description
The sandbox, its secrets and `~/pi-config` are on your Mac, where Claude's cloud session can't reach. This replaces the live app on your phone, so take the backup in step 1 seriously.

### Runbook

#### Prerequisites
- [ ] The version from story 10, used below as `<VERSION>`
- [ ] A terminal on the Mac (zsh), and a shell in the sandbox (bash)
- [ ] The Pi setup page at hand, for the exact form of the `sbx` commands you already use
- [ ] 30 minutes in which pi may restart

Each step says where it runs: **[Mac]** or **[Sandbox]**.

#### Steps
1. **[Sandbox] Back up pi-mobile's state**
   It holds the paired devices and the push keys.
   ```bash
   cp -a ~/.pi/agent/pi-mobile ~/pi-mobile-backup-$(date +%Y%m%d-%H%M%S)
   ls ~/pi-mobile-backup-*
   ```
   **Expected:** the list includes `devices.json` and `push.json`.
2. **Create a token on GitHub**
   Open <https://github.com/settings/tokens/new>. This is the classic kind; GitHub Packages doesn't accept fine-grained tokens.
   - Note: `pi-main sandbox, read packages`
   - Expiration: your choice. Put a reminder in your calendar a week before it ends.
   - Scopes: only **read:packages**

   **Expected:** GitHub shows the token once. Never put it in a chat or a repository.
3. **[Mac] Store the token as a sandbox secret**
   Copy the token, then run:
   ```zsh
   pbpaste | sbx secret set-custom --sandbox pi-main \
     --host npm.pkg.github.com --header Authorization --value-stdin
   ```
   `TODO: confirm` how your setup passes the placeholder, and whether the stored value is the bare token or `Bearer <token>`. Follow the line for one of your model keys.
   **Expected:** no error, and the secret is listed for `pi-main`. Clear the clipboard afterwards.
4. **[Mac] Allow the hosts in the network policy**
   Allow `npm.pkg.github.com`, and `pkg-npm.githubusercontent.com` for the downloads. `TODO: confirm` the second host: step 6 shows it if it's a different one. Use the same command as for the hosts you already allow.
   **Expected:** both hosts are in the policy.
5. **[Sandbox] Point your scope at GitHub Packages**
   Open the file with `nvim ~/.npmrc` and add these two lines. Leave the rest as it is.
   ```ini
   @robin-w151:registry=https://npm.pkg.github.com
   //npm.pkg.github.com/:_authToken=<PLACEHOLDER>
   ```
   - `<PLACEHOLDER>`: the placeholder from step 3, not the real token.
6. **[Sandbox] Test the access without changing pi**
   ```bash
   npm view @robin-w151/pi-mobile version
   cd "$(mktemp -d)" && npm pack @robin-w151/pi-mobile@<VERSION>
   tar tzf robin-w151-pi-mobile-*.tgz | grep web/build/index.html
   ```
   **Expected:** the version, then `package/web/build/index.html`. Don't continue until this works.
7. **[Sandbox] Replace the git package**
   Remove it first. Both at once would load the extension twice.
   ```bash
   pi list
   pi remove <GIT_SOURCE>
   pi install npm:@robin-w151/pi-mobile@<VERSION>
   pi list
   ```
   - `<GIT_SOURCE>`: the `git:github.com/Robin-w151/pi-mobile…` line from `pi list`.

   **Expected:** the last list shows only `npm:@robin-w151/pi-mobile@<VERSION>`.
8. **[Mac] Restart pi**
   ```zsh
   zsh ~/pi-config/bin/restart-pi.sh
   ```
   **Expected:** pi starts without a warning about pi-mobile.
9. **[iPhone] Open the app**
   Close the Home Screen app fully, then open it.
   **Expected:** your sessions appear without pairing again.
10. **[Mac] Make it permanent**
    In `~/pi-config/setup.sh`, replace the git install with steps 5 and 7, so a rebuilt sandbox gets the package too. The secret and the network policy belong where the script sets up the others.
    **Expected:** `grep pi-mobile ~/pi-config/setup.sh` shows only the npm package.

#### Verify
```bash
pi list
ls ~/.pi/agent/pi-mobile
```
**Expected:** only the npm package is listed, and the state folder still has its files. The phone shows your sessions.

#### Rollback
In the sandbox:
```bash
pi remove npm:@robin-w151/pi-mobile@<VERSION>
pi install git:github.com/Robin-w151/pi-mobile@3031b96ac5eb5dcc77bbf4ede59252d12f505b87
```
Then restart pi as in step 8 and undo step 10. Restore the backup from step 1 only if the state folder is damaged. Never roll back to a newer git commit: from story 05 on they have no built app.

#### Hand back to Claude
- The host that served the download, if it was a different one.
- The working form of step 3, without the token.
- Anything that didn't match its expected result.

#### Troubleshooting
- **`401 Unauthorized`** → the proxy sends the wrong header. Check the placeholder in `~/.npmrc`, then the `Bearer` question in step 3.
- **`403` or `404` for the package** → the token lacks `read:packages`, or belongs to another account.
- **The download hangs or is refused after `npm view` worked** → the download host is blocked. The error names it; allow it as in step 4.
- **"The phone app isn't built"** → pi still loads the git package. Check `pi list`.
- **The phone shows the old app** → close it fully and open it twice. The old service worker may answer the first time.

## Acceptance criteria
- [ ] Given `pi list` in the sandbox, when run, then pi-mobile appears once, as the npm package.
- [ ] Given the iPhone, when opening the Home Screen app, then sessions appear without pairing again.
- [ ] Given `~/.npmrc` in the sandbox, when read, then it holds a placeholder and not the token.
- [ ] Given `setup.sh`, when run on a new sandbox, then it would install the npm package. Reading it through is enough.

## Technical notes
- [GitHub Packages: npm registry](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-npm-registry)
- pi reads the npm setup from `~/.npmrc` and installs with `--legacy-peer-deps`.

## Out of scope
- The full phone test (story 12).
- The "Pi setup" page and the `update-pi-mobile-pin` skill, see the epic's follow-ups.
