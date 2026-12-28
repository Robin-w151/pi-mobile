# 06: Switch your computers and phone

**Epic:** [0005 pi-mobile becomes Pigeon](README.md)
**Owner:** Human
**Status:** Todo
**Depends on:** 05
**Size:** S — a handful of steps, easy to undo until the last one

## User story
As the owner, I want Pigeon to replace pi-mobile on my computers and my phone, so that I use what was released. This unblocks the final review.

## Description
Claude can't reach your computers or your phone.

### Runbook

#### Prerequisites
- [ ] 1.0.0 is published (story 04), and the Pi setup page is updated (story 05)
- [ ] 20 minutes in which every pi may restart
- [ ] `<CONFIG>`: your configuration folder, the one with `setup.sh`

Each step says where it runs: **[Mac]**, **[Sandbox]** or **[iPhone]**.

#### Steps
1. **[Sandbox] Back up the state**
   ```bash
   cp -a ~/.pi/agent/pi-mobile ~/pi-mobile-backup
   ls ~/pi-mobile-backup
   ```
   **Expected:** the list includes `config.json`, `devices.json` and `machine.json`.
2. **[Mac] Update your configuration**
   ```zsh
   cp <CONFIG>/setup.sh <CONFIG>/setup.sh.old
   mv <CONFIG>/pi-mobile <CONFIG>/pigeon
   ```
   Then copy `setup.sh` and the permission rules (`agent/extensions/pi-permission-system/config.json`) from the Pi setup page over your files.
   **Expected:** `grep -c '@robin-w151/pigeon' <CONFIG>/setup.sh` prints a number above 0.
3. **[Sandbox] Close every pi**
   A pi that still runs pi-mobile holds the port, and Pigeon can't join it.
   **Expected:** no pi is open in any tab.
4. **[Mac] Run the setup and start pi**
   ```zsh
   zsh <CONFIG>/bin/restart-pi.sh
   ```
   **Expected:** the setup installs Pigeon, removes pi-mobile and moves the folder. pi starts without a warning.
5. **[Sandbox] Check it**
   ```bash
   pi list
   ls ~/.pi/agent/pigeon
   ```
   **Expected:** `npm:@robin-w151/pigeon@1.0.0`, no `@robin-w151/pi-mobile`, and the files from step 1.
6. **Other computers** in your list, if any: on each one, close every pi, then run
   ```sh
   pi install npm:@robin-w151/pigeon
   pi remove npm:@robin-w151/pi-mobile
   mv ~/.pi/agent/pi-mobile ~/.pi/agent/pigeon
   ```
   and start pi again.
   **Expected:** `pi list` shows only Pigeon.
7. **[iPhone] Add the new app**
   Open the app's address in Safari and choose **Share → Add to Home Screen**. Leave the old icon there for now.
   **Expected:** the new icon is called Pigeon.
8. **[iPhone] Pair it**
   In pi, run `/remote pair`. In the new app, tap **Connect to pi → Scan QR code**. Turn on notifications when it offers them.
   **Expected:** your sessions are there. Add other computers under **⋯ → Computers → Add a computer**, with `/remote pair` on each.
9. **[iPhone] Remove the old app**
   Once "Verify" below has worked, delete the old icon. In pi, run `/remote devices` and revoke the phone's older entry, on every computer.
   **Expected:** one entry for the phone. Until then, notifications may arrive twice.
10. **Browsers** you use the app in, if any: pair them again, and delete the site's old data first. It still holds the old key.

#### Verify
Send a prompt from the phone, and let pi ask something while the phone is locked.
**Expected:** pi answers, and you can answer the question from the notification.

#### Rollback
Close every pi, then in the sandbox:
```bash
pi remove npm:@robin-w151/pigeon
mv ~/.pi/agent/pigeon ~/.pi/agent/pi-mobile
pi install npm:@robin-w151/pi-mobile@0.11.0
```
On the Mac, rename `<CONFIG>/pigeon` back to `pi-mobile`, and put `setup.sh.old` and the old rules back. Until step 9, the old app on the phone still works with it.

#### Hand back to Claude
- Whether anything in steps 4 to 8 went differently.

#### Troubleshooting
- **"port 7878 is used by something that is not a Pigeon hub"** → a pi with pi-mobile still runs. Close it.
- **`~/.pi/agent/pigeon` has a folder `pi-mobile` inside** → Pigeon had started before the move. Close every pi, move the inner folder's files up over the new ones, and delete it.
- **`~/.pi/agent/pi-mobile` is there again** → an old pi was still open. If the new folder has your files, delete the old one.
- **`401`, `403` or `404` while installing** → the GitHub token is wrong, expired or lacks `read:packages`.

## Acceptance criteria
- [ ] Given `pi list` on each computer, then Pigeon is there and pi-mobile isn't.
- [ ] Given the phone, then the Home Screen has one app, called Pigeon, and it shows all sessions.
- [ ] Given `/remote devices`, then the phone is there once.
- [ ] Given a locked phone, when pi asks something, then exactly one notification arrives.

## Technical notes
- A new Home Screen app on iPhone has its own storage, so it always has to be paired.

## Out of scope
- Testing every feature (story 07).
