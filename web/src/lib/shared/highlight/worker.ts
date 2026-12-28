// The highlighter's worker: colours one piece of code after the other, away from the page. highlighter.ts starts it.
// It runs without a page, so it is checked by itself (web/tsconfig.worker.json).

import { highlight } from "./highlight.ts";
import type { FromHighlighter, HighlightRequest } from "./messages.ts";

const say = (message: FromHighlighter) => postMessage(message);

addEventListener("message", ({ data }: MessageEvent<HighlightRequest>) => {
	let html: string | undefined;
	try {
		html = highlight(data.code, data.language);
	} catch {
		// No colours. The page shows the plain text already.
	}
	say({ kind: "answer", id: data.id, html });
});
say({ kind: "ready" });
