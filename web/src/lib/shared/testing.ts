// The test hooks: the only things the app puts on `window`, and what tests may set there. The layout calls
// `giveToTests` once the app has started, and nothing in the app reads what it sets. Used by test/ui/ (shots.mjs,
// live.mjs, perf.mjs, sw.mjs) and test/e2e/.
//
// Two more go the other way: a test sets them before it needs them, or you do in the console, and the app reads them.
// - `PiVoiceDebug = []` records the events of realtime voice with timestamps, and lets `PiVoice.preview` show any state
//   (voice/mode/engine/types.ts).
// - `PiDraftDebug = { minMs, maxMs, elapsedMs }` cuts a dictation into shorter chunks, and moves the clock on for the
//   warning about its length (voice/draft/draft.svelte.ts).
//
// Find elements by their ID and class. Add something here only for what a test can't see or do on the page.

import type { Stores } from "../app/stores.ts";
import { draw } from "./diagrams/diagrams.ts";
import { highlight } from "./highlight/highlighter.ts";

function hooks({ connection, sessions, transcript, composer }: Stores) {
	return {
		/** The state tests wait for. All of it belongs to the stores. */
		S: {
			/** The store's own map: shots.mjs adds a session to it, which nothing in the app may do. */
			agents: sessions.agents,
			leaving: sessions.leaving,
			/** The store's own map too: live.mjs takes features away, as an older pi would. */
			features: connection.features,
			get view() {
				return transcript.view;
			},
			get device() {
				return connection.device;
			},
			get online() {
				return connection.online;
			},
		},
		rpc: connection.rpc,
		openAgent: transcript.openAgent,
		loadCurrent: transcript.loadCurrent,
		/** The text field. After writing to it, call `autosize`. */
		input: () => document.getElementById("input"),
		autosize: composer.autosize,
		/** Colours code in its worker: sw.mjs starts it offline. */
		highlight,
		/** Draws a diagram in its worker: sw.mjs does it offline too. */
		draw,
	};
}

declare global {
	interface Window {
		Pilark?: ReturnType<typeof hooks>;
		/** The draft store. Tests replace `open` (cite with a draft open) and call `keepAsText`. */
		PiDraft?: Stores["draft"];
		/** The voice mode store: `preview`, `active`, and `onEvent`, which tests replace. */
		PiVoice?: Stores["voiceMode"];
	}
}

/** After `start()`: the pairing code has left the address, and no connection has started yet. */
export function giveToTests(stores: Stores): void {
	window.Pilark = hooks(stores);
	window.PiDraft = stores.draft;
	window.PiVoice = stores.voiceMode;
}
