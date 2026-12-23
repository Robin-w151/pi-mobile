# Epic 0001: SvelteKit shell and npm package

**Status:** In progress
**Created:** 2026-12-23

## Summary
Remove the native iPhone and Android apps, put today's web app unchanged inside a SvelteKit build, and publish pi-mobile from CI as `@robin-w151/pi-mobile` on GitHub Packages. The sandbox then installs that package instead of a git commit. The phone app looks and behaves as before. This is the base for [epic 0002](../0002-svelte-ui/README.md), which moves the UI to Svelte, and a safe place to stop.

## Goals
- G1: The native apps, the push relay, direct APNs and everything that exists only for them are gone. Web Push still works.
- G2: `web/` is a SvelteKit app built to static files. The existing scripts run inside it, and it looks and behaves as before.
- G3: The app is an installable PWA with today's service worker behaviour, built with `vite-plugin-pwa`.
- G4: CI checks every pull request. Merging a version pull request publishes the package.
- G5: The `pi-main` sandbox runs the published package.
- G6: The user's iPhone keeps its pairing, settings and notifications without pairing again.

## Non-goals
- Rewriting any UI in Svelte (epic 0002).
- Changing the hub API, pairing, or the look of the app.
- Committing build output, or keeping a release branch.
- Rewriting git history to shrink the repo (`native/` stays in it).
- Updating the "Pi setup" page and the `update-pi-mobile-pin` skill on claude.ai. This is a follow-up there, see [Follow-ups](#follow-ups-outside-this-repo).
- Staying mergeable with upstream (`jkeskikangas/pi-mobile`).

## Background & context
- pi-mobile is a pi extension. The hub inside pi (`src/hub.ts`) serves `web/` and a sealed API (`/api/pair`, `/api/rpc`, `/api/stream`). There is no other server.
- `web/` has no build step: `index.html` loads scripts that share `window.Pi*` globals (`app.js` 4,126 lines, `voice.js` 2,299, `draft.js` 626, plus `fleet.js`, `md.js`, `cite.js`, `voice-core.js`).
- The sandbox installs `git:github.com/Robin-w151/pi-mobile@3031b96…` through `~/pi-config/setup.sh` on the Mac. The phone reaches it through nginx on a VPS over WireGuard.
- Baseline at `3031b96`: `npm test` gives 279 passed and 2 cancelled of 281. The two are known relay tests, which story 01 deletes. `npm run typecheck` is clean.
- A feasibility check on 23 December 2026 tried the package layout, the SvelteKit build under the hub's security policy, and the PWA plugin with small prototypes. Its results are in the stories and don't need repeating.

## Proposed approach
Clean up first, then change one layer at a time: package, hub, build, service worker, CI, release, sandbox. Until story 11, the sandbox stays on its pinned git commit, so nothing merged to `main` reaches the phone early.

Decisions by the user:

| Topic | Decision |
|---|---|
| Framework | SvelteKit with Svelte 5, as a static app |
| PWA | `vite-plugin-pwa`, through `@vite-pwa/sveltekit`. Version 2 of the latter does the work with `@unplugin-pwa/vite` from the same project, so `vite-plugin-pwa` itself isn't installed (story 06) |
| Registry | GitHub Packages (`npm.pkg.github.com`), accepting that installing needs a token |
| Versions | Changesets, with the workflow running `npm publish` itself |
| First version | 0.5.0, a minor step from 0.4.0 |
| Built files | Built in CI, never committed |
| Actions | Every action pinned to a full commit SHA, enforced by a repository setting |
| `main` | Protected: both CI jobs must pass before a merge |
| `PRIVACY.md` | Kept, and rewritten for the web app only |
| Epics | Two: this one, then the UI |

Technical choices:

- **One package, no workspaces.** Installed from a registry, `pi-speech@^0.1.0` would come from npmjs.com, which is upstream's version without the fork's changes. The code is imported by relative path and shipped inside the package. Changesets also needs this: with `workspaces` in place, `changeset version` 3.2.0 fails with "not in the workspace" (tested 23 December 2026).
- **`bundleStrategy: 'single'`.** After an update the hub serves only new files, so an open page must not load old chunks later.
- **Prerendered root page, `ssr = false`.** This gives relative asset paths, as today. The SPA fallback gives absolute ones.
- **No hash router.** Pairing links carry their key in the URL fragment (`#p=…`).
- **Script hashes in the security policy.** The hub hashes Kit's inline start script instead of allowing `'unsafe-inline'`.
- **Network-first service worker.** Workbox's usual cache-first approach would show an old app after an update.

## Stories
| # | Story | Owner | Size | Depends on | Status |
|---|-------|-------|------|------------|--------|
| 01 | [Remove native apps and push relay](01-remove-native-apps.md) | Claude | M | – | Done |
| 02 | [Screenshot baseline and comparison](02-screenshot-baseline.md) | Claude | M | 01 | Done |
| 03 | [Single scoped package](03-single-package.md) | Claude | M | 01 | Done |
| 04 | [Hub support for a built app](04-hub-built-app.md) | Claude | S | 01 | Done |
| 05 | [SvelteKit shell](05-sveltekit-shell.md) | Claude | L | 02, 03, 04 | Done |
| 06 | [Service worker with vite-plugin-pwa](06-service-worker.md) | Claude | M | 05 | Done |
| 07 | [Enable GitHub Actions](07-enable-actions.md) | Human | S | – | Done |
| 08 | [CI for pull requests](08-pull-request-ci.md) | Claude | M | 06, 07 | In progress |
| 09 | [Release workflow](09-release-workflow.md) | Claude | M | 08 | Todo |
| 10 | [First release](10-first-release.md) | Human | S | 09 | Todo |
| 11 | [Switch the sandbox to the package](11-switch-sandbox.md) | Human | L | 10 | Todo |
| 12 | [Final review and test](12-final-review-and-test.md) | Human | M | 11 | Todo |

**Size overview:** 3×S, 7×M, 2×L. Claude: 1×S, 6×M, 1×L. Human: 2×S, 1×M, 1×L. Largest risks: 05, because the real app has not run inside SvelteKit yet, and 11, because installing from GitHub Packages through an `sbx` placeholder is untested.

## Story order
```mermaid
flowchart TD
  S01["01 Remove native apps - M"] --> S02["02 Screenshot baseline - M"]
  S01 --> S03["03 Single scoped package - M"]
  S01 --> S04["04 Hub support for a built app - S"]
  S02 --> S05["05 SvelteKit shell - L"]
  S03 --> S05
  S04 --> S05
  S05 --> S06["06 Service worker - M"]
  S06 --> S08["08 CI for pull requests - M"]
  S07["07 Enable GitHub Actions - S"] --> S08
  S08 --> S09["09 Release workflow - M"]
  S09 --> S10["10 First release - S"]
  S10 --> S11["11 Switch the sandbox - L"]
  S11 --> S12["12 Final review and test - M"]
  classDef claude fill:#e8f0fe,stroke:#4a6fd1,color:#1a1a1a
  classDef human fill:#fff4e5,stroke:#d18a00,color:#1a1a1a
  class S01,S02,S03,S04,S05,S06,S08,S09 claude
  class S07,S10,S11,S12 human
```

## Risks & open questions

**Risks**
- **Git installs stop working after story 05.** pi installs git packages with `npm install --omit=dev`, so a newer commit has no built app. Don't move the sandbox's git pin past story 04, and don't run the `update-pi-mobile-pin` skill until it is changed. The rollback commit stays `3031b96`.
- **The old service worker on the iPhone.** Updating an installed Home Screen app from the old worker to the new one, and push surviving it, can only be tested on the phone (story 12).
- **Token expiry.** An expired token blocks new installs and updates. pi keeps running packages that are already installed.
- **pi 1.10.0.** The sandbox runs it, but the prototype package was only loaded in pi 1.1.0. Story 03 tests 1.10.0 before anything is live.
- **Enrolling other computers.** `/remote add` runs `npx` on the other computer, which then needs access to GitHub Packages too (story 03).

**Open questions**
- `TODO: confirm` the host that serves package downloads, probably `pkg-npm.githubusercontent.com` (story 11).
- `TODO: confirm` that npm accepts the `sbx` placeholder as a token, and that the proxy replaces it (story 11).
- `TODO: confirm` whether the stored secret is the bare token or `Bearer <token>` (story 11).
- `TODO: confirm` how the registry answers for a package that was never published (story 09).
- `TODO: confirm` whether the first published version is private or public. GitHub's docs disagree (story 10).
- `TODO: confirm` whether Chrome on the CI runner starts with its sandbox (story 08).

## Assumptions
- Stories are merged to `main` through pull requests. The release workflow runs there.
- `packages/pi-speech` stays a folder with its own tests, but the fork doesn't publish it separately.
- Upstream's `plans/`, `designs/` and `specs/` stay, apart from the documents about the native apps.
- The user uses only the web app, on an iPhone.

## Follow-ups outside this repo
After story 12, in claude.ai:
- Update the "Pi setup" page to install the npm package.
- Change the `update-pi-mobile-pin` skill from a git commit to a package version.

## Definition of done
- All stories are done, and the final checkpoint ([12 Final review and test](12-final-review-and-test.md)) is passed and signed off by the user.
- `main` is green in CI, and the sandbox runs the published version.
- `README.md`, `AGENTS.md`, `PRIVACY.md` and `docs/` describe the new state.
