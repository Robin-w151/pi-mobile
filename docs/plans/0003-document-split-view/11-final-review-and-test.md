# 11: Final review and test

**Epic:** [0003 Documents beside the chat on large screens](README.md)
**Owner:** Human
**Status:** Done
**Depends on:** 09, 10
**Size:** M — one feature, but on several window sizes, with mouse, touch and keyboard, plus a check of the phone

## User story

As the owner of this project, I want to review and test all changes of epic 0003 before it is marked done, so that nothing ships that I haven't seen working.

## Description

Final gate of the epic: review the code changes of all stories, then test the whole feature against the epic's goals and every story's acceptance criteria.

### Runbook

#### Prerequisites

- [x] All other stories of this epic are Done. They are on the branch `claude/festive-mccarthy-29pn58`; steps 1 to 3 and T1 to T23 work there, before the merge. T24 to T29 need a release, so the branch has to be merged to `main` first.
- [x] The last commit on `main` before story 01: `8ceae04`
- [x] A computer with Node 22 or newer, pi, and Chrome. Safari too, if it is a Mac.
- [x] An iPhone with the Home Screen app
- [x] The version that runs in the sandbox now, for a rollback: `pi list` shows it

There is no iPad for this test. T15 to T17 use Chrome's device emulation instead, which has touch and rotation, but not the iPad's keyboard or its text selection menu.

#### 1. Review the changes

```sh
git fetch && git diff 8ceae04...origin/claude/festive-mccarthy-29pn58 --stat
```

Paths are in `web/src/lib/`, unless they start with another folder of the repo.

| Story                   | Main files changed                                                                                                                                       | Look closely at                                                                  |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| 01 Reader without sheet | `documents/Document.svelte`, `web/src/app.css`                                                                                                           | Moved, not changed                                                               |
| 02 Document pane        | `documents/documents.svelte.ts`, `documents/pane/`, `app/SessionPage.svelte`, `app/stores.ts`, `web/src/app.css`                                         | What closes the pane, `--pane`, the height with the keyboard up                  |
| 03 Tabs                 | `documents/tabs.ts`, `shared/place.ts`, `documents/pane/`                                                                                             | Answers that come late, two tabs for one file                                    |
| 04 Divider              | `documents/pane/Divider.svelte`, `documents/pane/width.ts`                                                                                               | Limits, a drag that is cancelled                                                 |
| 05 Resize and rotate    | `documents/documents.svelte.ts`, `documents/reader.svelte.ts`                                                                                            | The sheet's `onGone`, no `flushSync` in an effect                                |
| 06 Cite                 | `shared/cite/`, `composer/composer.svelte.ts`                                                                                                            | Quotes only go to the document's own session                                     |
| 07 Full width           | `documents/pane/`, `documents/documents.svelte.ts`, `documents/Document.svelte`, `transcript/scroll/scroll.svelte.ts`, `connection/connection.svelte.ts` | Questions are never hidden, the chat's place while it is hidden (`hide`, `show`) |
| 08 Keyboard step        | `test/ui/shots.mjs`                                                                                                                                      | No check got looser                                                              |
| 09 Chat's place         | `transcript/scroll/scroll.svelte.ts`                                                                                                                     | A place noted earlier never pulls the view back while pi writes                  |
| 10 Down arrow           | `web/src/app.css`, `transcript/scroll/scroll.svelte.ts`, `composer/Composer.svelte`                                                                      | Little room: landscape, keyboard up                                              |
| All                     | `.github/workflows/ci.yml`, `test/ui/`, `docs/`, `.changeset/`                                                                                           | Actions are still pinned to commits, the changesets read well                    |

#### 2. Set up a test environment

1. **Get a clean checkout**
   ```sh
   git clone https://github.com/Robin-w151/pi-mobile.git ~/tmp-pi-mobile && cd ~/tmp-pi-mobile
   git switch claude/festive-mccarthy-29pn58   # leave this out after the merge
   npm ci
   ```
   **Expected:** no errors.

#### 3. Run automated checks

