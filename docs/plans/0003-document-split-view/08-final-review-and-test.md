# 08: Final review and test

**Epic:** [0003 Documents beside the chat on large screens](README.md)
**Owner:** Human
**Status:** Todo
**Depends on:** 07
**Size:** M — one feature, but on several window sizes, with mouse, touch and keyboard, plus a check of the phone

## User story
As the owner of this project, I want to review and test all changes of epic 0003 before it is marked done, so that nothing ships that I haven't seen working.

## Description
Final gate of the epic: review the code changes of all stories, then test the whole feature against the epic's goals and every story's acceptance criteria.

### Runbook

#### Prerequisites
- [ ] All other stories of this epic are Done
- [ ] The last commit on `main` before story 01. When this was planned: `8ceae04`. `TODO: confirm` when story 01 starts.
- [ ] A computer with Node 22 or newer, pi, and Chrome. Safari too, if it is a Mac.
- [ ] An iPhone with the Home Screen app

There is no iPad for this test. T14 to T16 use Chrome's device emulation instead, which has touch and rotation, but not the iPad's keyboard or its text selection menu.

#### 1. Review the changes
If the stories were merged to `main`, use `origin/main` as `<FEATURE_BRANCH>`, else the epic's branch.
```sh
git fetch && git diff 8ceae04...<FEATURE_BRANCH> --stat
```
Paths are in `web/src/lib/`, unless they start with another folder of the repo.

| Story | Main files changed | Look closely at |
|-------|--------------------|-----------------|
| 01 Reader without sheet | `documents/Document.svelte`, `web/src/app.css` | Moved, not changed |
| 02 Document pane | `documents/documents.svelte.ts`, `documents/pane/`, `app/SessionPage.svelte`, `app/stores.ts`, `web/src/app.css` | What closes the pane, `--pane`, the height with the keyboard up |
| 03 Tabs | `documents/tabs.ts`, `documents/place.ts`, `documents/pane/` | Answers that come late, two tabs for one file |
| 04 Divider | `documents/pane/Divider.svelte`, `documents/pane/width.ts` | Limits, a drag that is cancelled |
| 05 Resize and rotate | `documents/documents.svelte.ts` | The sheet's `onGone`, no `flushSync` in an effect |
| 06 Cite | `shared/cite/`, `composer/composer.svelte.ts` | Quotes only go to the document's own session |
| 07 Full width | `documents/pane/`, `sessions/attention/` | Questions are never hidden |
| All | `.github/workflows/ci.yml`, `test/ui/`, `docs/`, `.changeset/` | Actions are still pinned to commits, the changesets read well |

#### 2. Set up a test environment
1. **Get a clean checkout**
   ```sh
   git clone https://github.com/Robin-w151/pi-mobile.git ~/tmp-pi-mobile && cd ~/tmp-pi-mobile
   git checkout <FEATURE_BRANCH>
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
node test/ui/shots.mjs --only split
```
- `<PATH_TO_CHROME>`: leave the first line out on a Mac with Chrome in its usual place.

**Expected:** all succeed. Look at the images in `shots/`, in light and dark.

#### 4. Manual test cases
**T1 to T16 on the computer, with the scripted hub:** run `npm run ui`, and open the link it prints in Chrome. Make the window at least 1280 px wide. Commands such as `doc` are typed into the terminal where it runs.

