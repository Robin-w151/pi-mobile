# 09: Switch your computers and phone

**Epic:** [0005 pi-mobile becomes Pigeon](README.md)
**Owner:** Human
**Status:** Todo
**Depends on:** 08
**Size:** S — a handful of steps per computer, easy to undo

## User story
As the owner, I want Pigeon to replace pi-mobile on my computers, so that I use what was released. This unblocks the final review.

## Description
Claude can't reach your computers or your phone.

### Runbook

#### Prerequisites
- [ ] The released version from story 07, below `<VERSION>`
- [ ] The updated Pi setup page from story 08
- [ ] 15 minutes in which every pi may restart
- [ ] `<CONFIG>`: your configuration folder, the one with `setup.sh`

Each step says where it runs: **[Mac]**, **[Sandbox]** or **[iPhone]**.

#### Steps
1. **[Sandbox] Back up the state**
   ```bash
   cp -a ~/.pi/agent/pi-mobile ~/pi-mobile-backup-$(date +%Y%m%d-%H%M%S)
   ls ~/pi-mobile-backup-*
   ```
   **Expected:** the list includes `devices.json` and `push.json`.
2. **[Mac] Save the new `setup.sh`**
   Copy it from the Pi setup page over `<CONFIG>/setup.sh`.
   ```zsh
   grep -c '@robin-w151/pigeon' <CONFIG>/setup.sh
   ```
   **Expected:** a number above 0.
3. **[Mac] Run the setup and restart pi**
   ```zsh
   zsh <CONFIG>/bin/restart-pi.sh
   ```
   **Expected:** the setup installs Pigeon and removes pi-mobile, and pi starts without a warning.
4. **[Sandbox] Check what is installed**
   ```bash
   pi list
   ```
   **Expected:** `npm:@robin-w151/pigeon@<VERSION>`, and no line with `@robin-w151/pi-mobile`.
5. **[Sandbox] Restart every other pi**
   Close and reopen pi in every other tab. A pi that still runs pi-mobile works, but if it started first, it serves the old app.
   **Expected:** no pi from before step 3 is left.
6. **[iPhone] Open the app**
   Close the Home Screen app fully, then open it twice: the first time may still show the old copy.
   **Expected:** your sessions are there without pairing, and the menu says Pigeon.
7. **Other computers** you added to the list, if any
   On each one:
   ```sh
   pi install npm:@robin-w151/pigeon
   pi remove npm:@robin-w151/pi-mobile
   ```
   Then restart every pi there.
   **Expected:** its sessions are in the list as before.
8. **[iPhone] Optional: the new name and icon on the Home Screen**
   The icon you added keeps what it had. To get the new one, you have to pair again:
   1. Open the app's address in Safari and choose **Share → Add to Home Screen**. Keep the old icon for now.
   2. In pi, run `/remote pair`. In the new app, tap **Connect to pi → Scan QR code**.
   3. Turn on notifications in the new app.
   4. Delete the old icon. Then run `/remote devices` and revoke the old entry, the one that was seen last before today's pairing.

   **Expected:** one Home Screen app called Pigeon, and one entry for the phone.

#### Verify
Send a prompt from the phone, and let pi ask something while the phone is locked.
**Expected:** pi answers, and one notification arrives.

#### Rollback
```bash
pi remove npm:@robin-w151/pigeon
pi install npm:@robin-w151/pi-mobile@0.11.0
```
Restart every pi, and put the previous `setup.sh` back. Both versions use the same folder, so the pairings stay. The backup from step 1 is only for the case that the folder itself is damaged.

#### Hand back to Claude
- Whether step 6 worked without pairing.
- What the Home Screen icon showed after the update, before step 8.

#### Troubleshooting
- **"Pigeon replaces pi-mobile, but both are installed"** → run the `pi remove` command it shows, then restart pi.
- **The app still says pi mobile** → a pi from before the switch serves it. Restart every pi, then reopen the app.
- **`401`, `403` or `404` while installing** → the GitHub token is wrong, expired or lacks `read:packages`. A private package gives `404` too: see story 07, step 7.
- **The phone asks to pair** → stop. Don't delete the app. Tell Claude what `ls -la ~/.pi/agent/pi-mobile` shows, without the files' content: they hold keys.

## Acceptance criteria
- [ ] Given `pi list` on each computer, then Pigeon is there and pi-mobile isn't.
- [ ] Given the phone, when the app opens after the switch, then all sessions are there without pairing again.
- [ ] Given a locked phone, when pi asks something, then exactly one notification arrives.

## Technical notes
- The state folder keeps its name on purpose (see the epic, "What stays").

## Out of scope
- Testing every feature (story 10).
