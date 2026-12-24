/**
 * The hub serves the page at `/index.html` too; SvelteKit's router knows it only as `/`.
 * @type {import('@sveltejs/kit/hooks').Reroute}
 */
export const reroute = ({ url }) => url.pathname.replace(/index\.html$/, "");