| # | Covers | Steps | Expected | Result |
|---|--------|-------|----------|--------|
| T1 | G1, 02 | In the session "api", choose **Open** on the step that wrote a document. Scroll the chat, type a message and send it. | The document is on the right, everything in the chat works | |
| T2 | G1, 02 | Scroll into the document, then type `doc` in the terminal. Choose **Show latest**. Then type `doc delete`. | The text stays in place each time. First the offer, then the latest text, then a note. | |
| T3 | G2, 03 | Open several documents from steps and from **⋯ → Documents**. Scroll in each, and switch between them. | One tab per file, and each keeps its place | |
| T4 | G2, 03 | Close tabs with ✕, a middle click, and **⋯ → Close all documents** | The neighbour comes to the front. After the last one, the pane closes. | |
| T5 | G3, 04 | Drag the divider to both limits, reload, open a document. Double-click the divider. | It stops at the limits, remembers its position, then goes to the middle | |
| T6 | G4, 06 | Select a sentence in the document, and choose **Cite**. Do it again with a text in the message box. | Path and quote are at the end of the message, the pane stays open | |
| T7 | G5, 07 | Choose **Full width**. Type `ask` in the terminal, and tap the bar. | The bar names the question, and the tap leads to it | |
| T8 | G5, 07 | In full width: change tabs, cite something | Tabs stay in full width, Cite shows the chat with the quote | |
| T9 | G6, 02 | With two tabs open, switch to another session and back | No document is open | |
| T10 | 02 | Open a document, type `renew` | The session starts new, the document can still be read | |
| T11 | G7, 05 | With two tabs open, make the window narrow, then wide. Do it again and close the sheet in between. | The document moves to the sheet and back at the same place. After closing the sheet, no pane comes back. | |
| T12 | G1–G5 | Repeat T3 to T8 with the keyboard only: tabs with ← →, Delete, the divider with ← →, Escape | Everything can be reached, and you always see where the focus is | |
| T13 | G1 | Open a document, then the menu, the session list, voice mode and an image, and close each | They cover both sides, the document is unchanged afterwards. In Safari, T1 to T6 work too. | |
| T14 | G1, 02 | In Chrome's developer tools, turn on the device toolbar and choose **iPad Air** in landscape (1180 × 820). Reload. Open a document, scroll chat and document, use Contents and ⋯. | The document is on the right, nothing is cut off | |
| T15 | G7, 05 | Same device: rotate it twice with the toolbar's rotate button while reading | Sheet, then pane, at the same place | |
| T16 | G3, 04 | Same device: drag the divider, which the toolbar sends as touch | It follows, and stops at the limits | |

**T17 to T20 with a real pi:** stop `npm run ui`, then run `pi -e ./src/index.ts` in the checkout and enter `/remote`. Ask pi to write two Markdown files.

| # | Covers | Steps | Expected | Result |
|---|--------|-------|----------|--------|
| T17 | End to end | Computer: have pi write a plan. Open it, cite a sentence, and ask for a change. Choose **Show latest** when pi is done. | You never have to leave the document | |
| T18 | G8, regression | iPhone: open a document, use Contents, ⋯ and **All documents**, close it | As before | |
| T19 | G4, 06 | iPhone: select text in a document, choose **Cite** | The sheet closes, the quote is in the message, the keyboard comes up | |
| T20 | G8, regression | iPhone: read a chat, use the arrows, cite from the chat, answer a question | As before | |

#### 5. Outcome
- **Pass:** set this story and the epic's Status to Done, and delete `~/tmp-pi-mobile`. If the stories aren't on `main` yet, merge them. The release is merging "Version Packages".
- **Fail:** write each problem under Findings (test number, what happened, what you expected). Claude turns findings into fix stories before this checkpoint. Then repeat it.

#### Troubleshooting
- **The document still opens as a sheet** → the window is narrower than 1000 px. Zooming in makes it narrower too.
- **A device shows the old app** → close it fully and open it again. After a new build, restart pi.
- **The port is in use** → stop the other `npm run ui`, or a test that was cut off.
- **No Chrome found** → set `CHROME` as in step 3.

## Findings
- (filled in by the user during review and testing)

## Acceptance criteria
- [ ] Code changes of all stories reviewed; no open concerns (or concerns recorded as findings).
- [ ] Automated checks pass.
- [ ] Every manual test case passes, covering every epic goal and every story's acceptance criteria.
- [ ] User signs off; epic Status set to Done.

## Out of scope
- Fixing problems found here. They become new stories.
