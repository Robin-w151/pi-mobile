# 08: Final review and test

**Epic:** [0004 Text files and coloured code in the document viewer](README.md)
**Owner:** Human
**Status:** Todo
**Depends on:** 04, 05, 07
**Size:** M — one feature, but in sheet and pane, in both themes, and on an iPhone with a real pi

## User story
As the owner of this project, I want to review and test all changes of epic 0004 before it is marked done, so that nothing ships that I haven't seen working.

## Description
Final gate of the epic: review the code changes of all stories, then test the whole feature against the epic's goals and every story's acceptance criteria.

### Runbook

#### Prerequisites
- [ ] All other stories of this epic are Done
- [ ] Branch: `<FEATURE_BRANCH>`. TODO: confirm, Claude fills it in after story 07
- [ ] The last commit on `main` before story 01: `08f169c`, unless `main` moved on before the start. TODO: confirm
- [ ] A computer with Node 22 or newer, pi, and Chrome. Safari too, if it is a Mac.
- [ ] An iPhone with the Home Screen app
- [ ] The version that is installed now, for a rollback: `pi list` shows it

#### 1. Review the changes
```sh
git fetch && git diff 08f169c...origin/<FEATURE_BRANCH> --stat
```

Paths are in `web/src/lib/`, unless they start with another folder of the repo.

| Story | Main files changed | Look closely at |
|---|---|---|
| 01 Text files | `src/documents.ts`, `documents/kind.ts`, `documents/Source.svelte`, `documents/reader.svelte.ts` | The phone still names only a tool call, never a path |
| 02 Highlighter | `shared/highlight/`, `web/static/highlight.LICENSE`, `package.json`, `web/src/app.css` | Escaping and its test, the time limit, the content security policy is unchanged |
| 03 Coloured source | `documents/Source.svelte`, `documents/reader.svelte.ts` | Answers that come late, `{@html}` only with the highlighter's answer |
| 04 Long files | `shared/place.ts` | The chat uses it too |
| 05 Markdown code | `shared/markdown/md.ts` | The language is escaped, `chat()` is unchanged |
| 06 Sort and search | `documents/Documents.svelte`, `documents/sorting.ts`, `shared/sheet/`, `src/documents.ts` | The search field is shared with the session list, the two limits of the list |
| 07 Rename | `documents/`, `menu/Menu.svelte`, `src/documents.ts` | Only words changed: requests, features and stored settings keep their names |
| All | `test/ui/`, `docs/`, `.changeset/` | No check got looser, the changesets read well |

#### 2. Set up a test environment
1. **Get a clean checkout**
   ```sh
   git clone https://github.com/Robin-w151/pi-mobile.git ~/tmp-pi-mobile && cd ~/tmp-pi-mobile
   git switch <FEATURE_BRANCH>
   npm ci
   ```
   **Expected:** no errors.

#### 3. Run automated checks
```sh
export CHROME=<PATH_TO_CHROME>
npm run build
npm run typecheck
npm run check
npm test --ignore-scripts
node test/ui/live.mjs
node --experimental-strip-types --no-warnings test/ui/sw.mjs
node test/ui/shots.mjs --only app,split --width 390
```
- `<PATH_TO_CHROME>`: leave the first line out on a Mac with Chrome in its usual place.

**Expected:** all succeed. Look at the pictures of documents in `shots/`, in light and dark.

#### 4. Manual test cases
**T1 to T14 on the computer, with the scripted hub:** run `npm run ui`, and open the link it prints in Chrome, at least 1280 px wide. Commands such as `doc` are typed into the terminal where it runs.

