// The tabs beside the chat: one for each file. No runes, so tests can import it.

import type { DocumentRef } from "./reading.ts";

/** What tells an open document apart: what it is asked with, and, once it has loaded, what the computer answered. */
export interface Tab {
	readonly doc: DocumentRef;
	readonly shown: DocumentRef | null;
}

/** Names a file. A step knows only its file's name, so this is undefined until the document has loaded. */
export const keyOf = ({ folder, name }: DocumentRef): string | undefined => (folder === undefined ? undefined : `${folder}/${name}`);

const fileOf = ({ doc, shown }: Tab): DocumentRef => shown ?? doc;
const isSame = (a: DocumentRef, b: DocumentRef): boolean => (a.id === b.id && a.i === b.i) || (keyOf(a) !== undefined && keyOf(a) === keyOf(b));

/** The tab of a document that is to be opened; undefined when it has none, or when that isn't known yet. */
export const findTab = <T extends Tab>(tabs: readonly T[], doc: DocumentRef): T | undefined => tabs.find((t) => isSame(t.doc, doc) || (t.shown && isSame(t.shown, doc)));

/** Another tab with the same file as `tab`, which has loaded. */
export const twinOf = <T extends Tab>(tabs: readonly T[], tab: T): T | undefined => findTab(tabs.filter((t) => t !== tab), fileOf(tab));

/** What comes to the front when `tab` closes: the one to its right, else to its left; null after the last. */
export function nextAfter<T>(tabs: readonly T[], tab: T): T | null {
	const at = tabs.indexOf(tab);
	return tabs[at + 1] ?? tabs[at - 1] ?? null;
}

/** What the tabs say. `folder` only where another file has the same name: one that is loading may turn out to be the same file. */
export function labels(tabs: readonly Tab[]): { name: string; folder: string }[] {
	const files = tabs.map(fileOf);
	return files.map(({ name, folder }) => ({ name, folder: (files.filter((f) => f.name === name && f.folder !== undefined).length > 1 && folder) || "" }));
}

/** Where a key leads from tab `at` of `count`, round the ends; undefined for keys that don't move. */
export function moveTo(key: string, at: number, count: number): number | undefined {
	if (key === "ArrowRight") return (at + 1) % count;
	if (key === "ArrowLeft") return (at - 1 + count) % count;
	if (key === "Home") return 0;
	if (key === "End") return count - 1;
	return undefined;
}
