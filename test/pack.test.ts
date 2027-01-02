import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("npm pack holds the extension, its speech code and the built app, and no app sources, tests or key files", () => {
	const out = execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], { encoding: "utf8", cwd: new URL("..", import.meta.url).pathname });
	const files: string[] = JSON.parse(out)[0].files.map((f: { path: string }) => f.path);
	// The Swift helper is compiled on the user's Mac, so its source has to ship too.
	for (const f of ["src/index.ts", "packages/pi-speech/src/host.ts", "packages/pi-speech/src/apple-stt.swift"]) assert.ok(files.includes(f), `${f} is packed`);
	for (const f of ["README.md", "PRIVACY.md", "LICENSE"]) assert.ok(files.includes(f), `${f} is packed`);
	const app = ["index.html", "sw.js", "manifest.json", "icon.svg", "icon-192.png", "icon-512.png", "apple-touch-icon.png", "qr.js", "qr.LICENSE", "highlight.LICENSE", "mermaid.LICENSE"];
	for (const f of app) assert.ok(files.includes(`web/build/${f}`), `web/build/${f} is packed`);
	// Every file the page names, under this build's name.
	const page = readFileSync(new URL("../web/build/index.html", import.meta.url), "utf8");
	const named = [...new Set([...page.matchAll(/"\.\/(_app\/[^"]+)"/g)].map((m) => m[1]))];
	assert.ok(named.some((f) => f.endsWith(".js")) && named.some((f) => f.endsWith(".css")), "the page names its script and its stylesheet");
	for (const f of named) assert.ok(files.includes(`web/build/${f}`), `web/build/${f} is packed`);
	const workers = files.filter((f) => /^web\/build\/_app\/immutable\/workers\/[^/]+\.js$/.test(f)).map((f) => f.split("/").at(-1)!.replace(/-.{8}\.js$/, ""));
	assert.deepEqual(workers.sort(), ["mermaid-worker", "worker"], "the workers of the diagrams and the highlighter are packed");
	assert.ok(files.some((f) => f.startsWith("web/build/_app/immutable/workers/chunks/")), "and the types of diagrams");
	assert.deepEqual(files.filter((f) => f.startsWith("web/") && !f.startsWith("web/build/")), []);
	assert.deepEqual(files.filter((f) => /(^|\/)test\/|\.test\.[a-z]+$/i.test(f)), []);
	assert.deepEqual(files.filter((f) => /\.(p8|pem)$/i.test(f)), []);
});

test("npx fetches the `pilark` command without pi: pi brings itself to its extensions", () => {
	const { peerDependencies, peerDependenciesMeta } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
	assert.deepEqual(Object.keys(peerDependencies).filter((name) => !peerDependenciesMeta?.[name]?.optional), []);
});
