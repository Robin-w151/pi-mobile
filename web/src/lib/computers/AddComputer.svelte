<!--
	Pairs by a link from `/remote pair`: with the computer that serves this app while there is no pairing (Connect to pi),
	after that with another one.
-->
<script lang="ts">
	import { onMount } from "svelte";
	import { getConnectionStore } from "../connection/connection.svelte.ts";
	import { pairingLink } from "../connection/fleet.ts";
	import { getSessionsStore } from "../sessions/sessions.svelte.ts";
	import Icon from "../shared/icon/Icon.svelte";
	import Field from "../shared/sheet/Field.svelte";
	import { getSheetStore, type OpenSheet } from "../shared/sheet/sheet.svelte.ts";
	import { getToastsStore, ToastLevel } from "../shared/toasts/toasts.svelte.ts";
	import { getTranscriptStore } from "../transcript/transcript.svelte.ts";
	import { openScan } from "./open.ts";
	import { connect } from "./pairing/connect.ts";
	import { pairByLink } from "./pairing/pair.ts";
	import { canScan, NoDecoder, readPicture } from "./scan/qr.ts";

	interface Props {
		/** From a scan: used at once, as if pasted. */
		link: string | undefined;
		sheet: OpenSheet;
	}
	const { link, sheet }: Props = $props();

	const toasts = getToastsStore();
	const sheets = getSheetStore();
	const connection = getConnectionStore();
	const sessions = getSessionsStore();
	const transcript = getTranscriptStore();

	const first = $derived(!connection.device);
	let input: HTMLInputElement;
	let picker: HTMLInputElement;
	let busy = $state(false);
	/** A picture is being read. */
	let reading = $state(false);

	async function pair() {
		if (busy) return;
		const connecting = first;
		busy = true;
		try {
			// The code is used up now, so what it gave counts, also when the sheet was closed meanwhile.
			const name = await pairByLink(input.value, connection, location.origin);
			sheet.close();
			if (connecting) connect({ connection, sessions, transcript });
			toasts.show(connecting ? `Paired with ${name}` : `${name} added`);
		} catch (e: any) {
			toasts.show(e.message, ToastLevel.Error);
		}
		busy = false;
	}
	async function paste() {
		try {
			input.value = (await navigator.clipboard.readText()).trim();
		} catch {}
	}

	/** A picture of the code, such as a screenshot of a terminal on this phone: used at once, as if scanned. */
	async function picked() {
		const file = picker.files?.[0];
		picker.value = ""; // so the same one can be chosen again
		if (!file || busy || reading) return;
		reading = true;
		let wrong = "";
		let found: string | undefined;
		try {
			const texts = await readPicture(file);
			found = texts.find(pairingLink);
			if (!texts.length) wrong = "No QR code found in that picture. Make sure the whole code is in it, or crop it to the code";
			else if (!found) wrong = "That code isn't from pi. Use the one /remote pair shows";
		} catch (e) {
			wrong = e instanceof NoDecoder ? "Couldn't load what reads the code. Check your connection and try again, or paste the link" : "Couldn't read that picture. Try a screenshot, or paste the link";
		}
		reading = false;
		if (!sheet.isOpen) return;
		if (!found) return toasts.show(wrong, ToastLevel.Error);
		input.value = found.trim();
		void pair();
	}

	onMount(() => {
		if (!link) return;
		input.value = link;
		void pair();
	});
</script>

<p class="note">
	{#if first}Run /remote pair in pi on your computer, then scan its QR code here, choose a picture of it or paste its link. Safari and the Home Screen app pair separately, so use a fresh code.
	{:else}Easiest: in pi on a computer this phone already uses, run /remote add &lt;host&gt;. Otherwise run /remote pair on the new computer and scan its code, choose a picture of it or paste its link here.{/if}
</p>
{#if canScan()}<button class="btn" onclick={() => openScan({ sheets })}><Icon name="qr" />Scan QR code</button>{/if}
<button class="btn" disabled={reading || busy} onclick={() => picker.click()}>{#if reading}<span class="spinner"></span>Reading the picture…{:else}<Icon name="image" />QR code from picture{/if}</button>
<Field label="Pairing link"><input bind:this={input} type="url" placeholder="https://….ts.net/#p=…" autocomplete="off" autocapitalize="none" spellcheck="false" /></Field>
<!-- Paste isn't in every browser. -->
{#if navigator.clipboard && "readText" in navigator.clipboard}<button class="btn" onclick={paste}><Icon name="copy" />Paste</button>{/if}
<button class="btn primary" disabled={busy} onclick={pair}>{first ? "Connect" : "Add computer"}</button>
<input bind:this={picker} type="file" accept="image/*" hidden aria-label="Picture of the QR code" onchange={picked} />