| # | Covers | Steps | Expected | Result |
|---|---|---|---|---|
| T1 | G1, G2, happy path | In the session "api", choose **Open** on a step that wrote a source file. Scroll, select a few lines, choose **Cite** and send. | The file is beside the chat and coloured. The message names the file and keeps the indentation. | |
| T2 | 01 | Open a file with long lines, and scroll sideways with the mouse, also in **Full width** | The horizontal scroll bar can be reached without going to the end of the file | |
| T3 | 01 | Open a text file and an HTML file | The text wraps. The HTML file shows its source. | |
| T4 | G2, 03 | Switch the system between light and dark with a source file open | The colours are easy to read in both | |
| T5 | G4, 03 | Open three files, scroll in each, change between them and move the divider | Each keeps its place and its colours | |
| T6 | G3, 05 | Open `rounding.md`. Then type `doc` and choose **Show latest**. | The Python block is coloured both times, and the text doesn't jump | |
| T7 | G4, 04 | Type `doc source`, open the long source file it writes, and scroll fast. In Chrome's developer tools, set the processor to 4x slowdown, and do it again. | Scrolling stays smooth | |
| T8 | G5, 06 | Open **⋯ → Files**, and choose **Name**, then **Type**. Search for a part of a folder, then for something that doesn't exist, and press Escape. Reload and open the list again. | Sorted by name, then in sections with Markdown first. The search shows only what matches, and Escape brings all back. After the reload, Type is still chosen and the search is empty. | |
| T9 | 01 | In a source file, choose **⋯ → Download file** and **Copy to clipboard** | The file has its own name, and the text is complete | |
| T10 | G4, 03 | In Chrome's developer tools under Network, block requests to `*/workers/*`. Turn off the service worker under Application, and reload. Open a source file. | It is readable without colours, and nothing complains | |
| T11 | Regression | Open a Markdown document: Contents, Cite, full width, `doc delete` | All as before | |
| T12 | Regression | Look at messages with code, diffs and tool output in the chat. Sort and search the session list. | All as before, without new colours | |
| T13 | 07 | Look at the menu, the list, ⋯ with several tabs open, an empty file and the tabs | They say Files everywhere, never Documents | |
| T14 | 03 | Open a source file over 200 KB, e.g. the one from `doc source` | It is readable, and stays without colours | |

**T15 to T21 with a real pi and the iPhone**, on the released version, as in [epic 0002, story 09](../0002-svelte-ui/09-iphone-check.md). Not with `pi -e`: the first pi that runs serves the app, so the phone could get the installed, older one.

1. **Merge the branch, then release**
   Merge the branch's pull request. Open the **Version Packages** pull request, select **Approve workflows to run**, wait for the checks and merge it.
   **Expected:** the release run is green, and the new version is in GitHub Packages.
2. **Update pi-mobile and restart every pi**
   ```sh
   pi install npm:@robin-w151/pi-mobile@<NEW_VERSION>
   ```
   - `<NEW_VERSION>`: the version from the release. If your setup pins the version elsewhere, update it there.

   **Expected:** `pi list` shows the new version. The app on the phone gets the new build after you open it once or twice.

| # | Covers | Steps | Expected | Result |
|---|---|---|---|---|
| T15 | G1, G2 | Ask pi to write a small TypeScript, a Python and a Svelte file. Open each on the iPhone. | Coloured, and easy to read | |
| T16 | 01 | Scroll a file with long lines sideways and up and down | It follows your finger, and the page behind doesn't move | |
| T17 | G4, 04 | Ask pi to edit one line of a large source file (more than 5000 lines), then open and scroll it | Smooth, and your place stays after turning the phone | |
| T18 | 03 | Select code right after opening a file, and choose **Cite** | The selection stays, and the quote is in your message | |
| T19 | 01 | Download a `.ts` file and a `Makefile` | They keep their names in the iPhone's own Files app | |
| T20 | G6 | Ask pi to read a file it never wrote, and one to write a PNG | Neither has **Open** or is in **Files** | |
| T21 | 02 | Open the app in flight mode after it was used once, then turn it off and open a source file | The app starts, and the file is coloured | |

#### Rollback
```sh
pi install npm:@robin-w151/pi-mobile@<OLD_VERSION>
```
- `<OLD_VERSION>`: the version from the prerequisites. Restart every pi afterwards.

#### 5. Outcome
- **Pass:** set this story and the epic's Status to Done.
- **Fail:** write each problem under Findings below (test number, what happened, what you expected). Claude turns findings into fix stories before this checkpoint, or into a follow-up epic. Then repeat this story.

#### Troubleshooting
- **Source files have no Open** → an older pi still runs. Restart all of them.
- **Source files look like broken Markdown** → the app is older than the pi. Update the computer that serves the app, restart pi there, and reload the app.
- **No colours at all** → reload the app once. If that doesn't help, note the file's name and size.

## Findings
- (filled in by the user during review and testing)

## Acceptance criteria
- [ ] Code changes of all stories reviewed; no open concerns, or concerns recorded as findings.
- [ ] Automated checks pass.
- [ ] Every manual test case passes, covering every epic goal and every story.
- [ ] User signs off; epic Status set to Done.

## Out of scope
- Fixing problems found here. They become new stories.
