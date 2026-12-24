// Earcons: short, distinct, learnable sounds, for dictation and voice mode.

import { audioContext } from "./context.ts";

/** [frequency Hz, duration ms, gain] steps; 0 Hz is silence. */
export const EARCONS = {
	listen: [[880, 70, 0.18]],
	heard: [[660, 60, 0.15], [990, 80, 0.15]],
	working: [[523, 45, 0.05]],
	attention: [[784, 110, 0.22], [0, 70, 0], [784, 110, 0.22]],
	done: [[523, 90, 0.16], [659, 90, 0.16], [784, 140, 0.16]],
	failed: [[440, 140, 0.18], [349, 220, 0.18]],
	off: [[660, 70, 0.14], [440, 110, 0.14]],
} as const satisfies Record<string, readonly (readonly [hz: number, ms: number, gain: number])[]>;

export function earcon(name: keyof typeof EARCONS): void {
	try {
		const c = audioContext();
		let t = c.currentTime + 0.01;
		for (const [hz, ms, level] of EARCONS[name]) {
			if (hz) {
				const tone = c.createOscillator();
				const gain = c.createGain();
				tone.type = "sine";
				tone.frequency.value = hz;
				gain.gain.setValueAtTime(0, t);
				gain.gain.linearRampToValueAtTime(level, t + 0.01);
				gain.gain.linearRampToValueAtTime(0, t + ms / 1000);
				tone.connect(gain).connect(c.destination);
				tone.start(t);
				tone.stop(t + ms / 1000 + 0.02);
			}
			t += ms / 1000;
		}
	} catch {}
}
