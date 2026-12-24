<!--
	Voice mode, over everything while it is open (docs/design-principles.md, "The voice screen"): the session it talks
	about, the circle, what you and pi said, pi's question, Mute and End.
-->
<script lang="ts">
	import { getConnectionStore } from "../../connection/connection.svelte.ts";
	import { everySecond } from "../../sessions/clock.ts";
	import { openSessions } from "../../sessions/list/open.ts";
	import { getSessionsStore } from "../../sessions/sessions.svelte.ts";
	import { StatusClass, statusLine } from "../../sessions/status.ts";
	import Icon from "../../shared/icon/Icon.svelte";
	import { getSheetStore } from "../../shared/sheet/sheet.svelte.ts";
	import { openVoiceSettings } from "../settings/open.ts";
	import Circle from "./Circle.svelte";
	import { firstQuestion } from "./engine/types.ts";
	import QuestionCard from "./QuestionCard.svelte";
	import { getVoiceModeStore } from "./voice-mode.svelte.ts";

	const sheets = getSheetStore();
	const connection = getConnectionStore();
	const sessions = getSessionsStore();
	const voiceMode = getVoiceModeStore();

	const view = $derived(voiceMode.view);
	const open = $derived(!!view);
	const agent = $derived(view?.agent ?? null);
	const info = $derived(agent === null ? undefined : sessions.agents.get(agent));
	const name = $derived(info?.name || "pi");
	const question = $derived(firstQuestion({ sessions }, agent));

	// The same status line as the app's header: one truth about the session. Only the visible one counts the seconds: a
	// screen reader would read a changing button name again and again.
	const line = $derived(info ? statusLine(info, question) : { text: "", cls: StatusClass.Idle });
	let seconds = $state(0);
	const counting = $derived(open && line.cls === StatusClass.Working);
	const shown = $derived.by(() => {
		void seconds;
		return info && counting ? statusLine(info).text : line.text;
	});
	$effect(() => {
		if (counting) return everySecond(() => seconds++);
	});

	$effect(() => {
		if (!open) return;
		document.body.classList.add("voice-on");
		return () => document.body.classList.remove("voice-on");
	});

	// Escape ends voice mode on a keyboard (the circle is a button, so Enter/Space tap it). On the document: an open sheet
	// takes the key on the window, after this.
	function onkeydown(e: KeyboardEvent) {
		if (e.key === "Escape" && open && !sheets.current) voiceMode.end();
	}
</script>

<svelte:document {onkeydown} />

<div id="voice" class="voice" hidden={!open} data-state={view?.state} role="dialog" aria-modal="true" aria-label="Voice mode">
	<header class="v-top">
		<button id="vSession" class="session-btn v-session" aria-label="{name}{line.text ? `: ${line.text}` : ''}. Switch session" onclick={() => openSessions({ sheets, connection })}>
			<span id="vDot" class="dot {line.cls === StatusClass.Waiting ? 'waiting' : info?.status || 'gone'}" aria-hidden="true"></span>
			<span class="session-text">
				<span class="session-line"><span id="vSessionName" class="session-name">{name}</span><Icon name="chev-down" class="chev" /></span>
				<span id="vSub" class={["session-sub", line.cls]}>{shown}</span>
			</span>
		</button>
		<button id="vSettings" class="v-round" aria-label="Voice settings" aria-haspopup="dialog" title="Voice settings" onclick={() => openVoiceSettings({ sheets })}><Icon name="sliders" /></button>
	</header>
	<Circle {view} />
	<section class="v-captions" aria-label="Conversation">
		<p id="vHeard" class={["v-cap you", { live: voiceMode.heard.live }]}>{voiceMode.heard.text}</p>
		<p id="vSaid" class={["v-cap pi", { live: voiceMode.said.live }]} aria-live="polite">{voiceMode.said.text}</p>
	</section>
	<section id="vAsk" class="prompt v-ask" hidden={!open || !question} aria-live="assertive">
		{#key question?.id}{#if open && question}<QuestionCard {question} grace={view?.grace ?? null} />{/if}{/key}
	</section>
	<p id="vNote" class="v-note" role="status">{voiceMode.note}</p>
	<footer class="v-controls">
		<button id="vMute" class="v-btn v-mute" aria-pressed={view?.muted ?? false} aria-label={view?.muted ? "Unmute microphone" : "Mute microphone"} onclick={voiceMode.toggleMute}>
			<span class="v-btn-face"><Icon name="mic" class="on" /><Icon name="mic-off" class="off" /></span>
			<span id="vMuteLabel" class="v-btn-label">{view?.muted ? "Unmute" : "Mute"}</span>
		</button>
		<button id="vEnd" class="v-btn v-end" onclick={voiceMode.end}>
			<span class="v-btn-face"><Icon name="x" /></span>
			<span class="v-btn-label">End</span>
		</button>
	</footer>
	<!-- svelte-ignore a11y_autoplay (pi's voice, started by a tap on voice mode) -->
	<audio id="vRemote" autoplay playsinline {@attach voiceMode.player}></audio>
</div>
