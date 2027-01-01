// Writes session files as pi does, for tests that read them through pi.

import { mkdirSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export interface SessionFile {
	id: string;
	/** The folder in its first line; none for an old session. */
	cwd?: string;
	name?: string;
	/** What you said, in order, each answered by pi. */
	prompts?: unknown[];
	/** When the last message came (ms epoch). */
	at: number;
	/** When the file last changed, if not with the last message. */
	changed?: number;
}

/** Returns the file's path. */
export function writeSession(dir: string, s: SessionFile): string {
	mkdirSync(dir, { recursive: true });
	const timestamp = new Date(s.at).toISOString();
	const entries: unknown[] = [{ type: "session", version: 3, id: s.id, timestamp, cwd: s.cwd }];
	for (const [i, content] of (s.prompts ?? ["hello"]).entries()) {
		entries.push({ type: "message", id: `u${i}`, timestamp, message: { role: "user", content, timestamp: s.at - 1 } });
		entries.push({ type: "message", id: `a${i}`, timestamp, message: { role: "assistant", content: [{ type: "text", text: "Done." }], timestamp: s.at } });
	}
	if (s.name) entries.push({ type: "session_info", id: "n", timestamp, name: s.name });
	const path = join(dir, `${timestamp.replace(/[:.]/g, "-")}_${s.id}.jsonl`);
	writeFileSync(path, `${entries.map((e) => JSON.stringify(e)).join("\n")}\n`);
	const changed = new Date(s.changed ?? s.at);
	utimesSync(path, changed, changed);
	return path;
}
