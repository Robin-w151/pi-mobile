# pi-mobile

A pi extension: an end-to-end encrypted hub inside pi plus a phone web app (`web/`, a SvelteKit app built to static files), with voice input and voice mode. Overview and usage: `README.md`.

## Commands

- `npm install`, `npm test` (node test runner, `test/*.test.ts`), `npm run typecheck`, `npm run check` (svelte-check for `web/`).
- `npm run build` builds the phone app into `web/build/` (ignored by git). The hub serves that folder as it was when pi started, so after a change in `web/`: build, then restart pi. `npm test`, `npm run test:sw`, `npm run ui`, `npm run shots` and `npm pack` build first.
- `npm run dev` serves the phone app with hot reload, on the scripted hub: start `npm run ui` beside it, and open the link `ui` prints with Vite's address (`http://localhost:5173/#p=…`) in place of its own. It has no service worker and no CSP, so check those in a build.
- Try it: `pi -e ./src/index.ts`, then `/remote`.
- Browser end-to-end checks (need a running pi and Playwright): `test/e2e/` (see `docs/voice.md` → Verification).

## CI

`.github/workflows/ci.yml` runs on pull requests and on pushes to `main`. To run the same checks locally, build once, then start the rest directly, so nothing rebuilds `web/build/` under them:

- Job `check`: `npm ci`, `npm run build`, `npm run typecheck`, `npm run check`, `npm test --ignore-scripts` (skips the build in `pretest`).
- Job `shots`: `npm ci`, `npm run build`, `node test/ui/shots.mjs --only app,pairing --theme dark --width 390`, `node test/ui/live.mjs`, `node --experimental-strip-types --no-warnings test/ui/sw.mjs`. The PNGs and `report.json` are the run's `shots` download, also when it fails.
- Pin every action to a full commit SHA with its version in a comment: the repository rejects tags.

## Testing

- Tests import the phone app's logic from `web/src/lib/`. Node strips the types and can't run runes: logic with unit tests stays in plain `.ts` files, with erasable TypeScript, imports ending in `.ts`, and hub types through `import type`.
- One file: `PI_MOBILE_TAILSCALE=off node --experimental-strip-types --no-warnings --test test/<name>.test.ts` (the env var is what `npm test` sets). It doesn't build: tests that need the app (`snapshot`, `hub`, `pack`, `sw`) use what is in `web/build/`.
- Tests must not touch the real `~/.pi`: `test/phone.ts` points `PI_CODING_AGENT_DIR` at a temporary folder. A test that uses a hub or a store without importing it must set its own.
- Bridge behaviour is tested in `test/extension.test.ts` with a fake pi host and a test phone speaking the real protocol. pi's session-changing calls (`navigateTree`, `newSession`, `waitForIdle`) exist only on a command's context: test a command by calling its handler with a stub context (see the `/close` and `/redo` tests).
- `npm run test:sw` (`test/ui/sw.mjs`) checks the service worker in Chrome against a real hub in about 15 seconds: offline, a slow hub, a proxy without its hub, an update, an update that loses a file, the change from the worker before SvelteKit, notifications. Run it after a change to `web/src/sw.js`, `web/vite.config.js` or `serveStatic` in `src/hub.ts`; `-- --only push` runs one scenario. It needs commit `3031b96` in the clone, and Chrome via `CHROME=`. Don't poll `getNotifications()` while a notification is being shown, or open a cache by a name that may be gone: the first loses the notification, the second creates the cache.
- `npm run shots` is slow (a few minutes per theme and width): while working, narrow it, e.g. `npm run shots -- --only app --theme dark --width 320`, then look at the PNGs. It needs Chrome via `CHROME=`. If a run is killed, stop the `test/ui/fixture.ts` it started, or the next one can't get the port.
- A build replaces `web/build/`: don't start one (or `npm test`) while tests or shots are reading it. For shots side by side, build once and call `node test/ui/shots.mjs` directly.
- `npm run shots:compare -- <before> <after>` names the shots whose pixels changed; `docs/ui.md` §7 says how to make the "before" shots.
- Under `--forced`, axe flags the contrast of toast text (`.toast > span`) and, in dark, of primary buttons; that predates current work.
- `node test/ui/live.mjs` checks what you read and write in Chrome while the session changes, in about 45 seconds: in the transcript opened steps and selected text as new items arrive and while pi writes, tools that run, the scroll position, Load earlier messages, changing sessions, a reset or a session switch while pi writes; below it the text with its cursor and focus, Voice mode or Send, sending, the commands, pi's questions; over it a message's sheet, an open document and Cite; and the sheets for computers: offers, removing one, the scan, notifications, a pairing that fails. Run it after a change to `web/src/lib/transcript/`, `composer/`, `documents/`, `computers/` or `notifications/`; `--only older` runs one scenario. It needs a build and `CHROME=`.
- `node test/ui/perf.mjs <before> <after>` compares the time two builds spend in scripts, for `--scenario write` (a long answer streams), `think`, `open` (loading sessions) or `long` (a session of 500 items, in parts). A change to loading or streaming may cost at most 10 % more. Run nothing else meanwhile.
- A state that only lasts while waiting (a spinner, "Going back…") won't show up in the screenshots unless the fixture's handler takes a moment (`test/ui/fixture.ts`, e.g. `redo` waits 1.5 s).