```sh
export CHROME=<PATH_TO_CHROME>
npm run build
npm run typecheck
npm run check
npm test
node test/ui/live.mjs
node test/ui/shots.mjs --only split --width 390
```

- `<PATH_TO_CHROME>`: leave the first line out on a Mac with Chrome in its usual place.
- The flow `split` sets its own window sizes. `--width` only keeps other flows short.

**Expected:** all succeed. Look at the images in `shots/`, in light and dark.

What can't be tested well by hand is covered by scenarios in `live.mjs`: `splitSwitching` (a late answer), `splitChat` (the chat's place), `documentTabs` (closing while loading), `divider` (a cancelled drag, broken storage), `dividerSpeed`, `rotate` (the keyboard's height, many changes in a row), `citingDocuments` (the button's position), `fullWidth` (a question answered elsewhere), `resizing` (the chat's place, also while pi writes), `arrows` (the down arrow with little room). Check that each is in the list of passed scenarios.

#### 4. Manual test cases

**T1 to T23 on the computer, with the scripted hub:** run `npm run ui`, and open the link it prints in Chrome. Make the window at least 1280 px wide. Commands such as `doc` are typed into the terminal where it runs. If documents or steps are missing, stop it with Ctrl+C, start it again and open the new link.

| #   | Covers         | Steps                                                                                                                                                                                         | Expected                                                                                                                                       | Result |
| --- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| T1  | G1, 02         | In the session "api", choose **Open** on the step that wrote a document. Scroll the chat, type a message and send it.                                                                         | The document is on the right, everything in the chat works                                                                                     | Passed |
| T2  | G1, 02         | Scroll into the document, then type `doc` in the terminal. Choose **Show latest**. Then type `doc delete`. At the end, type `doc` to bring the file back.                                     | The text stays in place each time. First the offer, then the latest text, then a note.                                                         | Passed |
| T3  | G2, 03         | Open several documents from steps and from **⋯ → Documents**. Scroll in each, and switch between them.                                                                                        | One tab per file, and each keeps its place                                                                                                     | Passed |
| T4  | G2, 03         | Close tabs with ✕, a middle click, and **⋯ → Close all documents**                                                                                                                            | The neighbour comes to the front. After the last one, the pane closes.                                                                         | Passed |
| T5  | G3, 04         | Drag the divider to both limits, reload, open a document. Double-click the divider.                                                                                                           | It stops at the limits, remembers its position, then goes to the middle                                                                        | Passed |
| T6  | G4, 06         | Select a sentence in the document, and choose **Cite**. Do it again with a text in the message box.                                                                                           | Path and quote are at the end of the message, the pane stays open                                                                              | Passed |
| T7  | G5, 07         | Choose **Full width**. Look at the bar, then type `ask` in the terminal, and tap the bar.                                                                                                     | First the bar names the session "infra", which waits from the start. Then it names the new question, and the tap leads to it.                  | Passed |
| T8  | G5, 07         | In full width: change tabs, cite something                                                                                                                                                    | Tabs stay in full width, Cite shows the chat with the quote                                                                                    | Passed |
| T9  | G6, 07         | In full width, with no question in "api" (type `answer`), tap the bar                                                                                                                         | "infra" opens, and no document is open                                                                                                         | Passed |
| T10 | G6, 02         | Go back to "api", open two documents, switch to another session and back                                                                                                                      | No document is open                                                                                                                            | Passed |
| T11 | G7, 05         | With two tabs open, make the window narrow, then wide. Do it again and close the sheet in between.                                                                                            | The document moves to the sheet and back at the same place. After closing the sheet, no pane comes back.                                       | Passed |
| T12 | G7, 05         | With two tabs open, open the menu, and make the window narrow, then wide. Close the menu. Do the same while you type in the message box.                                                      | No document covers the menu or your text, and the pane is back at the end                                                                      | Passed |
| T13 | G1–G5          | Repeat T3 to T8 with the keyboard only: tabs with ← →, Delete, the divider with ← →, Escape                                                                                                   | Everything can be reached, and you always see where the focus is. Escape closes one document at a time; in full width it first shows the chat. | Passed |
| T14 | G1             | Open a document, then the menu, the session list, voice mode and an image, and close each                                                                                                     | They cover both sides, the document is unchanged afterwards. In Safari, T1 to T6 work too.                                                     | Passed |
| T15 | G1, 02         | In Chrome's developer tools, turn on the device toolbar and choose **iPad Air** in landscape (1180 × 820). Reload. Open a document, scroll chat and document, use Contents and ⋯.             | The document is on the right, nothing is cut off                                                                                               | Passed |
| T16 | G7, 05, 09     | Same device: scroll the chat to the middle, and rotate the device twice with the toolbar's rotate button while reading                                                                        | Sheet, then pane, at the same place. The chat is at the same place too.                                                                        | Passed |
| T17 | G3, 04         | Same device: drag the divider by its grip, which the toolbar sends as touch. Then turn the toolbar off.                                                                                       | It follows, and stops at the limits                                                                                                            | Passed |
| T18 | G2, 03         | From **⋯ → Documents**, open the two files with the same name                                                                                                                                 | Two tabs, each with its folder                                                                                                                 | Passed |
| T19 | G5, 07         | With a document open, tap the mic, and look at **Full width**. Finish with ✓.                                                                                                                 | The button is disabled while it records, and works again after                                                                                 | Passed |
| T20 | G4, 06         | Enter `PiDraftDebug = { minMs: 1500, maxMs: 2500 }` in Chrome's console, then dictate until a draft shows, and finish with ✓. Cite something from the document. Then choose **Keep as text**. | A message says to send or keep the draft first, and the draft is unchanged                                                                     | Passed |
| T21 | 03             | Open a document, type `renew`. Read on, then type `doc` and open the new step's document.                                                                                                     | The text can still be read after `renew`. Then the same tab offers the new text, without an error.                                             | Passed |
| T22 | G3, 04         | Type `resume`, and choose **Load earlier messages** until it is gone. Type `doc`, open the document of the new step, and drag the divider.                                                    | Dragging is smooth, also with 500 items in the chat                                                                                            | Passed |
| T23 | G1, G5, 02, 07 | With a document open and no question in "api" (type `answer`), stop `npm run ui` with Ctrl+C. Then choose **Full width**.                                                                     | The banner is within the chat's part. In full width, the bar says "Reconnecting…".                                                             | Passed |

**T24 to T29 with a real pi**, on the released version. Not with `pi -e`: the first pi that runs serves the app, so the phone could get the installed, older one without a sign of it. The steps are those of [epic 0002, story 09](../0002-svelte-ui/09-iphone-check.md).

1. **Release the version**, if it isn't yet
   Open the **Version Packages** pull request, select **Approve workflows to run**, wait for the checks and merge it.
   **Expected:** the release run in the Actions tab is green, and the package page shows `<NEW_VERSION>`, the version in the pull request.
2. **[Mac] Set the version in `setup.sh`**
   ```zsh
   grep -n pi-mobile ~/Documents/pi-config/setup.sh
   ```
   If the line names a version, change it to `<NEW_VERSION>`.
   **Expected:** the same command shows the new version.
3. **[Mac] Restart pi**
   ```zsh
   zsh ~/Documents/pi-config/bin/restart-pi.sh
   ```
   **Expected:** the phone reconnects.
4. **[Sandbox] Check the version**
   ```bash
   pi list
   ```
   **Expected:** pi-mobile appears once, as `<NEW_VERSION>`.
5. **[iPhone] Load the new app:** close the Home Screen app fully and open it, twice if it looks old.
   **Expected:** selecting text in a document shows **Cite**, which the old version doesn't have.
6. **[Mac] Open the app in Chrome** with a link from `/remote pair`, in a window at least 1280 px wide.
   **Expected:** the same sessions as on the phone. Ask pi to write two Markdown files.

| #   | Covers         | Steps                                                                                                                                             | Expected                                                                                                               | Result |
| --- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------ |
| T24 | End to end     | Mac: have pi write a plan. Open it, cite a sentence, and ask for a change. Choose **Show latest** when pi is done.                                | You never have to leave the document                                                                                   | Passed |
| T25 | G8, regression | iPhone: open a document, use Contents, ⋯ and **All documents**, close it                                                                          | As before                                                                                                              | Passed |
| T26 | G4, 06         | iPhone: select text in a document, choose **Cite**                                                                                                | The sheet closes, the quote is in the message, the keyboard comes up                                                   | Passed |
| T27 | G8, regression | iPhone: read a chat, use the arrows, cite from the chat, answer a question                                                                        | As before                                                                                                              | Passed |
| T28 | G8, 10         | iPhone: scroll up in a chat, and tap the message box so that the keyboard comes up. Then have pi ask something, with the keyboard up and without. | The down arrow is above the message box, then above the question, never over it. If there is no room for it, it hides. | Passed |
| T29 | G7, 09         | iPhone: in the middle of a long answer, turn the phone and turn it back (without its rotation lock)                                               | You read the same text each time                                                                                       | Passed |

**Rollback:** if the new version is unusable, repeat steps 2 to 5 with the version from the prerequisites.

#### 5. Outcome

- **Pass:** set this story and the epic's Status to Done, and delete `~/tmp-pi-mobile`. Unpair the Mac's browser if you don't want to keep it.
- **Fail:** write each problem under Findings (test number, what happened, what you expected). Claude turns findings into fix stories before this checkpoint. Then repeat it.

#### Troubleshooting

- **The document still opens as a sheet** → the window is narrower than 1000 px. Zooming in makes it narrower too.
- **A device shows the old app** → close it fully and open it again. After a new build, restart pi.
- **The port is in use** → stop the other `npm run ui`, or a test that was cut off.
- **`pi list` still shows the old version** → `pi remove npm:@robin-w151/pi-mobile@<OLD_VERSION>`, then `pi install npm:@robin-w151/pi-mobile@<NEW_VERSION>`, and restart pi.
- **No Chrome found** → set `CHROME` as in step 3.

## Findings

- `arrows` in `live.mjs` failed on the Mac:

```
FAIL arrows: AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal:
+ actual - expected

  [
    true,
    false,
    false,
+   false
-   true
  ]

    at Object.arrows (file:///Users/robin.wunderbaldinger/Dev/private/pi-mobile/test/ui/live.mjs:1430:10)
    at async lane (file:///Users/robin.wunderbaldinger/Dev/private/pi-mobile/test/ui/live.mjs:4661:4)
    at async Promise.all (index 0)
    at async file:///Users/robin.wunderbaldinger/Dev/private/pi-mobile/test/ui/live.mjs:4672:1
  page errors: []
```

  **Changed on 2026-12-27, please run it again:** `node test/ui/live.mjs --only arrows`. The chat was at its end where the test had just scrolled up. That was right after swipes, which can go on by themselves after the finger lifts. It didn't happen in 20 runs on Linux, so this cause is likely, not proven. The swipes now come last, so the arrow's checks don't depend on them.

  **Passed on the Mac** in the next run.

- `documentActions` in `live.mjs` failed on the Mac in that run (57 of 58 passed): the downloaded file was empty.

  **Fixed in the test:** it read the file as soon as it was there, which can be a moment before its text. Seen on Linux too, in 1 of 24 downloads. Now it waits until Chrome says the download is complete. The app didn't change.

  **Passed on the Mac** after that.

- T4: middle mouse click could not be verified, no mouse available

  **Covered by a test:** `documentTabs` in `live.mjs` closes a tab with a real middle click in Chrome.

- Code review on 2026-12-27, all fixed:
  - After turning the phone near the end of the chat, what pi wrote next wasn't followed. `resizing` checks it.
  - The message box kept its height when the window's width changed. `resizing` checks it.
  - `place.ts` is in `shared/`, `dividerSpeed` goes by the median, a tab's tooltip has the folder, toasts leave the bar in full width free, and the shots of `split` are the same in each run.

## Acceptance criteria

- [x] Code changes of all stories reviewed; no open concerns (or concerns recorded as findings).
- [x] Automated checks pass.
- [x] Every manual test case passes, covering every epic goal and every story's acceptance criteria.
- [x] User signs off; epic Status set to Done.

## Out of scope

- Fixing problems found here. They become new stories.
