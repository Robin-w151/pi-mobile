// One of your messages while its sheet is open: finding it again, and the words about it. No runes, so tests can import
// it.

import type { Item } from "../../../../../src/protocol.ts";
import type { Attachment } from "../../shared/attachments/files.ts";
import type { AttachmentList, SentFile, SentImage } from "../../shared/attachments/attachments.svelte.ts";
import type { Page } from "../items.svelte.ts";
import type { TranscriptView } from "../transcript.svelte.ts";

export type YourMessage = Extract<Item, { k: "user" }>;

/** Whether a message is still in its session, as far as the phone can tell. */
export const Presence = {
	Here: "here",
	Gone: "gone",
	/** Its session isn't on screen or is loading, or older messages aren't loaded. */
	Unknown: "unknown",
} as const;
export type Presence = (typeof Presence)[keyof typeof Presence];

/** `view` and `pages`: the transcript on screen. */
export function presence({ id, ts }: YourMessage, agent: string, { view, pages }: { view: TranscriptView | null; pages: readonly Page[] }): Presence {
	if (!view || view.agent !== agent || view.loading) return Presence.Unknown;
	// A live item's id is temporary; its timestamp still finds it after a reload.
	for (const { entries } of pages) for (const e of entries) if (e.kind === "plain" && e.item.k === "user" && (e.item.id === id || e.item.ts === ts)) return Presence.Here;
	return view.start === 0 ? Presence.Gone : Presence.Unknown;
}
export const GONE = "This message is no longer in the session: pi went back past it or started over.";

export const REDO_NOTE = "pi goes back to just before this message. What came after stays in the session's history (/tree in pi), but files pi changed stay changed.";

/** What a message is about, on one line: how it starts, else what it carries ("monthly-report.pdf", "An image and a file"). */
export function aboutMessage({ text, images, files = [] }: YourMessage): string {
	const first = text.trim().split("\n")[0];
	if (first) return first.length > 80 ? `${first.slice(0, 79)}…` : first;
	if (files.length === 1 && !images) return files[0];
	const parts = [images && (images === 1 ? "an image" : `${images} images`), files.length && (files.length === 1 ? "a file" : `${files.length} files`)].filter(Boolean);
	const words = parts.join(" and ");
	return words.charAt(0).toUpperCase() + words.slice(1);
}

/** An edited message, as pi takes it: which of its own attachments it keeps, by their position, and the new ones. */
export interface Edit {
	text: string;
	keepImages: number[];
	keepFiles: number[];
	images: SentImage[];
	files: SentFile[];
}
export function editOf(text: string, attachments: Pick<AttachmentList, "list" | "images" | "files">): Edit {
	const kept = (kind: Attachment["kind"]) => attachments.list.flatMap((a) => (a.kind === kind && "orig" in a ? [a.orig] : []));
	return { text, keepImages: kept("image"), keepFiles: kept("file"), images: attachments.images, files: attachments.files };
}
