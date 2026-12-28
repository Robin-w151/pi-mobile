// Documents: the text files that pi's write and edit calls touched, listed and read for the phone.
// The phone names a tool call, never a path, so it can open only what pi itself wrote in this session.

import { open, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

/** The most of a document the phone gets (bytes); a longer one is cut there, at a line's end if one is near. */
export const DOCUMENT_MAX = 500_000;
/** The most documents listed, newest first: this many Markdown files and this many others, so that a plan stays when pi changes much code after it. */
const LIST_MAX = 200;
/** As in web/src/lib/documents/kind.ts, which test/documents.test.ts checks. */
const MARKDOWN = /\.(md|markdown|mdown|mdx)$/i;
/**
 * Files that hold no text, by their ending: images (SVG is text), audio, video, fonts, archives, PDF and Office files, what
 * a compiler wrote, databases. An ending that text files have too, such as `.key`, `.dot` or `.mod`, isn't here: readDocument
 * refuses what turns out to be binary.
 */
const BINARY = new RegExp(
	`\\.(${[
		"png|jpe?g|gif|webp|avif|jxl|hei[cf]|bmp|ico|icns|cur|tiff?|psd|svgz",
		"mp3|m4a|aac|wav|aiff?|flac|og[ag]|opus|wma|midi?",
		"mp4|m4v|mov|avi|mkv|webm|og[mv]|mpe?g|wmv|flv|3gp",
		"woff2?|[ot]tf|ttc|eot",
		"zip|tar|t?gz|t?bz2?|t?xz|zst|lz4|7z|rar|jar|war|apk|aab|ipa|whl|deb|rpm|dmg|iso|img",
		"pdf|epub|doc[xm]?|dot[xm]|xl[st][xmb]?|pp[ts][xm]?|od[tspg]",
		"exe|dll|so|dylib|o|a|class|py[co]|wasm|node|bin",
		"db|db3|sqlite3?|mdb|accdb|parquet",
	].join("|")})$`,
	"i",
);
const WRITES = /^write$|edit|patch/;

/** One file pi changed: the call that last did, and which of that call's documents it is. */
export interface DocumentRow {
	/** The tool call's id. */
	id: string;
	/** Position among that call's documents: a batched edit can touch several. */
	i: number;
	name: string;
	/** Its folder, relative to the session's; empty when it is the session's own. */
	folder: string;
	/** When pi last changed it (ms epoch). */
	ts: number;
	/** No longer on disk. */
	gone?: true;
}

export interface DocumentText extends DocumentRow {
	text: string;
	/** Names this state of the file: send it back as `since` to hear `same` while nothing changed. */
	version: string;
	/** Only the first DOCUMENT_MAX bytes. */
	truncated?: true;
	/** Gone, and `text` is what pi wrote before later edits this doesn't have. */
	older?: true;
}

type Args = Record<string, unknown>;

/** The files a write or edit call names, as pi wrote the paths, without the binary ones; none for other tools. */
export function documentPaths(tool: string, args: unknown): string[] {
	if (!WRITES.test(tool) || !args || typeof args !== "object") return [];
	const a = args as Args;
	const found = new Set<string>();
	const add = (o: Args) => {
		const p = o.path ?? o.file_path;
		if (typeof p === "string" && p.trim() && !BINARY.test(p)) found.add(p);
	};
	add(a);
	for (const v of Object.values(a)) if (Array.isArray(v)) for (const o of v) if (o && typeof o === "object") add(o as Args);
	return [...found];
}

/** A path as pi's file tools resolve it: `@` and odd spaces dropped, `~` expanded, relative to the session's folder. */
function toDisk(path: string, cwd: string): string {
	const p = path.replace(/[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g, " ").replace(/^@/, "");
	if (p === "~" || p.startsWith("~/") || p.startsWith(`~${sep}`)) return join(homedir(), p.slice(2));
	return resolve(cwd, p);
}

function folderOf(path: string, cwd: string): string {
	const dir = dirname(path);
	const rel = relative(cwd, dir);
	if (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)) return rel;
	const home = relative(homedir(), dir);
	return home === ".." || home.startsWith(`..${sep}`) || isAbsolute(home) ? dir : join("~", home);
}

interface Change {
	id: string;
	i: number;
	path: string;
	ts: number;
	/** The whole text, when the call was a write. */
	content?: string;
}

/** Every successful change to a file, oldest first, on every branch: files stay when you go back in a session. */
function changes(entries: readonly any[], cwd: string): Change[] {
	const calls = new Map<string, { name: string; args: any }>();
	const out: Change[] = [];
	for (const e of entries) {
		const m = e?.type === "message" ? e.message : undefined;
		if (m?.role === "assistant" && Array.isArray(m.content)) {
			for (const c of m.content) if (c?.type === "toolCall") calls.set(c.id, { name: String(c.name), args: c.arguments });
		} else if (m?.role === "toolResult" && !m.isError) {
			const call = calls.get(m.toolCallId);
			if (!call) continue;
			const ts = typeof m.timestamp === "number" ? m.timestamp : Date.parse(e.timestamp) || 0;
			for (const [i, p] of documentPaths(call.name, call.args).entries()) {
				const content = call.name === "write" && typeof call.args.content === "string" ? call.args.content : undefined;
				out.push({ id: m.toolCallId, i, path: toDisk(p, cwd), ts, content });
			}
		}
	}
	return out;
}

const row = (c: Change, cwd: string): DocumentRow => ({ id: c.id, i: c.i, name: basename(c.path), folder: folderOf(c.path, cwd), ts: c.ts });

async function fileAt(path: string) {
	try {
		return await stat(path);
	} catch (e: any) {
		if (e?.code === "ENOENT" || e?.code === "ENOTDIR") return undefined;
		throw new Error(`can't read ${basename(path)} (${e?.code ?? "error"})`);
	}
}

/** The session's documents, each once, latest change first. */
export async function listDocuments(entries: readonly any[], cwd: string): Promise<DocumentRow[]> {
	const last = new Map<string, Change>();
	for (const c of changes(entries, cwd)) {
		last.delete(c.path); // so the map's order is that of the last change
		last.set(c.path, c);
	}
	let [markdown, others] = [0, 0];
	const newest = [...last.values()]
		.reverse()
		.sort((a, b) => b.ts - a.ts)
		.filter((c) => (MARKDOWN.test(c.path) ? ++markdown : ++others) <= LIST_MAX);
	return Promise.all(
		newest.map(async (c) => {
			// One that can't be looked at is still listed; opening it says why.
			const there = await fileAt(c.path).catch(() => true);
			return { ...row(c, cwd), ...(there ? {} : { gone: true as const }) };
		}),
	);
}

/**
 * A document as it is on disk now, or, once deleted, as pi last wrote it. `{ same: true }` when it is
 * still at `since`.
 */
export async function readDocument(
	entries: readonly any[],
	cwd: string,
	id: string,
	i = 0,
	since?: string,
): Promise<DocumentText | { same: true }> {
	const all = changes(entries, cwd);
	const asked = all.findLast((c) => c.id === id && c.i === i);
	if (!asked) throw new Error("that file is no longer in this session");
	const mine = all.filter((c) => c.path === asked.path);
	const base = row(mine.at(-1)!, cwd);
	const file = await fileAt(asked.path);
	if (!file) {
		const at = mine.findLastIndex((c) => c.content !== undefined);
		if (at < 0) throw new Error(`${base.name} was deleted, and pi only edited it, so there is no copy in the session`);
		const version = `gone:${mine[at].id}:${mine.length}`;
		if (since === version) return { same: true };
		const whole = Buffer.from(mine[at].content!);
		return { ...base, ...cut(whole.subarray(0, DOCUMENT_MAX), whole.length), version, gone: true, ...(at < mine.length - 1 ? { older: true as const } : {}) };
	}
	if (!file.isFile()) throw new Error(`${base.name} is not a file`);
	const version = `${file.mtimeMs}:${file.size}`;
	if (since === version) return { same: true };
	let bytes: Buffer;
	try {
		const f = await open(asked.path, "r");
		try {
			const buf = Buffer.alloc(Math.min(file.size, DOCUMENT_MAX));
			let n = 0;
			while (n < buf.length) {
				const { bytesRead } = await f.read(buf, n, buf.length - n, n);
				if (!bytesRead) break;
				n += bytesRead;
			}
			bytes = buf.subarray(0, n);
		} finally {
			await f.close();
		}
	} catch (e: any) {
		throw new Error(`can't read ${base.name} (${e?.code ?? "error"})`);
	}
	if (bytes.includes(0)) throw new Error(`${base.name} is not a text file`);
	return { ...base, ...cut(bytes, file.size), version };
}

function cut(bytes: Buffer, size: number): { text: string; truncated?: true } {
	if (size <= DOCUMENT_MAX) return { text: bytes.toString("utf8") };
	const end = bytes.lastIndexOf(10);
	// At a line's end, unless that drops much: minified code may be one long line after a short comment.
	if (end > bytes.length * 0.9) return { text: bytes.subarray(0, end).toString("utf8"), truncated: true };
	// `stream` leaves out a character that is cut in the middle.
	return { text: new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes, { stream: true }), truncated: true };
}
