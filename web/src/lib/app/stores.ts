// The app's stores. The layout creates them once, and every component below it gets them with get…Store().

import { setComposerStore, type ComposerStoreInterface } from "../composer/composer.svelte.ts";
import { setOffersStore, type OffersStoreInterface } from "../computers/offers/offers.svelte.ts";
import { setConnectionStore, type ConnectionStoreInterface } from "../connection/connection.svelte.ts";
import { setDocumentsStore, type DocumentsStoreInterface } from "../documents/documents.svelte.ts";
import { setNotificationsStore, type NotificationsStoreInterface } from "../notifications/notifications.svelte.ts";
import { setModelsStore } from "../sessions/model/models.svelte.ts";
import { setSessionsStore, type SessionsStoreInterface } from "../sessions/sessions.svelte.ts";
import { setSheetStore, type SheetStoreInterface } from "../shared/sheet/sheet.svelte.ts";
import { setToastsStore, type ToastsStoreInterface } from "../shared/toasts/toasts.svelte.ts";
import { setImagesStore, type ImagesStoreInterface } from "../transcript/images/images.svelte.ts";
import { setTranscriptStore, type TranscriptStoreInterface } from "../transcript/transcript.svelte.ts";
import { setDictationStore, type DictationStoreInterface } from "../voice/dictation/dictation.svelte.ts";
import { setDraftStore, type DraftStoreInterface } from "../voice/draft/draft.svelte.ts";
import { setVoiceModeStore, type VoiceModeStoreInterface } from "../voice/mode/voice-mode.svelte.ts";
import { setVoicesStore } from "../voice/settings/voices.svelte.ts";

export interface Stores {
	toasts: ToastsStoreInterface;
	sheets: SheetStoreInterface;
	connection: ConnectionStoreInterface;
	sessions: SessionsStoreInterface;
	transcript: TranscriptStoreInterface;
	images: ImagesStoreInterface;
	notifications: NotificationsStoreInterface;
	offers: OffersStoreInterface;
	composer: ComposerStoreInterface;
	draft: DraftStoreInterface;
	dictation: DictationStoreInterface;
	voiceMode: VoiceModeStoreInterface;
	documents: DocumentsStoreInterface;
}

/** Call it while the layout initialises. The startup (start.ts) needs what it returns. */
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
	const offers = setOffersStore();
	const composer = setComposerStore();
	const draft = setDraftStore();
	const dictation = setDictationStore();
	setVoicesStore();
	const voiceMode = setVoiceModeStore();
	const documents = setDocumentsStore();
	return { toasts, sheets, connection, sessions, transcript, images, notifications, offers, composer, draft, dictation, voiceMode, documents };
}
