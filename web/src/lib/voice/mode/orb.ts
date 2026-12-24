// The orb. It draws in every frame, so what it follows stays out of the page's state.

import { VoiceState } from "./engine/types.ts";

type Rgb = number[];

/** What the orb follows, read in every frame. */
export interface OrbOwner {
	readonly state: VoiceState;
	/** A finger is on the circle: push to talk. */
	readonly holding: boolean;
	/** 0..1: how loud the voice is that matters now. */
	level: () => number;
}

const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * A soft, audio-reactive blob. It swells with your voice while listening, with pi's while
 * speaking, breathes slowly while pi works, and takes the state's colours from the CSS.
 */
export class Orb {
	private readonly canvas: HTMLCanvasElement;
	private readonly owner: OrbOwner;
	private level = 0;
	private press = 0;
	private colors: Rgb[] = [
		[91, 147, 245],
		[34, 211, 238],
	];
	private target = this.colors;
	private raf = 0;
	private readonly t0 = performance.now();

	constructor(canvas: HTMLCanvasElement, owner: OrbOwner) {
		this.canvas = canvas;
		this.owner = owner;
	}
	start(): void {
		const frame = (now: number) => {
			this.raf = requestAnimationFrame(frame);
			if (document.visibilityState !== "visible") return;
			this.draw(now);
		};
		this.raf = requestAnimationFrame(frame);
	}
	stop(): void {
		cancelAnimationFrame(this.raf);
	}
	/** Goes over to the colours of the state, once the page has them. */
	retint(): void {
		const cs = getComputedStyle(this.canvas);
		const rgb = (v: string): Rgb => {
			const m = /#([0-9a-f]{6})/i.exec(v);
			return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : [128, 128, 128];
		};
		this.target = [rgb(cs.getPropertyValue("--c1")), rgb(cs.getPropertyValue("--c2"))];
	}
	private draw(now: number): void {
		const c = this.canvas;
		const dpr = Math.min(2, window.devicePixelRatio || 1);
		const w = c.clientWidth;
		const h = c.clientHeight;
		if (!w || !h) return;
		if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
			c.width = Math.round(w * dpr);
			c.height = Math.round(h * dpr);
		}
		const g = c.getContext("2d");
		if (!g) return;
		g.setTransform(dpr, 0, 0, dpr, 0, 0);
		g.clearRect(0, 0, w, h);
		const t = (now - this.t0) / 1000;
		const still = reducedMotion();
		const state = this.owner.state;
		const raw = this.owner.level();
		this.level += (raw - this.level) * (raw > this.level ? 0.35 : 0.08);
		for (let k = 0; k < 2; k++) this.colors[k] = this.colors[k].map((v, i) => v + (this.target[k][i] - v) * 0.06);
		const [a, b] = this.colors.map(([r, gg, bb]) => `${r | 0},${gg | 0},${bb | 0}`);
		const breathe = still ? 0 : state === VoiceState.Working ? 0.06 * Math.sin(t * 2.2) : state === VoiceState.Thinking ? 0.04 * Math.sin(t * 6) : 0.025 * Math.sin(t * 1.3);
		const dim = state === VoiceState.Paused || state === VoiceState.Connecting || state === VoiceState.Offline;
		const cx = w / 2;
		const cy = h * 0.42;
		const r0 = Math.min(w, h) * 0.24;
		// Held for push to talk: the finger covers the middle, so the answer is a swell and a ring around it.
		this.press += ((this.owner.holding ? 1 : 0) - this.press) * (still ? 1 : 0.25);
		// Never into the state label below: with a question card on screen the stage is short.
		const room = Math.max(r0 * 0.6, Math.min(cy, h - 96 - cy) / 1.3);
		const r = Math.min(room, r0 * (1 + breathe + this.level * (still ? 0.15 : 0.5) + this.press * 0.1));
		// Glow.
		const glow = g.createRadialGradient(cx, cy, r * 0.6, cx, cy, r * 2.1);
		glow.addColorStop(0, `rgba(${a},${dim ? 0.12 : 0.32})`);
		glow.addColorStop(1, `rgba(${a},0)`);
		g.fillStyle = glow;
		g.fillRect(0, 0, w, h);
		// Body: a gently wobbling blob, more alive the louder the voice.
		const wobble = still ? 0 : 0.035 + this.level * 0.12;
		g.beginPath();
		const N = 72;
		for (let i = 0; i <= N; i++) {
			const ang = (i / N) * Math.PI * 2;
			const n = Math.sin(ang * 3 + t * 1.7) * 0.5 + Math.sin(ang * 5 - t * 2.3) * 0.3 + Math.sin(ang * 2 + t * 0.9) * 0.2;
			const rr = r * (1 + wobble * n);
			const x = cx + Math.cos(ang) * rr;
			const y = cy + Math.sin(ang) * rr;
			if (i) g.lineTo(x, y);
			else g.moveTo(x, y);
		}
		const rot = still ? 0 : t * 0.4;
		const body = g.createLinearGradient(cx + Math.cos(rot) * r, cy + Math.sin(rot) * r, cx - Math.cos(rot) * r, cy - Math.sin(rot) * r);
		body.addColorStop(0, `rgba(${a},${dim ? 0.35 : 0.95})`);
		body.addColorStop(1, `rgba(${b},${dim ? 0.3 : 0.9})`);
		g.fillStyle = body;
		g.fill();
		// Highlight for depth.
		const hl = g.createRadialGradient(cx - r * 0.35, cy - r * 0.4, 0, cx - r * 0.35, cy - r * 0.4, r * 0.9);
		hl.addColorStop(0, `rgba(255,255,255,${dim ? 0.08 : 0.28})`);
		hl.addColorStop(1, "rgba(255,255,255,0)");
		g.fillStyle = hl;
		g.fill();
		if (this.press > 0.02) {
			g.beginPath();
			g.arc(cx, cy, r * 1.18, 0, Math.PI * 2);
			g.strokeStyle = `rgba(${a},${0.55 * this.press})`;
			g.lineWidth = 4;
			g.stroke();
		}
		// Waiting on you: a slow ring.
		if (state === VoiceState.Asking && !still) {
			const p = (t % 1.6) / 1.6;
			g.beginPath();
			g.arc(cx, cy, r * (1.1 + p * 0.6), 0, Math.PI * 2);
			g.strokeStyle = `rgba(${a},${0.5 * (1 - p)})`;
			g.lineWidth = 3;
			g.stroke();
		}
	}
}
