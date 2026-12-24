// What the tests reach of the app: `window.PiMobile`, `PiDraft` and `PiVoice` (test/ui/, test/e2e/).
import { S, stores } from "./state.svelte.ts";

const { connection, transcript, composer, draft, voiceMode } = stores;

// Tests replace `open` (cite with a draft open) and call `keepAsText` (test/e2e/draft.mjs).
window.PiDraft = draft;
// `preview`, `active`, and `onEvent`, which they replace.
window.PiVoice = voiceMode;
window.PiMobile = {
	S,
	rpc: connection.rpc,
	openAgent: transcript.openAgent,
	loadCurrent: transcript.loadCurrent,
	input: () => document.getElementById("input"),
	autosize: composer.autosize,
};
