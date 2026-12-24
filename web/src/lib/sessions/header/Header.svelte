<!-- The session on screen: its name, what it is doing, its model; and the menu. Also the document's title. -->
<script lang="ts">
	import { getConnectionStore } from "../../connection/connection.svelte.ts";
	import { openMenu } from "../../menu/open.ts";
	import Icon from "../../shared/icon/Icon.svelte";
	import { getSheetStore } from "../../shared/sheet/sheet.svelte.ts";
	import { getToastsStore } from "../../shared/toasts/toasts.svelte.ts";
	import { everySecond } from "../clock.ts";
	import { openSessions } from "../list/open.ts";
	import { getModelsStore } from "../model/models.svelte.ts";
	import { openModels } from "../model/open.ts";
	import { getSessionsStore } from "../sessions.svelte.ts";
	import { shortModel, StatusClass, statusLine, type StatusLine } from "../status.ts";

	const toasts = getToastsStore();
	const sheets = getSheetStore();
	const connection = getConnectionStore();
	const sessions = getSessionsStore();
	const models = getModelsStore();
	const stores = { toasts, sheets, connection, sessions, models };

	const info = $derived(sessions.session);
	/** Its pi may be starting a new session: the last status is no longer true. */
	const leaving = $derived(!!info && sessions.leaving.has(info.agent));
	/** This phone closed it: it leaves in a moment. */
	const closing = $derived(!!info && sessions.closing.has(info.agent));
	const line = $derived.by((): StatusLine => {
		if (!info) return { text: connection.several ? `${connection.machines.length} computers` : connection.device?.host || "", cls: StatusClass.Idle };
		if (closing) return { text: "Closing…", cls: StatusClass.Idle };
		return leaving ? { text: "Reconnecting…", cls: StatusClass.Idle } : statusLine(info, sessions.questions[0]);
	});
	/** With several computers, the one this session runs on. */
	const where = $derived(info && connection.several ? connection.machineName(info.agent) : "");

	// Only the visible line counts the seconds: a screen reader would read a changing button name again and again.
	let seconds = $state(0);
	const counting = $derived(!leaving && line.cls === StatusClass.Working);
	const shown = $derived.by(() => {
		void seconds;
		const text = info && counting ? statusLine(info).text : line.text;
		return where ? `${where} · ${text}` : text;
	});
	$effect(() => {
		if (counting) return everySecond(() => seconds++);
	});

	const name = $derived(info?.name ?? (connection.device && sessions.agents.size ? "Choose a session" : "pi mobile"));
	const label = $derived.by(() => {
		if (!info) return "Sessions";
		const others = sessions.elsewhere.length;
		return `${info.name}${where ? ` on ${where}` : ""}: ${line.text}. Switch session${others ? `, ${others} other${others > 1 ? "s" : ""} need you` : ""}`;
	});
	const model = $derived(info?.model && (info.model.name || info.model.id));

	const waiting = $derived([...sessions.prompts.values()].reduce((n, questions) => n + questions.size, 0));
	const title = $derived(`${waiting ? `(${waiting}) ` : ""}${info ? info.name : "pi mobile"}`);
</script>

<svelte:head><title>{title}</title></svelte:head>

<header id="top" class={{ bare: !connection.device }}>
	<button id="sessionBtn" class="session-btn" aria-haspopup="dialog" aria-label={label} onclick={() => connection.device && openSessions(stores)}>
		<span id="statusDot" class="dot {!info || leaving || closing ? 'gone' : line.cls || info.status}" aria-hidden="true"></span>
		<span class="session-text">
			<span class="session-line"><span id="sessionName" class="session-name">{name}</span><Icon name="chev-down" class="chev" /></span>
			<span id="sessionSub" class={["session-sub", line.cls]}>{shown}</span>
		</span>
	</button>
	<button id="modelBtn" class="model-btn" hidden={!model} aria-label={model && `Model ${model}${info?.thinking ? `, thinking ${info.thinking}` : ""}. Change`} onclick={() => openModels(stores)}>
		{#if model}<span class="label">{shortModel(model)}</span>{/if}
	</button>
	<button id="menuBtn" class="icon-btn" aria-label="Menu" aria-haspopup="dialog" hidden={!connection.device} onclick={() => connection.device && openMenu(stores)}><Icon name="more" /></button>
</header>
