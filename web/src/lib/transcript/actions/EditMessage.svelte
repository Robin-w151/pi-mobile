<!-- Changes one of your messages, its words and attachments, and sends it from where it was. -->
<script lang="ts">
	import { getConnectionStore } from "../../connection/connection.svelte.ts";
	import { getSessionsStore } from "../../sessions/sessions.svelte.ts";
	import { AttachmentList } from "../../shared/attachments/attachments.svelte.ts";
	import Attachments from "../../shared/attachments/Attachments.svelte";
	import { type OwnAttachment, takePastedFiles } from "../../shared/attachments/files.ts";
	import Icon from "../../shared/icon/Icon.svelte";
	import Field from "../../shared/sheet/Field.svelte";
	import type { OpenSheet } from "../../shared/sheet/sheet.svelte.ts";
	import { getToastsStore, ToastLevel } from "../../shared/toasts/toasts.svelte.ts";
	import { getImagesStore } from "../images/images.svelte.ts";
	import { whyNotRedo } from "./follow.svelte.ts";
	import { editOf, REDO_NOTE, type YourMessage } from "./message.ts";
	import { redo } from "./redo.ts";

	const { item, agent, sheet }: { item: YourMessage; agent: string; sheet: OpenSheet } = $props();

	const toasts = getToastsStore();
	const connection = getConnectionStore();
	const sessions = getSessionsStore();
	const images = getImagesStore();

	// One sheet is about one message, and what you change of it is yours.
	// svelte-ignore state_referenced_locally
	const { id, ts, text: words, files = [], images: count } = item;
	let text = $state(words);
	/** What the message had stays on pi's computer unless you remove it; then what you add here. */
	const attachments = new AttachmentList((why) => toasts.show(why, ToastLevel.Error), [
		...files.map((name, orig): OwnAttachment => ({ kind: "file", orig, name })),
		// svelte-ignore state_referenced_locally
		...Array.from({ length: count }, (_, orig): OwnAttachment => ({ kind: "image", orig, load: images.load({ agent, id, ts }, orig) })),
	]);

	let picker: HTMLInputElement;
	let add: HTMLButtonElement;
	/** pi goes back. That the message leaves the session then is expected. What is being sent holds still, as in the composer. */
	let going = $state(false);
	// svelte-ignore state_referenced_locally
	const whyNot = whyNotRedo(item, agent);
	/** What you wrote stays, to copy. */
	const why = $derived(going ? "" : whyNot());
	const empty = $derived(!text.trim() && !attachments.list.length);

	/** Editing is what this sheet is for: it opens with the cursor at the end of the words. */
	const cursorAtEnd = (field: HTMLTextAreaElement) => field.setSelectionRange(field.value.length, field.value.length);

	function picked() {
		attachments.add([...(picker.files ?? [])]);
		picker.value = "";
	}
	function onpaste(e: ClipboardEvent) {
		const pasted = takePastedFiles(e);
		if (pasted.length && !going) attachments.add(pasted);
	}
	async function send() {
		going = true;
		// A file picked a moment ago may still be read: it goes with the message.
		await attachments.settled();
		// Meanwhile you may have closed the sheet, the message may have left, or its only file was refused.
		if (sheet.isOpen && !empty && !whyNot() && (await redo({ connection, toasts }, item, agent, editOf(text, attachments)))) sheet.close();
		going = false;
	}
</script>

<Field label="Message"><textarea rows={Math.min(8, Math.max(3, words.split("\n").length + 1))} bind:value={text} readonly={going} {onpaste} {@attach cursorAtEnd}></textarea></Field>
<Attachments {attachments} disabled={going} class="edit-atts" next={() => add} />
<button bind:this={add} class="pill att-add" type="button" disabled={going} onclick={() => picker.click()}><Icon name="plus" class="sm" />Add image or file</button>
<input bind:this={picker} type="file" multiple hidden onchange={picked} />
<p class="note sheet-gone" role="status" hidden={!why}>{why}</p>
<button class={["btn primary", { going }]} disabled={going || empty || !!why} onclick={send}>
	{#if going}<span class="spinner"></span> Going back…{:else if sessions.agents.get(agent)?.status === "working"}Stop pi and send{:else}Send from here{/if}
</button>
<p class="note">{REDO_NOTE}</p>
