# 09: iPhone check of transcript and composer

**Epic:** [0002 Move the UI to Svelte](README.md)
**Owner:** Human
**Status:** In progress
**Depends on:** 05, 07, 08
**Size:** S — one install and 16 short checks

## User story
As the user, I want to try the new transcript and composer on my iPhone, so that problems only iOS shows are found before more is built on them. This unblocks stories 10, 11 and 12.

## Description
Headless Chrome can't show how iOS handles the keyboard, text selection and scrolling. These are the riskiest parts of the epic, so they get a test on the real phone halfway.

### Runbook

#### Prerequisites
- [ ] Stories 01 to 08 are merged to `main`, through a pull request from `claude/busy-davinci-d42xzx`
- [ ] The version running now. On 24 December 2026 the newest release was 0.5.0; `pi list` in the sandbox shows what you have

#### Steps
1. **Release 0.5.1**
   Open the **Version Packages** pull request, select **Approve workflows to run**, wait for the checks and merge it, as in [epic 0001, story 10](../0001-sveltekit-package/10-first-release.md), steps 1, 2 and 4 to 6.
   **Expected:** the pull request changes the version to 0.5.1 (all changesets are patches), the release run is green, and the package page shows 0.5.1.
2. **[Mac] Set the version in `setup.sh`**
   `restart-pi.sh` runs `setup.sh`, which installs the package. A version you only install by hand can be replaced at the next restart.
   ```zsh
   grep -n pi-mobile ~/Documents/pi-config/setup.sh
   ```
   If the line names a version, change it to `0.5.1`.
3. **[Mac] Restart pi**
   ```zsh
   zsh ~/Documents/pi-config/bin/restart-pi.sh
   ```
   **Expected:** the phone reconnects.
4. **[Sandbox] Check the version**
   ```bash
   pi list
   ```
   **Expected:** pi-mobile appears once, as 0.5.1. If 0.5.0 is still there:
   ```bash
   pi remove npm:@robin-w151/pi-mobile@0.5.0
   pi install npm:@robin-w151/pi-mobile@0.5.1
   ```
   Then restart pi again and check once more.
5. **[iPhone] Open the app**
   Close the Home Screen app fully and open it. If it looks old, do it once more.
6. **[iPhone] Do the checks**, 1 to 6 while pi writes a long answer:

| # | Do | Expected | Result |
|---|----|----------|--------|
| 1 | Select text in a finished paragraph and wait, also until the answer is finished | The selection stays | |
| 2 | Open a thinking block and a tool step | Both stay open while pi writes | |
| 3 | Open a tool that is running and wait until it ends | It stays open | |
| 4 | Scroll up and read | The text doesn't move | |
| 5 | Scroll to the end | It follows again | |
| 6 | Tap the text field | The keyboard opens without a gap, the header stays | |
| 7 | Swipe down on the transcript | The keyboard closes | |
| 8 | Type several lines, switch app, come back | The text is still there | |
| 9 | Type `/` and tap a command | It is in the field, the keyboard stays | |
| 10 | Attach a photo and send | It arrives | |
| 11 | Answer a question from pi | The card goes away and pi continues | |
| 12 | Search in the session list | Results update, the keyboard stays | |
| 13 | Tap one of your messages, then **Edit and redo** | The sheet opens with the keyboard. Close it without sending | |
| 14 | Add a computer, then **Paste link instead** | The keyboard opens. Close it without pairing | |
| 15 | Start voice mode from its row in the menu | It listens after that one tap | |
| 16 | Dictate a sentence into the field | The words are in the field, and Send sends them | |

#### Verify
All 16 checks pass.

#### Rollback
Repeat steps 2 to 4 with the versions swapped, so 0.5.0 is installed again.

#### Hand back to Claude
- The table with results. For a failure, a screen recording helps most.
- iOS version and iPhone model.

#### Troubleshooting
- **The phone shows the old app** → close it fully and open it again.
- **No Version Packages pull request** → check the **Release** run in the Actions tab.
- **Install fails with `401`** → the token has expired. See [epic 0001, story 11](../0001-sveltekit-package/11-switch-sandbox.md), steps 2 and 3.

## Acceptance criteria
- [ ] Given the 16 checks, when done on the iPhone, then all pass, or the failures are handed back and fixed before story 10 starts.

## Technical notes
- Voice and drafts are still old code at this point. A quick try shows whether they still work with the new composer.
- Also try from story 04: "Edit and redo" in your message's sheet, and "Paste link instead" when adding a computer, must raise the keyboard. Only a real iPhone shows it.
- Also try from story 05: starting voice mode from its row in the menu. Closing the menu and opening the microphone must happen in the same tap.
- From story 07: also check selecting text while pi writes, and that a running tool you opened stays open as it ends.

## Out of scope
- The full test of the epic (story 15).
