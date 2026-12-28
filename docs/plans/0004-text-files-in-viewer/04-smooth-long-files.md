# 04: Smooth scrolling in long files

**Epic:** [0004 Text files and coloured code in the document viewer](README.md)
**Owner:** Claude
**Status:** Done
**Depends on:** 03
**Size:** M — one module, but for two kinds of text, its cause isn't measured yet, and the chat uses it too

## User story
As a user scrolling through a long file, source or Markdown, I want it to follow my finger, so that reading doesn't feel stuck.

## Description
While you scroll, `Reader` notes your place up to every 100 ms with `placeOf` (`web/src/lib/shared/place.ts`). In 500 KB of code in one `<pre>`, that took about 550 ms with the processor slowed down 4 times, plain or coloured. So a long file would stutter all the time.

Long Markdown documents have the same problem today, perhaps a worse one: with 12 000 elements next to each other, `placeOf` took about 5 seconds. A real Markdown document wasn't measured. That comes first; `doc long` in the fixture makes one.

The time grows with the length of the text. Likely causes, to be measured first:
- `topOf` asks for the box of one child after the other. Coloured code has tens of thousands of them.
- `placeOf` finds the block by asking `intersectsNode` for each one in turn, which gets slow with thousands of blocks, as in Markdown.
- `placeOf` makes a string of everything before your place, only to get its length.
- The plain text is a single node, and it is slow too. So the search for the character, with many ranges over a long text, matters as well.

The place that is found must stay on the same line as today.

## Acceptance criteria
- [x] Given 500 KB of plain source, 150 KB of coloured source, and 500 KB of Markdown with thousands of paragraphs, with the processor slowed down 4 times, then `placeOf` takes at most 50 ms at the start, middle and end.
- [x] Given the same files, then going to a tab, moving the divider and turning to the sheet still land on the same line.
- [x] Given the chat, or a Markdown document with lists, tables, images and code, then the place is on the same line as before, and `perf.mjs` reports no more time for `open` and `long`, within its limit of 10 %.

## Technical notes
- The children of the `<pre>` in source, and the blocks of a Markdown document, come one below the other. So a binary search by their lower edge finds the right one. That isn't true for every element, such as a table's cells: use it only where it holds.
- Lines in source don't wrap and are equally high. If a general solution isn't fast enough, the line at the top follows from the scroll position. Then keep a line instead of a character for source.
- If 50 ms can't be reached for one of them, note the place only once scrolling has paused, and say so in the epic. A window that changes during scrolling then goes back to the place before.
- **Measured on 2026-12-27** with the processor slowed down 4 times, in headless Chrome. `placeOf` at the start, middle and end:

  | File | Before | After |
  |---|---|---|
  | `doc source`, 499 KB plain | 90 / 350 / 650 ms | 25 / 27 / 27 ms |
  | `src/long.ts`, 150,000 characters coloured, 12,300 elements | 10 / 100 / 180 ms | 1 / 9 / 3 ms |
  | `doc long`, 500 KB of Markdown, 16,100 blocks | 7 / 1,540 / 6,300 ms | 7 / 7 / 8 ms |

  The first call after opening a file is slower: up to 40 ms.
- **The causes:** in Markdown, `intersectsNode` for each block. In plain source, boxes of a range that starts at the first character, as Chrome puts them together from all their lines. In coloured source, the box of each element. Making the string before your place takes only a few milliseconds, so it stayed.
- **The search asks only a few,** where children come one below the other: the blocks of a document, lists, the rows of a table, and code. For a character it asks for the box of that one, not of all before it. Its time still grows with the number of lines.
- **Lines in plain source (found in the code review, 2026-12-28):** a file of 500 KB with one number per line took 110 to 190 ms. So for plain text that doesn't wrap, the line now follows from the scroll position (`lineAt` in `place.ts`), and only one box is asked for it. A place is still a character. `longFiles` has such a file.
- The fallback of noting the place only once scrolling has paused wasn't needed.
- `transcript/scroll/scroll.svelte.ts` uses `keep`, `moved` and `goBack` of the same module.

## Testing
- **`live.mjs`:** a scenario that opens a long source file and a long Markdown document with the processor slowed down, measures `placeOf` through the longest task while scrolling, and checks the place after each change of width. Follow `dividerSpeed`.
- **`test/ui/fixture.ts`:** a command `doc source` has pi write a source file of about 500 KB. The final test uses it too.
- Existing scenarios `splitChat`, `resizing`, `rotate` and `documentTabs` stay green.
- `AGENTS.md`, Testing: what the new scenario checks. A patch changeset: long documents scroll more smoothly.

## Out of scope
- Drawing only the visible lines of a file, and the time it takes to open a long one.
