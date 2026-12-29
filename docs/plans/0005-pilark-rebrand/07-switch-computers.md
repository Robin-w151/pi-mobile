# 07: Switch your computers and phone

**Epic:** [0005 pi-mobile becomes Pilark](README.md)
**Owner:** Human
**Status:** In progress
**Depends on:** 06
**Size:** S — short steps, easy to undo until the old app is removed

## User story
As the owner, I want Pilark to replace pi-mobile on my computers and my phone, so that I use what was released. This unblocks the final review.

## Description
Claude can't reach your computers or your phone.

### Runbook

#### Prerequisites
- [ ] 1.0.0 is published (story 05), and the Pi setup page is updated (story 06)
- [ ] 20 minutes in which every pi may restart
- [ ] `<CONFIG>`: your configuration folder, the one with `setup.sh`

Each step says where it runs: **[Mac]**, **[Sandbox]** or **[iPhone]**.

#### Steps
1. **[Mac] Stop pi, and what starts it again**
   Let pi finish its work first. The LaunchAgent would open pi again within a minute, so it has to stop too.
   ```zsh
   launchctl bootout gui/$(id -u)/local.pi-harness
   sbx exec pi-main herdr server stop
   ```
   If you use tmux instead of herdr, the second line is `sbx exec pi-main tmux kill-session -t '=pi'`. If your own `sbx-rc.sh` starts pi, pause that line as well. Also close any pi you started by hand.
   **Expected:** after two minutes, the app on the phone still says the computer is offline.
2. **[Mac] Back up the state**
   It holds the pairing keys, so it goes to the Mac, where pi can't read it.
   ```zsh
   sbx exec pi-main bash -c 'umask 077; tar czf /tmp/pi-mobile-state.tgz -C ~/.pi/agent pi-mobile'
   sbx cp pi-main:/tmp/pi-mobile-state.tgz ~/pi-mobile-state.tgz
   sbx exec pi-main rm /tmp/pi-mobile-state.tgz
   chmod 600 ~/pi-mobile-state.tgz
   tar tzf ~/pi-mobile-state.tgz
   ```
   **Expected:** the list includes `config.json`, `devices.json` and `machine.json`.
3. **[Mac] Update your configuration**
   ```zsh
   cp -R <CONFIG> <CONFIG>.old
   mv <CONFIG>/pi-mobile <CONFIG>/pilark
   ```
   Then copy these three files from the Pi setup page over yours: `setup.sh`, `bin/start-pi.sh` and `agent/extensions/pi-permission-system/config.json`.
   ```zsh
   grep -l pilark <CONFIG>/setup.sh <CONFIG>/bin/start-pi.sh <CONFIG>/agent/extensions/pi-permission-system/config.json
   ```
   **Expected:** it lists all three files.
4. **[Mac] Run the setup and start pi**
   ```zsh
   zsh <CONFIG>/bin/restart-pi.sh
   ```
   **Expected:** the setup installs Pilark, removes pi-mobile and moves the folder. pi starts without a warning.
5. **[Sandbox] Check it**
   ```bash
   pi list
   ls ~/.pi/agent/pilark
   ls ~/.pi/agent/pi-mobile
   ```
   **Expected:** `npm:@robin-w151/pilark@1.0.0`, no `@robin-w151/pi-mobile`, and the files from step 2. The last command finds no such folder.
6. **[Mac] Load the LaunchAgent again**
   ```zsh
   launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/local.pi-harness.plist
   ```
   **Expected:** no error. If you paused `sbx-rc.sh` in step 1, turn it on again.
7. **Other computers** in your list, if any: on each one, close every pi, then run
   ```sh
   pi install npm:@robin-w151/pilark
   pi remove npm:@robin-w151/pi-mobile
   mv ~/.pi/agent/pi-mobile ~/.pi/agent/pilark
   ```
   and start pi again.
   **Expected:** `pi list` shows only Pilark.
8. **[iPhone] Add the new app**
   Open the app's address in Safari and choose **Share → Add to Home Screen**. Leave the old icon there for now.
   **Expected:** the app is called Pilark and has the new icon.
9. **[iPhone] Pair it**
   In pi, run `/remote pair`. In the new app, tap **Connect to pi → Scan QR code**. Turn on notifications when it offers them.
   **Expected:** your sessions are there. Add other computers under **⋯ → Computers → Add a computer**, with `/remote pair` on each.
10. **[iPhone] Remove the old app**
    Once "Verify" below has worked, delete the old icon. In pi, run `/remote devices` and revoke the phone's older entry, on every computer.
    **Expected:** one entry for the phone. Until then, notifications may arrive twice.
11. **Browsers** you use the app in, if any: pair them again, and delete the site's old data first. It still holds the old key.

#### Verify
Send a prompt from the phone, and let pi ask something while the phone is locked.
**Expected:** pi answers, and you can answer the question from the notification.

#### Rollback
1. **[Mac]** Stop pi as in step 1.
2. **[Sandbox]** Put the old folder back:
   ```bash
   pi remove npm:@robin-w151/pilark
   mv ~/.pi/agent/pilark ~/.pi/agent/pi-mobile
   ```
   If `~/.pi/agent/pi-mobile` is still there, the folder wasn't moved: leave out the second line.
3. **[Mac]** Put the old configuration back and start pi. The old `setup.sh` installs pi-mobile 0.11.0 again.
   ```zsh
   rsync -a --delete <CONFIG>.old/ <CONFIG>/
   zsh <CONFIG>/bin/restart-pi.sh
   ```
4. **[Mac]** Load the LaunchAgent as in step 6.

Until step 10, the old app on the phone still works with it. If the state is damaged, unpack `~/pi-mobile-state.tgz` in `~/.pi/agent`.

#### Hand back to Claude
- Whether anything in steps 1 to 9 went differently.

#### Troubleshooting
- **"port 7878 is used by something that is not a Pilark hub"** → a pi with pi-mobile still runs. Stop everything as in step 1, then repeat step 4.
- **`~/.pi/agent/pilark` has a folder `pi-mobile` inside** → Pilark had started before the move. Close every pi, move the inner folder's files up over the new ones, and delete it.
- **`~/.pi/agent/pi-mobile` is there again** → an old pi was still open. If the new folder has your files, delete the old one.
- **`401`, `403` or `404` while installing** → the GitHub token is wrong, expired or lacks `read:packages`. pi runs with pi-mobile meanwhile. Store a new token, then repeat from step 1; skip the backup and the configuration.
- **`bootout` says there is no such process** → the LaunchAgent isn't loaded. Go on, and check what else starts pi.

## Acceptance criteria
- [ ] Given `pi list` on each computer, then Pilark is there and pi-mobile isn't.
- [ ] Given the phone, then the Home Screen has one app, called Pilark, and it shows all sessions.
- [ ] Given `/remote devices`, then the phone is there once.
- [ ] Given the only open pi is closed, when two minutes pass, then the LaunchAgent has started it again.
- [ ] Given a locked phone, when pi asks something, then exactly one notification arrives.

## Technical notes
- A new Home Screen app on iPhone has its own storage, so it always has to be paired.

## Out of scope
- Testing every feature (story 08).
