// The app's stores. The layout creates them once, and every component below it gets them with get…Store().

import type { Stores } from "../../legacy/state.svelte.ts";
import { setComposerStore } from "../composer/composer.svelte.ts";
import { setConnectionStore } from "../connection/connection.svelte.ts";
import { setNotificationsStore } from "../notifications/notifications.svelte.ts";
import { setModelsStore } from "../sessions/model/models.svelte.ts";
import { setSessionsStore } from "../sessions/sessions.svelte.ts";
import { setSheetStore } from "../shared/sheet/sheet.svelte.ts";
import { setToastsStore } from "../shared/toasts/toasts.svelte.ts";
import { setImagesStore } from "../transcript/images/images.svelte.ts";
import { setTranscriptStore } from "../transcript/transcript.svelte.ts";

/** Call it while the layout initialises. The old scripts need what it returns. */
export function setStores(): Stores {
	// In this order: a store gets the ones it needs, which were created before it.
	const toasts = setToastsStore();
	const sheets = setSheetStore();
	const connection = setConnectionStore();
	const sessions = setSessionsStore();
	setModelsStore();
	const transcript = setTranscriptStore();
	const images = setImagesStore();
	const notifications = setNotificationsStore();
	const composer = setComposerStore();
	return { toasts, sheets, connection, sessions, transcript, images, notifications, composer };
}
