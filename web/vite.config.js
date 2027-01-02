import { readFileSync } from "node:fs";
import adapter from "@sveltejs/adapter-static";
import { withPwa } from "@vite-pwa/sveltekit";
import { defineConfig } from "vite";

const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

export default defineConfig({
	// The menu shows it (src/lib/shared/version.ts).
	define: { __PILARK_VERSION__: JSON.stringify(version) },
	plugins: [
		withPwa(
			{
				adapter: adapter(),
				// After an update the hub serves only the new files, so an open page must never need an old one later.
				output: { bundleStrategy: "single" },
				// A fixed name (the default is the build time), so the same source gives the same files and phones keep
				// their copy. The app has no use for SvelteKit's check for a new version.
				version: { name: "pilark", pollInterval: 0 },
				// The app registers the worker itself (src/lib/notifications/notifications.svelte.ts).
				serviceWorker: { register: false },
			},
			{
				// src/sw.js as written, with the list of files it copies filled in.
				strategies: "buildSW",
				filename: "sw.js",
				injectRegister: false,
				// static/manifest.json is the manifest.
				manifest: false,
				buildSW: {
					swSrc: "src/sw.js",
					// What the app needs to start. Not qr.js: most visits never scan. Nor what draws diagrams, which is large:
					// the worker keeps a copy of those files once they were used.
					globIgnores: ["client/_app/immutable/workers/mermaid-worker-*.js", "client/_app/immutable/workers/chunks/**"],
					globPatterns: [
						"prerendered/pages/index.html",
						"client/_app/immutable/**/*.{js,css}",
						"client/*.{png,svg}",
						// The plugin insists on a pattern for .webmanifest, and a pattern without a file fails the build.
						"client/manifest.{json,webmanifest}",
					],
				},
			},
		),
	],
	// `npm run dev` serves the app with hot reload; its hub is the scripted one from `npm run ui`.
	server: { proxy: { "/api": "http://127.0.0.1:7979" } },
	// Only `npm run dev`: Vite looks for libraries in the page's files, and one it first meets in the worker reloads the page.
	optimizeDeps: { entries: ["src/lib/shared/highlight/worker.ts", "src/lib/shared/diagrams/mermaid-worker.ts"] },
	// Lets a worker load parts of itself later, as the one for diagrams does with each type of them.
	worker: { format: "es" },
	// Ship app.css as written: a minifier drops prefixes and fallbacks it thinks no browser needs.
	build: { cssMinify: false },
});
