// A document on the phone: what it says about it, and what an answer from its computer changes while you read. No runes,
// so tests can import it.

import type { DocumentRow, DocumentText } from "../../../../src/documents.ts";
import { ago } from "../sessions/list/sorting.ts";

/** What opens a document: the tool call that changed it and which of its files. The rest is known once it has loaded. */
export type DocumentRef = Pick<DocumentRow, "id" | "i" | "name"> & Partial<DocumentRow>;
/** `kept`: it was deleted while you read it, so the phone has it newer than the session does. */
export type ShownDocument = DocumentText & { kept?: true };
export interface Reading {
	/** The text on screen. */
	readonly shown: ShownDocument | null;
	/** A newer one, offered and not shown by itself. */
	readonly next: ShownDocument | null;
}
/** What the computer says: a text, or that nothing changed since the version it was asked with. */
export type Answer = DocumentText | { same: true };

export function read({ shown, next }: Reading, answer: Answer): Reading {
	if ("same" in answer) return { shown, next };
	if (!shown) return { shown: answer, next: null };
	if (answer.gone && !shown.gone) {
		// Deleted while you read: what the phone has is newer than pi's original in the session.
		const kept = { gone: true, kept: true, version: answer.version } as const;
		return next ? { shown, next: { ...next, ...kept } } : { shown: { ...shown, ...kept }, next };
	}
	// Saved again unchanged, or changed back.
	if (answer.text === shown.text) return { shown: answer, next: null };
	return { shown, next: answer };
}

export const NOT_SHARED = "This session is no longer shared.";

/** An error in words. */
export function documentError(message: string): string {
	if (/unknown request document/.test(message)) return "Update pi-mobile in that pi to read its files on the phone.";
	const words = message.replace(/^that document is/, "that file is"); // an older pi
	const named = / (was deleted, and pi|is not a (text )?file)/.test(words); // it starts with the file's name, which stays as it is
	return `${named ? words.charAt(0) : words.charAt(0).toUpperCase()}${words.slice(1).replace(/\.?$/, ".")}`;
}
/** Whether asking again could help. */
export const canRetry = (message: string): boolean => message !== NOT_SHARED && !/unknown request/.test(message);
/** Whether an error says that the document itself is gone. Another one, e.g. a dropped connection, passes. */
export const isLost = (message: string): boolean => /no longer in this session|was deleted/.test(message);

/** "docs/plans/rounding.md"; only the name for a file in the session's own folder. */
export const pathOf = ({ folder, name }: Pick<DocumentRef, "folder" | "name">): string => (folder ? `${folder}/${name}` : name);

/** "Deleted · docs/plans · edited 5 min ago" */
export function documentSub(d: Partial<DocumentRow>, now = Date.now()): string {
	return [d.gone && "Deleted", d.folder, d.ts && `edited ${ago(d.ts, now)}`].filter(Boolean).join(" · ");
}
/** What to know about the text on screen; empty when it is the whole document as it is now. */
export function about(d: ShownDocument): string {
	if (d.kept) return "Deleted on the computer. The text you opened stays here until you close it.";
	if (d.gone) return `Deleted on the computer. This is how pi wrote it${d.older ? ", without its later edits" : ""}.`;
	return d.truncated ? "Only the start: this file is too long to show here whole." : "";
}
