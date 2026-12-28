# Epic 0004: Text files and coloured code in the document viewer

**Status:** In progress
**Created:** 2026-12-27

## Summary
The document viewer opens only Markdown. After this epic it opens every text file pi wrote or edited in a session: source code, configuration, logs and plain text. Source code is coloured for common languages, in files and in the code blocks of Markdown documents. So you can review what pi built from your phone, not only what it planned.

## Goals
- G1: Every text file that pi's write and edit tools name can be opened from its step and from the list **Files** (today **Documents**), in the sheet and in the pane.
- G2: Source files are coloured by language, in light and dark, with readable contrast.
- G3: Code blocks in Markdown documents are coloured when they name their language.
- G4: Reading stays smooth. Colouring never blocks the page, moves the text or drops your selection, and the longest files (500 KB), source and Markdown, can be scrolled without stutter.
- G5: A file is easy to find among many: the list can be sorted and searched like the session list.
- G6: The phone still names a tool call, never a path, so it can't open anything pi didn't write or edit in the session.

## Non-goals
- Colours in large files: over 150 KB, a file is shown plain.
- Files changed by shell commands, or named only inside a patch text: the computer doesn't know about them, as today.
- Files pi only read, a file browser, or any other file on the computer.
- Editing files, or showing what changed (the step's diff does that).
- Colours in the chat: messages, diffs and tool output stay as they are.
- Line numbers, search in the text of files, folding, and a switch for wrapping lines.
- Images, PDFs and other binary files.
- Text in other encodings than UTF-8.

## Background & context
- **Only the file name's ending limits it.** `documentPaths` in `src/documents.ts` keeps paths that match `MARKDOWN`. `readDocument` already reads any file, cuts it at 500 KB (`DOCUMENT_MAX`) and refuses binary content (a NUL byte).
- **The step's Open button** comes from `docs` in its block, which `src/protocol.ts` counts with `documentPaths`. It is drawn by `web/src/lib/transcript/tools/DocumentStep.svelte`.
- **The reader** is `web/src/lib/documents/Document.svelte`. It always draws with `Markdown.svelte` and `doc()` of `web/src/lib/shared/markdown/md.ts`. `Reader` (`reader.svelte.ts`) finds the text by the class `.md`.
- **`md.ts` drops the language of a code block** (```` ```python ````).
- **One bundle:** `vite.config.js` sets `bundleStrategy: "single"`, so an open page never needs a file of an older build. The hub serves files uncompressed (`serveStatic` in `src/hub.ts`).
- **Decided with the user on 2026-12-27:** the list gets sorting and search like the session list; highlight.js; only files pi wrote or edited; colours in files and in Markdown documents, not in the chat; source code scrolls sideways, plain text wraps; files over 150 KB stay plain (first 200 KB; lowered after measuring in story 03); long Markdown documents scroll as smoothly as long source files; the app says "Files" instead of "Documents".

### Measured on 2026-12-27
Bundled with esbuild, run on this repository's source in Node 22. "Phone" is headless Chrome with the processor slowed down 4 times. A real iPhone was not measured.

| Library | Minified / gzip | Languages | TypeScript, 50 / 500 KB |
|---|---|---|---|
| **highlight.js 11.13** | 150 / 43 KB | 29 | 22–43 / ~230 ms |
| Shiki 4.8, JavaScript engine | 930 / 159 KB<br>2.8 MB / 355 KB | 12<br>35 | 82–96 / ~890 ms (first run ~1.4 s) |
| Prism 1.30 | 87 / 29 KB | 32 | 23–35 / ~260 ms |
| Lezer | 584 / 203 KB | 12 | 29–58 / ~140 ms |

| 500 KB of TypeScript, "phone" | Time |
|---|---|
| highlight.js | ~800 ms |
| Draw plain text / coloured text in one `<pre>` | ~190 / ~830 ms |
| `placeOf` (`shared/place.ts`), plain / coloured | ~550 / ~600 ms, up to every 100 ms while you scroll |
| `placeOf` with one element per line | ~5000 ms |

- **A dynamic `import()` doesn't split the bundle:** in a trial build it was put into the one script.
- **A Web Worker does:** `new Worker(new URL("…", import.meta.url), { type: "module" })` became its own file in `_app/immutable/workers/`, and it ran in Chrome under the hub's content security policy.

## Proposed approach
- **The computer** (`src/documents.ts`) lists every file a write or edit names, except those whose ending says they are binary (images, archives, fonts and so on). Everything else in the protocol stays.
- **The app decides how to show a file by its name** (`documents/kind.ts`): Markdown as today, plain text wrapping, everything else as source that scrolls sideways. An unknown ending is source without colours.
- **Source is one `<pre>` with one text**, not an element per line: that is what stays fast, and what selecting, Cite and your place already work with.
- **Colours come later.** The plain text shows at once. A worker with highlight.js answers with HTML, which then replaces the plain text. The characters are the same, so your place stays. If the worker fails or takes too long, the text stays plain.
- **The app calls them files,** as "document" doesn't fit source code. Code, requests between phone and computer, and stored settings keep their names (story 07).
- **The worker starts when the first code is shown**, so the app starts as fast as today.
- **Colours are tokens** in `app.css` for light and dark, checked by axe like all others.

**Alternatives considered**
- **Colouring on the computer** needs no library in the app, but an older pi would send no colours, and Markdown code blocks would need a second way.
- **highlight.js in the main bundle** is simpler, but makes it a third larger, and a long file freezes a phone for about a second.
- **The CSS Custom Highlight API** colours without changing elements, but its speed with 40 000 ranges is unknown, and it needs iOS 17.2 while the app supports 17.0.

## Stories
| # | Story | Owner | Size | Depends on | Status |
|---|-------|-------|------|------------|--------|
| 01 | [Open every text file](01-open-text-files.md) | Claude | M | – | Done |
| 02 | [Highlighter in a worker](02-highlighter-worker.md) | Claude | M | – | Done |
| 03 | [Coloured source files](03-coloured-source.md) | Claude | M | 01, 02 | Done |
| 04 | [Smooth scrolling in long files](04-smooth-long-files.md) | Claude | M | 03 | Done |
| 05 | [Coloured code in Markdown documents](05-coloured-markdown-code.md) | Claude | S | 03 | Done |
| 06 | [Sort and search the files](06-sort-and-search-files.md) | Claude | M | 01 | Done |
| 07 | [Documents become Files](07-rename-to-files.md) | Claude | S | 06 | Done |
| 09 | [Every step in the test fixture has its own ID](09-unique-step-ids-in-fixture.md) (found in 08) | Claude | S | 04 | Done |
| 08 | [Final review and test](08-final-review-and-test.md) | Human | M | 04, 05, 07, 09 | In progress |

**Size overview:** 3×S, 6×M. Claude: 3×S, 5×M. Human: 1×M. No L stories. Largest risks: story 02, because the app has no worker of this kind yet, story 03, because the text is replaced while you read, and story 04, because what makes long files slow isn't measured yet and the chat uses the same code.

## Story order
```mermaid
flowchart TD
  S01["01 Open every text file - M"] --> S03["03 Coloured source files - M"]
  S02["02 Highlighter in a worker - M"] --> S03
  S03 --> S04["04 Smooth scrolling in long files - M"]
  S03 --> S05["05 Coloured code in Markdown documents - S"]
  S01 --> S06["06 Sort and search the files - M"]
  S06 --> S07["07 Documents become Files - S"]
  S04 --> S09["09 Unique step IDs in the fixture - S"]
  S09 --> S08
  S04 --> S08["08 Final review and test - M"]
  S05 --> S08
  S07 --> S08
  classDef claude fill:#e8f0fe,stroke:#4a6fd1,color:#1a1a1a
  classDef human fill:#fff4e5,stroke:#d18a00,color:#1a1a1a
  class S01,S02,S03,S04,S05,S06,S07,S09 claude
  class S08 human
```

## Risks & open questions
- **An older app with a newer pi.** The app comes from one hub, but can show sessions of other computers. If only the other computer is updated, the older app offers Open for source files and draws them as Markdown. It is harmless and ends with the update. The changeset says to update all computers.
- **Open on nearly every edit step.** Its button takes room in each row, and long sessions draw more of them. Story 01 measures that with `perf.mjs`.
- **After an update, an open page may not find its worker** any more, because the hub serves only the new files. Files then stay plain until the page reloads.
- **Safari is not covered by the automated tests.** Module workers, scrolling sideways and file names of downloads are checked on the iPhone in story 08.
- **Svelte and Vue have no language of their own** in highlight.js. They are coloured as HTML with JavaScript and CSS; blocks such as `{#if}` stay plain. Terraform stays plain.
- **Secrets:** a `.env` that pi wrote can now be opened. The phone gets the text pi wrote or changed in the step already, but the viewer shows the whole file.

## Assumptions
Not confirmed yet:
- **The list sorts by Recent, Name or Type,** and Recent is the default (story 06). The user asked for sorting and a filter like in the session list; Type takes the place of Status there.
- **HTML and SVG files show their source,** never the page or picture.

## Definition of done
- All stories done, including the final human checkpoint ([08 Final review and test](08-final-review-and-test.md)) passed and signed off by the user.
- CI is green: `check` and `shots`.
- `docs/ui.md`, `AGENTS.md` and `README.md` describe the new behaviour.
- Stories 01, 03, 04, 05, 06 and 07 have a changeset. The release itself is merging "Version Packages", as always.
