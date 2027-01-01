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
- Sessions of a custom session folder (`--session-dir`, `PI_CODING_AGENT_SESSION_DIR`, `sessionDir` in the settings) are listed together with those of the default folder, when the pi that answers uses one. A session in both is listed once.
- Sessions hidden with `/remote off` and one-off runs such as `pi -p` are listed like all others, once they are closed.
- **Which sessions are open:** the hub knows the session ID of each linked pi. If the hub can't say, the request fails. It never lists an open session as closed.

## Acceptance criteria
- [ ] Given three sessions on disk and one open in a linked pi, when the phone asks, then it gets the other two, the latest first.
- [ ] Given a session open in another linked pi, not the one that answers, then it isn't in the list.
- [ ] Given a pi that did `/new`, `/resume` or `/close` as the last one, then its earlier session is in the list and its present one is not.
- [ ] Given a named and an unnamed session, then `name` is set only for the first, and `task` for both.
- [ ] Given a first prompt with attached files, then `task` is the message's own words, without the files' paths.
- [ ] Given a session whose prompts have no text, such as only images, then `task` is absent.
- [ ] Given a pi with a custom session folder, then the closed sessions of that folder and of the default one are in its list.
- [ ] Given a session whose folder was deleted, then it has `missing: true`.
- [ ] Given 150 closed sessions, then the answer has the 100 latest and `more: true`.
- [ ] Given a broken session file, then the others are listed.
- [ ] Given no sessions folder, then the list is empty, without an error.
- [ ] Given a hub that doesn't know the new answer (older Pilark), then open sessions are still left out.
- [ ] Given neither `agents` nor `status` says which sessions are open, then the request fails.
- [ ] Given two requests at once, then the files are read once.
- [ ] No answer contains a path to a session file.

## Technical notes
- New `src/closed-sessions.ts`. Import pi only when needed, as `loadPi` in `src/project-trust.ts` does, because Pilark's other entry points run without pi.
- **Reading:** `SessionManager.listAll(onProgress, signal)` reads the most recently changed files first and passes the sessions so far with `onProgress`, every 100 files. When enough closed ones are there, stop it with the signal and use those. Stopping makes `listAll` throw: that is not an error. A custom folder needs a second call, `listAll(dir, …)`. It goes by file name, so let it finish. Then merge the two by ID.
- pi gives "(no messages)" as the first message when no prompt has text: leave `task` out then.
- "Enough" counts after leaving out the open and empty ones.
- **Custom folder:** the session manager in `ctx` is pi's full one, though its type is the read-only one. `usesDefaultSessionDir()` says whether `getSessionDir()` is custom. Both exist since pi 1.1.0 at least; without the first, use the default folder.
- **Open sessions:** extend the hub's answer to `agents` (`agentRequest` in `src/hub.ts`) with `sessions`, a map from session ID to agent. Story 02 needs the agent too. An older hub answers `agents` without an error, but without that field: then ask `status`, which has each pi's info. Falling back only on an error, as `othersOnHub` in `src/close.ts` does, isn't enough. Never read a missing field as "nothing is open".
- Keep the map from ID to path in the module for story 02. It never leaves the computer.
- `splitAttachedFiles` and the cut of `task` are in `src/protocol.ts` and `info()` in `src/bridge.ts`: share the cut, don't copy it. The wire type `ClosedSession` goes in `src/protocol.ts`.
- `closedSessions` changes nothing, so it does **not** go into `ACTIONS`.

## Testing
- **Unit:** new `test/closed-sessions.test.ts` with session files in a temporary `PI_CODING_AGENT_DIR` (see `test/trust.test.ts`): order, limit, empty, broken and missing ones, no text, a custom folder beside the default one.
- **Bridge:** `test/extension.test.ts`, asked through the test phone. Also a hub whose `agents` has no `sessions`. **Hub:** the new answer to `agents` in `test/hub.test.ts`.
- Time it once with a few hundred large sessions. In the trial 500 sessions with 530 MB took 0.4 s for the first 100.

## Out of scope
- Starting a session (02), and anything on the phone (04, 05).
