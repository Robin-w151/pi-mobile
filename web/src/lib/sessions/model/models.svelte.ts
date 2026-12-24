// The models and thinking levels pi offers for a session, asked anew whenever the picker opens.

import { getContext, setContext } from "svelte";
import { getConnectionStore } from "../../connection/connection.svelte.ts";

export interface Model {
	provider: string;
	id: string;
	name: string;
	reasoning?: boolean;
}

/** pi's answer (`models` in src/bridge.ts). */
export interface ModelList {
	current?: { provider: string; id: string };
	thinking?: string;
	levels: string[];
	models: Model[];
}

export interface ModelsStoreInterface {
	/** What the session asked last has; null until it has answered. */
	readonly list: Readonly<ModelList> | null;
	load: (agent: string) => Promise<void>;
	setModel: (agent: string, model: Model) => Promise<void>;
	setThinking: (agent: string, level: string) => Promise<void>;
}

class ModelsStore implements ModelsStoreInterface {
	private readonly connection = getConnectionStore();
	/** Counts the requests: a late answer for another session must not replace this one's. */
	private asked = 0;

	list = $state.raw<ModelList | null>(null);

	load = async (agent: string): Promise<void> => {
		this.list = null;
		const mine = ++this.asked;
		const list: ModelList = await this.connection.call("models", {}, agent);
		if (mine === this.asked) this.list = list;
	};
	// pi's info event brings what changed.
	setModel = (agent: string, { provider, id }: Model): Promise<void> => this.connection.call("setModel", { provider, id }, agent);
	setThinking = (agent: string, level: string): Promise<void> => this.connection.call("setThinking", { level }, agent);
}

const DEFAULT_KEY = Symbol("root_models_store");

export function getModelsStore(key: symbol = DEFAULT_KEY): ModelsStoreInterface {
	return getContext(key);
}

export function setModelsStore(key: symbol = DEFAULT_KEY): ModelsStoreInterface {
	return setContext(key, new ModelsStore());
}
