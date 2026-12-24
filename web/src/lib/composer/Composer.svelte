<!--
	What you write to the session on screen, under its transcript: the text, attachments, Send or voice mode in one spot,
	and over them pi's work and the commands. Dictation and drafts are still old code: `#draftSheet`, `#dictBar`,
	`#draftHint`, `#micBtn` and the footer's class are theirs, so nothing here may change them. voice.js also sets what a
	tap on `#voiceBtn` does.
-->
<script lang="ts">
	import { onMount } from "svelte";
	import { getConnectionStore } from "../connection/connection.svelte.ts";
	import { getSessionsStore } from "../sessions/sessions.svelte.ts";
	import Attachments from "../shared/attachments/Attachments.svelte";
	import Icon from "../shared/icon/Icon.svelte";
	import Commands from "./commands/Commands.svelte";
	import { getComposerStore, Mode } from "./composer.svelte.ts";
	import { watchKeyboard } from "./keyboard/keyboard.ts";
	import WorkBar from "./WorkBar.svelte";

	const connection = getConnectionStore();
	const sessions = getSessionsStore();
	const composer = getComposerStore();

	let field: HTMLTextAreaElement;
	let files: HTMLInputElement;
	let attachBtn: HTMLButtonElement;
	let sendBtn: HTMLButtonElement;
	let voiceBtn: HTMLButtonElement;

	const info = $derived(sessions.session);
	const leaving = $derived(!!info && sessions.leaving.has(info.agent));
	/** Whether pi works on something you can steer. */
	const working = $derived(!leaving && !sessions.questions.length && info?.status === "working");
	const placeholder = $derived(working ? (composer.mode === Mode.FollowUp ? "Queue a follow-up" : "Steer pi") : `Message ${info?.name ?? "pi"}`);

	// The last button: voice mode while there's nothing to send, Send once there is, in the same spot, so the two never
	// show together and each is the one primary. A computer's voice config may turn voice mode off.
	const send = $derived(composer.something);
	const voice = $derived(!send && !!info && !!connection.device && !connection.voiceOff.has(connection.machineOf(info.agent) ?? ""));
	// Keyboard focus follows the swap instead of falling back to the page.
	let had: Element | null = null;
	$effect.pre(() => {
		void [send, voice];
		had = document.activeElement;
	});
	$effect(() => {
		const next = send ? sendBtn : voice ? voiceBtn : field;
		if ((had === sendBtn && !send) || (had === voiceBtn && !voice)) next.focus({ preventScroll: true });
	});

	onMount(watchKeyboard);

	/** The composer grows and shrinks (work bar, dictation, attachments); floating controls follow it. */
	function measure(footer: HTMLElement) {
		const sizes = new ResizeObserver(() => document.documentElement.style.setProperty("--composer-h", `${footer.offsetHeight || 0}px`));
		sizes.observe(footer);
		return () => sizes.disconnect();
	}
	function onkeydown(e: KeyboardEvent) {
		// Enter sends on a hardware keyboard; on touch keyboards Enter inserts a newline.
		const touch = matchMedia("(pointer: coarse)").matches;
		if (e.key === "Enter" && !e.shiftKey && !e.isComposing && (!touch || e.metaKey || e.ctrlKey)) {
			e.preventDefault();
			void composer.send();
		}
	}
	function onpaste(e: ClipboardEvent) {
		const pasted = [...(e.clipboardData?.files ?? [])];
		if (!pasted.length) return;
		e.preventDefault();
		if (!composer.sending) composer.attachments.add(pasted);
	}
	/** Picked files. Not `onchange`, for the reason `attach` in composer.svelte.ts gives. */
	function picked(input: HTMLInputElement) {
		const add = () => {
			composer.attachments.add([...(input.files ?? [])]);
			input.value = "";
		};
		input.addEventListener("change", add);
		return () => input.removeEventListener("change", add);
	}
</script>

<footer id="composer" hidden={!connection.device || !info} {@attach measure}>
	<WorkBar {working} busy={working || (!leaving && !sessions.questions.length && !!info?.compacting)} />
	<Commands />
	<Attachments id="attachments" attachments={composer.attachments} disabled={composer.sending} next={() => attachBtn} />
	<section id="draftSheet" class="draft" hidden aria-labelledby="draftTitle"></section>
	<div id="dictBar" class="dict-bar" hidden aria-live="polite"></div>
	<div class="compose-box">
		<button bind:this={attachBtn} id="attachBtn" class="icon-btn attach" aria-label="Attach image or file" title="Attach image or file" disabled={composer.sending} onclick={() => files.click()}><Icon name="plus" /></button>
		<input bind:this={files} id="fileInput" type="file" multiple hidden {@attach picked} />
		<!-- Read-only while a message is on its way, not disabled: that would put the phone's keyboard away. -->
		<textarea bind:this={field} id="input" rows="1" {placeholder} enterkeyhint="send" autocomplete="off" aria-label="Message" readonly={composer.sending} {@attach composer.attach} {onkeydown} {onpaste}></textarea>
		<span id="draftHint" class="draft-hint" hidden></span>
		<button id="micBtn" class="icon-btn mic" aria-label="Dictate: hold to talk, or tap to start and stop" aria-pressed="false" title="Speak instead of typing: hold to talk, or tap to start and stop"><Icon name="mic" /></button>
		<button bind:this={voiceBtn} id="voiceBtn" class="send voice-go" aria-label="Voice mode" title="Voice mode: talk with pi hands-free" hidden={!voice}><Icon name="wave" /></button>
		<button
			bind:this={sendBtn}
			id="sendBtn"
			class={["send", { ready: composer.ready, sending: composer.sending }]}
			aria-label={composer.sending ? "Sending…" : "Send"}
			aria-busy={composer.sending || undefined}
			hidden={!send}
			disabled={composer.sending || !connection.online || leaving}
			onclick={composer.send}><Icon name="arrow-up" /></button
		>
	</div>
</footer>
