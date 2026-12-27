# 08: Steady keyboard step in the screenshots

**Epic:** [0003 Documents beside the chat on large screens](README.md)
**Owner:** Claude
**Status:** Todo
**Depends on:** 07
**Size:** S — one step of a test, but the cause has to be found first

## User story
As the owner of this project, I want the screenshots to fail only when something is broken, so that CI doesn't block a merge at random.

## Description
The first step "keyboard" of the flow `messages` in `test/ui/shots.mjs` fails in about half of the runs: "Waiting failed: 10000ms exceeded". The steps after it then fail too, because the page is left in the wrong state. It fails the same way in the code from before this epic (`8ceae04`), and CI runs it in the job `screenshots`.

Find out why, and fix the cause:
- If the test does something a user can't, or doesn't wait for something, fix the test.
- If the app is wrong, such as a tap that gets lost after a swipe, fix the app, and check it in `test/ui/live.mjs`.

## Acceptance criteria
- [ ] The cause is known and written down in Technical notes: what happens in a run that fails, not only what makes it pass.
- [ ] Given the flow `messages` alone, dark at 390 px, when it runs 10 times in a row, then it passes 10 times.
- [ ] Given two runs side by side, when each runs 3 times, then all 6 pass.
- [ ] The step still checks what it checked: the composer on the keyboard, the swipe down that puts it away, and the question card with the keyboard up. No check is removed, retried or made looser, and no time limit is only raised.
- [ ] The shots of the flow show no changes.

## Technical notes
- The step has the swipe (`page.touchscreen.touchStart`, `touchMove`, `touchEnd`) followed at once by `tap("#sessionBtn")` and `tap(".sheet-panel .row", "infra")`. The first check that fails is a wait of 10 s, which is the time limit in `tap`.
- There are two steps called "keyboard" in that flow. The failing one is the first.

## Testing
- The runs above, and the whole of `live.mjs` if the app changes.
- A changeset only if the app changes.

## Out of scope
- Other flows and steps, unless they fail for the same reason.
