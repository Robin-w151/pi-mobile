// Issue #2: the phone app a hub serves matches that hub's code until it restarts.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { APP_MISSING, Hub, snapshotWeb } from "../src/hub.ts";
import { DeviceStore, PushStore } from "../src/store.ts";
import { freePort, Phone } from "./phone.ts";

const dir = mkdtempSync(join(tmpdir(), "pi-snap-"));
after(() => rmSync(dir, { recursive: true, force: true }));

async function hubServing(web: ReturnType<typeof snapshotWeb>) {
	const port = await freePort();
	const hub = new Hub({ config: { port, enabled: false }, secret: "s".repeat(43), devices: new DeviceStore(dir), push: new PushStore(dir), web });
	await hub.listen();
	const get = async (p: string) => {
		const r = await fetch(`http://127.0.0.1:${port}${p}`);
		return { status: r.status, text: await r.text(), csp: r.headers.get("content-security-policy") ?? "" };
	};
	return { hub, get, port };
}

test("files changed on disk while a hub runs don't change what it serves; a restarted hub serves the new ones", async () => {
	const web = join(dir, "web");
	mkdirSync(join(web, "sub"), { recursive: true });
	writeFileSync(join(web, "index.html"), "v1 index");
	writeFileSync(join(web, "app.js"), "v1 app");
	writeFileSync(join(web, "sub", "x.css"), "v1 css");
	const first = await hubServing(snapshotWeb(web));
	try {
		// `pi update` replaces the package's files under the running hub.
		writeFileSync(join(web, "index.html"), "v2 index");
		writeFileSync(join(web, "app.js"), "v2 app");
		writeFileSync(join(web, "sub", "x.css"), "v2 css");
		writeFileSync(join(web, "new.js"), "v2 only");
		assert.equal((await first.get("/")).text, "v1 index");
		assert.equal((await first.get("/index.html")).text, "v1 index");
		assert.equal((await first.get("/app.js")).text, "v1 app");
		assert.equal((await first.get("/sub/x.css")).text, "v1 css");
		assert.equal((await first.get("/new.js")).status, 404);
		assert.equal((await first.get("/../package.json")).status, 404);
	} finally {
		first.hub.close();
	}
	const restarted = await hubServing(snapshotWeb(web));
	try {
		assert.equal((await restarted.get("/app.js")).text, "v2 app");
		assert.equal((await restarted.get("/new.js")).text, "v2 only");
	} finally {
		restarted.hub.close();
	}
});

test("by default a hub serves the package's own web app, snapshotted when the hub code loaded", async () => {
	const { hub, get } = await hubServing(undefined as never);
	try {
		const index = await get("/");
		assert.equal(index.status, 200);
		assert.match(index.text, /<html/i);
		const scripts = [...index.text.matchAll(/\bimport\("([^"]+)"\)|<script[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1] ?? m[2]);
		const styles = [...index.text.matchAll(/<link href="([^"]+)" rel="stylesheet">/g)].map((m) => m[1]);
		assert.ok(scripts.length && styles.length, "the page names its script and its stylesheet");
		for (const file of [...scripts, ...styles]) assert.equal((await get(new URL(file, "http://hub/").pathname)).status, 200, `${file} is served`);
		// SvelteKit starts the app from an inline script, which only its hash allows.
		const inline = index.text.match(/<script>([\s\S]*?)<\/script>/)?.[1];
		assert.ok(inline, "the page starts the app");
		assert.equal(directive(index.csp, "script-src"), `script-src 'self' ${sha(inline)}`);
		assert.equal((await get("/nacl.js")).status, 404, "the crypto library is part of the app's script");
	} finally {
		hub.close();
	}
});

test("the Home Screen and manifest icons are PNGs the hub serves as such (iOS draws a letter tile for an SVG)", async () => {
	const { hub, port } = await hubServing(undefined as never);
	try {
		const fetchFile = (p: string) => fetch(`http://127.0.0.1:${port}/${p}`);
		const html = await (await fetchFile("index.html")).text();
		const touch = html.match(/<link rel="apple-touch-icon" href="([^"]+)">/)?.[1];
		assert.ok(touch, "index.html names an apple-touch-icon");
		assert.match(touch, /\.png$/);
		const manifest = await (await fetchFile("manifest.json")).json();
		const pngs = [touch, ...manifest.icons.filter((i: { type: string }) => i.type === "image/png").map((i: { src: string }) => i.src)];
		assert.ok(pngs.length >= 3, "the manifest lists PNG icons");
		for (const src of pngs) {
			const r = await fetchFile(src);
			assert.equal(r.status, 200, `${src} is served`);
			assert.equal(r.headers.get("content-type"), "image/png");
			const bytes = new Uint8Array(await r.arrayBuffer());
			assert.deepEqual([...bytes.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], `${src} is a PNG`);
		}
	} finally {
		hub.close();
	}
});

const sha = (code: string) => `'sha256-${createHash("sha256").update(code).digest("base64")}'`;
const directive = (csp: string, name: string) => csp.split("; ").find((d) => d.startsWith(`${name} `));
/** Every part of the policy except `script-src`, as it was before the app was built. */
const REST =
	"default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' https://*.ts.net:*; frame-ancestors 'none'";
const withoutScriptSrc = (csp: string) => csp.split("; ").filter((d) => !d.startsWith("script-src ")).join("; ");

test("the policy allows the page's inline scripts by hash, never 'unsafe-inline', and follows the snapshot", async () => {
	const web = join(dir, "inline");
	mkdirSync(web);
	const one = "\n\t\tstart({ ü: 1 > 0 });\n\t";
	const two = " import('./app.js') ";
	const page = `<!doctype html><!-- <script>old()</script> --><script src="a.js"></script><SCRIPT defer src=b.js></SCRIPT>
<script>${one}</script><script type="module" data-src="x" title="a > src=b">${two}</script ><script async src='c.js'> </script>`;
	writeFileSync(join(web, "index.html"), page);
	const { hub, get } = await hubServing(snapshotWeb(web));
	try {
		const first = await get("/");
		assert.equal(directive(first.csp, "script-src"), `script-src 'self' ${sha(one)} ${sha(two)}`);
		assert.equal(withoutScriptSrc(first.csp), REST);
		writeFileSync(join(web, "index.html"), "<script>changed()</script>");
		assert.deepEqual(await get("/"), first);
	} finally {
		hub.close();
	}
});

test("a page without inline scripts gets script-src 'self'", async () => {
	const web = join(dir, "external");
	mkdirSync(web);
	writeFileSync(join(web, "index.html"), '<script src="app.js"></script>');
	const { hub, get } = await hubServing(snapshotWeb(web));
	try {
		const { csp } = await get("/");
		assert.equal(directive(csp, "script-src"), "script-src 'self'");
		assert.equal(withoutScriptSrc(csp), REST);
	} finally {
		hub.close();
	}
});

test("without a built app the page says how to build it, and the API still works", async () => {
	const empty = join(dir, "empty");
	mkdirSync(empty);
	for (const folder of [empty, join(dir, "missing")]) {
		const { hub, get } = await hubServing(snapshotWeb(folder));
		try {
			for (const path of ["/", "/index.html"]) {
				const r = await get(path);
				assert.equal(r.status, 503);
				assert.ok(r.text.includes(APP_MISSING));
			}
			assert.match(APP_MISSING, /npm run build/);
			assert.equal((await get("/app.js")).status, 404);
			const phone = new Phone();
			await phone.pair(hub.createPairing().links[0].url);
			assert.ok(await phone.rpc("hub"));
		} finally {
			hub.close();
		}
	}
});
