# 01: List closed sessions on the computer

**Epic:** [0006 Resume closed sessions](README.md)
**Owner:** Claude
**Status:** Todo
**Depends on:** –
**Size:** M — a new module, a new request and a change in the hub; stopping pi's reader early needs care

## User story
As a phone app, I want to ask a computer for its closed pi sessions, so that the user can choose one. Unblocks stories 02 and 04.

## Description
The bridge answers a new request, `closedSessions`, with the pi sessions of its computer that no linked pi has open.

Each entry has:

| Field | Meaning |
|---|---|
| `id` | The session's ID |
| `name` | The name you gave it, if any |
| `task` | First line of the first prompt, at most 100 characters, as in `AgentInfo`. A prompt that is only files goes by the first file's name |
| `cwd` | Its folder |
| `active` | Last message (ms) |
| `messages` | How many messages it has |
| `missing` | `true` when its folder no longer exists |

- At most 100 entries, the latest activity first. `more: true` says that there are older ones.
- Sessions without a message, and old ones without a folder, are left out.
- The answer never has the file's path or the text of messages beyond `task`.
- Sessions of a custom session folder (`--session-dir`, `PI_CODING_AGENT_SESSION_DIR`, `sessionDir` in the settings) are found when the pi that answers uses it.
- **Which sessions are open:** the hub knows the session ID of each linked pi. If the hub can't say, the request fails. It never lists an open session as closed.

## Acceptance criteria
- [ ] Given three sessions on disk and one open in a linked pi, when the phone asks, then it gets the other two, the latest first.
- [ ] Given a session open in another linked pi, not the one that answers, then it isn't in the list.
- [ ] Given a pi that did `/new`, `/resume` or `/close` as the last one, then its earlier session is in the list and its present one is not.
- [ ] Given a named and an unnamed session, then `name` is set only for the first, and `task` for both.
- [ ] Given a first prompt with attached files, then `task` is the message's own words, without the files' paths.
- [ ] Given a session whose folder was deleted, then it has `missing: true`.
- [ ] Given 150 closed sessions, then the answer has the 100 latest and `more: true`.
- [ ] Given a broken session file, then the others are listed.
- [ ] Given no sessions folder, then the list is empty, without an error.
- [ ] Given a hub that doesn't know the new answer (older Pilark), then open sessions are still left out.
- [ ] Given two requests at once, then the files are read once.
- [ ] No answer contains a path to a session file.

## Technical notes
- New `src/closed-sessions.ts`. Import pi only when needed, as `loadPi` in `src/project-trust.ts` does, because Pilark's other entry points run without pi.
- **Reading:** `SessionManager.listAll(onProgress, signal)` reads the most recently changed files first and passes the sessions so far with `onProgress`, every 100 files. When enough closed ones are there, stop it with the signal and use those. Stopping makes `listAll` throw: that is not an error. With a custom folder, `listAll(dir, …)` goes by file name, so let it finish.
- "Enough" counts after leaving out the open and empty ones.
- **Custom folder:** the session manager in `ctx` is pi's full one, though its type is the read-only one. `usesDefaultSessionDir()` says whether `getSessionDir()` is custom. Both exist since pi 1.1.0 at least; without the first, use the default folder.
- **Open sessions:** extend the hub's answer to `agents` (`agentRequest` in `src/hub.ts`) with the session IDs. With an older hub, fall back to `status`, as `othersOnHub` in `src/close.ts` does.
- Keep the map from ID to path in the module for story 02. It never leaves the computer.
- `splitAttachedFiles` and the cut of `task` are in `src/protocol.ts` and `info()` in `src/bridge.ts`: share the cut, don't copy it. The wire type `ClosedSession` goes in `src/protocol.ts`.
- `closedSessions` changes nothing, so it does **not** go into `ACTIONS`.

## Testing
- **Unit:** new `test/closed-sessions.test.ts` with session files in a temporary `PI_CODING_AGENT_DIR` (see `test/trust.test.ts`): order, limit, empty, broken and missing ones, a custom folder.
- **Bridge:** `test/extension.test.ts`, asked through the test phone. **Hub:** the new answer to `agents` in `test/hub.test.ts`.
- Time it once with a few hundred large sessions. In the trial 500 sessions with 530 MB took 0.4 s for the first 100.

## Out of scope
- Starting a session (02), and anything on the phone (04, 05).
