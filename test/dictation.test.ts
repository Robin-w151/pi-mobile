// Dictation and drafts on the phone: what a press on the mic means, the audio for the computer, and where a draft's
// blocks go (web/src/lib/voice/).

import assert from "node:assert/strict";
import { test } from "node:test";
import { speechWav, wav } from "../web/src/lib/voice/audio/wav.ts";
import { Gesture, HOLD_MS, lift, next, Phase, press, Step } from "../web/src/lib/voice/dictation/phases.ts";
import { merge } from "../web/src/lib/voice/draft/blocks.ts";

/** The phases after each of these steps. */
const through = (...steps: Step[]): (Phase | null)[] => {
	let phase: Phase | null = Phase.Idle;
	return steps.map((s) => (phase = phase && next(phase, s)));
};

test("a dictation starts, records, hands over and is understood", () => {
	assert.deepEqual(through(Step.Start, Step.Ready, Step.Finish, Step.Understand, Step.End), [Phase.Starting, Phase.Recording, Phase.Stopping, Phase.Understanding, Phase.Idle]);
	assert.deepEqual(through(Step.Start, Step.Ready, Step.Finish, Step.End), [Phase.Starting, Phase.Recording, Phase.Stopping, Phase.Idle], "thrown away, or too short");
	assert.deepEqual(through(Step.Start, Step.End), [Phase.Starting, Phase.Idle], "no microphone, or no longer wanted");
});

test("one dictation at a time, and a recording never ends without being dealt with", () => {
	for (const phase of [Phase.Starting, Phase.Recording, Phase.Stopping, Phase.Understanding]) assert.equal(next(phase, Step.Start), null, phase);
	assert.equal(next(Phase.Recording, Step.End), null);
	assert.equal(next(Phase.Recording, Step.Ready), null);
	assert.equal(next(Phase.Stopping, Step.Finish), null, "finished once: ✓ and the mic together");
	assert.equal(next(Phase.Idle, Step.Ready), null, "the microphone came after it was thrown away");
	assert.equal(next(Phase.Idle, Step.Finish), null);
});

test("holding the mic records until you let go; a tap goes on until the next", () => {
	assert.equal(press(Phase.Idle), Gesture.Start);
	assert.equal(lift(Phase.Recording, HOLD_MS), Gesture.Finish);
	assert.equal(lift(Phase.Recording, HOLD_MS - 1), Gesture.LetGo);
	assert.equal(press(Phase.Recording), Gesture.Finish);
	assert.equal(lift(Phase.Stopping, 80), Gesture.Nothing, "the finger of the tap that finished it");
	assert.equal(press(Phase.Understanding), Gesture.Nothing);
});

test("letting go before the microphone has started: it goes on as if you had tapped", () => {
	assert.equal(lift(Phase.Starting, 60), Gesture.LetGo);
	assert.equal(lift(Phase.Starting, 5000), Gesture.LetGo, "also after a long hold: you were allowing the microphone");
	assert.equal(next(Phase.Starting, Step.Ready), Phase.Recording);
	assert.equal(press(Phase.Starting), Gesture.Nothing, "a second tap doesn't ask for a second microphone");
	assert.equal(lift(Phase.Idle, 5000), Gesture.Nothing, "or the microphone was refused");
});

test("a chunk is 16 kHz mono WAV, averaged down", async () => {
	const frame = (v: number, n: number) => new Float32Array(n).fill(v);
	const bytes = Buffer.from(speechWav([frame(0.5, 24_000), frame(-0.5, 24_000)], 48_000), "base64");
	assert.equal(bytes.toString("latin1", 0, 4) + bytes.toString("latin1", 8, 16), "RIFFWAVEfmt ");
	assert.deepEqual([bytes.readUInt16LE(22), bytes.readUInt32LE(24), bytes.readUInt32LE(28), bytes.readUInt16LE(34)], [1, 16_000, 32_000, 16]);
	assert.equal(bytes.readUInt32LE(40), 32_000);
	assert.equal(bytes.length, 44 + 32_000, "a second");
	assert.deepEqual([bytes.readInt16LE(44), bytes.readInt16LE(44 + 31_998)], [16_383, -16_383]);
	// The averages of a sample and a half each.
	const odd = Buffer.from(speechWav([Float32Array.of(0, 1, 0, 1, 0, 1)], 24_000), "base64");
	assert.equal(odd.readUInt32LE(40) / 2, 4);

	const whole = wav(Float32Array.of(2, -2), 44_100);
	assert.equal(whole.type, "audio/wav");
	const v = new DataView(await whole.arrayBuffer());
	assert.deepEqual([v.getUint32(24, true), v.getInt16(44, true), v.getInt16(46, true)], [44_100, 32_767, -32_767], "too loud is cut off");
});

test("a removed block stays where it was for a moment, among the others", () => {
	const none = () => false;
	assert.deepEqual(merge([], ["a", "b"], none), ["a", "b"]);
	assert.deepEqual(merge(["a", "x", "b"], ["a", "b", "c"], none), ["a", "b", "c"]);
	const leaving = (...ids: string[]) => (b: string) => ids.includes(b);
	assert.deepEqual(merge(["a", "x", "b"], ["a", "b", "c"], leaving("x")), ["a", "x", "b", "c"]);
	assert.deepEqual(merge(["a", "x"], ["a"], leaving("x")), ["a", "x"], "at the end");
	assert.deepEqual(merge(["a", "x", "b"], ["b", "a"], leaving("x")), ["b", "a", "x"], "moved past it");
	assert.deepEqual(merge(["x", "a"], ["n", "a"], leaving("x")), ["x", "n", "a"]);
	assert.deepEqual(merge(["a", "x", "b"], ["a", "x", "b"], leaving("x")), ["a", "x", "b"], "still listed: once");
});
