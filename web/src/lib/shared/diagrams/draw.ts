// Mermaid code to SVG. Only mermaid-worker.ts and the tests import this: the library is large.

import mermaid from "mermaid";
import type { Drawn, Look } from "./messages.ts";

/**
 * The diagram as SVG, or why there is none. Diagrams come from pi and from files, so they aren't trusted:
 * `strict` and Mermaid's limits hold whatever the code asks for, and the page only ever shows the SVG as an image.
 */
export async function draw(code: string, look: Look): Promise<Drawn> {
	try {
		const { svg } = await mermaid.render("diagram", code, {
			config: {
				securityLevel: "strict",
				// Colours as they are: an image doesn't see the page's variables, and older phones can't calculate them.
				output: { cssVariables: false },
				theme: "base",
				darkMode: look.dark,
				fontFamily: look.font,
				themeVariables: {
					fontFamily: look.font,
					fontSize: "15px",
					background: look.surface,
					primaryColor: look.fill,
					primaryTextColor: look.text,
					primaryBorderColor: look.muted,
					secondaryColor: look.soft,
					tertiaryColor: look.surface,
					lineColor: look.muted,
					clusterBorder: look.line,
					noteBkgColor: look.note,
					noteTextColor: look.text,
				},
			},
		});
		return { svg };
	} catch (e: any) {
		// Mermaid says what is wrong with the code. Anything else isn't the code's fault: a type of diagram that didn't load.
		return { failed: e?.code === "INTERNAL" };
	}
}
