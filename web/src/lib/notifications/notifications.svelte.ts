// Notifications on this phone: turning them on and off, which computers send them, and the one-time offer to turn them
// on. The phone has one push subscription. Every computer sends its own notifications to it, so all of them have to sign
// with the key it was made with.

import { getContext, setContext } from "svelte";
import { SvelteMap } from "svelte/reactivity";
import { getConnectionStore, type HubReply } from "../connection/connection.svelte.ts";
import { b64u, unb64u } from "../connection/crypto.ts";
import { MachineState } from "../connection/fleet.ts";
import { store } from "../shared/storage.ts";
import { getToastsStore, ToastLevel } from "../shared/toasts/toasts.svelte.ts";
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
	/** Computers that hold this browser's push subscription (hub `pushOn`). */
	readonly notifyOn: ReadonlyMap<string, boolean>;
	/** Why sharing the subscription with a computer failed. */
	readonly notifyWhy: ReadonlyMap<string, string>;
	/** Notifications reach this phone from at least one computer (never "on" with nothing registered). */
	readonly on: boolean;
	/** The one-time offer, while it is open. */
	readonly offer: Offer | null;

	/** Registers the service worker, which also keeps a copy of the app, and learns whether this phone has a subscription. */
	start: () => void;
	/** Call it in the tap, with nothing awaited before: iOS asks for permission only there. */
	turnOn: () => Promise<void>;
	turnOff: () => Promise<void>;
	/** Moves every computer to a new signing key, so a removed one can no longer notify this phone. */
	rotateKey: () => Promise<void>;
	/** The offer was answered, either way: it doesn't come again. */
	answerOffer: () => void;
}

