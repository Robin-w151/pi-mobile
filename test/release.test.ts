import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { isPublished } from "../.github/scripts/published.ts";
import { pushVersionTag } from "../.github/scripts/tag.ts";

/** Asks a stand-in registry, which answers with `listener`, for version 1.1.0. */
async function ask(t: TestContext, listener: RequestListener, timeoutMs?: number) {
	const server = createServer(listener).listen(0, "127.0.0.1");
	await new Promise((r) => server.once("listening", r));
	t.after(() => {
		server.closeAllConnections();
		server.close();
	});
	return isPublished({ name: "@me/pkg", version: "1.1.0", registry: `http://127.0.0.1:${(server.address() as AddressInfo).port}` }, "secret", timeoutMs);
}

const answer = (status: number, body: unknown): RequestListener => (_req, res) => res.writeHead(status).end(typeof body === "string" ? body : JSON.stringify(body));

test("release: a listed version is published, asked for with the token", async (t) => {
	let seen: unknown;
	const published = await ask(t, (req, res) => {
		seen = [req.url, req.headers.authorization];
		answer(200, { versions: { "1.0.0": {}, "1.1.0": {} } })(req, res);
	});
	assert.equal(published, true);
	assert.deepEqual(seen, ["/@me%2fpkg", "Bearer secret"]);
});

test("release: not published when the version isn't listed or the package was never published", async (t) => {
	assert.equal(await ask(t, answer(200, { versions: { "1.0.0": {}, "1.1.0-beta.1": {} } })), false);
	assert.equal(await ask(t, answer(404, { error: 'npm package "pkg" does not exist under owner "me"' })), false);
});

test("release: any other answer is an error, never \"not published\"", async (t) => {
	for (const [status, body] of [
		[401, { error: "authentication token not provided" }],
		[403, { error: "Permission not_found: read:packages" }],
		[404, "<html>Not Found</html>"],
		[404, {}],
		[404, null],
		[429, { error: "too many requests" }],
		[500, { error: "package not found" }],
		[503, ""],
		[200, ""],
		[200, '{"versions":{'],
		[200, {}],
		[200, { versions: null }],
		[200, { versions: ["1.0.0"] }],
	] as const)
		await assert.rejects(ask(t, answer(status, body)), new RegExp(`can't tell whether @me/pkg@1.1.0 is published: .* answered ${status}`), `${status} ${JSON.stringify(body)}`);
	await assert.rejects(ask(t, () => {}, 100), { name: "TimeoutError" });
	await assert.rejects(ask(t, (req) => req.socket.destroy()), /fetch failed/);
});

test("release: the tag goes on the commit that set the version, once", (t) => {
	const dir = mkdtempSync(join(tmpdir(), "pi-release-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	const work = join(dir, "work");
	const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], { cwd: work, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
	const commit = (pkg: object) => {
		writeFileSync(join(work, "package.json"), JSON.stringify(pkg));
		git("add", ".");
		git("commit", "-m", "change");
		return git("rev-parse", "HEAD");
	};
	execFileSync("git", ["init", "-q", "--bare", join(dir, "origin.git")]);
	execFileSync("git", ["init", "-q", "-b", "main", work]);
	git("remote", "add", "origin", join(dir, "origin.git"));
	const tags = () => git("ls-remote", "origin", "refs/tags/*").split("\n").filter(Boolean).map((l) => l.split("\t").reverse());

	const first = commit({ version: "1.0.0" });
	assert.equal(pushVersionTag(work), first, "the version of the first commit");
	commit({ version: "1.0.0", description: "new" });
	// The version pull request, merged with a merge commit.
	git("checkout", "-q", "-b", "release");
	commit({ version: "1.1.0" });
	git("checkout", "-q", "main");
	git("merge", "--no-ff", "-m", "merge", "release");
	const merged = git("rev-parse", "HEAD");
	commit({ version: "1.1.0", description: "newer" });
	const expected = [["refs/tags/v1.0.0", first], ["refs/tags/v1.1.0", merged]];
	assert.equal(pushVersionTag(work), merged);
	assert.deepEqual(tags(), expected);
	assert.equal(pushVersionTag(work), undefined, "already tagged");
	assert.deepEqual(tags(), expected);

	execFileSync("git", ["clone", "-q", "--depth", "1", `file://${join(dir, "origin.git")}`, "-b", "v1.1.0", join(dir, "shallow")], { stdio: "ignore" });
	assert.throws(() => pushVersionTag(join(dir, "shallow")), /whole history/);
	rmSync(join(dir, "origin.git"), { recursive: true });
	assert.throws(() => pushVersionTag(work), "an origin that can't be asked isn't one without the tag");
});
