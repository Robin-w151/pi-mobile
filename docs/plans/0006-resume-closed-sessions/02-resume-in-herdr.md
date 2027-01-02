# 02: Resume a session in herdr

**Epic:** [0006 Resume closed sessions](README.md)
**Owner:** Claude
**Status:** Done
**Depends on:** 01
**Size:** M — reuses the start of New session, but the checks before it must be right, also when two requests come at once

## User story
As a phone app, I want to ask a computer to resume one of its closed sessions, so that the user can go on with it. Unblocks story 04.

## Description
The bridge answers a new request, `resume`, with `{ id, trust, attempt }`. It opens a herdr tab in the session's folder and starts pi there with that session, shared with the phone. The phone recognises the session by its ID, so there is no spawn ID. `attempt` is a new random value for each tap.

Before anything starts, in this order:

| Check | Answer if it fails |
|---|---|
| This pi runs in herdr | "no herdr here to start pi in" |
| The session is known and its file exists. If it isn't in the last list, read the list again | "that session is no longer on this computer" |
| No linked pi has it open | `{ open: <agent> }`: nothing starts, and the phone can open it instead |
| This pi isn't starting it already | `{ starting: true }`: nothing more starts, and the phone goes on waiting for the session |
| Its folder exists | "`<folder>` no longer exists; pi's /resume in a terminal can continue the session elsewhere" |
| The folder needs no trust decision, or the phone sent one | `{ trust: <folder> }`, as `spawn` does |

- The file check matters: with a path that doesn't exist, pi starts an empty session without a word.
- If the hub can't say what is open, the request fails.
- pi starts with the session's path, the trust answer and `--remote`. No model and no prompt: pi restores the session's model and thinking level.
- **A session counts as starting** from before the first wait of these checks, so that two requests can't both pass them. That ends when a check fails, when the phone is asked about trust, or when the start fails. After a successful start it lasts until the session is linked, at most one more minute.
- If the start fails, the same session can be tried again at once. Only when herdr's error leaves open whether pi is running, such as a timeout, does the session count as starting for the minute.
- The hub names a new feature, `resume`.

## Acceptance criteria
- [x] Given a closed session, when the phone sends `resume`, then herdr opens a tab in the session's folder, and pi gets `--session <absolute path>` and, last, `--remote`.
- [x] Given a herdr workspace already in that folder, then the tab opens there, otherwise in a new workspace.
- [x] Given the started pi, then its info has the session's ID and name, and its snapshot the conversation.
- [x] Given a named session, then the herdr tab and agent get its name.
- [x] Given the session was opened in another linked pi meanwhile, then the answer names that pi and nothing starts.
- [x] Given its file or its folder is gone, then the error says so and nothing starts.
- [x] Given a folder pi doesn't trust yet and `trust: "ask"`, then the answer asks, and nothing starts before the phone's answer. "Always", "once" and "no" work as in New session.
- [x] Given the same request twice, then one pi starts.
- [x] Given two requests for the session at the same moment, or a second one during the start, then one pi starts and the second answer is `{ starting: true }`.
- [x] Given the answer got lost, and the session was closed again, when it is resumed once more within 10 minutes, then pi starts.
- [x] Given a start that takes longer than a minute, then a second request still starts nothing.
- [x] Given the start failed and nothing runs, then a new request starts it. Given herdr can't say, then a second request within the minute starts nothing.
- [x] Given an `id` that is a path or unknown, then it is refused.
- [x] `spawn` works as before.

## Technical notes
- New `src/resume.ts` holds the checks and the starting sessions. `src/bridge.ts`: `resume` in `dispatch`, and in `ACTIONS` there **and** in `web/src/lib/connection/fleet.ts`, or a repeated request starts two.
- **Why `attempt`:** the phone reuses a lost request's key for 10 minutes while the parameters stay the same, and the computer then repeats its first answer. Without `attempt`, a session resumed, closed and resumed again in that time would answer "started" and start nothing. The set of starting sessions is what stops a second tap.
- `src/herdr.ts`: `SpawnRequest` gets the session's path, and `spawnPi` adds `--session <path>` before the trust arguments. `--remote` stays last, because pi lets it swallow the next argument.
- Trust: `asksForTrust`, `saveTrust` and `trustArgs`, as the case `spawn` does. Share the code between the two cases (`settleTrust` in `src/project-trust.ts`). Without an answer `resume` asks, unlike `spawn`: no older phone sends it.
- **Starting:** put the ID in a set before the first `await`, and take it out in the cases above. Don't let it expire during the start, which can take about 75 seconds: `SHELL_MS` for the shell, then `START_MS` and 5 seconds for herdr. A bridge that is made anew by `/new` or `/reload` must keep the set, so it goes on `globalThis`, as `NAMES_KEY` in `src/herdr.ts`.
- **Open:** the map `sessions` of story 01 gives the agent for `{ open }`.
- `spawnId` in `SpawnRequest` becomes optional, and `PILARK_SPAWN` is set only with one.
- `src/hub.ts`: add `resume` to `features`, and to the assertion in `test/hub.test.ts`.
- **Two requests at once:** the second waits until the first is through the checks. If the first gives up, e.g. to ask about trust, the second makes the checks itself, so it never hears `starting` when nothing starts.
- **Errors of `agent.start`:** `mayRun` in `src/herdr.ts` tells the ones after which pi may still come up.
- **A workspace that is just closing:** `spawnPi` opens a new one when `tab.create` answers `workspace_not_found`, also for New session.
- **When it is linked:** the hub doesn't announce it, so the computer asks every second which sessions are open.
- Names: `registerHerdrNames` handles a pi that starts with a named session. But herdr refuses to rename an agent that it is still starting (`agent_launch_pending`, about 4 seconds), so `nameHerdrPane` tries again.

## Testing
- **Unit:** the arguments in `test/herdr.test.ts`, beside "a new session opens a tab …".
- **Bridge:** in `test/extension.test.ts` with the fake herdr socket, as "a new session in a folder pi doesn't know asks on the phone first": every row of the table above, a repeat, two requests at once, one during a slow start, and a retry after a failure.
- **Once with a real herdr and a real pi:** resume a prepared session file, and one in an untrusted folder. Opening a session needs no model, so this works without a sign-in. Note the versions in this story.

**Done on 2027-01-01** with herdr 0.9.5 and pi 1.12.0, and again with pi 1.1.0, asked through the real bridge by the test phone:
- A named session opened in its folder with its ID and conversation. Tab and agent got its name. Of two requests at once one started, and the other got `{ starting: true }`. Afterwards the answer was `{ open }`. Closed from the phone, it could be resumed again.
- An untrusted folder: the question, and no new tab. Then "once" and "no" each opened the session.
- `agent.start` answers at once, before pi is ready, also when pi then crashes. Then the session counts as starting for the minute.
- Resumed right after its pi had gone, a session once failed with "workspace w4 not found": herdr was still closing the old tab. Since the review Pilark opens a new workspace then. That fallback is tested with the fake herdr; the real one answers `workspace_not_found` for an unknown workspace.

## Out of scope
- Resuming without herdr, in another folder, or as a fork.
- The phone (04, 05).
