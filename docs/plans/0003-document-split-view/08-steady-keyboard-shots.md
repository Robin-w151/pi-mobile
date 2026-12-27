# 08: Steady keyboard step in the screenshots

**Epic:** [0003 Documents beside the chat on large screens](README.md)
**Owner:** Claude
**Status:** Done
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
- [x] The cause is known and written down in Technical notes: what happens in a run that fails, not only what makes it pass.
- [x] Given the flow `messages` alone, dark at 390 px, when it runs 10 times in a row, then it passes 10 times.
- [x] Given two runs side by side, when each runs 3 times, then all 6 pass.
- [x] The step still checks what it checked: the composer on the keyboard, the swipe down that puts it away, and the question card with the keyboard up. No check is removed, retried or made looser, and no time limit is only raised.
- [x] The shots of the flow show no changes.

## Technical notes
- **What happens in a run that fails.** The swipe is quick (60 px in 3 to 16 ms), so the transcript glides on after the finger lifts, from about 880 px towards its top. The step waited 200 ms and then tapped `#sessionBtn`. While the page still glides, Chrome takes a tap anywhere on it, also outside the part that scrolls, to stop the glide: the button gets `touchstart` and `touchend`, but no `click`. So the sheet with the sessions never opened, and `tap(".sheet-panel .row", "infra")` waited 10 s for it. The step then ended early, with its stand-in keyboard still on the page, so later steps failed too.
- **What happens in a run that passes.** The transcript reached its top before the tap arrived. How fast it glides differs from run to run: in the logged runs that passed the finger's move came after 3 to 12 ms, in the ones that failed after 15 and 16 ms, and a shorter time makes a faster swipe. That this alone decides it is likely, but not proven. In logged runs that failed the transcript was at about 290 px when the tap stopped it, in ones that passed at 0.
- **It is the browser, not the app.** A plain page with a scrolling part and a button does the same: 0 of 8 taps clicked while it glided, 8 of 8 after `scrollend`. A person sees the text move, and the first tap stops it, as on other pages.
- **The fix** is in the test: after the checks of the swipe it waits for the transcript's `scrollend` before it taps.
- There are two steps called "keyboard" in that flow. The failing one is the first.

## Testing
- The runs above, and the whole of `live.mjs` if the app changes.
- A changeset only if the app changes.

## Out of scope
- Other flows and steps, unless they fail for the same reason.
