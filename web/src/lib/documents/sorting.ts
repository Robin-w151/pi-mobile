// The order and the search of a session's files. No runes, so tests can import it.

import type { DocumentRow } from "../../../../src/documents.ts";
import { byWords, hasWords } from "../shared/sheet/words.ts";
import { Kind, kindOf } from "./kind.ts";
import { pathOf } from "./reading.ts";

export const Sort = {
	/** The latest change first, as the computer lists them. */
	Recent: "recent",
	Name: "name",
	/** Markdown → Code → Text, in each the latest change first. */
	Type: "type",
} as const;
export type Sort = (typeof Sort)[keyof typeof Sort];
export const SORTS: ReadonlyArray<readonly [Sort, string]> = [
	[Sort.Recent, "Recent"],
	[Sort.Name, "Name"],
	[Sort.Type, "Type"],
];
const TYPES: ReadonlyArray<readonly [Kind, string]> = [
	[Kind.Markdown, "Markdown"],
	[Kind.Source, "Code"],
	[Kind.Text, "Text"],
];

/** The sort this phone remembers, or the default. */
export function documentSort(saved: unknown): Sort {
	return SORTS.find(([key]) => key === saved)?.[0] ?? Sort.Recent;
}

export interface DocumentGroup {
	/** The words over it; "" for a list that isn't split. */
	name: string;
	docs: readonly DocumentRow[];
}

const byName = (a: DocumentRow, b: DocumentRow) => byWords(a.name, b.name) || byWords(a.folder, b.folder);

/** The files as the list shows them, without empty groups. `docs` has the latest change first. */
export function documentGroups(docs: readonly DocumentRow[], sort: Sort): DocumentGroup[] {
	const groups =
		sort === Sort.Type
			? TYPES.map(([kind, name]) => ({ name, docs: docs.filter((d) => kindOf(d.name) === kind) }))
			: [{ name: "", docs: sort === Sort.Name ? [...docs].sort(byName) : docs }];
	return groups.filter((g) => g.docs.length);
}

const slashes = (path: string) => path.replaceAll("\\", "/");

/** Whether a file matches what was typed: every word is in its path, "docs/plans/rounding.md". */
export const documentMatches = (d: DocumentRow, query: string): boolean => hasWords(slashes(pathOf(d)), slashes(query));
