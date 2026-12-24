// What voice mode asks of the phone besides the microphone: to stay awake, the headset's buttons, and a tap you can feel.

import { wav } from "../../audio/wav.ts";

/** What a headset or the lock screen can ask for. TypeScript doesn't know them all. */
const Button = {
	Play: "play",
	Pause: "pause",
	Microphone: "togglemicrophone",
	/** WebKit reports speech while muted with it. */
	VoiceActivity: "voiceactivity",
} as const;
type Button = (typeof Button)[keyof typeof Button];

export interface HeadsetButtons {
	/** The session's name, for the lock screen. */
	artist: string;
	/** Play or pause: like tapping the circle. */
	toggle: () => void;
	/** AirPods stem / headset mute button. */
	mute: () => void;
	/** You talk while muted. */
	voice: () => void;
}

/** Holds the phone for one microphone, until `release`. */
export class Phone {
	private released = false;
	private wake: WakeLockSentinel | null = null;
	private keep: HTMLAudioElement | null = null;

	keepAwake(): void {
		this.lock();
		document.addEventListener("visibilitychange", this.onVisible);
	}
	private lock(): void {
		navigator.wakeLock
			?.request("screen")
			.then((w) => {
				if (this.released) return w.release();
				this.wake = w;
			})
			.catch(() => {});
	}
	/** Hiding the page releases the lock. */
	private onVisible = (): void => {
		if (document.visibilityState === "visible") this.lock();
	};

	/** Headset / lock-screen play-pause acts like tapping the circle; needs an audio element as the active media session. */
	mediaSession({ artist, toggle, mute, voice }: HeadsetButtons): void {
		if (!navigator.mediaSession) return;
		try {
			this.keep = new Audio(URL.createObjectURL(wav(new Float32Array(16000), 16000)));
			this.keep.loop = true;
			this.keep.volume = 0.01;
			this.keep.play().catch(() => {});
			navigator.mediaSession.metadata = new MediaMetadata({ title: "pi voice", artist });
			on(Button.Play, toggle);
			on(Button.Pause, toggle);
			on(Button.Microphone, mute);
			on(Button.VoiceActivity, voice);
		} catch {}
		// iOS: a voice session (record and play) rather than media playback that ducks and pauses.
		audioSession("play-and-record");
	}

	release(): void {
		this.released = true;
		this.wake?.release().catch(() => {});
		if (this.keep) {
			this.keep.pause();
			URL.revokeObjectURL(this.keep.src);
		}
		audioSession("auto");
		if (navigator.mediaSession) for (const b of Object.values(Button)) on(b, null);
		document.removeEventListener("visibilitychange", this.onVisible);
	}
}

/** Browsers throw on buttons they don't know. */
function on(button: Button, handler: (() => void) | null): void {
	try {
		navigator.mediaSession.setActionHandler(button as MediaSessionAction, handler);
	} catch {}
}
function audioSession(type: string): void {
	try {
		const session = (navigator as any).audioSession;
		if (session) session.type = type;
	} catch {}
}

let hapticSwitch: HTMLLabelElement | null = null;
/**
 * A tap you can feel. iOS Safari has no navigator.vibrate; toggling a native switch plays its
 * haptic, but only inside a user gesture (Safari 18+). Never for notifications.
 */
export function haptic(): void {
	if ("vibrate" in navigator) return void navigator.vibrate(12);
	try {
		if (!hapticSwitch) {
			hapticSwitch = document.createElement("label");
			hapticSwitch.setAttribute("aria-hidden", "true");
			hapticSwitch.style.display = "none";
			const input = document.createElement("input");
			input.type = "checkbox";
			input.setAttribute("switch", "");
			input.tabIndex = -1;
			hapticSwitch.appendChild(input);
			document.body.appendChild(hapticSwitch);
		}
		hapticSwitch.click();
	} catch {}
}
