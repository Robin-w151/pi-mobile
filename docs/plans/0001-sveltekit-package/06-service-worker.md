# 06: Service worker with vite-plugin-pwa

**Epic:** [0001 SvelteKit shell and npm package](README.md)
**Owner:** Claude
**Status:** Done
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
- [x] Given a build, when the worker installs, then its cache holds every file the app needs to start.
- [x] Given a cached app and a stopped hub, when opening it, then it starts and shows its offline state.
- [x] Given a hub that answers after more than 2.5 seconds, when opening the app, then the cached copy shows.
- [x] Given a new build on a reachable hub, when opening the app, then the new version shows at once.
- [x] Given a browser with the old worker and `pi-shell-v6`, when it opens the new app, then the new worker takes over in the same registration and scope, and the old cache is gone.
- [x] Given requests to `/api/`, when they are made, then the worker doesn't handle or cache them.
- [x] Given a push message and a click on it, when handled, then the results match today's.

## Technical notes
- `@vite-pwa/sveltekit` 2.0.6 is the only new development dependency. It no longer uses `vite-plugin-pwa`: the same project's `@unplugin-pwa/vite` (0.0.10) does the work. `vite-plugin-pwa` 2.0.0 was installed, found to be loaded by nothing, and left out, which saves 328 packages. The API is new, so older examples with `SvelteKitPWA` and `injectManifest` fail. This configuration built and worked in Chrome under the hub's policy:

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
- Custom `globPatterns` fail the build unless a `.webmanifest` exists, or `globStrict` is off. One pattern for both, `client/manifest.{json,webmanifest}`, keeps the strict check. The list needs the icons and `manifest.json`, but not `qr.js`, as today.
- Name the cache `pi-shell-<hash of the file list>`, so each build gets its own and the clean-up removes the old one.
- **An update that loses a file changes nothing.** The old install step swallowed errors from `addAll`, took over and deleted the older cache. Now that every build has its own cache, that left no copy at all. So the install fails when another worker is active, which keeps its copy, and the browser tries again. A first install still swallows the error, because notifications need a worker.
- **502 and 504 count as no answer** when there is a copy: nginx sends them while the hub behind it is gone. 503 is shown, because the hub uses it to say that the app isn't built.
- `npm audit` reported moderate issues in `vite-plugin-pwa`'s build tools. Without that package, this story adds none.
- **A page is kept only with its files.** File names change with every build, so a copy of a new page without its script would open blank. When a page answers, the worker refreshes its copy only if it holds the script and stylesheet that page names. For a new build it doesn't, and that build's own worker brings a complete copy.
- **`version.name` is fixed.** By default Kit puts the build time into the script, so the same source got new names, and phones a new copy, with every build. Now the same source gives the same files. Changed code still changes the names.

## Testing
- A browser test, `test/ui/sw.mjs` (`npm run test:sw`), that serves two builds from a real hub and covers install, offline, slow network, a proxy without its hub, update, an update that loses a file, and the change from the old worker. Get the old worker and app from commit `3031b96`.
- Send push messages through Chrome's developer protocol (`ServiceWorker.deliverPushMessage`), and trigger the notification click inside the worker. A real push subscription isn't possible: headless Chromium refuses it with "Registration failed - permission denied" (tried on 23 December 2026).
- A unit test that the built `sw.js` lists only files that exist, with no duplicates.

## Out of scope
- The test on a real iPhone, including that the push subscription survives (story 12, T3).
- New PWA features such as an update prompt.
