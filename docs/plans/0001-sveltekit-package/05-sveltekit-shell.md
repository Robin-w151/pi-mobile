# 05: SvelteKit shell

**Epic:** [0001 SvelteKit shell and npm package](README.md)
**Owner:** Claude
**Status:** Todo
**Depends on:** 02, 03, 04
**Size:** L — a new build for the whole app, and the real app has only been tried as a one-button prototype. Not split, because a half-moved app doesn't run.

## User story
As the maintainer, I want today's app to run inside a SvelteKit build, so that parts can move to Svelte one at a time while every step ships.

## Description
Turn `web/` into a SvelteKit project. Move the scripts, don't rewrite them. The page markup becomes one Svelte component, and the scripts start once it is in the page.

**Layout**

| Path | Content |
|---|---|
| `web/vite.config.js` | All configuration. Kit 3 rejects `svelte.config.js`. |
| `web/src/app.html` | The `<head>` of today's `index.html` (viewport, theme colours, Apple tags, icons, manifest) |
| `web/src/routes/+layout.js` | `ssr = false`, `prerender = true` |
| `web/src/routes/+page.svelte` | The `<body>` markup, with every ID, class and ARIA attribute |
| `web/src/app.css` | `app.css`, imported as a global stylesheet |
| `web/src/legacy/` | `app.js`, `voice.js`, `draft.js`, `fleet.js`, `md.js`, `cite.js`, `voice-core.js`, and an entry file |
| `web/static/` | Icons, `manifest.json`, `qr.js`, `qr.LICENSE`, and `sw.js` until story 06 |
| `web/build/` | Output, ignored by git |

**Starting the scripts.** They look up elements by ID as they load, so they must run after the page is mounted. In `onMount`, import the entry file. It sets `window.nacl` from the `tweetnacl` package and then loads the scripts in today's order: fleet, cite, md, app, voice-core, draft, voice. The order matters because they read each other's globals.

**Build settings:** `adapter-static`, `output.bundleStrategy: 'single'`, one route `/`, no hash router.

**Hub:** `WEB_DIR` points to `web/build/`. Remove `NACL_JS` and the `/nacl.js` entry, because Vite bundles `tweetnacl`.

**Package**
- `files`: `web/build` instead of `web`.
- All Svelte and Vite packages go in `devDependencies`, so users never download them.
- Scripts: `build`, `check` (`svelte-check`), `pretest` and `prepack` that run the build. `npm run ui` and `npm run shots` build first too.

## Acceptance criteria
- [ ] Given `npm ci && npm run build`, when opening the hub, then the app starts with no console or security-policy errors.
- [ ] Given the shots from story 02, when compared with the built app (every flow, both themes, both widths), then nothing changed beyond the listed exceptions, and `npm run shots` passes as in the baseline.
- [ ] Given a pairing link with `#p=…`, when opened, then the phone pairs and the fragment leaves the address.
- [ ] Given `localStorage` from the old app, when the new app opens, then it is still paired, with the same computers, session, sort and voice settings.
- [ ] Given `?agent=…` or `?accept=…`, when opened, then it does what it does today.
- [ ] Given a link in a message, when tapped, then SvelteKit's router doesn't handle it, and it behaves as today.
- [ ] Given `npm pack`, when listing files, then `web/build/index.html`, its scripts, `sw.js`, `manifest.json`, the icons and `qr.LICENSE` are there, and `web/src` is not.
- [ ] Given the app's script is held back, when the page loads, then it shows only the theme's background colour, in light and dark. When the script then runs, the first frame with content is styled.
- [ ] `npm test`, `npm run typecheck` and `npm run check` pass.

## Technical notes
- **Versions that worked together:** `@sveltejs/kit` 3.7.0, `svelte` 5.63.0, `vite` 8.4.5, `@sveltejs/adapter-static` 4.0.2, `@sveltejs/vite-plugin-svelte` 7.4.0, `typescript` 7.1.2. The repo has TypeScript 7.0.2, and Kit needs at least 7.1.
- **Trap: ignore the output in the root `.gitignore`, never in `web/.gitignore`.** npm applies a nested ignore file even to folders listed in `files`, so the package would ship without the app. Tested with npm 10.9.9.
- **Whitespace:** Svelte collapses whitespace between elements, which can move inline content by a few pixels. The comparison shows it.
- **Page wrapper:** `app.css` styles `html`, `body` and `#app` (lines 187–190). Kit's wrapper element must not add a box; use `display: contents`.
- **First paint:** today the header and composer are in the HTML. Now the page is empty until the script runs, so the background colour must come from `app.html`.
- **Links:** set `data-sveltekit-reload` on the body, then check a relative link in a message.
- **Scanning:** `app.js` loads `qr.js` by URL on first use. Keep that. It is 130 KB that most visits don't need.
- **Type checks:** `svelte-check` with TypeScript 7 needs `@sveltejs/ts-content-mapper` under `contentMappers` in `web/tsconfig.json`. Its TypeScript 7 support is marked experimental. Exclude the build folder, and leave the old scripts unchecked until epic 0002.
- **Building from the root:** `cd web && vite build` with the root's `node_modules` works.
- **Tests:** `cite`, `fleet`, `md`, `qr`, `voice-core` load scripts by path. `test/ui/icons.mjs` writes icons, and `test/snapshot.test.ts` checks `/nacl.js` and `/app.js`. Update the paths and checks.
- **Test hooks stay:** `window.PiMobile`, `PiVoice`, `PiDraft`, `PiVoiceDebug`, `PiDraftDebug`.
- **Offline is incomplete until story 06.** The file list in `sw.js` names files that no longer exist, so cut it down to the ones that do. Nothing is released before story 06.

## Testing
- Update the snapshot test: the default hub serves `/`, every script the page names, and no `/nacl.js`.
- Extend `test/pack.test.ts` for the built app.
- Check the first paint in a browser that delays the script request.
- Run all shot flows, also with `--forced` and `--reduced`, and compare with the baseline. Put the result in the pull request, because story 12 reads it.
- Update `AGENTS.md` (commands, paths), `docs/ui.md` and `docs/design-principles.md`, which say there is no build step and no framework.

## Out of scope
- Rewriting any UI or logic (epic 0002).
- The new service worker (story 06).
- Real paths besides `/`. They would need the hub to answer unknown paths with `index.html`.
