// `/close`: closes this pi and its herdr tab, also from the phone (the session sheet's Close sends it).
// The last pi the phone can reach stays open and starts a new session instead, because the phone page
// is served from inside pi.

import { readdir, readFile } from "node:fs/promises";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { closeHerdrPaneAfterExit } from "./herdr.ts";

/**
 * `othersLinked` answers for a pi linked to the hub: does another linked pi keep serving the phone
 * (it takes the hub over if this one hosted it)? Undefined when this pi isn't linked.
 */
export function registerClose(pi: ExtensionAPI, othersLinked: () => Promise<boolean> | undefined): void {
	pi.registerCommand("close", {
		description: "Close this pi, or start a new session if it is the last one",
		handler: async (_args, ctx) => {
			await ctx.waitForIdle();
			// If the check fails, keep pi running: that is easier to undo.
			const others = await (othersLinked() ?? otherPiRunning()).catch(() => false);
			if (others) {
				closeHerdrPaneAfterExit();
				ctx.shutdown();
				return;
			}
			const result = await ctx.newSession();
			if (result.cancelled) ctx.ui.notify("Session not cleared.", "warning");
		},
	});
}

/** True if pi runs in another terminal. Linux only (reads /proc); elsewhere it throws, so pi stays. */
export async function otherPiRunning(): Promise<boolean> {
	const own = await processInfo(String(process.pid));
	for (const pid of await readdir("/proc")) {
		if (!/^\d+$/.test(pid)) continue;
		const other = await processInfo(pid).catch(() => undefined); // just ended
		if (other?.name === own.name && other.tty !== "0" && other.tty !== own.tty) return true;
	}
	return false;
}

// /proc/<pid>/stat looks like: 123 (pi) S ppid pgrp session tty ...
async function processInfo(pid: string) {
	const stat = await readFile(`/proc/${pid}/stat`, "utf8");
	const end = stat.lastIndexOf(")");
	return {
		name: stat.slice(stat.indexOf("(") + 1, end),
		tty: stat.slice(end + 2).split(" ")[4],
	};
}
