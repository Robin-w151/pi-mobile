# 07: Streaming and running tools

**Epic:** [0002 Move the UI to Svelte](README.md)
**Owner:** Claude
**Status:** Todo
**Depends on:** 06
**Size:** L — the highest risk of the epic: many updates a second while you read, select and scroll

## User story
As the user, I want to read, select and scroll while pi is still writing, without anything jumping or closing.

## Description
Move the live part of the transcript: `scheduleStreamRender`, `renderStream`, `toolStart`, `toolUpdate`, `toolEnd`, `renderCompacting` and the live area. It goes in `web/src/lib/transcript/live/`.

Keep today's method, which works:
- Updates are collected for 80 ms.
- Only blocks whose text grew are drawn again.
- Thinking is plain text that is only added to, and only while it is open.
- When the message is finished, it becomes a normal transcript item, and what was open stays open.

## Acceptance criteria
- [ ] Given a streaming answer with several blocks, when text is selected in a finished block, then the selection stays while the last block grows.
- [ ] Given an open thinking block that streams, when text arrives, then it stays open, and it is still open in the finished message.
- [ ] Given a collapsed thinking block, when it streams, then nothing is drawn for it.
- [ ] Given a running tool that you opened, when its output grows or it ends, then it stays open.
- [ ] Given a reset or session switch during streaming, when it happens, then the live area is empty and later events of the old message are ignored.
- [ ] Given you open a session that is already streaming, when it loads, then the text so far shows and continues.
- [ ] Given the `think` scenario of the fixture, when measured before and after, then the time spent in scripts isn't more than 10 % higher.
- [ ] The comparison shows no unlisted changes.

## Technical notes
- Update the growing block through a Svelte action or attachment that changes the element directly. Don't pass each new text through a `$state` field.
- Items move from live to finished. If both use the same key and component, the element survives. This is the cleanest way to keep open sections and selections.
- Measure with Chrome's performance trace through `puppeteer-core`, and note both numbers in the pull request.

## Testing
- Browser tests for the first four criteria, with the fixture's `work`, `think` and `done`.
- Shots `app`, with `--reduced`.

## Out of scope
- Changing how text is grouped or how often it updates.
