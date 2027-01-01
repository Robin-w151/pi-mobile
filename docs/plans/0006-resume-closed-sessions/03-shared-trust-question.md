# 03: Shared trust question

**Epic:** [0006 Resume closed sessions](README.md)
**Owner:** Claude
**Status:** Todo
**Depends on:** –
**Size:** S — moves existing markup and logic out of one component; the existing tests cover it

## User story
Technical enabler: New session and Resume ask the same question about trust and wait for the same start, so that both look and work alike. Unblocks story 05.

## Description
`NewSession.svelte` holds the question "Trust this folder?" with its three answers, and the handling of a start: the spawn ID, waiting for the session, errors. Move what both need into files of their own. Nothing changes for the user.

- **The question** becomes a component: the folder, the computer, which answer is starting, whether it is disabled, and what happens on an answer.
- **The start** becomes a function without markup: it says what the phone waits for, sends the request, stops waiting when nothing was started, and says whether pi asks for trust. What it waits for and the request are parameters, because Resume waits for a session ID and keeps waiting after a lost connection (story 05). New session goes on with its spawn ID, as today.
- **Who carries the request**, "any reachable pi in herdr on that computer", and the reason when there is none, become a function too.

## Acceptance criteria
- [ ] New session looks the same: `npm run shots:compare` names no changed picture for the steps `12…` and `m9`.
- [ ] The scenario `trusting` in `test/ui/live.mjs` passes without changes.
- [ ] The focus still goes to the question, and the answers scroll into view.
- [ ] Closing the sheet before the computer answers still gives the same toast.
- [ ] New session has no copy of the moved code.

## Technical notes
- `web/src/lib/sessions/list/NewSession.svelte` (`start`, `starter`, `why`, the block under `{#if question}`), `trust.ts` beside it.
- New files in the same folder, for example `TrustQuestion.svelte` and `start.ts`. The logic stays free of runes so that tests can import it, as `close.ts` does.
- After each `await`, keep the checks that are there: `sheet.isOpen`, and `sessions.spawning === spawnId`.

## Testing
- `node test/ui/live.mjs --only trusting`, and the shots of New session before and after.
- A unit test for the function that picks the pi, with computers offline and without herdr.

## Out of scope
- Any change in wording or behaviour.