## Releases

- **Add a changeset** when a pull request changes something users of the package notice: `npx changeset`, then commit the file it writes to `.changeset/`. Its text becomes the entry in `CHANGELOG.md`, so write it for users and name what breaks. While the version is 0.x, choose minor for a feature or a breaking change and patch for a fix. Skip it for tests, docs, plans and CI, and don't add an empty one (`--empty`): it blocks publishing.
- **A release** is merging the "Version Packages" pull request, which `.github/workflows/release.yml` keeps up to date while there are changesets on `main`. Its CI waits for **Approve workflows to run** in the merge box. After the merge, the workflow builds, tests, publishes to GitHub Packages and pushes the tag `v<version>`.
- Never change the version, `CHANGELOG.md` or a tag by hand, and never run `npm publish`. With no changesets on `main`, any version the registry doesn't have is published.
- If a release run fails, fix the cause and select **Re-run all jobs**, or merge the fix without a changeset. Each run checks what is published and tagged, and does only what is missing.
- The two checks behind it are in `.github/scripts/`, tested by `test/release.test.ts`.

## Code structure

- **`web/`:** `vite.config.js` holds all configuration (SvelteKit 3 has no `svelte.config.js`), `src/app.html` the `<head>`, `src/routes/` the layout, which sets up the app, and the page, each only a few lines around its component in `src/lib/app/`, `src/app.css` the styles, `src/sw.js` the service worker (the build fills in its list of files, chosen by `globPatterns` in `vite.config.js`), `static/` the files served as they are. `src/lib/` holds the stores and typed modules, by feature. `src/legacy/` holds the app's scripts from before SvelteKit: `main.js` starts them once the page is mounted, in an order that matters, and they share `window.Pi*` globals; `globals.js` sets the ones that come from `src/lib/`. The layout creates the stores (`src/lib/app/stores.ts`), starts the app (`src/lib/app/start.ts`: the pairing code in the address, notifications, the connections) and hands the stores over through `state.svelte.ts`, whose `S` reads them under the old names. Old code changes sessions, questions and the session on screen only through store actions.
- **Ignore build output in the root `.gitignore`, never in `web/.gitignore`:** npm applies a nested ignore file even to folders in `files`, and the package would ship without the app.
- **Group files by feature, not by kind.** Keep what changes together in one folder: component, store, logic and types of the composer in `composer/`, not spread over `components/`, `stores/` and `utils/`. Only code that several features use goes in `shared/`.
- **Nest deeper when it helps**, e.g. `transcript/tools/diff/`. Prefer a subfolder for a part with several files of its own over a long flat folder.
- **Keep routes minimal:** setup goes in `+layout.svelte`, and the markup of a layout or page in its own component, not in the route file.
- **No unions of string literals.** Declare the values as a const object with a type of the same name, and use its members in code: `export const Mode = { Steer: "steer", FollowUp: "followUp" } as const; export type Mode = (typeof Mode)[keyof typeof Mode];` Unions of object types, told apart by a field such as `kind`, are fine, and so are the types from `src/protocol.ts`.
- Apply this to new code and to code you move anyway. Don't reorganise unrelated files along the way.

## Svelte stores

