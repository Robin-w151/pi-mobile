// Gives the tests their hooks, once the app's stores are there.
import "./app.js";

// `npm run dev`: the hooks hold the stores of the first page, so when it or the layout change, start over. Other
// components update in place.
if (import.meta.hot)
	import.meta.hot.on("vite:beforeUpdate", ({ updates }) => {
		if (updates.some((u) => /\/(routes|lib\/app)\//.test(u.path))) location.reload();
	});
