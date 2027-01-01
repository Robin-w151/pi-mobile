# Epic 0006: Resume closed sessions

**Status:** In progress
**Created:** 2027-01-01

## Summary
The phone shows only sessions whose pi is running. Once a session is closed, you need a terminal and pi's `/resume` to get back to it. After this epic the session list has **Resume**: it lists the closed pi sessions of a computer, and a tap opens one again in a new herdr tab, with its whole conversation, and shows it on the phone.

## Goals
- G1: On the phone you can see the closed pi sessions of each computer, the latest first, and find one by its name, first prompt or folder.
- G2: A tap resumes a session: pi starts in a new herdr tab, in the session's own folder, with its conversation, name and model, and the phone opens it.
- G3: Pilark never resumes a session that is open in a pi linked to the hub, because two pis would write to the same file.
- G4: What can't work says why, and never starts something else instead: a folder or session file that is gone, an untrusted folder, a pi or a Pilark that is too old.
- G5: The phone names a session by its ID, never by a path, so it can't make pi open any other file.

## Non-goals
- Agents other than pi, also those that herdr can run.
- Resuming without herdr. **New session** needs it too.
- Reading a closed session without starting pi, and searching the text of its messages.
- Deleting, renaming or forking closed sessions from the phone.
- Resuming by voice, and an "Undo" right after closing.
- Moving a session to another computer or folder.

## Background & context
**What Pilark does today**
- The phone's list is the hub's list of linked pis (`agents` in `src/hub.ts`). When a pi quits, its entry is gone.
- **Close** sends `/close` (`src/close.ts`): pi quits and its herdr tab closes. The last pi on a computer starts a new session instead. Either way the session stays on disk, as the app says ("/resume opens it", `web/src/lib/sessions/list/close.ts`).
- **New session** (`NewSession.svelte`) sends `spawn` to any pi in herdr on that computer. The bridge (`src/bridge.ts`) asks about trust, and `spawnPi` (`src/herdr.ts`) opens a tab and runs `agent.start`. The new pi echoes `PILARK_SPAWN`, and the phone opens the session that carries it (`arrived` in `transcript.svelte.ts`).

**What pi offers**
- Each session is a file, `~/.pi/agent/sessions/--<folder>--/<time>_<id>.jsonl`. Its first line has the ID and the folder.
- `SessionManager.listAll()`, which pi exports, gives ID, path, folder, name, first message, number of messages and last activity of every session. `/resume` uses it too.
- `pi --session <path>` opens a session in its own folder.

**Tried on 2027-01-01** with pi 1.12.0, without herdr:

| What | Result |
|---|---|
| `pi --session <absolute path> --remote` with `PILARK_SPAWN` set | Opens the session with its ID, name and all entries, in the session's folder. Pilark's `session_start` gets everything it needs. |
| `--session <id>` from another folder | pi asks in the terminal whether to fork. So Pilark must pass the path. |
| `--session` with a path that doesn't exist | pi silently starts a **new, empty** session. So Pilark must check the file first. |
| The session's folder is gone | pi asks in the terminal before the session starts, so the phone would see nothing. |
| The same file opened by two pis | Both open it without a warning, and both append to it. The entries become two branches. |
| The session's model isn't available | pi takes another model, and warns in the terminal. |
| `listAll()` on 500 sessions, 530 MB (pi 1.1.0, as installed in this repository) | 1.9 s in total. The 100 most recently changed files are there after 0.4 s. The event loop never waits longer than 7 ms. |

## Proposed approach
```
phone: Resume ─ closedSessions ─▶ a pi in herdr ─ listAll() minus the open ones ─▶ list
phone: tap ─ resume {id} ─▶ the same pi ─ checks ─▶ herdr tab: pi --session <path> --remote
phone ◀─ info with the session's ID ─ the resumed pi
```

- **Two new requests to the bridge**, `closedSessions` and `resume`, beside `spawn`. `resume` isn't a parameter of `spawn`, because an older pi would ignore it and start an empty session.
- **pi reads its own files.** Pilark uses pi's exported `SessionManager` and doesn't parse session files itself.
- **Open sessions** are those of the pis linked to the hub, by session ID. They are left out of the list, and checked again before a start.
- **The start is the one of New session:** trust question, herdr tab, waiting for the shell. Only the arguments differ, and the phone waits for the session's ID instead of a spawn ID. It knows that ID before the start, so it finds the session also when the answer got lost. pi restores the model, so the phone's default model isn't sent.
- **On the phone**, **Resume** stands beside **New session** and opens a list built like the session list. A tap resumes, without another question unless the folder needs trust.
- **A hub feature `resume`** shows the button only where it works.
- **All stories go on one feature branch,** merged after story 06. Story 04 alone would ship rows that do nothing.

