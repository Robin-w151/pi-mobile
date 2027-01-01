# Pilark

A pi extension: an end-to-end encrypted hub inside pi plus a phone web app (`web/`, a SvelteKit app built to static files), with voice input and voice mode. Overview and usage: `README.md`.

## Commands

- `npm install`, `npm test` (node test runner, `test/*.test.ts`), `npm run typecheck`, `npm run check` (svelte-check for `web/`, and `tsc` for its service worker and the workers of the highlighter and the diagrams).
- `npm run build` builds the phone app into `web/build/` (ignored by git). The hub serves that folder as it was when pi started, so after a change in `web/`: build, then restart pi. `npm test`, `npm run test:sw`, `npm run ui`, `npm run shots` and `npm pack` build first.
- `npm run dev` serves the phone app with hot reload, on the scripted hub: start `npm run ui` beside it, and open the link `ui` prints with Vite's address (`http://localhost:5173/#p=…`) in place of its own. It has no service worker and no CSP, so check those in a build.
- Try it: `pi -e ./src/index.ts`, then `/remote`.
- Browser end-to-end checks (need a running pi and Playwright): `test/e2e/` (see `docs/voice.md` → Verification).

## CI

`.github/workflows/ci.yml` runs on pull requests and on pushes to `main`. To run the same checks locally, build once, then start the rest directly, so nothing rebuilds `web/build/` under them:

- Job `check`: `npm ci`, `npm run build`, `npm run typecheck`, `npm run check`, `npm test --ignore-scripts` (skips the build in `pretest`).
- Job `screenshots`, once per half: `npm ci`, `npm run build`, `node test/ui/shots.mjs --theme dark --width 390` with `--only app,pairing` or `--only messages,split`. The PNGs and `report.json` are the run's downloads `shots-app` and `shots-messages`, also when it fails.
- Job `live`: `npm ci`, `npm run build`, `node test/ui/live.mjs`, `node --experimental-strip-types --no-warnings test/ui/sw.mjs`.
- Job `shots` runs nothing: it passes when `screenshots` and `live` do. The protection of `main` requires `check` and `shots`, so add a new browser job to its `needs` and its condition.
- Pin every action to a full commit SHA with its version in a comment: the repository rejects tags.

## Testing

