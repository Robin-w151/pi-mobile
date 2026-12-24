// Starts the app's scripts. They share window.Pi* globals and read each other's as they load, so the
// order matters.
import "./globals.js";
import "./app.js";
import "./draft.js";
import "./voice.js";

// `npm run dev`: these scripts set up the page once, so when they or the page's markup change, start over. Other
// components update in place.
if (import.meta.hot)
	import.meta.hot.on("vite:beforeUpdate", ({ updates }) => {
		if (updates.some((u) => /\/(routes|lib\/app)\/|\/VoiceMode\.svelte$/.test(u.path))) location.reload();
	});
