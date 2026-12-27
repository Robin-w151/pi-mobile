# 04: Smooth scrolling in long files

**Epic:** [0004 Text files and coloured code in the document viewer](README.md)
**Owner:** Claude
**Status:** Todo
**Depends on:** 03
**Size:** S — one module, but the chat uses it too

## User story
As a user scrolling through a long source file, I want it to follow my finger, so that reading code doesn't feel stuck.

## Description
While you scroll, `Reader` notes your place up to every 100 ms with `placeOf` (`web/src/lib/shared/place.ts`). In 500 KB of code in one `<pre>`, that took about 550 ms with the processor slowed down 4 times, plain or coloured. So a long file would stutter all the time.

The time grows with the length of the text. Likely causes, to be measured first:
- `topOf` asks for the box of one child after the other. Coloured code has tens of thousands of them.
- `placeOf` makes a string of everything before your place, only to get its length.
- The plain text is a single node, and it is slow too. So the search for the character, with many ranges over a long text, matters as well.

The place that is found must stay the same as today.

## Acceptance criteria
- [ ] Given 500 KB of plain source and 200 KB of coloured source, with the processor slowed down 4 times, then `placeOf` takes at most 50 ms at the start, middle and end.
- [ ] Given the same files, then going to a tab, moving the divider and turning to the sheet still land on the same line.
- [ ] Given a Markdown document or the chat, then the place is the same as before, and `perf.mjs` reports no more time for `open` and `long`, within its limit of 10 %.

## Technical notes
- In source, the children of the `<pre>` come one below the other, so a binary search by their lower edge finds the right one. That isn't true for every element, such as a table's cells: use it only where it holds.
- Lines in source don't wrap and are equally high. If a general solution isn't fast enough, the line at the top follows from the scroll position. Then keep a line instead of a character for source.
- If 50 ms can't be reached, note the place only once scrolling has paused, and say so in the epic. A window that changes during scrolling then goes back to the place before.
- `transcript/scroll/scroll.svelte.ts` uses `keep`, `moved` and `goBack` of the same module.

## Testing
- **`live.mjs`:** a scenario that opens a long source file with the processor slowed down, measures the longest pause while scrolling, and checks the place after each change of width. Follow `dividerSpeed`.
- **`test/ui/fixture.ts`:** a command `doc source` has pi write a source file of about 500 KB. The final test uses it too.
- Existing scenarios `splitChat`, `resizing`, `rotate` and `documentTabs` stay green.
- A patch changeset only if long Markdown documents get noticeably smoother too.

## Out of scope
- Drawing only the visible lines of a file.
