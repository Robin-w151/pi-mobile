# 05: Resume from the phone

**Epic:** [0006 Resume closed sessions](README.md)
**Owner:** Claude
**Status:** Todo
**Depends on:** 03, 04
**Size:** M — little new code, but many things can change between the tap and the running session; also the docs

## User story
As a user on my phone, I want to tap a closed session and go on where I left off, so that closing a session is never final.

## Description
A tap on a row resumes that session.

1. The row says "Starting pi…" with a spinner, and the other rows are disabled.
2. If pi doesn't know yet whether to trust the folder, the sheet shows the shared question "Trust this folder?" in place of the list. **Back** returns to the list, with search and place as they were.
3. When herdr has started pi, the sheet closes with the toast "Starting pi…", and the phone opens the session when it arrives.
4. The session opens at its end, with its conversation, like any other.

**What else can happen**

| Case | What you see |
|---|---|
| The session is open by now | The phone goes to it. Nothing starts |
| The session or its folder is gone | The reason as a toast. The list loads again |
| The shell in the new tab is busy | The reason as a toast. The session can be tapped again |
| You close the sheet before the answer | pi still starts, and the phone opens the session. If trust is missing, a toast says that nothing started |
| The connection drops during the start | As in New session. A repeated tap doesn't start a second pi |

**Wording:** the app says in two places that `/resume` opens a closed session (`close.ts`). Where the phone can resume it, it says "Resume in the session list opens it again." Elsewhere the old words stay.

## Acceptance criteria
- [ ] Given a closed session, when tapping it, then pi starts and the phone shows the session with its earlier messages.
- [ ] Given you send a message in it, then pi answers with the earlier conversation as context.
- [ ] Given a default model chosen on the phone, then the resumed session keeps its own model.
- [ ] Given an untrusted folder, then nothing starts before you answer, and each answer does what it does in New session.
- [ ] Given Back from that question, then the list is as you left it.
- [ ] Given the session was opened elsewhere meanwhile, then the phone goes to it, and no second pi starts.
- [ ] Given two quick taps, then one pi starts.
- [ ] Given a start that fails, then the reason shows, and another tap works.
- [ ] Given you change to another session while pi starts, then the phone still opens the resumed one, as New session does.
- [ ] Given you close a session from the phone, then the text in its sheet names a way back that works on that computer.
- [ ] README and `docs/ui.md` describe Resume, and there is a changeset.

## Technical notes
- `ClosedSessions.svelte` (04), `TrustQuestion.svelte` and the start function (03).
- The request goes to the pi that gave the list, or to another one in herdr on that computer if it has left.
- `{ open: agent }`: `transcript.openAgent(agent)`, if the phone knows it already. Otherwise wait for its info, as for a spawn.
- After each `await`, check `sheet.isOpen` and that the computer is still the chosen one (`AGENTS.md`, "Stale views").
- `closeText` in `close.ts` needs to know whether that computer has the feature. `test/session-list.test.ts` checks the present words.
- **Fixture:** `resume` starts a fake session with items, as `spawn` does, with the spawn ID. One session in an untrusted folder, one that fails once, one that is open by then.
- **README:** "Start sessions from the phone" in the section herdr, the list under "On the phone", and the sentence that other remotes show closed sessions, which stays true: Pilark resumes them, but doesn't show them without starting pi.
- **Changeset:** minor. It says that the computer's Pilark must be updated and pi restarted, and that herdr is needed.

## Testing
- **`live.mjs`:** a new scenario `resuming` with every case in the table above, the trust question with Back, and two quick taps.
- **Shots:** in `app`: the row while it starts, and the trust question.
- **Unit:** the changed words in `test/session-list.test.ts`.
- Run `check`, `live`, `sw` and the shots of `app` and `machines` once at the end.

## Out of scope
- Undo after closing, resuming by voice, and computers without herdr.
