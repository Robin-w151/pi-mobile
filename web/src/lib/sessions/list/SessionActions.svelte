<!-- One session: rename it, or close it (quits that pi, or starts a new session in a computer's last one). -->
<script lang="ts">
	import type { AgentInfo } from "../../../../../src/protocol.ts";
	import { getConnectionStore } from "../../connection/connection.svelte.ts";
	import Icon from "../../shared/icon/Icon.svelte";
	import Field from "../../shared/sheet/Field.svelte";
	import type { OpenSheet } from "../../shared/sheet/sheet.svelte.ts";
	import { getToastsStore, ToastLevel } from "../../shared/toasts/toasts.svelte.ts";
	import { getTranscriptStore } from "../../transcript/transcript.svelte.ts";
	import { getSessionsStore } from "../sessions.svelte.ts";
	import { closeSession, closeText, type CloseText } from "./close.ts";

	interface Props {
		agent: string;
		/** The session; once it has left, what was known last. */
		info: () => AgentInfo;
		/** Opens what led here, after a rename, or a close that isn't a new session. */
		onback: () => void;
		sheet: OpenSheet;
	}
	const { agent, info, onback, sheet }: Props = $props();

	const toasts = getToastsStore();
	const connection = getConnectionStore();
	const sessions = getSessionsStore();
	const transcript = getTranscriptStore();

	const session = $derived(info());
	const folder = $derived(session.cwd.split(/[\\/]/).filter(Boolean).pop() || session.cwd);
	const why = $derived(sessions.unavailable(agent));
	// A session that left isn't the last one on its computer: the words stay as they were.
	let known: CloseText | undefined;
	const text = $derived(known && !sessions.agents.has(agent) ? known : (known = closeText(session, { connection, sessions })));

	// An unnamed session goes by its folder: that is the hint, not a name to edit. Only at first: then it's yours.
	// svelte-ignore state_referenced_locally
	const first = session.name === folder ? "" : session.name;
	let input: HTMLInputElement;
	let saving = $state(false);
	let closing = $state(false);

	async function rename() {
		if (saving || why) return;
		const value = input.value.trim();
		if ((value || folder) === session.name) return onback();
		saving = true;
		try {
			const r = await connection.call("rename", { name: value }, agent);
			// pi's info event follows a moment later; what `onback` opens is drawn now, so it needs the name already.
			const now = sessions.agents.get(agent);
			if (now) sessions.setAgent({ ...now, name: (typeof r?.name === "string" ? r.name : value) || folder });
			toasts.show(value ? "Renamed" : "Named after its folder again");
			if (sheet.isOpen) onback();
		} catch (e: any) {
			toasts.show(e.message, ToastLevel.Error);
		} finally {
			saving = false;
		}
	}
	async function close() {
		closing = true;
		// As the button says now: how many sessions there are can change before the answer.
		const { last } = text;
		await closeSession(agent, { connection, sessions, toasts }, () => {
			if (!sheet.isOpen) return;
			if (!last) return onback();
			// You asked for a new session: that is where you go.
			sheet.close();
			transcript.openAgent(agent);
		});
		closing = false;
	}
	function onkeydown(e: KeyboardEvent) {
		if (e.key !== "Enter" || e.isComposing) return;
		e.preventDefault();
		void rename();
	}
</script>

<Field label="Name"><input bind:this={input} value={first} placeholder={folder} maxlength="80" enterkeyhint="done" autocapitalize="off" {onkeydown} /></Field>
<p class="note">Leave it empty to use the folder name, {folder}.</p>
<p class="note sheet-gone" role="status" hidden={!why}>{why}</p>
<button class="btn primary" disabled={saving || !!why} onclick={rename}>Save</button>
<button class="btn danger" disabled={closing || !!why} onclick={close}><Icon name={text.icon} />{text.label}</button>
<p class="note">{text.note}</p>
