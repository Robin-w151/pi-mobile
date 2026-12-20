// `/redo`: goes back to just before one of your messages and sends it again, as it was or edited.
// The phone's "Redo from here" and "Edit and redo" send it; typed in the terminal it redoes your last
// message. It goes back the way `/tree` does, so the replies it leaves stay in the session's tree.

import type { ExtensionAPI, ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { randomId } from "./crypto.ts";

/** How the bridge finds this command: pi renames duplicates (`redo:1`, `redo:2`) when another extension has a `/redo`. */
export const REDO_DESCRIPTION = "Send your last message again, from before pi's reply";

export interface RedoJob {
	/** The user message's entry id. */
	entryId: string;
	/** What to send once pi is back before it. */
	content: string | any[];
	/** Expand slash commands and prompt templates: an edit is a fresh message; a redo resends what pi already expanded. */
	expand: boolean;
	/** Set when the command picks the job up, so the phone stops waiting for pi to reach it. */
	started?: () => void;
	/** The outcome, for the phone that asked. */
	done?: (error?: Error) => void;
}

const jobs = new Map<string, RedoJob>();

/** Leaves a job for `/redo <token>` to pick up; it is gone after a minute. */
export function queueRedo(job: RedoJob): string {
	const token = randomId(6);
	jobs.set(token, job);
	setTimeout(() => jobs.delete(token), 60_000).unref?.();
	return token;
}

/** Drops a job nobody picked up. */
export function dropRedo(token: string): boolean {
	return jobs.delete(token);
}

export function registerRedo(pi: ExtensionAPI): void {
	pi.registerCommand("redo", {
		description: REDO_DESCRIPTION,
		handler: async (args, ctx) => {
			const token = args.trim();
			const job = token ? jobs.get(token) : lastMessage(ctx);
			if (token) jobs.delete(token);
			if (!job) {
				ctx.ui.notify(token ? "That redo came too late. Try again." : "There is no message of yours to redo.", "warning");
				return;
			}
			job.started?.();
			try {
				await rewind(ctx, job.entryId);
				pi.sendUserMessage(job.content as any, { expandPromptTemplates: job.expand });
				job.done?.();
			} catch (e) {
				const error = e instanceof Error ? e : new Error(String(e));
				if (job.done) job.done(error);
				else ctx.ui.notify(error.message, "error");
			}
		},
	});
}

/** Your last message on the branch, as it was. */
function lastMessage(ctx: ExtensionCommandContext): RedoJob | undefined {
	const branch = ctx.sessionManager.getBranch() as any[];
	for (let i = branch.length - 1; i >= 0; i--) {
		const e = branch[i];
		if (e.type === "message" && e.message.role === "user") return { entryId: e.id, content: e.message.content, expand: false };
	}
	return undefined;
}

/** Stops pi if it is working, then moves the session to just before the message (pi's `/tree`). */
async function rewind(ctx: ExtensionCommandContext, entryId: string): Promise<void> {
	if (!ctx.isIdle()) {
		ctx.abort();
		await ctx.waitForIdle();
	}
	const entry = ctx.sessionManager.getEntry(entryId) as any;
	if (!entry) throw new Error("That message is no longer in this session.");
	// Going to a user message puts the session on its parent. If the message is the leaf itself (no reply
	// yet), pi treats that as being there already, so go to its parent directly.
	let target = entryId;
	if (ctx.sessionManager.getLeafId() === entryId) {
		if (!entry.parentId) throw new Error("There is nothing before that message to go back to.");
		target = entry.parentId;
	}
	// pi puts the message's text in the terminal's editor when it is empty; we send it ourselves, so keep it empty.
	const typed = editorText(ctx);
	const r = await ctx.navigateTree(target);
	if (r.cancelled) throw new Error("pi didn't go back: another extension stopped it.");
	if (typed === "") safe(() => ctx.ui.setEditorText(""));
}

function editorText(ctx: ExtensionCommandContext): string | undefined {
	if (!ctx.hasUI) return undefined;
	const t = safe(() => ctx.ui.getEditorText());
	return typeof t === "string" ? t.trim() : undefined;
}

function safe<T>(fn: () => T): T | undefined {
	try {
		return fn();
	} catch {
		return undefined;
	}
}
