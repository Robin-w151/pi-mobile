// The shared state for the old scripts: `S`, with the names it always had, on top of the stores. Reading a field
// reads the store, setting one calls its action. Fields without a store yet are plain values. Components never use
// this. It goes when the old scripts do (docs/plans/0002-svelte-ui, story 14).

import type { Stores } from "../lib/app/stores.ts";

function wrap({ connection, sessions, transcript, composer }: Stores) {
	return {
		// ── in stores ──
		/** The store's own map: changing it updates components, but only test/ui/shots.mjs may do so. */
		agents: sessions.agents,
		prompts: sessions.prompts,
		leaving: sessions.leaving,
		closing: sessions.closing,
		features: connection.features,
		voiceOff: connection.voiceOff,
		get current() {
			return sessions.current;
		},
		set current(agent) {
			sessions.show(agent);
		},
		get spawning() {
			return sessions.spawning;
		},
		set spawning(id) {
			sessions.setSpawning(id);
		},
		get view() {
			return transcript.view;
		},
		get device() {
			return connection.device;
		},
		get online() {
			return connection.online;
		},
		get attachments() {
			return composer.attachments.list;
		},
		get sending() {
			return composer.sending;
		},

		// ── plain, until the story that needs them ──
		/** Computers offered by another of yours, waiting for "Add". */
		offers: [] as unknown[],
		/** An offer already accepted from its notification. */
		accepted: undefined as string | undefined,
	};
}

export let stores: Stores;
export let S: ReturnType<typeof wrap>;

/** Gives the old scripts the app's stores. The layout calls it before it starts them. */
export function share(given: Stores): void {
	stores = given;
	S = wrap(given);
}
