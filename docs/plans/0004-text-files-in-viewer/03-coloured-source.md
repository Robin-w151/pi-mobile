# 03: Coloured source files

**Epic:** [0004 Text files and coloured code in the document viewer](README.md)
**Owner:** Claude
**Status:** Done
**Depends on:** 01, 02
**Size:** M — few files, but it replaces the text while someone reads or selects in it

## User story
As a user reading code on my phone, I want it coloured as in my editor, so that I see its structure at a glance.

## Description
- A source file shows at once as plain text. Its colours appear when the worker has answered.
- **Nothing moves:** the scroll position in both directions stays, as does the focus.
- **Text you have selected stays selected:** while the selection touches the text, the colours wait until it is gone.
- **Only the newest answer counts.** An answer for an older text, a tab that was left or a closed document is dropped.
- **Show latest** shows the new text plain, then coloured. Going back to a tab whose text hasn't changed shows its colours at once, without asking again.
- **Files over 150 KB stay plain,** as the user decided: more than 150,000 characters (`text.length`), and the worker isn't asked. Nothing in the view says so. Check that a file just under the limit is drawn with its colours in about 400 ms or less with the processor slowed down 4 times. If it takes longer, ask the user before lowering the limit further.
- Cite, Copy and Download give the plain text, exactly as before.

## Acceptance criteria
- [x] Given `app.ts`, `app.py`, `App.svelte`, `config.toml` and `Dockerfile`, when opened, then each is coloured.
- [x] Given a file with an unknown ending, then it is shown plain, without an error.
- [x] Given you scrolled down and sideways before the colours arrive, then the view doesn't move by a pixel when they do.
- [x] Given a selection in the text, when the answer arrives, then the selection and the Cite button stay, and the colours come after the selection is cleared.
- [x] Given two tabs, when switching before the first answer, then each shows its own text and colours.
- [x] Given pi changes the file while the worker is busy, then no colours of an old text appear on a new one.
- [x] Given the worker fails, then the file is readable, and there is no message.
- [x] Given a source file over 150 KB, then it opens and stays plain, and the worker gets no request. Given one just under it, then it is coloured.
- [x] The accessible text is the same with and without colours, and axe finds nothing in light and dark.

## Technical notes
- `web/src/lib/documents/Source.svelte` asks the highlighter for `reader.shown.text`. Check after the `await` that the text is still the one on screen (`AGENTS.md`, "Stale views").
- Keep the coloured HTML with the `Reader`, together with the text it belongs to, as it lives as long as the tab.
- `Reader` keeps the place as a character count in a block, so it stays true when spans replace the text. `showLatest` and `leave` need no change.
- `CiteDocument.svelte` observes the children of the body. If the `<pre>` stays and only what is in it changes, that keeps working.
- To test waiting and failing, `live.mjs` replaces `window.Worker` before the page loads, with one that delays its answers or fails. The app needs no hook, and `web/src/lib/shared/testing.ts` stays as it is.
- **Time to draw, measured on 2026-12-27** with the processor slowed down 4 times: 200,000 characters of this repository's TypeScript took about 510 ms from the answer to the drawn frame (median of 9, 460–650), and about 470 ms (440–610) once `highlight.ts` left out the spans without a colour. Nearly all of the rest is the browser's own work: the same HTML on an otherwise empty page took about 400 ms and 360 ms. That is more than the 400 ms aimed for. So the user lowered the limit from 200,000 to 150,000 characters on 2026-12-27. At 150,000, drawing took about 335 ms (280–433), and about 380 ms (334–443) for very dense code.
- **Pieces count, too (found in the code review, 2026-12-28):** 150,000 characters of JSON with many short records are 18,200 coloured pieces and took about 600 ms, minified JavaScript 28,700 and about 900 ms. So a file in more than 12,500 pieces stays plain as well (`PIECES_MAX` in `kind.ts`), about as many as the densest code measured above. The worker is asked for it once.

## Testing
- **`live.mjs`:** a scenario for place, selection, changing tabs, a change on disk and a failing worker, in pane and sheet.
- **Shots:** coloured source in light and dark at 390 px, and in `split`. Wait for the colours before the picture is taken, or it differs from run to run.
- **Unit:** what decides whether an answer still counts, if it is a function of its own.
- `docs/ui.md` §4, `README.md`, and in `AGENTS.md`, Testing, what the new scenario checks. A minor changeset.

## Out of scope
- Code blocks in Markdown (story 05), and the speed of scrolling (story 04).
