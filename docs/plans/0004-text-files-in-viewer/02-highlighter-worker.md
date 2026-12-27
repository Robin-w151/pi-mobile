# 02: Highlighter in a worker

**Epic:** [0004 Text files and coloured code in the document viewer](README.md)
**Owner:** Claude
**Status:** Todo
**Depends on:** –
**Size:** M — little code, but the first Web Worker in the build, a new library and new colour tokens

## User story
Technical enabler: a function that turns code into coloured HTML without blocking the page. It unblocks stories 03 and 05.

## Description
- **Input:** the code and its language. **Output:** HTML with the same characters, or nothing when it can't be coloured.
- **Languages**, the 29 that were measured: TypeScript, JavaScript, JSON, CSS, SCSS, HTML/XML, Python, Go, Rust, Java, Kotlin, Swift, C, C++, C#, PHP, Ruby, Bash, YAML, INI/TOML, SQL, Dockerfile, diff, Lua, Makefile, Dart, GraphQL, PowerShell and Markdown.
- **From a file name to a language:** by ending (`.tsx`, `.mjs`, `.yml`, `.h`, …) or whole name (`Dockerfile`, `Makefile`, `.bashrc`, `.env`). `.svelte` and `.vue` use HTML, `.toml` uses INI.
- **From a code block to a language:** by the word after the fence (`ts`, `sh`, `python`, …), case ignored.
- Never guess the language from the text: it is slow and often wrong.
- **The worker starts with the first request** and stays for later ones.
- **The worker says when it is ready.** The hub sends it uncompressed, so loading it can take a while on a slow connection. If it isn't ready after 30 seconds, the requests that wait get nothing.
- **An answer that takes longer than 5 seconds** ends the worker, and that request gets nothing. The time counts from the moment the worker starts on the request, not while it loads or works on another one. Other requests that wait are asked again in a new worker.
- **If the worker can't start**, the requests that wait get nothing, and the next request tries again. No error reaches the user or the console handler of the tests in normal use.
- **Colours:** one set of tokens for comments, keywords, strings, numbers and constants, names of functions and types, and attributes and tags, for light and dark. Added and removed lines of a diff use `--add-ink` and `--del-ink`.

## Acceptance criteria
- [ ] Given TypeScript code, when highlighted, then the answer has `hljs-` spans, and its text equals the input.
- [ ] Given code with `<img src=x onerror=alert(1)>`, then the answer holds it only escaped, for each language.
- [ ] Given an unknown language, then the answer is nothing, and no worker starts.
- [ ] Given a worker that never answers, then after 5 seconds the request gets nothing, and the next one works.
- [ ] Given a worker that takes 10 seconds to load, then the request that waits still gets its colours.
- [ ] Given a worker that failed to load, then the next request starts a new one.
- [ ] Given a build, then highlight.js is only in the worker's file, the main script grows by less than 5 KB, and the worker's file is under 200 KB.
- [ ] Given the hub's content security policy as it is now, then the worker runs.
- [ ] Given the app was loaded once and is offline, then the worker still starts.
- [ ] Every colour has a contrast of at least 4.5:1 on `--surface` and `--code-bg`, in light and dark.
- [ ] `npm pack` contains the worker and the licence of highlight.js.

## Technical notes
- New folder `web/src/lib/shared/highlight/`: `languages.ts` (names to languages, plain TypeScript), `highlight.ts` (the function the worker calls, from `highlight.js/lib/core` with registered languages), `worker.ts`, and `highlighter.ts` (starts the worker, matches answers to requests by number, time limit).
- **Types:** the worker runs without a page, but `web/tsconfig.json` would check `worker.ts` with the page's types. Give it a config of its own with the library `webworker`, as `tsconfig.sw.json` does for `sw.js`, leave it out of the other one, and add it to the script `check` in `package.json`.
- Start it with `new Worker(new URL("./worker.ts", import.meta.url), { type: "module" })`. A trial build put that in `_app/immutable/workers/`, which `globPatterns` in `vite.config.js` covers. A dynamic `import()` ends up in the main script.
- **`highlight.js` goes into `devDependencies`**, exact version by `package-lock.json`: the build bundles it, as it does Svelte.
- **Licence:** BSD-3-Clause asks for its text in what is distributed. Add `web/static/highlight.LICENSE`, like `qr.LICENSE`, and list it in `test/pack.test.ts`.
- Use `ignoreIllegals: true`. HTML needs JavaScript and CSS registered for the parts inside it.
- `docs/ui.md` says that `md.ts` is the only source of `{@html}`. Name `highlight.ts` as the second one, and why it is safe: highlight.js escapes its input, and a test proves it.
- Tokens in `app.css`: `:root`, the `--d-*` palette and its mapping. Blue means "you" and amber "pi needs you" in this app, so choose muted colours that don't look like a link or a warning. Add them to `docs/ui.md` §2.3.
- In forced colours (`forced-colors`), the system's text colour wins, so nothing needs to be done there.

## Testing
- **Unit:** new `test/highlight.test.ts` for `languages.ts` and `highlight.ts`: same text, escaping, `\r\n`, empty code, each language is registered. `highlighter.ts` with a fake worker for the time limit and order of answers.
- **`npm run test:sw`:** the worker's file is in the offline copy.
- `npm run dev`: the worker also starts there.
- `AGENTS.md`, Code structure: the worker, and that a dynamic `import()` doesn't split the bundle.
- No changeset: users notice nothing yet.

## Out of scope
- Showing colours anywhere (stories 03 and 05).
