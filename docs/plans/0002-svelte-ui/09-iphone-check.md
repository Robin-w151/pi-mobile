# 09: iPhone check of transcript and composer

**Epic:** [0002 Move the UI to Svelte](README.md)
**Owner:** Human
**Status:** Todo
**Depends on:** 05, 07, 08
**Size:** S — one install and ten short checks

## User story
As the user, I want to try the new transcript and composer on my iPhone, so that problems only iOS shows are found before more is built on them. This unblocks stories 10, 11 and 12.

## Description
Headless Chrome can't show how iOS handles the keyboard, text selection and scrolling. These are the riskiest parts of the epic, so they get a test on the real phone halfway.

### Runbook

#### Prerequisites
- [ ] Stories 01 to 08 are merged to `main`
- [ ] The version running now, as `<OLD_VERSION>`: run `pi list` in the sandbox

#### Steps
1. **Release a version**
   Merge the **Version Packages** pull request, as in [epic 0001, story 10](../0001-sveltekit-package/10-first-release.md). Story 08 added the changeset for it.
   **Expected:** the package page shows `<NEW_VERSION>`.
2. **Install it in the sandbox**
   ```bash
   pi remove npm:@robin-w151/pi-mobile@<OLD_VERSION>
   pi install npm:@robin-w151/pi-mobile@<NEW_VERSION>
   ```
   **Expected:** `pi list` shows only `<NEW_VERSION>`.
3. **Restart pi on the Mac**
   ```zsh
   zsh ~/pi-config/bin/restart-pi.sh
   ```
   **Expected:** the phone reconnects.
4. **Do the checks** in the Home Screen app, while pi writes a long answer:

| # | Do | Expected | Result |
|---|----|----------|--------|
| 1 | Select text in a finished paragraph and wait | The selection stays | |
| 2 | Open a thinking block and a tool step | Both stay open while pi writes | |
| 3 | Scroll up and read | The text doesn't move | |
| 4 | Scroll to the end | It follows again | |
| 5 | Tap the text field | The keyboard opens without a gap, the header stays | |
| 6 | Swipe down on the transcript | The keyboard closes | |
| 7 | Type several lines, switch app, come back | The text is still there | |
| 8 | Attach a photo and send | It arrives | |
| 9 | Answer a question from pi | The card goes away and pi continues | |
| 10 | Search in the session list | Results update, the keyboard stays | |

#### Verify
All ten checks pass.

#### Rollback
Install `<OLD_VERSION>` again with step 2, versions swapped, and restart pi.

#### Hand back to Claude
- The table with results. For a failure, a screen recording helps most.
- iOS version and iPhone model.

#### Troubleshooting
- **The phone shows the old app** → close it fully and open it again.
- **Install fails with `401`** → the token has expired. See [epic 0001, story 11](../0001-sveltekit-package/11-switch-sandbox.md), steps 2 and 3.

## Acceptance criteria
- [ ] Given the ten checks, when done on the iPhone, then all pass, or the failures are handed back and fixed before story 10 starts.

## Technical notes
- Voice and drafts are still old code at this point. A quick try shows whether they still work with the new composer.
- Also try from story 04: "Edit and redo" in your message's sheet, and "Paste link instead" when adding a computer, must raise the keyboard. Only a real iPhone shows it.
- Also try from story 05: starting voice mode from its row in the menu. Closing the menu and opening the microphone must happen in the same tap.
- From story 07: also check selecting text while pi writes, and that a running tool you opened stays open as it ends.

## Out of scope
- The full test of the epic (story 15).
