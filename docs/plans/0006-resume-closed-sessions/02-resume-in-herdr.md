# 02: Resume a session in herdr

**Epic:** [0006 Resume closed sessions](README.md)
**Owner:** Claude
**Status:** Todo
**Depends on:** 01
**Size:** M — reuses the start of New session, but the checks before it must be right, also when two requests come at once

## User story
As a phone app, I want to ask a computer to resume one of its closed sessions, so that the user can go on with it. Unblocks story 04.

## Description
The bridge answers a new request, `resume`, with `{ id, spawnId, trust }`. It opens a herdr tab in the session's folder and starts pi there with that session, shared with the phone.

Before anything starts, in this order:

| Check | Answer if it fails |
|---|---|
| This pi runs in herdr | "no herdr here to start pi in" |
| The session is known and its file exists. If it isn't in the last list, read the list again | "that session is no longer on this computer" |
| No linked pi has it open | `{ open: <agent> }`: nothing starts, and the phone can open it instead |
| This pi isn't starting it already | "that session is starting already" |
| Its folder exists | "`<folder>` no longer exists; pi's /resume in a terminal can continue the session elsewhere" |
| The folder needs no trust decision, or the phone sent one | `{ trust: <folder> }`, as `spawn` does |

- The file check matters: with a path that doesn't exist, pi starts an empty session without a word.
- If the hub can't say what is open, the request fails.
- pi starts with the session's path, the trust answer and `--remote`. No model and no prompt: pi restores the session's model and thinking level.
- If the start fails, the same session can be tried again at once.
- The hub names a new feature, `resume`.

## Acceptance criteria
- [ ] Given a closed session, when the phone sends `resume`, then herdr opens a tab in the session's folder, and pi gets `--session <absolute path>` and, last, `--remote`.
- [ ] Given a herdr workspace already in that folder, then the tab opens there, otherwise in a new workspace.
- [ ] Given the started pi, then its info has the phone's spawn ID and the session's ID, name and conversation.
- [ ] Given a named session, then the herdr tab and agent get its name.
- [ ] Given the session was opened in another linked pi meanwhile, then the answer names that pi and nothing starts.
- [ ] Given its file or its folder is gone, then the error says so and nothing starts.
- [ ] Given a folder pi doesn't trust yet and `trust: "ask"`, then the answer asks, and nothing starts before the phone's answer. "Always", "once" and "no" work as in New session.
- [ ] Given the same request twice, or two requests for the session in a row, then one pi starts.
- [ ] Given the start failed, then a new request starts it.
- [ ] Given an `id` that is a path or unknown, then it is refused.
- [ ] `spawn` works as before.

## Technical notes
- `src/bridge.ts`: `resume` in `dispatch`, and in `ACTIONS` there **and** in `web/src/lib/connection/fleet.ts`, or a repeated request starts two.
- `src/herdr.ts`: `SpawnRequest` gets the session's path, and `spawnPi` adds `--session <path>` before the trust arguments. `--remote` stays last, because pi lets it swallow the next argument.
- Trust: `asksForTrust`, `saveTrust` and `trustArgs`, as the case `spawn` does. Share the code between the two cases.
- "Starting already": remember the ID until the session is linked or the start fails, at most one minute (herdr's `START_MS`).
- `src/hub.ts`: add `resume` to `features`, and to the assertion in `test/hub.test.ts`.
- Names follow by themselves: `registerHerdrNames` handles a pi that starts with a named session.

## Testing
- **Unit:** the arguments in `test/herdr.test.ts`, beside "a new session opens a tab …".
- **Bridge:** in `test/extension.test.ts` with the fake herdr socket, as "a new session in a folder pi doesn't know asks on the phone first": every row of the table above, a repeat, and a retry after a failure.
- **Once with a real herdr and a real pi:** start, close and resume a session, and resume one in an untrusted folder. Note the versions in this story.

## Out of scope
- Resuming without herdr, in another folder, or as a fork.
- The phone (04, 05).
