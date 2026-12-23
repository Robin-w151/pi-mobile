# 06: Service worker with vite-plugin-pwa

**Epic:** [0001 SvelteKit shell and npm package](README.md)
**Owner:** Claude
**Status:** Todo
**Depends on:** 05
**Size:** M — little code and a tested configuration, but mistakes stay on the phone for a long time

## User story
As the user, I want the app to open while my computer sleeps and to receive notifications as before, so that the new build changes nothing on my phone.

## Description
Move `sw.js` to `web/src/sw.js` and let `vite-plugin-pwa` insert the list of built files, whose names change with every build. Keep today's behaviour:

- **Network first.** Answer from the network, or with the cached copy after 2.5 seconds or on failure. Refresh the copy whenever the network answers.
- **Never touch `/api/`,** other origins, or requests that aren't GET.
- **Page requests** share one cached page, whatever their query.
- **Push:** one notification per session and computer, and an Add button for offers.
- **Notification click:** focus an open window and post `open` or `accept`, else open `?agent=` or `?accept=`.
- **Updates:** take over at once, and delete older `pi-shell-*` caches, including today's `pi-shell-v6`.

The address `/sw.js`, its scope and `manifest.json` don't change. The app keeps registering the worker itself.

## Acceptance criteria
- [ ] Given a build, when the worker installs, then its cache holds every file the app needs to start.
- [ ] Given a cached app and a stopped hub, when opening it, then it starts and shows its offline state.
- [ ] Given a hub that answers after more than 2.5 seconds, when opening the app, then the cached copy shows.
- [ ] Given a new build on a reachable hub, when opening the app, then the new version shows at once.
- [ ] Given a browser with the old worker and `pi-shell-v6`, when it opens the new app, then the new worker takes over in the same registration and scope, and the old cache is gone.
- [ ] Given requests to `/api/`, when they are made, then the worker doesn't handle or cache them.
- [ ] Given a push message and a click on it, when handled, then the results match today's.

## Technical notes
- `@vite-pwa/sveltekit` 2.0.6 and `vite-plugin-pwa` 2.0.0. The API is new, so older examples with `SvelteKitPWA` and `injectManifest` fail. This configuration built and worked in Chrome under the hub's policy:

```js
import { withPwa } from '@vite-pwa/sveltekit';
import adapter from '@sveltejs/adapter-static';

export default {
  plugins: [
    withPwa(
      {
        adapter: adapter(),
        output: { bundleStrategy: 'single' },
        serviceWorker: { register: false },
      },
      {
        strategies: 'buildSW',
        filename: 'sw.js',
        injectRegister: false,
        manifest: false,
        buildSW: { swSrc: 'src/sw.js' },
      },
    ),
  ],
};
```

- **The generated list already contains `./`.** Adding it again breaks `cache.addAll`, and the worker never installs.
- Custom `globPatterns` fail the build unless a `.webmanifest` exists, or `globStrict` is off. The list needs the icons and `manifest.json`, but not `qr.js`, as today.
- Name the cache `pi-shell-<hash of the file list>`, so each build gets its own and the clean-up removes the old one.
- Today's install step swallows errors from `addAll`. Keep that for the user, but let the test check that the cache is filled.
- `npm audit` reports 4 moderate issues in the plugin's build tools. They don't ship to users.

## Testing
- A browser test, `test/ui/sw.mjs`, that serves two builds from a real hub and covers install, offline, slow network, update, and the change from the old worker. Get the old worker and app from commit `3031b96`.
- Send push messages through Chrome's developer protocol (`ServiceWorker.deliverPushMessage`), and trigger the notification click inside the worker. A real push subscription isn't possible: headless Chromium refuses it with "Registration failed - permission denied" (tried on 23 December 2026).
- A unit test that the built `sw.js` lists only files that exist, with no duplicates.

## Out of scope
- The test on a real iPhone, including that the push subscription survives (story 12, T3).
- New PWA features such as an update prompt.
