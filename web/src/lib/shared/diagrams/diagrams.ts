// Diagrams, drawn from Mermaid code by the worker. The page gets an image, never the SVG's elements: in an image no script
// runs, no link works and nothing loads, whatever the code says.

import { WorkerQueue } from "../worker-queue.ts";
import type { DiagramRequest, Drawn, Look } from "./messages.ts";

/** An image of a diagram. */
export interface Drawing {
	/** The Mermaid code. */
	readonly code: string;
	readonly src: string;
	readonly width: number;
	readonly height: number;
	/** What the code calls it (`accTitle`, or the title), if it does. */
	readonly title: string;
}

/** Room around the diagram, part of the image. */
const PAD = 14;
/** How many drawings are kept, so that a text drawn anew has its diagrams at once. */
const KEPT = 60;
/** More than for other work, as each type of diagram is a file the worker loads first. */
const DRAW_MS = 30_000;

// This very form gives the worker and Mermaid files of their own.
const queue = new WorkerQueue<Omit<DiagramRequest, "id">, Drawn>(() => new Worker(new URL("./mermaid-worker.ts", import.meta.url), { type: "module" }), DRAW_MS);

const dark = matchMedia("(prefers-color-scheme: dark)");
const kept = new Map<string, Drawing>();
const keyOf = (code: string) => `${dark.matches} ${code}`;

/** The drawing of `code` in the theme of now, if there is one already. */
export const drawn = (code: string): Drawing | undefined => kept.get(keyOf(code));

/** Draws `code` in the theme of now. Nothing when it can't be drawn, or the worker didn't load. Never rejects. */
export async function draw(code: string): Promise<Drawing | undefined> {
	const key = keyOf(code);
	const look = lookNow();
	const svg = (await queue.ask({ code, look }))?.svg;
	const drawing = svg && imageOf(svg, code, look.surface);
	if (!drawing) return undefined;
	kept.delete(key);
	kept.set(key, drawing);
	if (kept.size > KEPT) kept.delete(kept.keys().next().value!);
	return drawing;
}

/** Calls `listener` when the theme changes. Returns how to stop. */
export function onTheme(listener: () => void): () => void {
	dark.addEventListener("change", listener);
	return () => dark.removeEventListener("change", listener);
}

function lookNow(): Look {
	const style = getComputedStyle(document.documentElement);
	const token = (name: string) => style.getPropertyValue(`--${name}`).trim();
	return {
		dark: dark.matches,
		font: token("sans"),
		surface: token("surface"),
		text: token("text"),
		muted: token("muted"),
		fill: token("accent-soft"),
		soft: token("panel-2"),
		line: token("border-strong"),
		note: token("warn-soft"),
	};
}

/** The SVG with its size, on the app's ground, as an image needs it. */
function imageOf(svg: string, code: string, ground: string): Drawing | undefined {
	const root = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
	const [x, y, w, h] = (root.getAttribute("viewBox") ?? "").split(/[\s,]+/).map(Number);
	if (root.localName !== "svg" || !(w > 0 && h > 0)) return undefined;
	const [left, top, width, height] = [x - PAD, y - PAD, Math.ceil(w) + 2 * PAD, Math.ceil(h) + 2 * PAD];
	const title = [...root.children].find((child) => child.localName === "title")?.textContent?.trim() ?? "";
	(root as unknown as SVGElement).style.removeProperty("max-width");
	const back = root.ownerDocument.createElementNS(root.namespaceURI, "rect");
	const set = (element: Element, all: Record<string, string | number>) => Object.entries(all).forEach(([name, value]) => element.setAttribute(name, String(value)));
	set(back, { x: left, y: top, width, height, fill: ground });
	set(root, { viewBox: `${left} ${top} ${width} ${height}`, width, height });
	root.prepend(back);
	return { code, width, height, title, src: `data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(root))}` };
}