- Tests import the phone app's logic from `web/src/lib/`. Node strips the types and can't run runes: logic with unit tests stays in plain `.ts` files, with erasable TypeScript, imports ending in `.ts`, and hub types through `import type`.
- One file: `PILARK_TAILSCALE=off node --experimental-strip-types --no-warnings --test test/<name>.test.ts` (the env var is what `npm test` sets). It doesn't build: tests that need the app (`snapshot`, `hub`, `pack`, `sw`, `highlight`, `diagrams`) use what is in `web/build/`.
- Tests must not touch the real `~/.pi`: `test/phone.ts` points `PI_CODING_AGENT_DIR` at a temporary folder. A test that uses a hub or a store without importing it must set its own.
- Bridge behaviour is tested in `test/extension.test.ts` with a fake pi host and a test phone speaking the real protocol. pi's session-changing calls (`navigateTree`, `newSession`, `waitForIdle`) exist only on a command's context: test a command by calling its handler with a stub context (see the `/close` and `/redo` tests).
- `npm run test:sw` (`test/ui/sw.mjs`) checks the service worker in Chrome against a real hub in about 15 seconds: offline, also the highlighter's worker and diagrams, a slow hub, a proxy without its hub, an update, an update that loses a file, the change from the app before SvelteKit (the new worker takes over, and the phone pairs again), notifications. Run it after a change to `web/src/sw.js`, `web/vite.config.js` or `serveStatic` in `src/hub.ts`; `-- --only push` runs one scenario. It needs commit `3031b96` in the clone, and Chrome via `CHROME=`. Don't poll `getNotifications()` while a notification is being shown, or open a cache by a name that may be gone: the first loses the notification, the second creates the cache.
- `npm run shots` is slow (a few minutes per theme and width): while working, narrow it, e.g. `npm run shots -- --only app --theme dark --width 320`, then look at the PNGs. It needs Chrome via `CHROME=`. If a run is killed, stop the `test/ui/fixture.ts` it started, or the next one can't get the port.
- A build replaces `web/build/`: don't start one (or `npm test`) while tests or shots are reading it. For shots side by side, build once and call `node test/ui/shots.mjs` directly.
- `npm run shots:compare -- <before> <after>` names the shots whose pixels changed; `docs/ui.md` §7 says how to make the "before" shots.
- Under `--forced`, axe flags the contrast of toast text (`.toast > span`) and, in dark, of primary buttons; that predates current work.
- `node test/ui/live.mjs` checks what you read and write in Chrome while the session changes, in about three minutes: in the transcript opened steps and selected text as new items arrive and while pi writes, tools that run, the scroll position, also after a reconnect, when the window's width changes and at the end while you type a long message, wide and long tables, Load earlier messages, changing sessions, a reset or a session switch while pi writes; below it the text with its cursor and focus, Voice mode or Send, sending, the commands, pi's questions and the arrow above them; over it a message's sheet, an open document, also source code, whose colours come later without moving the text, dropping a selection or landing on another text (`documentColours`, and `blockColours` for the code blocks of Markdown, with a worker that waits or fails), Mermaid diagrams in messages and files (`diagrams`, and `diagramsLater` for a worker that fails, and for selecting), long files, which scroll without a long task with the processor slowed down 4 times and keep the line you read (`longFiles`, also for `web/src/lib/shared/place.ts`, which the chat uses too), and beside the chat on a wide window with the divider between them, and in full width, and Cite, also from a document, and the list of files, sorted and searched; the menu's Web search switch; the closed sessions, listed, searched and resumed, also with a lost connection; the sheets for computers: offers, removing one, one that refuses this phone, the scan, a picture of the code, notifications, a pairing that fails; dictation and drafts: hold, tap, what happens while you talk; and voice mode, with a realtime call the scenarios play the other end of: talking over pi, questions, however it ends. Run it after a change to `web/src/lib/transcript/`, `composer/`, `documents/`, `computers/`, `notifications/`, `menu/`, `sessions/` or `voice/`; `--only older` runs one scenario. It needs a build and `CHROME=`.
- `node test/ui/perf.mjs <before> <after>` compares the time two builds spend in scripts, for `--scenario write` (a long answer streams), `think`, `open` (loading sessions) or `long` (a session of 500 items, in parts). A change to loading or streaming may cost at most 10 % more. Run nothing else meanwhile.
- A state that only lasts while waiting (a spinner, "Going back…") won't show up in the screenshots unless the fixture's handler takes a moment (`test/ui/fixture.ts`, e.g. `redo` waits 1.5 s).

## Releases

- **Add a changeset** when a pull request changes something users of the package notice: `npx changeset`, then commit the file it writes to `.changeset/`. Its text becomes the entry in `CHANGELOG.md`, so write it for users and name what breaks. Choose patch for a fix, minor for a feature and major for a breaking change. Skip it for tests, docs, plans and CI, and don't add an empty one (`--empty`): it blocks publishing.
- **A release** is merging the "Version Packages" pull request, which `.github/workflows/release.yml` keeps up to date while there are changesets on `main`. Its CI waits for **Approve workflows to run** in the merge box. After the merge, the workflow builds, tests, publishes to GitHub Packages and pushes the tag `v<version>`.
- Never change the version, `CHANGELOG.md` or a tag by hand, and never run `npm publish`. With no changesets on `main`, any version the registry doesn't have is published.
- If a release run fails, fix the cause and select **Re-run all jobs**, or merge the fix without a changeset. Each run checks what is published and tagged, and does only what is missing.
- The two checks behind it are in `.github/scripts/`, tested by `test/release.test.ts`.

## Code structure

