// A diff as the parts to draw: added, removed and heading lines one by one, the lines between them together.

/** What a part is; the values are its classes. */
export const DiffClass = {
	Added: "a",
	Removed: "d",
	/** Says which lines follow. */
	Heading: "h",
	Unchanged: "",
} as const;
export type DiffClass = (typeof DiffClass)[keyof typeof DiffClass];

export interface DiffPart {
	cls: DiffClass;
	text: string;
}

const CLS: Record<string, DiffClass> = { "+": DiffClass.Added, "-": DiffClass.Removed, "@": DiffClass.Heading };

export function diffParts(diff: string): DiffPart[] {
	const parts: DiffPart[] = [];
	for (const line of diff.split("\n")) {
		const cls = CLS[line[0]] ?? DiffClass.Unchanged;
		const last = parts.at(-1);
		if (cls) parts.push({ cls, text: line });
		else if (last?.cls === DiffClass.Unchanged) last.text += `${line}\n`;
		else parts.push({ cls, text: `${line}\n` });
	}
	return parts;
}
