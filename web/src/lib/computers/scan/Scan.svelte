<!-- The camera, looking for the QR code of a pairing link. It is on only while this sheet is open. -->
<script lang="ts">
	import { onMount } from "svelte";
	import { getConnectionStore } from "../../connection/connection.svelte.ts";
	import { pairingLink } from "../../connection/fleet.ts";
	import Icon from "../../shared/icon/Icon.svelte";
	import { getSheetStore, type OpenSheet } from "../../shared/sheet/sheet.svelte.ts";
	import { openAddComputer } from "../open.ts";
	import { qrReader } from "./qr.ts";

	const State = { Starting: "starting", Live: "live", Denied: "denied", None: "none", Failed: "failed" } as const;
	type State = (typeof State)[keyof typeof State];

	/** The camera can't help: what stands in its place. */
	const TROUBLE: Partial<Record<State, { icon: string; title: string; text: string }>> = {
		denied: { icon: "lock", title: "Camera access is off", text: "Allow the camera for this site in your browser's settings, or paste the link instead." },
		none: { icon: "alert", title: "No camera found", text: "Paste the link that /remote pair shows instead." },
		failed: { icon: "alert", title: "The camera didn't start", text: "Another app may be using it. Try again, or paste the link instead." },
	};
	/** Between two looks at the picture. */
	const LOOK_MS = 200;
	/** A decoder that keeps failing (about 5 s) won't recover. */
	const MAX_ERRORS = 25;

	const { sheet }: { sheet: OpenSheet } = $props();

	const sheets = getSheetStore();
	const connection = getConnectionStore();
	const stores = { sheets, connection };

	let video: HTMLVideoElement;
	let status = $state<State>(State.Starting);
	/** The last code read wasn't a pairing link. */
	let wrong = $state(false);
	const trouble = $derived(TROUBLE[status]);

	/** Turns the camera on, and looks until `signal` ends it. */
	async function scan(signal: AbortSignal): Promise<void> {
		let stream: MediaStream;
		try {
			stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
		} catch (e: any) {
			status = e?.name === "NotAllowedError" || e?.name === "SecurityError" ? State.Denied : e?.name === "NotFoundError" || e?.name === "OverconstrainedError" ? State.None : State.Failed;
			return;
		}
		const off = () => {
			for (const track of stream.getTracks()) track.stop();
		};
		// Cancelled, closed or backgrounded while the camera was starting: straight off.
		if (signal.aborted) return off();
		signal.addEventListener("abort", off);
		try {
			await look(stream, signal);
		} catch {
			if (signal.aborted) return;
			// The camera can't help after all.
			off();
			video.srcObject = null;
			status = State.Failed;
		}
	}

	/** Looks for a pairing link; throws when the picture or the decoder doesn't work. */
	async function look(stream: MediaStream, signal: AbortSignal): Promise<void> {
		video.srcObject = stream;
		await video.play();
		const read = await qrReader();
		if (signal.aborted) return;
		status = State.Live;
		for (let errors = 0; !signal.aborted; await new Promise((r) => setTimeout(r, LOOK_MS))) {
			if (video.readyState < 2) continue;
			let text: string | null = null;
			try {
				text = await read(video);
				errors = 0;
			} catch (e) {
				if (++errors >= MAX_ERRORS) throw e;
			}
			if (signal.aborted) return;
			if (text && pairingLink(text)) return openAddComputer(stores, { link: text.trim() });
			if (text) wrong = true;
		}
	}

	// Inside the tap that opened the sheet, which iOS needs to ask for the camera.
	onMount(() => {
		video.muted = true;
		const ended = new AbortController();
		sheet.onGone(() => ended.abort());
		void scan(ended.signal);
	});

	/** Leaving the app ends the scan: the camera never runs in the background. */
	function onvisibilitychange() {
		if (document.visibilityState === "hidden") openAddComputer(stores);
	}
</script>

<svelte:document {onvisibilitychange} />

<div class="scan-view" data-state={status} data-wrong={wrong ? "" : undefined}>
	<!-- svelte-ignore a11y_media_has_caption (a picture of what is in front of the phone) -->
	<video bind:this={video} playsinline aria-hidden="true"></video>
	<div class="scan-frame" aria-hidden="true"></div>
	<div class="scan-state" role={trouble ? "alert" : "status"}>
		{#if status === State.Starting}<span class="spinner"></span><strong>Starting the camera…</strong>
		{:else if trouble}<Icon name={trouble.icon} /><strong>{trouble.title}</strong><span>{trouble.text}</span>{/if}
	</div>
</div>
<p class="scan-hint" role="status" hidden={!!trouble}>
	{#if wrong}That code isn't from pi. Scan the one /remote pair shows.{:else}Point the camera at the QR code that /remote pair shows on {connection.device ? "the new computer" : "your computer"}.{/if}
</p>
<!-- With no camera, pasting is the one thing left to do. -->
<button class={["btn", { primary: trouble }]} onclick={() => openAddComputer(stores, { paste: true })}><Icon name="copy" />Paste link instead</button>
<button class="btn" onclick={() => openAddComputer(stores)}>Cancel</button>
