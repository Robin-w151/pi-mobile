// A diff as the parts to draw: added, removed and heading lines one by one, the lines between them together.

export interface DiffPart {
	/** `a`: added, `d`: removed, `h`: which lines follow; empty: unchanged. */
	cls: "a" | "d" | "h" | "";
	text: string;
}

const CLS: Record<string, DiffPart["cls"]> = { "+": "a", "-": "d", "@": "h" };

export function diffParts(diff: string): DiffPart[] {
	const parts: DiffPart[] = [];
	for (const line of diff.split("\n")) {
		const cls = CLS[line[0]] ?? "";
		const last = parts.at(-1);
		if (cls) parts.push({ cls, text: line });
		else if (last?.cls === "") last.text += `${line}\n`;
		else parts.push({ cls, text: `${line}\n` });
	}
	return parts;
}
