import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";

test("npm pack holds the extension and its speech code, and no tests or key files", () => {
	const out = execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], { encoding: "utf8", cwd: new URL("..", import.meta.url).pathname });
	const files: string[] = JSON.parse(out)[0].files.map((f: { path: string }) => f.path);
	// The Swift helper is compiled on the user's Mac, so its source has to ship too.
	for (const f of ["src/index.ts", "packages/pi-speech/src/host.ts", "packages/pi-speech/src/apple-stt.swift"]) assert.ok(files.includes(f), `${f} is packed`);
	assert.deepEqual(files.filter((f) => /(^|\/)test\/|\.test\.[a-z]+$/i.test(f)), []);
	assert.deepEqual(files.filter((f) => /\.(p8|pem)$/i.test(f)), []);
});
