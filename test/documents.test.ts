// The text files pi wrote, listed and read for the phone (src/documents.ts).

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { DOCUMENT_MAX, documentPaths, listDocuments, readDocument } from "../src/documents.ts";
import { Kind, kindOf } from "../web/src/lib/documents/kind.ts";

const cwd = mkdtempSync(join(tmpdir(), "pi-docs-"));
const other = mkdtempSync(join(tmpdir(), "pi-docs-other-"));
after(() => [cwd, other].forEach((d) => rmSync(d, { recursive: true, force: true })));

const step = (id: string, name: string, args: object, ts: number, isError = false) => [
	{ type: "message", message: { role: "assistant", content: [{ type: "toolCall", id, name, arguments: args }] } },
	{ type: "message", message: { role: "toolResult", toolCallId: id, isError, timestamp: ts } },
];
const read = async (entries: any[], id: string, i = 0) => (await readDocument(entries, cwd, id, i)) as Exclude<Awaited<ReturnType<typeof readDocument>>, { same: true }>;

test("documentPaths: the files a write or edit names, nothing else", () => {
	assert.deepEqual(documentPaths("write", { path: "a.md" }), ["a.md"]);
	assert.deepEqual(documentPaths("edit", { file_path: "A.MARKDOWN" }), ["A.MARKDOWN"]);
	assert.deepEqual(documentPaths("multi_edit", { edits: [{ path: "a.md" }, { path: "b.ts" }, { path: "c.md" }, { path: "a.md" }, null] }), ["a.md", "b.ts", "c.md"]);
	assert.deepEqual(documentPaths("write", { path: "a.ts", content: "a.md" }), ["a.ts"]);
	assert.deepEqual(documentPaths("write", { path: "" }), []);
	assert.deepEqual(documentPaths("read", { path: "a.md" }), []);
	assert.deepEqual(documentPaths("write", undefined), []);
});

test("documentPaths: not the files whose ending says that they are binary", () => {
	const named = (paths: string[]) => paths.filter((path) => documentPaths("write", { path }).length);
	const text = ["src/app.ts", "Makefile", "LICENSE", ".env", ".gitignore", "logo.svg", "run.log", "data", "a.xyz", "server.key", "go.mod", "graph.dot", "png", "png.txt", "archive.zip/notes"];
	assert.deepEqual(named(text), text);
	assert.deepEqual(named(["logo.png", "a/PHOTO.JPG", "x.jpeg", "x.heic", "x.mp3", "x.mp4", "x.woff2", "x.ttf", "x.zip", "x.tar.gz", "x.tgz", "x.pdf", "x.docx", "x.xls", "x.pptx", "x.pyc", "x.wasm", "x.so", "x.sqlite", "x.db"]), []);
});

test("each document once, latest change first; failed and unfinished writes left out", async () => {
	mkdirSync(join(cwd, "docs"), { recursive: true });
	for (const f of [join(cwd, "docs/a.md"), join(cwd, "b.md"), join(other, "o.md")]) writeFileSync(f, "x");
	const entries = [
		...step("1", "write", { path: "docs/a.md", content: "x" }, 1),
		...step("2", "write", { path: "@b.md", content: "x" }, 2),
		...step("3", "write", { path: join(other, "o.md"), content: "x" }, 3),
		...step("4", "write", { path: "gone.md", content: "x" }, 4),
		...step("5", "edit", { path: join(cwd, "docs/a.md"), edits: [] }, 5),
		...step("6", "write", { path: "failed.md", content: "x" }, 6, true),
		step("7", "write", { path: "running.md", content: "x" }, 7)[0],
	];
	assert.deepEqual(await listDocuments(entries, cwd), [
		{ id: "5", i: 0, name: "a.md", folder: "docs", ts: 5 },
		{ id: "4", i: 0, name: "gone.md", folder: "", ts: 4, gone: true },
		{ id: "3", i: 0, name: "o.md", folder: other, ts: 3 },
		{ id: "2", i: 0, name: "b.md", folder: "", ts: 2 },
	]);
	const home = await listDocuments(step("h", "write", { path: "~/pi-mobile-no-such/x.md", content: "" }, 1), cwd);
	assert.equal(home[0].folder, homedir() === cwd ? "pi-mobile-no-such" : join("~", "pi-mobile-no-such"));
	await assert.rejects(readDocument(entries, cwd, "6"), /that file is no longer in this session/);
	await assert.rejects(readDocument(entries, cwd, "7"), /no longer in this session/);
	await assert.rejects(readDocument(entries, cwd, "docs/a.md"), /no longer in this session/);
	await assert.rejects(readDocument(entries, cwd, "1", 1), /no longer in this session/);
});

