// Computers that another of yours offers this phone (`/remote add` there). The phone decides: a sheet asks, one offer at
// a time, unless you said Add on the notification.

import { getContext, setContext } from "svelte";
import { getConnectionStore } from "../../connection/connection.svelte.ts";
import { OfferType } from "../../connection/fleet.ts";
import { getNotificationsStore } from "../../notifications/notifications.svelte.ts";
import { getSessionsStore } from "../../sessions/sessions.svelte.ts";
import { getSheetStore, type OpenSheet } from "../../shared/sheet/sheet.svelte.ts";
import { getToastsStore } from "../../shared/toasts/toasts.svelte.ts";
import { getTranscriptStore } from "../../transcript/transcript.svelte.ts";
import { removeComputer } from "../remove.ts";
import OfferSheet from "./Offer.svelte";

/** As the hub sends it (`Offer` in src/store.ts). */
export interface Offer {
	id: string;
	machine: { id: string; name: string };
	/** The computer it was asked for on. */
	from?: string;
	/** Where the offered computer is reached, and this phone's id and key there. */
	origin: string;
	d: string;
	k: string;
}

/** An offer that waits for your answer. */
interface Waiting {
	/** The computer that told this phone, by its id in `machines`. */
	readonly via: string;
	readonly offer: Offer;
}

export interface OffersStoreInterface {
	/** The offer still stands: it wasn't answered, and the computer wasn't removed meanwhile. */
	isOpen: (offer: Offer) => boolean;
	add: (offer: Offer) => void;
	decline: (offer: Offer) => void;
	/** Add on the offer's notification: that tap was the consent, so it is added without asking, also if it comes later. */
	accept: (id: string) => void;
	/** Forgets all offers (unpaired). */
	clear: () => void;
}

/** Until the next offer's sheet opens. */
const NEXT_MS = 300;

class OffersStore implements OffersStoreInterface {
	private readonly toasts = getToastsStore();
	private readonly sheets = getSheetStore();
	private readonly connection = getConnectionStore();
	private readonly sessions = getSessionsStore();
	private readonly transcript = getTranscriptStore();
	private readonly notifications = getNotificationsStore();

	/** Oldest first. */
	private waiting = $state.raw<ReadonlyArray<Waiting>>([]);
	/** Accepted on its notification before it arrived here. */
	private accepted: string | undefined;
	/** The sheet that is open, and what it asks about. */
	private asking: { offer: Offer; sheet: OpenSheet } | undefined;
	/** Offers that were asked about or answered. One closed without an answer asks again when the app next starts. */
	private readonly known = new Set<string>();

	constructor() {
		this.connection.listen({
			event: (via, ev) => {
				if (ev.type === OfferType.Offer) this.arrived(via, ev.offer as Offer);
				else if (ev.type === OfferType.Removed) void this.removed(via, ev.offer as Offer);
			},
		});
	}

	isOpen = (offer: Offer): boolean => this.waiting.some((w) => w.offer.id === offer.id);

	add = (offer: Offer): void => {
		if (!this.isOpen(offer)) return;
		this.connection.add({ machine: offer.machine.id, name: offer.machine.name, origin: offer.origin, d: offer.d, k: offer.k });
		this.toasts.show(`${offer.machine.name} added`);
		this.answered(offer);
	};

	decline = (offer: Offer): void => {
		if (!this.isOpen(offer)) return;
		void this.revoke(offer);
		this.answered(offer);
	};

	accept = (id: string): void => {
		const here = this.waiting.find((w) => w.offer.id === id);
		if (here) this.add(here.offer);
		else this.accepted = id;
	};

	clear = (): void => {
		this.waiting = [];
		this.known.clear();
		this.asking?.sheet.close();
	};

	private arrived(via: string, offer: Offer | undefined): void {
		if (!offer?.id || this.isOpen(offer)) return;
		// Answered already, but that computer didn't hear it.
		if (this.known.has(offer.id)) return this.tellDone(via, offer.id);
		this.waiting = [...this.waiting, { via, offer }];
		if (this.accepted === offer.id) {
			this.accepted = undefined;
			this.add(offer);
		} else this.showNext();
	}

	/** Another of your computers says this one was removed there (`/remote remove`). */
	private async removed(via: string, removed: Offer | undefined): Promise<void> {
		if (!removed?.machine) return;
		const { toasts, connection, sessions, transcript, notifications } = this;
		// Offers of it no longer stand. Their sheet, if it is open, says so.
		for (const { offer } of this.waiting.filter((w) => w.offer.machine.id === removed.machine.id)) {
			this.done(offer);
			void this.revoke(offer);
		}
		const m = connection.byMachine(removed.machine.id);
		if (m && !m.primary) await removeComputer({ toasts, connection, sessions, transcript, notifications, offers: this }, m.id);
		this.tellDone(via, removed.id);
	}

	/** Leaves nothing behind there: this phone's key on that computer no longer works. */
	private async revoke({ origin, d, k }: Offer): Promise<void> {
		await this.connection.rpcTo({ origin, d, k }, "revoke", { ids: [d] }).catch(() => {});
	}

	private answered(offer: Offer): void {
		this.done(offer);
		if (this.asking?.offer.id === offer.id) this.asking.sheet.close();
	}

	/** Takes it off the list, here and on the computer that keeps it for this phone. */
	private done(offer: Offer): void {
		const waiting = this.waiting.find((w) => w.offer.id === offer.id);
		if (!waiting) return;
		this.waiting = this.waiting.filter((w) => w !== waiting);
		this.known.add(offer.id);
		this.tellDone(waiting.via, offer.id);
	}

	private tellDone(via: string, id: string): void {
		this.connection.rpcOn(via, "offerDone", { id }).catch(() => {});
	}

	private showNext = (): void => {
		const next = this.waiting.find((w) => !this.known.has(w.offer.id));
		if (!next || this.asking) return;
		const { offer } = next;
		this.known.add(offer.id);
		const sheet = this.sheets.open(OfferSheet, { offer }, { title: `Add ${offer.machine.name}?`, subtitle: offer.from ? `From ${offer.from}` : undefined, unprompted: true });
		this.asking = { offer, sheet };
		sheet.onGone(() => {
			this.asking = undefined;
			setTimeout(this.showNext, NEXT_MS);
		});
	};
}

const DEFAULT_KEY = Symbol("root_offers_store");

export function getOffersStore(key: symbol = DEFAULT_KEY): OffersStoreInterface {
	return getContext(key);
}

export function setOffersStore(key: symbol = DEFAULT_KEY): OffersStoreInterface {
	return setContext(key, new OffersStore());
}