**Alternatives considered**
- **Resume inside a running pi** with `ctx.switchSession()`, as `/resume` does. It works without herdr, but takes the place of the session that runs there. It could follow for computers without herdr.
- **Show closed sessions in the session list itself.** There can be hundreds, and the list is about who needs you now.
- **Remember only sessions closed from the phone.** It is quick to read, but misses sessions closed in the terminal or by a restart, which are the ones you miss most.

## Stories
| # | Story | Owner | Size | Depends on | Status |
|---|-------|-------|------|------------|--------|
| 01 | [List closed sessions on the computer](01-list-closed-sessions.md) | Claude | M | – | Done |
| 02 | [Resume a session in herdr](02-resume-in-herdr.md) | Claude | M | 01 | Done |
| 03 | [Shared trust question](03-shared-trust-question.md) | Claude | S | – | Done |
| 04 | [Browse closed sessions on the phone](04-browse-closed-sessions.md) | Claude | M | 02 | Done |
| 05 | [Resume from the phone](05-resume-from-phone.md) | Claude | M | 03, 04 | Done |
| 06 | [Final review and test](06-final-review-and-test.md) | Human | M | 05 | In progress |

**Size overview:** 1×S, 5×M. Claude: 1×S, 4×M. Human: 1×M. No L stories. Largest risks: story 02, because a wrong check can open a session twice or start an empty one, and story 05, because the list and the computer can change while you wait.

## Story order
```mermaid
flowchart LR
  S01["01 List closed sessions on the computer - M"] --> S02["02 Resume a session in herdr - M"]
  S02 --> S04["04 Browse closed sessions on the phone - M"]
  S03["03 Shared trust question - S"] --> S05["05 Resume from the phone - M"]
  S04 --> S05
  S05 --> S06["06 Final review and test - M"]
  classDef claude fill:#e8f0fe,stroke:#4a6fd1,color:#1a1a1a
  classDef human fill:#fff4e5,stroke:#d18a00,color:#1a1a1a
  class S01,S02,S03,S04,S05 claude
  class S06 human
```

## Risks & open questions
- **A pi that isn't shared is invisible.** After `/remote off`, or in a pi without Pilark, a session can be open without the hub knowing. It then shows as closed, and resuming it opens it twice. pi's own `/resume` has the same gap. Nothing gets lost, but the conversation splits into two branches (`/tree` shows both).
- **One-off runs fill places.** Runs such as `pi -p` save sessions too. They are listed (see Decisions), so many of them can push older sessions out of the 100.
- **Two phones at once.** Until a resumed pi is linked, only the pi that started it knows. Two phones that ask two different pis in the same few seconds could open a session twice. So could a second tap after the pi that carried the first one has quit.
- **Just after the hub moves.** When another pi takes over the hub, it knows only the pis that have linked again, which takes up to about 5 seconds. Until then an open session can look closed, and resuming it would open it twice.
- **Very large histories on slow computers.** Reading took 0.4 s here, but a small cloud box may need several seconds. The phone shows that it is loading.
- **herdr itself wasn't part of the trial.** Pilark already passes arguments to pi through `agent.start`; story 02 tries `--session` with a real herdr.

## Decisions
By the user on 2027-01-01:
- **Sessions hidden with `/remote off` are listed** once they are closed. A paired phone has full control already, so this opens no new access.
- **One-off runs such as `pi -p` are listed,** as in pi's own `/resume`.

## Assumptions
Not confirmed yet:
- **"Closed" means every pi session on the computer that isn't open now,** however it ended, also those that never were on the phone.
- **herdr is required,** as for New session.
- **The 100 most recent sessions** are enough. Older ones need `/resume` in the terminal.
- **The button says "Resume"** and stands beside New session.
- **A tap starts pi at once.** Nothing is lost by a wrong tap: close the session again.

## Definition of done
- All stories done, including the final human checkpoint ([06 Final review and test](06-final-review-and-test.md)) passed and signed off by the user.
- CI is green: `check` and `shots`.
- `README.md` and `docs/ui.md` describe the new behaviour.
- One minor changeset for the feature (story 05). The release itself is merging "Version Packages", as always.
