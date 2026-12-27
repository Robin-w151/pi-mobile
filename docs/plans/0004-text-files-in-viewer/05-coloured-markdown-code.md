# 05: Coloured code in Markdown documents

**Epic:** [0004 Text files and coloured code in the document viewer](README.md)
**Owner:** Claude
**Status:** Todo
**Depends on:** 03
**Size:** S — reuses the highlighter and the rules of story 03

## User story
As a user reading a plan, I want its code examples coloured, so that they are as easy to read as source files.

## Description
- A fenced code block that names a known language is coloured, e.g. ```` ```python ````. Extra words after the language are ignored.
- Blocks without a language, with an unknown one, indented blocks and the front matter stay plain.
- The document shows at once, and the blocks get their colours when the worker has answered. All rules of story 03 apply: nothing moves, a selection stays, old answers are dropped.
- A selection keeps only the blocks it touches from being coloured. The others don't wait.
- Blocks keep their sideways scroll position and stay reachable by keyboard.
- The limit of 200 KB (200,000 characters, as in story 03) applies to all blocks of a document together. Blocks beyond it stay plain.

## Acceptance criteria
- [ ] Given a document with blocks in `python`, `ts` and `sh`, when opened, then all three are coloured.
- [ ] Given a block without a language and one with `mermaid`, then both stay plain.
- [ ] Given a fence such as ```` ```"><img src=x onerror=alert(1)> ````, then no element comes from it.
- [ ] Given a block nested in a list, then it is coloured too.
- [ ] Given a block that was scrolled sideways, when its colours arrive, then it stays there.
- [ ] Given a message in the chat with a code block, then its HTML is the same as before.

## Technical notes
- `blocks` in `web/src/lib/shared/markdown/md.ts` takes the first word after the fence and writes it, escaped, as an attribute of `<pre>`, e.g. `data-lang`. Only `doc()` does that; `chat()` stays unchanged.
- `scrollable.ts` matches `<pre\b`, so an attribute doesn't disturb it.
- `Markdown.svelte` is also used by the chat. Colour the blocks in `Document.svelte` or a component of its own in `documents/`, so messages pay nothing for it.
- Share the part that swaps the text and waits for the selection with `Source.svelte`.

## Testing
- **Unit** in `test/md.test.ts`: the attribute, escaping, tildes, nested blocks, and that `chat()` writes none.
- **`live.mjs`:** colours in a document while it changes on disk, and with a selection.
- **Shots:** the plan in the fixture has a Python block already, so the pictures of documents change. Look at them in both themes.
- `docs/ui.md` §4 (Text). A minor changeset.

## Out of scope
- Colours in the chat, in drafts and in diffs.
