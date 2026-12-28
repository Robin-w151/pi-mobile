# 05: Coloured code in Markdown documents

**Epic:** [0004 Text files and coloured code in the document viewer](README.md)
**Owner:** Claude
**Status:** Done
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
- The limit of 150 KB (150,000 characters, as in story 03) applies to all blocks of a document together. Blocks beyond it stay plain.

## Acceptance criteria
- [x] Given a document with blocks in `python`, `ts` and `sh`, when opened, then all three are coloured.
- [x] Given a block without a language and one with `mermaid`, then both stay plain.
- [x] Given a fence such as ```` ```"><img src=x onerror=alert(1)> ````, then no element comes from it.
- [x] Given a block nested in a list, then it is coloured too.
- [x] Given a block that was scrolled sideways, when its colours arrive, then it stays there.
- [x] Given a message in the chat with a code block, then its HTML is the same as before.

## Technical notes
- `blocks` in `web/src/lib/shared/markdown/md.ts` takes the first word after the fence and writes it, escaped, as an attribute of `<pre>`, e.g. `data-lang`. Only `doc()` does that; `chat()` stays unchanged.
- `scrollable.ts` matches `<pre\b`, so an attribute doesn't disturb it.
- `Markdown.svelte` is used by the chat, so documents have a component of their own, `web/src/lib/documents/Formatted.svelte`: messages pay nothing for the colours. It asks for one block after the other, so that a document you leave doesn't keep the worker from the next file. A block that gets no answer stays plain, and the others go on. Only when there is no worker does the rest stay plain until the document is drawn again: asking for each would start a missing worker as often. `highlight` tells the two apart: `undefined` and `null`. The limit of 12,500 coloured pieces (story 03) is for all blocks together, too.
- The limit counts the blocks of a known language only, from the first on; the block that passes it and all after it stay plain.
- `Source.svelte` shares with it the part that waits for the selection: `whenUnselected` in `unselected.svelte.ts`.

## Testing
- **Unit** in `test/md.test.ts`: the attribute, escaping, tildes, nested blocks, and that `chat()` writes none.
- **`live.mjs`:** colours in a document while it changes on disk, and with a selection.
- **Shots:** the plan in the fixture has a Python block already, so the pictures of documents change. Look at them in both themes.
- `docs/ui.md` §4 (Text). A minor changeset.

## Out of scope
- Colours in the chat, in drafts and in diffs.
