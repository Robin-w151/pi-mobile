<!-- Voice mode, over everything while it is open. legacy/voice.js draws what is in it, until story 13 (docs/plans/0002-svelte-ui). -->
<div id="voice" class="voice" hidden role="dialog" aria-modal="true" aria-label="Voice mode">
	<header class="v-top">
		<button id="vSession" class="session-btn v-session" aria-label="Switch session">
			<span id="vDot" class="dot" aria-hidden="true"></span>
			<span class="session-text">
				<span class="session-line"><span id="vSessionName" class="session-name"></span><svg class="i chev" aria-hidden="true"><use href="#i-chev-down"/></svg></span>
				<span id="vSub" class="session-sub"></span>
			</span>
		</button>
		<button id="vSettings" class="v-round" aria-label="Voice settings" aria-haspopup="dialog" title="Voice settings"><svg class="i" aria-hidden="true"><use href="#i-sliders"/></svg></button>
	</header>
	<button id="vOrb" class="v-stage connecting" aria-describedby="vState vHint">
		<canvas id="vCanvas" class="v-canvas" aria-hidden="true"></canvas>
		<span class="v-icon" aria-hidden="true"></span>
		<span id="vState" class="v-state" aria-live="polite">Connecting…</span>
		<span id="vHint" class="v-hint"></span>
	</button>
	<section class="v-captions" aria-label="Conversation">
		<p id="vHeard" class="v-cap you"></p>
		<p id="vSaid" class="v-cap pi" aria-live="polite"></p>
	</section>
	<section id="vAsk" class="prompt v-ask" hidden aria-live="assertive"></section>
	<p id="vNote" class="v-note" role="status"></p>
	<footer class="v-controls">
		<button id="vMute" class="v-btn v-mute" aria-pressed="false">
			<span class="v-btn-face"><svg class="i on" aria-hidden="true"><use href="#i-mic"/></svg><svg class="i off" aria-hidden="true"><use href="#i-mic-off"/></svg></span>
			<span id="vMuteLabel" class="v-btn-label">Mute</span>
		</button>
		<button id="vEnd" class="v-btn v-end">
			<span class="v-btn-face"><svg class="i" aria-hidden="true"><use href="#i-x"/></svg></span>
			<span class="v-btn-label">End</span>
		</button>
	</footer>
	<!-- svelte-ignore a11y_autoplay (pi's voice, started by a tap on voice mode) -->
	<audio id="vRemote" autoplay playsinline></audio>
</div>
