import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";

// The npm package is the extension only: never a signing key.
test("npm pack excludes key files", () => {
	const out = execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], { encoding: "utf8", cwd: new URL("..", import.meta.url).pathname });
	const files: string[] = JSON.parse(out)[0].files.map((f: { path: string }) => f.path);
	assert.ok(files.includes("src/index.ts"), "sanity: the extension is packed");
	assert.deepEqual(files.filter((f) => /\.(p8|pem)$/i.test(f)), []);
});
