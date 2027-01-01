# 05: Resume from the phone

**Epic:** [0006 Resume closed sessions](README.md)
**Owner:** Claude
**Status:** Done
**Depends on:** 03, 04
**Size:** M — little new code, but many things can change between the tap and the running session; also the docs

## User story
As a user on my phone, I want to tap a closed session and go on where I left off, so that closing a session is never final.

## Description
A tap on a row resumes that session.

1. The row says "Starting pi…" with a spinner, and the other rows are disabled.
2. If pi doesn't know yet whether to trust the folder, the sheet shows the shared question "Trust this folder?" in place of the list. **Back** returns to the list, with search and place as they were.
3. When herdr has started pi, the sheet closes with the toast "Starting pi…", and the phone opens the session when a pi with its ID arrives.
4. The session opens at its end, with its conversation, like any other.

**What else can happen**

| Case | What you see |
|---|---|
| The session is open by now | The phone goes to it. Nothing starts |
| The session or its folder is gone | The reason as a toast. The list loads again |
| The shell in the new tab is busy | The reason as a toast. The session can be tapped again |
| You close the sheet before the answer | pi still starts, and the phone opens the session. If trust is missing, a toast says that nothing started |
| It is starting already, also from another phone | The phone waits for it, as after its own start |
| The connection drops before the answer | The phone goes on waiting, and opens the session once it is there, also if it arrived during the gap. After two minutes it stops waiting. A repeated tap doesn't start a second pi |

**Wording:** the app says in two places that `/resume` opens a closed session (`close.ts`). Where the phone can resume it, it says "Resume in the session list opens it again." That needs a computer with the feature and a pi in herdr that is still there afterwards. A last pi in herdr counts, because it stays open. Elsewhere the old words stay.

## Acceptance criteria
- [x] Given a closed session, when tapping it, then pi starts and the phone shows the session with its earlier messages.
- [ ] Given you send a message in it, then pi answers with the earlier conversation as context. (Needs a real model: checked in 06, T1.)
- [x] Given a default model chosen on the phone, then the resumed session keeps its own model.
- [x] Given an untrusted folder, then nothing starts before you answer, and each answer does what it does in New session.
- [x] Given Back from that question, then the list is as you left it.
- [x] Given the session was opened elsewhere meanwhile, then the phone goes to it, and no second pi starts.
- [x] Given two quick taps, then one pi starts.
- [x] Given the connection drops after the tap, when it is back, then the phone opens the resumed session, whether it arrived during the gap or arrives later.
- [x] Given the computer answers with an error, then the phone stops waiting.
- [x] Given a start that fails, then the reason shows, and another tap works.
- [x] Given you change to another session while pi starts, then the phone still opens the resumed one, as New session does.
- [x] Given you close a session from the phone, then the text in its sheet names a way back that works on that computer, also when the only pi in herdr closes and another one stays.
- [x] README and `docs/ui.md` describe Resume, and there is a changeset.

## Technical notes
- `ClosedSessions.svelte` (04), `TrustQuestion.svelte` and the start function (03).
- The request goes to the pi that gave the list, because only it is sure to know the session's folder. If it has left, the list loads again from another one; that one reads its files itself if it doesn't know the session yet.
- **Waiting for a session ID:** the sessions store has `spawning` for a spawn ID; add the session ID beside it. `arrived` in `web/src/lib/transcript/transcript.svelte.ts` runs only for info events, so also look through the sessions that come with a resync. `connection.call` marks an error that the computer gave with `answered`: that one ends the waiting, a lost connection doesn't. Errors from before anything was sent are marked `unsent` in `fleet.ts` and end it too, unless an earlier tap may have started the session (`mayHaveArrived`). The hub's own "link closed" and "… timed out" count as a lost connection: the pi that carried the request is gone, but herdr may go on. `resuming` in the sessions store holds the ID, with the two-minute limit. Looking through a resync also finds a **New session** that started during the gap.
- `{ open: agent }`: `transcript.openAgent(agent)`, if the phone knows it already. Otherwise, and for `{ starting: true }`, wait for the session's ID.
- After each `await`, check `sheet.isOpen` and that the computer is still the chosen one (`AGENTS.md`, "Stale views").
- `closeText` in `close.ts` needs to know whether that computer has the feature, and whether a pi in herdr remains. `test/session-list.test.ts` checks the present words.
- **Fixture:** `resume` starts a fake session with items, as `spawn` does, with the ID of the closed one. One session in an untrusted folder, one that fails once, one that is open by then, one that is starting already. `closed taken` has the next one open in a pi the phone knows; `closed slow` holds a start.
- **README:** "Start sessions from the phone" in the section herdr, the list under "On the phone", and the sentence that other remotes show closed sessions, which stays true: Pilark resumes them, but doesn't show them without starting pi.
- **Changeset:** minor. It says that the computer's Pilark must be updated and pi restarted, and that herdr is needed.

## Testing
- **`live.mjs`:** a new scenario `resuming` with the cases in the table above, the trust question with Back and two quick taps; `resumingLost` has the lost connection, with the session arriving during the gap, also when the gap can't be replayed, and after it, and the two minutes. `resumingLeft`: the session leaves while its question is open, and the pi that carries the request quits.
- **Shots:** in `app`: the row while it starts, and the trust question.
- **Unit:** the changed words in `test/session-list.test.ts`, with the last pi, the only one in herdr, and an older computer.
- Run `check`, `live`, `sw` and the shots of `app` and `machines` with `--width 390,320` once at the end.

## Out of scope
- Undo after closing, resuming by voice, and computers without herdr.
