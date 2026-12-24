import type { SheetStoreInterface } from "../../shared/sheet/sheet.svelte.ts";
import { ToastLevel, type ToastsStoreInterface } from "../../shared/toasts/toasts.svelte.ts";
import type { SessionsStoreInterface } from "../sessions.svelte.ts";
import Models from "./Models.svelte";
import type { ModelsStoreInterface } from "./models.svelte.ts";

interface Stores {
	sheets: SheetStoreInterface;
	toasts: ToastsStoreInterface;
	sessions: SessionsStoreInterface;
	models: ModelsStoreInterface;
}

/** The model and thinking level of the session on screen. */
export async function openModels({ sheets, toasts, sessions, models }: Stores): Promise<void> {
	const agent = sessions.current;
	if (!agent) return;
	const loading = models.load(agent);
	let name = "";
	const sheet = sheets.open(Models, { agent }, { title: "Model", subtitle: () => (models.list ? (name = sessions.agents.get(agent)?.name ?? name) : "") });
	try {
		await loading;
	} catch (e: any) {
		sheet.close();
		toasts.show(e.message, ToastLevel.Error);
	}
}
