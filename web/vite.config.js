import adapter from "@sveltejs/adapter-static";
import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vite";

export default defineConfig({
	plugins: [
		sveltekit({
			adapter: adapter(),
			// After an update the hub serves only the new files, so an open page must never need an old one later.
			output: { bundleStrategy: "single" },
			// The app has no use for SvelteKit's check for a new version.
			version: { pollInterval: 0 },
		}),
	],
	// Ship app.css as written: a minifier drops prefixes and fallbacks it thinks no browser needs.
	build: { cssMinify: false },
});