- **`web/`:** `vite.config.js` holds all configuration (SvelteKit 3 has no `svelte.config.js`), `src/app.html` the `<head>`, `src/routes/` the layout, which sets up the app, and the page, each only a few lines around its component in `src/lib/app/`, `src/app.css` the styles, `src/sw.js` the service worker (the build fills in its list of files, chosen by `globPatterns` in `vite.config.js`), `static/` the files served as they are. `src/lib/` holds the components, stores and typed modules, by feature. The layout creates the stores (`src/lib/app/stores.ts`: a store only uses those created before it, later ones listen to it), starts the app (`src/lib/app/start.ts`: the pairing code in the address, notifications, the connections) and gives the tests their hooks (`src/lib/shared/testing.ts`: `window.Pilark`, `PiDraft`, `PiVoice`), which nothing in the app may use.
- **The highlighter** (`web/src/lib/shared/highlight/`) colours code with highlight.js in a Web Worker: `highlighter.ts` starts it with the first request, `worker.ts` runs in it. Only `new Worker(new URL("./worker.ts", import.meta.url), { type: "module" })` puts code in a file of its own: the app is built as one script, so a dynamic `import()` ends up in that script. Import `highlight.ts` only from the worker and tests, or the library lands in the page's script too. The worker has no page and is checked with `web/tsconfig.worker.json`.
- **Diagrams** (`web/src/lib/shared/diagrams/`) are drawn by Mermaid in a worker of their own, `mermaid-worker.ts`. Import `draw.ts` only from it and tests. Each type of diagram is a file in `workers/chunks/`, loaded with the first of its kind. The service worker copies none of this up front (`globIgnores` in `vite.config.js`), only what was used. The page shows the SVG as an `<img>` and never draws it with `{@html}`. Both workers get their requests through `shared/worker-queue.ts`.
- **Ignore build output in the root `.gitignore`, never in `web/.gitignore`:** npm applies a nested ignore file even to folders in `files`, and the package would ship without the app.
- **Group files by feature, not by kind.** Keep what changes together in one folder: component, store, logic and types of the composer in `composer/`, not spread over `components/`, `stores/` and `utils/`. Only code that several features use goes in `shared/`.
- **Nest deeper when it helps**, e.g. `transcript/tools/diff/`. Prefer a subfolder for a part with several files of its own over a long flat folder.
- **Keep routes minimal:** setup goes in `+layout.svelte`, and the markup of a layout or page in its own component, not in the route file.
- **No unions of string literals.** Declare the values as a const object with a type of the same name, and use its members in code: `export const Mode = { Steer: "steer", FollowUp: "followUp" } as const; export type Mode = (typeof Mode)[keyof typeof Mode];` Unions of object types, told apart by a field such as `kind`, are fine, and so are the types from `src/protocol.ts`.
- Apply this to new code and to code you move anyway. Don't reorganise unrelated files along the way.

## Svelte stores

Shared state in Svelte code lives in a rune store: a class in `<name>.svelte.ts`, in its feature's folder. Don't use `writable`/`readable` from `svelte/store`. Full example: `web/src/lib/sessions/model/models.svelte.ts`, which also uses another store and drops answers that come late.

```ts
import { getContext, setContext } from 'svelte';

interface QueueStoreInterface {
  readonly items: ReadonlyArray<string>;
  readonly isEmpty: boolean;
  add: (item: string) => void;
}

class QueueStore implements QueueStoreInterface {
  items = $state<ReadonlyArray<string>>([]);
  isEmpty = $derived(this.items.length === 0);

  add = (item: string): void => {
    this.items = [...this.items, item];
  };
}

const DEFAULT_KEY = Symbol('root_queue_store');

export function getQueueStore(key: symbol = DEFAULT_KEY): QueueStoreInterface {
  return getContext(key);
}

export function setQueueStore(key: symbol = DEFAULT_KEY): QueueStoreInterface {
  return setContext(key, new QueueStore());
}
```

- State is `$state` fields, computed values are `$derived` fields, and internals are `private`. Components use the interface, not the class.
- Actions are arrow functions, so they keep `this` when passed as a callback. Change state through them, not from components.
- A parent component calls `set…Store()` once, and its children call `get…Store()`. Both work only while a component initialises, so get the store at the top of the script, not in an event handler or after an `await`.

## Stale views: check every UI change

The phone's state changes under an open view: a session's status or name, a reset (`/tree`, `/new` or a redo; `loadCurrent()` in `web/src/lib/transcript/transcript.svelte.ts` loads the transcript again), a session or computer that leaves, a resync with other hub `features`. Components read the stores, so what they show follows by itself. Check each change for what doesn't:

