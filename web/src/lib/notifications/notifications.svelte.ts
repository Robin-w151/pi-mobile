// Notifications on this phone: whether they are on, which computers send them, and the one-time offer to turn them on.
// Turning them on and off is still old code (legacy/app.js, `setPush`), which reports here.

import { getContext, setContext } from "svelte";
import { SvelteMap } from "svelte/reactivity";
import { getConnectionStore, type HubReply } from "../connection/connection.svelte.ts";
import { store } from "../shared/storage.ts";
import { getTranscriptStore } from "../transcript/transcript.svelte.ts";

const OFFERED_KEY = "pi-mobile-onboarded";

export interface Push {
	/** The key every computer must sign with. */
	key: string | null;
	/** This phone has a push subscription. */
	on: boolean;
	/** `key` is the one the subscription was made with. */
	fromSub: boolean;
}

/** What the offer says: turn notifications on, or first add the app to the Home Screen (iPhone Safari). */
export const Offer = { Web: "web", HomeScreen: "homescreen" } as const;
export type Offer = (typeof Offer)[keyof typeof Offer];

export interface NotificationsStoreInterface {
	readonly push: Readonly<Push>;
	/** The push key each computer signs with. */
	readonly pushKeys: ReadonlyMap<string, string>;
	/** Computers that hold this browser's push subscription (hub `pushOn`). */
	readonly notifyOn: ReadonlyMap<string, boolean>;
	/** Why sharing the subscription with a computer failed. */
	readonly notifyWhy: ReadonlyMap<string, string>;
	/** Notifications reach this phone from at least one computer (never "on" with nothing registered). */
	readonly on: boolean;
	/** The one-time offer, while it is open. */
	readonly offer: Offer | null;

	setPush: (change: Partial<Push>) => void;
	setKey: (id: string, key: string) => void;
	/** Whether a computer notifies this phone, and if not, why. */
	setNotifies: (id: string, on: boolean, why?: string) => void;
	/** The offer was answered, either way: it doesn't come again. */
	answerOffer: () => void;
}

/** This browser can show notifications at all. */
export function pushSupported(): boolean {
	return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

class NotificationsStore implements NotificationsStoreInterface {
	private readonly connection = getConnectionStore();
	private offered = $state<Offer | null>(null);

	push = $state.raw<Readonly<Push>>({ key: null, on: false, fromSub: false });
	pushKeys = new SvelteMap<string, string>();
	notifyOn = new SvelteMap<string, boolean>();
	notifyWhy = new SvelteMap<string, string>();
	on = $derived(this.push.on && [...this.notifyOn.values()].some(Boolean));
	offer = $derived(this.connection.device ? this.offered : null);

	constructor() {
		getTranscriptStore().listen({ synced: (id, hub) => this.synced(id, hub) });
	}

	/** A computer said, after a (re)connect, whether it notifies this phone. */
	private synced(id: string, hub: HubReply): void {
		const { push } = this;
		// The subscription's own key wins; without one, the computer serving the app decides.
		const key = !push.fromSub && (this.connection.get(id)?.primary || !push.key) ? hub.pushKey : push.key;
		this.push = { ...push, key, on: push.on || !!hub.pushOn };
		this.notifyOn.set(id, !!hub.pushOn);
		this.pushKeys.set(id, hub.pushKey);
		this.offered = this.offerNow();
	}

	/** Only where notifications can work, or how to get there. */
	private offerNow(): Offer | null {
		if (store.get(OFFERED_KEY)) return null;
		if (pushSupported()) return !this.on && Notification.permission !== "denied" ? Offer.Web : null;
		// iPhone Safari offers Web Push only to Home Screen apps: lead the user there.
		return /iP(hone|ad|od)/.test(navigator.userAgent) && !("standalone" in navigator && navigator.standalone) ? Offer.HomeScreen : null;
	}

	setPush = (change: Partial<Push>): void => {
		this.push = { ...this.push, ...change };
		this.turnedOn();
	};
	setKey = (id: string, key: string): void => {
		this.pushKeys.set(id, key);
	};
	setNotifies = (id: string, on: boolean, why?: string): void => {
		this.notifyOn.set(id, on);
		if (on) this.notifyWhy.delete(id);
		else if (why) this.notifyWhy.set(id, why);
		this.turnedOn();
	};
	answerOffer = (): void => {
		store.set(OFFERED_KEY, true);
		this.offered = null;
	};
	/** Turned on some other way (the menu): nothing left to offer. */
	private turnedOn(): void {
		if (this.on) this.offered = null;
	}
}

const DEFAULT_KEY = Symbol("root_notifications_store");

export function getNotificationsStore(key: symbol = DEFAULT_KEY): NotificationsStoreInterface {
	return getContext(key);
}

export function setNotificationsStore(key: symbol = DEFAULT_KEY): NotificationsStoreInterface {
	return setContext(key, new NotificationsStore());
}