Shared state in Svelte code lives in a rune store: a class in `<name>.svelte.ts`, in its feature's folder. Don't use `writable`/`readable` from `svelte/store`. Full example: [audio.svelte.ts](https://github.com/Robin-w151/orfarchiv-ui/blob/develop/src/lib/stores/runes/audio.svelte.ts).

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

The phone's state changes under an open view: info events (status, name), a reset (`loadCurrent()` in `web/src/lib/transcript/transcript.svelte.ts` rebuilds the transcript after `/tree`, `/new`, a redo), a session leaving, a resync with new hub `features`. Review each change for these:

- **Only Svelte updates by itself.** Old code hears of changes only through the listeners it gives the stores (`connection.listen`, `transcript.listen` in `web/src/legacy/app.js`). Only dictation, drafts and voice are still old code; dictation and drafts reach the composer through `window.PiMobile`, whose functions call its store (`web/src/lib/composer/composer.svelte.ts`). The text you write belongs to its field: after changing it from code, call the store's `autosize`. The text pi is writing isn't reactive: it comes many times a second, so `web/src/lib/transcript/live/` puts it on the page itself, every 80 ms, only where it grew.
- **Built once, shown for a while.** A sheet, label or closure computed from `S.agents`, `S.view` or the transcript when it opened goes stale. Make it a Svelte sheet (`web/src/lib/shared/sheet/`), which reads the stores and stays true (see `EditMessage.svelte` in `web/src/lib/transcript/actions/`), or rebuild it. What it asked a computer for doesn't follow by itself: load it again when the session moves on (`followSession` in `web/src/lib/documents/`). Say in the view what stopped being possible ("This message is no longer in the session"), keep what the user typed, and disable what would fail.
- **After every `await`.** Check that what you touch next is still current: `S.view === view` (as `loadCurrent` does through `answerFor`), the sheet still open before you leave it: `sheet.close()` or `sheet.isOpen` of the one that asked, not `closeSheet()` (you may have closed it or opened another meanwhile), `S.current === agent` before drawing into the transcript. Older code doesn't always do this: fix it when you touch it.
- **Transcript identity.** Live items carry temporary ids until a reload; find a message by `ts` too (`findUserMessage`, `presence` in `web/src/lib/transcript/actions/message.ts`, `data-ts` on user bubbles). Never keep DOM nodes across events: a reset replaces them all. Between resets an item keeps its entry (`items.svelte.ts`), the key in the list, so it is never drawn again; the message pi is writing keeps it when it is finished.
- **What decides rendering** (feature flags, the session on screen) must be re-read when it changes; a resync reloads the transcript, so render-time checks like `canRedo()` follow.
- **Test it.** Open the view in `npm run ui` or `test/ui/shots.mjs`, then change the session under it with the fixture's stdin commands (`work`, `ask`, `done`, `renew`, `quit`, `box off`), and check the view (as the redo step does with `renew`).

## Adding a phone action

A request from the phone that changes a session touches several places; miss one and it fails only at run time:

- `src/bridge.ts`: handle it in `dispatch`, and add it to `ACTIONS` (idempotency) if it changes the session. Mirror `ACTIONS` in `web/src/lib/connection/fleet.ts`.
- Gate the UI on a hub feature: add it to `features` in `src/hub.ts` (and the assertion in `test/hub.test.ts`), check it with `features` of the connection store (e.g. `hasDocuments` in `web/src/lib/documents/open.ts`). A pi older than its hub still answers `unknown request <m>`, so turn that into "update pi-mobile" wording.
- If it needs a command's context, register a pi command and have the bridge send `/<name>` to itself, found by its description because pi renames duplicates (`src/close.ts`, `src/redo.ts`).
- Answer it in `test/ui/fixture.ts` as pi would, and add its states to `test/ui/shots.mjs` (`docs/ui.md` §1.5).

## Read before changing

- **Any UI in `web/`**: `docs/ui.md` (the design system: tokens, components, patterns, past mistakes; `npm run ui` and `npm run shots` checks) and `docs/design-principles.md` (why it works this way, dictation and voice surfaces, motion, copy, what "done" means).
- **Voice** (`packages/pi-speech/`, its own pi extension, which pi-mobile imports by relative path and ships in its package, not published separately; `web/src/lib/voice/`, `web/src/legacy/voice.js`, `draft.js`): `docs/voice.md` (design, verification), `docs/voice-best-practices.md` (each practice, why, references) and the research notes `docs/voice-research.md`, `docs/voice-research-2.md`.
- **Multi-machine work** (`web/src/lib/connection/fleet.ts`, `bin/pi-mobile.mjs`, offers in `src/hub.ts`): `specs/`, `designs/`, `plans/multi-machine.md`. `bin/` stays dependency-free JavaScript: it runs via `npx` on a fresh box.