- **What was read once.** A value taken from a store in the component's script, a click handler or a sheet's options stays as it was. Use `$derived` in components, and a function for a sheet's `title` or `subtitle` that can change. `transcript.view` keeps its identity while its fields change, so read the fields.
- **What isn't reactive.** `SvelteMap` and `$state.raw` only notice that a value is replaced: set a new object (`sessions.setAgent`), never change one in place. The text pi is writing is left out on purpose, because it comes many times a second: `web/src/lib/transcript/live/` puts it on the page every 80 ms, only where it grew. Voice mode's engine (`web/src/lib/voice/mode/engine/`) is plain modules that hear of changes through listeners (`connection.listen`, `transcript.listen`).
- **What a computer answered.** It is as old as the request. Ask again when the session moves on: `followSession` in `web/src/lib/documents/follow.svelte.ts`.
- **After every `await`,** check that what you touch next is still current; reactivity doesn't help here:
  - the transcript: `transcript.view === view` (as `answerFor` in `web/src/lib/transcript/events.ts` does);
  - the session: `sessions.current === agent`. Send a request to the session the view was opened for, not to the one on screen by then;
  - the sheet: `sheet.close()` and `sheet.isOpen` of the content's own `sheet` prop, never `close()` of the store, which closes whatever is open by then;
  - a request that can be made twice: count them, and drop the answers to older ones (`models.svelte.ts`).
- **What is no longer possible.** Say so in the view, keep what the user typed, and disable what would fail: `sessions.unavailable(agent)`, `whyNotRedo` in `web/src/lib/transcript/actions/follow.svelte.ts`.
- **Transcript identity.** A live item has a temporary ID until the transcript loads again, so find a message by `ts` too (`presence` in `web/src/lib/transcript/actions/message.ts`). Between resets an item keeps its entry (`web/src/lib/transcript/items.svelte.ts`), which is its key in the list: it is never drawn again, and keeps the reader's selection and open steps. A reset replaces every entry and element, so don't keep DOM nodes across events.
- **Text you write** belongs to its field: change it from code with `write` of the composer store (`web/src/lib/composer/composer.svelte.ts`).
- **Test it.** Change the session under the open view with the fixture's commands (`work`, `ask`, `done`, `renew`, `quit`, `box off`), by hand in `npm run ui` or as a scenario in `test/ui/live.mjs`.

## Adding a phone action

A request from the phone that changes a session touches several places; miss one and it fails only at run time:

- **`src/bridge.ts`:** answer it in `dispatch`. If it changes the session, add it to `ACTIONS` there and to the copy in `web/src/lib/connection/fleet.ts`: when an answer gets lost and you try again, it runs once. If it is missing in either, it runs twice.
- **If it needs a command's context,** register a pi command and have the bridge send `/<name>` to itself, found by its description because pi renames duplicates (`src/close.ts`, `src/redo.ts`).
- **An older computer:** add a feature to `features` in `src/hub.ts` and to the assertion in `test/hub.test.ts`, and show the action only if `connection.features` has it for the session's computer (`canRedo` in `web/src/lib/transcript/actions/redo.ts`, `hasDocuments` in `web/src/lib/documents/open.ts`). A pi older than its hub still answers `unknown request <name>`: turn that into words that say what to update (`documentError` in `web/src/lib/documents/reading.ts`).
- **In the app:** `connection.call(name, params, agent)`, with the session the view is about. An error becomes a toast or a line in the view.
- **Tests:** answer it in `test/ui/fixture.ts` as pi would, add its states to `test/ui/shots.mjs` (`docs/ui.md` §1), and what happens when the session changes meanwhile to `test/ui/live.mjs`.

## Read before changing

- **Any UI in `web/`**: `docs/ui.md` (the design system: tokens, components, patterns, past mistakes; `npm run ui` and `npm run shots` checks) and `docs/design-principles.md` (why it works this way, dictation and voice surfaces, motion, copy, what "done" means).
- **Voice** (`packages/pi-speech/`, its own pi extension, which Pilark imports by relative path and ships in its package, not published separately; `web/src/lib/voice/`): `docs/voice.md` (design, verification), `docs/voice-best-practices.md` (each practice, why, references) and the research notes `docs/voice-research.md`, `docs/voice-research-2.md`.
- **Multi-machine work** (`web/src/lib/connection/fleet.ts`, `bin/pilark.mjs`, offers in `src/hub.ts`): `specs/`, `designs/`, `plans/multi-machine.md`. `bin/` stays dependency-free JavaScript: it runs via `npx` on a fresh box.