test("the list has 200 Markdown files and 200 others, the newest of each", async () => {
	const many = (ending: string, from: number) => Array.from({ length: 250 }, (_, n) => step(`${ending}${n}`, "write", { path: `many/${n}.${ending}`, content: "" }, from + n)).flat();
	const listed = async (entries: any[]) => (await listDocuments(entries, cwd)).map((d) => d.name);
	const plan = step("plan", "write", { path: "docs/PLAN.MD", content: "" }, 1);
	const code = await listed([...plan, ...many("ts", 10)]);
	assert.deepEqual([code.length, code[0], code.at(-2), code.at(-1)], [201, "249.ts", "50.ts", "PLAN.MD"]);
	const docs = await listed([...step("s", "write", { path: "a.ts", content: "" }, 1), ...many("md", 10), ...many("log", 500)]);
	assert.deepEqual([docs.length, docs[0], docs[199], docs[200], docs.at(-1)], [400, "249.log", "50.log", "249.md", "50.md"]);
});

test("reading: what is on disk now, and `same` until it changes", async () => {
	const f = join(cwd, "live.md");
	writeFileSync(f, "one");
	const entries = step("1", "write", { path: "live.md", content: "one" }, 1);
	const d = await read(entries, "1");
	assert.equal(d.text, "one");
	assert.deepEqual(await readDocument(entries, cwd, "1", 0, d.version), { same: true });
	writeFileSync(f, "two");
	utimesSync(f, 1000, 1000);
	assert.equal(((await readDocument(entries, cwd, "1", 0, d.version)) as any).text, "two");
});

test("a deleted document: what pi wrote, saying when later edits are missing", async () => {
	const entries = step("1", "write", { path: "del.md", content: "first" }, 1);
	const d = await read(entries, "1");
	assert.deepEqual([d.text, d.gone, d.older], ["first", true, undefined]);
	assert.deepEqual(await readDocument(entries, cwd, "1", 0, d.version), { same: true });
	const later = await read([...entries, ...step("2", "edit", { path: "del.md", edits: [] }, 2)], "2");
	assert.deepEqual([later.text, later.gone, later.older], ["first", true, true]);
	await assert.rejects(readDocument(step("3", "edit", { path: "only-edited.md", edits: [] }, 1), cwd, "3"), /was deleted/);
});

test("too long is cut at a line end; binaries and folders are refused", async () => {
	writeFileSync(join(cwd, "long.md"), "0123456789é\n".repeat(DOCUMENT_MAX / 10));
	const long = await read(step("1", "edit", { path: "long.md" }, 1), "1");
	assert.equal(long.truncated, true);
	assert.ok(long.text.length < DOCUMENT_MAX && long.text.endsWith("9é"));
	// The only line end is far from the limit, which lies in the middle of an é.
	writeFileSync(join(cwd, "lib.min.js"), `/* a */\n${"é".repeat(DOCUMENT_MAX)}`);
	const line = await read(step("1", "edit", { path: "lib.min.js" }, 1), "1");
	assert.deepEqual([line.truncated, line.text], [true, `/* a */\n${"é".repeat(DOCUMENT_MAX / 2 - 4)}`]);
	writeFileSync(join(cwd, "lib2.min.js"), `/* ab */\n${"é".repeat(DOCUMENT_MAX)}`);
	assert.equal((await read(step("1", "edit", { path: "lib2.min.js" }, 1), "1")).text, `/* ab */\n${"é".repeat(DOCUMENT_MAX / 2 - 5)}`);
	writeFileSync(join(cwd, "bin.md"), Buffer.from([1, 0, 2]));
	await assert.rejects(readDocument(step("1", "edit", { path: "bin.md" }, 1), cwd, "1"), /not a text file/);
	writeFileSync(join(cwd, "data"), Buffer.from("text\0more"));
	await assert.rejects(readDocument(step("1", "write", { path: "data", content: "" }, 1), cwd, "1"), /data is not a text file/);
	mkdirSync(join(cwd, "dir.md"));
	await assert.rejects(readDocument(step("1", "edit", { path: "dir.md" }, 1), cwd, "1"), /not a file/);
});

test("the list takes the same files for Markdown as the app", async () => {
	const newer = Array.from({ length: 200 }, (_, n) => step(`s${n}`, "write", { path: `many/${n}.ts`, content: "" }, 10 + n)).flat();
	for (const name of ["a.md", "A.MD", "a.markdown", "a.mdown", "a.mdx", "a.mkd", "a.md.ts", "a.txt", "md"]) {
		const listed = await listDocuments([...step("1", "write", { path: name, content: "" }, 1), ...newer], cwd);
		assert.equal(listed.some((d) => d.name === name), kindOf(name) === Kind.Markdown, name);
	}
});
