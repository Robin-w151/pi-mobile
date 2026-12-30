import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { asksForTrust, saveTrust } from "../src/project-trust.ts";
import { isTrust, trustArgs } from "../src/trust.ts";

const root = realpathSync(mkdtempSync(join(tmpdir(), "pilark-trust-")));
const agentDir = join(root, "agent");
const was = process.env.PI_CODING_AGENT_DIR;
process.env.PI_CODING_AGENT_DIR = agentDir;
after(() => {
	if (was === undefined) delete process.env.PI_CODING_AGENT_DIR;
	else process.env.PI_CODING_AGENT_DIR = was;
	rmSync(root, { recursive: true, force: true });
});
const folder = (name: string, ...inside: string[]) => {
	mkdirSync(join(root, name, ...inside), { recursive: true });
	return join(root, name);
};
mkdirSync(agentDir);

test("the phone asks where pi would: resources in the folder or above it, and no decision", async () => {
	assert.equal(await asksForTrust(folder("plain")), false);
	assert.equal(await asksForTrust(folder("bare", ".pi")), false, "nothing in it to load");
	assert.equal(await asksForTrust(folder("own", ".pi", "extensions")), true);
	folder("mono", ".agents", "skills");
	assert.equal(await asksForTrust(folder("mono/pkg")), true);
});

test("a decision for the folder or its parent, or pi's default, answers it", async () => {
	const own = folder("saved", ".pi", "skills");
	assert.equal(await asksForTrust(own), true);
	await saveTrust(own);
	assert.equal(await asksForTrust(own), false);
	assert.deepEqual(JSON.parse(readFileSync(join(agentDir, "trust.json"), "utf8")), { [own]: true }, "where pi looks");

	const child = folder("parent/child", ".pi", "skills");
	writeFileSync(join(agentDir, "trust.json"), JSON.stringify({ [join(root, "parent")]: false }));
	assert.equal(await asksForTrust(child), false, "declined counts too");

	writeFileSync(join(agentDir, "settings.json"), JSON.stringify({ defaultProjectTrust: "never" }));
	assert.equal(await asksForTrust(own), false);
	rmSync(join(agentDir, "settings.json"));
	assert.equal(await asksForTrust(own), true);
	writeFileSync(join(agentDir, "trust.json"), "broken");
	await assert.rejects(asksForTrust(own), /trust\.json/, "a new pi would end with this error");
	await assert.rejects(asksForTrust(folder("plain")), /trust\.json/, "in any folder");
});

test("the answer becomes pi's argument", () => {
	assert.deepEqual([undefined, "ask", "always", "once", "no"].map((t) => trustArgs(t as any)), [[], [], ["--approve"], ["--approve"], ["--no-approve"]]);
	assert.deepEqual(["once", "yes", undefined, {}].map(isTrust), [true, false, false, false]);
});
