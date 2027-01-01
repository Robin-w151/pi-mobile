// The diagrams' worker: draws one Mermaid diagram after the other, away from the page. Mermaid is large, so it is only in
// here, and each type of diagram in a file of its own, loaded with the first of its kind. diagrams.ts starts the worker.
// It runs without a page, so it is checked by itself (web/tsconfig.worker.json).

import { draw } from "./draw.ts";
import type { DiagramRequest, FromDiagrams } from "./messages.ts";

const say = (message: FromDiagrams) => postMessage(message);

onmessage = async ({ data: { id, code, look } }: MessageEvent<DiagramRequest>) => say({ kind: "answer", id, svg: await draw(code, look) });
say({ kind: "ready" });