/** This browser can show notifications at all. */
export function pushSupported(): boolean {
	return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

/** The key a subscription was made with. */
const keyOf = (sub: PushSubscription): string | null => (sub.options.applicationServerKey ? b64u(new Uint8Array(sub.options.applicationServerKey)) : null);

class NotificationsStore implements NotificationsStoreInterface {
	private readonly toasts = getToastsStore();
	private readonly connection = getConnectionStore();
	private offered = $state<Offer | null>(null);
	/** The key each computer signs with. */
	private readonly keys = new Map<string, string>();

	push = $state.raw<Readonly<Push>>({ key: null, on: false, fromSub: false });
	notifyOn = new SvelteMap<string, boolean>();
	notifyWhy = new SvelteMap<string, string>();
	on = $derived(this.push.on && this.connection.machines.some((m) => this.notifyOn.get(m.id)));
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
		this.keys.set(id, hub.pushKey);
		this.offered = this.offerNow();
		// Give one that doesn't know this phone's subscription, or signs with another key, what it needs.
		if (this.push.on && (!hub.pushOn || hub.pushKey !== key)) void this.share(id);
	}

	/** Only where notifications can work, or how to get there. */
	private offerNow(): Offer | null {
		if (store.get(OFFERED_KEY)) return null;
		if (pushSupported()) return !this.on && Notification.permission !== "denied" ? Offer.Web : null;
		// iPhone Safari offers Web Push only to Home Screen apps: lead the user there.
		return /iP(hone|ad|od)/.test(navigator.userAgent) && !("standalone" in navigator && navigator.standalone) ? Offer.HomeScreen : null;
	}

	start = (): void => {
		if (!("serviceWorker" in navigator)) return;
		navigator.serviceWorker.register("sw.js").catch(() => {});
		if (!pushSupported()) return;
		navigator.serviceWorker.ready
			.then((reg) => reg.pushManager.getSubscription())
			.then((sub) => {
				const key = sub && keyOf(sub);
				if (key) this.change({ key, fromSub: true, on: true });
			})
			.catch(() => {});
	};

	turnOn = async (): Promise<void> => {
		try {
			if ((await Notification.requestPermission()) !== "granted") throw new Error("notifications are blocked for this site");
			const reg = await this.worker();
			let sub = await reg.pushManager.getSubscription();
			if (!sub) {
				if (!this.push.key) throw new Error("no computer has answered yet. Try again when it is online.");
				sub = await this.subscribe(reg, unb64u(this.push.key));
			}
			this.change({ key: keyOf(sub), fromSub: true });
			const { machines } = this.connection;
			const ok = await Promise.all(machines.map((m) => this.share(m.id, sub)));
			// Never "on" with nothing registered: say which computer refused and why.
			if (!ok.some(Boolean)) {
				await sub.unsubscribe().catch(() => {});
				this.unsubscribed();
				const why = this.connection.machines.map((m) => `${m.name || "your computer"}: ${m.state !== MachineState.Online ? "not reachable" : this.notifyWhy.get(m.id) || "no answer"}`);
				throw new Error(`no computer accepted this phone (${why.join("; ")}). Try again when it is online.`);
			}
			this.change({ on: true });
			const missed = ok.filter((x) => !x).length;
			this.toasts.show(missed ? `Notifications on (${missed} computer${missed === 1 ? "" : "s"} not yet: see the menu)` : "Notifications on");
		} catch (e: any) {
			this.toasts.show(`Notifications: ${e.message}`, ToastLevel.Error);
		}
	};

	turnOff = async (): Promise<void> => {
		try {
			const sub = await (await this.worker()).pushManager.getSubscription();
			const { machines } = this.connection;
			await Promise.all(machines.map((m) => this.connection.rpcOn(m.id, "push", { subscription: null }).catch(() => {})));
			await sub?.unsubscribe();
			this.unsubscribed();
			for (const m of machines) this.setNotifies(m.id, false);
			this.toasts.show("Notifications off");
		} catch (e: any) {
			this.toasts.show(`Notifications: ${e.message}`, ToastLevel.Error);
		}
	};

	rotateKey = async (): Promise<void> => {
		if (!pushSupported() || !this.push.on) return;
		try {
			const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]);
			const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
			const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
			const vapid = { publicKey: b64u(raw), privateKey: jwk.d };
			const reg = await navigator.serviceWorker.ready;
			await (await reg.pushManager.getSubscription())?.unsubscribe();
			const sub = await this.subscribe(reg, raw);
			this.change({ key: vapid.publicKey, fromSub: true });
			await Promise.all(
				this.connection.machines.map((m) =>
					this.connection.rpcOn(m.id, "push", { subscription: sub.toJSON(), vapid }).then(
						() => this.accepted(m.id),
						// It gets the new one when it reconnects (`synced`).
						(e) => this.setNotifies(m.id, false, e.message),
					),
				),
			);
		} catch {}
	};

	private async worker(): Promise<ServiceWorkerRegistration> {
		const reg = await navigator.serviceWorker.register("sw.js");
		await navigator.serviceWorker.ready;
		return reg;
	}
	private subscribe(reg: ServiceWorkerRegistration, key: BufferSource): Promise<PushSubscription> {
		return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
	}

	/** Gives a computer this phone's subscription, and the key if it signs with another one; true once it notifies this phone. */
	private async share(id: string, sub?: PushSubscription | null): Promise<boolean> {
		try {
			sub ??= await (await navigator.serviceWorker.ready).pushManager.getSubscription();
			if (!sub) return false;
			const hub = await this.connection.rpcOn(id, "push", { subscription: sub.toJSON() });
			const { key } = this.push;
			if (hub?.pushKey && key && hub.pushKey !== key) {
				const source = this.connection.machines.find((m) => m.id !== id && m.state === MachineState.Online && this.keys.get(m.id) === key);
				if (!source) {
					this.setNotifies(id, false, "it signs notifications with another key; turn notifications off and on again");
					return false;
				}
				const vapid = await this.connection.rpcOn(source.id, "vapid", {});
				await this.connection.rpcOn(id, "push", { subscription: sub.toJSON(), vapid });
			}
			this.accepted(id);
			return true;
		} catch (e: any) {
			this.setNotifies(id, false, e.message || "it refused the subscription");
			return false;
		}
	}

	private change(change: Partial<Push>): void {
		this.push = { ...this.push, ...change };
		this.turnedOn();
	}
	/** The next subscription may use another key: the one of the computer serving the app, as after a start. */
	private unsubscribed(): void {
		const primary = this.connection.primary();
		this.change({ on: false, fromSub: false, key: (primary && this.keys.get(primary.id)) || this.push.key });
	}
	/** A computer has the subscription and signs with its key. */
	private accepted(id: string): void {
		if (this.push.key) this.keys.set(id, this.push.key);
		this.setNotifies(id, true);
	}
	/** Whether a computer notifies this phone, and if not, why. */
	private setNotifies(id: string, on: boolean, why?: string): void {
		this.notifyOn.set(id, on);
		if (on) this.notifyWhy.delete(id);
		else if (why) this.notifyWhy.set(id, why);
		this.turnedOn();
	}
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
