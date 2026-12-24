// Voice mode's plain logic: its words, the voices, and pi's questions (web/src/lib/voice/). The whole conversation runs
// in Chrome: test/ui/live.mjs.

import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import type { Prompt } from "../src/protocol.ts";
import type { Conversation } from "../web/src/lib/voice/mode/engine/conversation.ts";
import { Questions } from "../web/src/lib/voice/mode/engine/questions.ts";
import { Attention, EngineKind, GRACE_MS, Turns, VoiceState, type VoiceView } from "../web/src/lib/voice/mode/engine/types.ts";
import { circleAction, hint, stateLabel } from "../web/src/lib/voice/mode/words.ts";
import { currentPersona, phoneVoice, type Persona } from "../web/src/lib/voice/settings/personas.ts";

const view = (more: Partial<VoiceView>): VoiceView => ({
	at: 0,
	state: VoiceState.Listening,
	engine: EngineKind.Realtime,
	agent: "a",
	attention: Attention.EyesBusy,
	turns: Turns.Open,
	muted: false,
	talking: false,
	holding: false,
	workingSince: 0,
	uses: 3,
	basicReason: "",
	grace: null,
	...more,
});

test("the state's label and hint say what you can do", () => {
	const paused = { state: VoiceState.Paused };
	assert.deepEqual([view({ ...paused, muted: true }), view({ ...paused, turns: Turns.Tap }), view(paused)].map((v) => [stateLabel(v), hint(v)]), [
		["Mic off", "Tap to unmute"],
		["Push to talk", "Hold while you talk, or tap to start and stop"],
		["Paused", "Tap to resume"],
	]);
	assert.equal(stateLabel(view({ state: VoiceState.Speaking })), "", "the captions say it");
	const working = { state: VoiceState.Working, workingSince: 1000 };
	assert.equal(hint(view({ ...working, at: 43_500 })), "42s · ask “what's it doing?” any time");
	assert.equal(hint(view({ ...working, at: 126_000 })), "2 min 5s · ask “what's it doing?” any time");
	const hearing = { state: VoiceState.Hearing, turns: Turns.Tap };
	assert.deepEqual([view({ ...hearing, holding: true }), view(hearing), view({ state: VoiceState.Hearing })].map(hint), ["Let go when you're done", "Tap when you're done", ""]);
});

test("example commands change every 8 seconds, and stop once you know them", () => {
	assert.equal(hint(view({ uses: 1 })), "Just talk — say “stop” any time");
	assert.equal(hint(view({ at: 0 })), "Try “what's it doing?”");
	assert.equal(hint(view({ at: 8000 })), "Try “stop” — it works any time");
	assert.notEqual(hint(view({ uses: 6 })), "");
	assert.equal(hint(view({ uses: 7 })), "");
});

test("the circle's name is what a tap does", () => {
	const names = [{ engine: null }, { state: VoiceState.Speaking, muted: true }, { muted: true }, { turns: Turns.Tap }, { turns: Turns.Tap, talking: true }, {}].map((v) => circleAction(view(v)));
	assert.deepEqual(names, ["Retry the microphone", "Interrupt", "Unmute", "Talk", "Done talking", "Listening"]);
});

const persona = (id: string, prefer = ""): Persona => ({ id, name: id, blurb: "", rate: 1, phone: { prefer, pitch: 1 } });

test("the voice you picked, else the computer's first one", () => {
	const list = { personas: [persona("marin"), persona("coral")], sample: false };
	assert.deepEqual(["coral", "gone", undefined].map((id) => currentPersona(list, id)?.id), ["coral", "marin", "marin"]);
	assert.equal(currentPersona(null, "coral"), null);
	assert.equal(currentPersona({}, "coral"), null);
});

test("the phone's closest voice: by name, then quality, always in the language", () => {
	const voice = (name: string, lang: string, localService = true) => ({ name, lang, localService });
	const voices = [voice("Plain", "en-US"), voice("Samantha", "en-GB"), voice("Ava (Premium)", "en-GB"), voice("Anna (Premium)", "de-DE"), voice("Karen", "en-AU")];
	assert.equal(phoneVoice(persona("a", "Karen|Moira"), voices, "en-US")?.name, "Karen");
	assert.equal(phoneVoice(persona("a", "Anna"), voices, "en-US")?.name, "Ava (Premium)");
	assert.equal(phoneVoice(null, voices, "de-AT")?.name, "Anna (Premium)");
	assert.equal(phoneVoice(null, voices, "fr"), null);
	assert.equal(phoneVoice(null, voices, "")?.name, "Ava (Premium)");
});

/** What the questions use of a conversation. */
function conversation(...prompts: Prompt[]) {
	const answers: unknown[] = [];
	const told: string[] = [];
	const voice = {
		agent: "a",
		engine: EngineKind.Cascade,
		state: VoiceState.Listening as VoiceState,
		closed: false,
		speech: { silence() {} },
		sound() {},
		note() {},
		render() {},
		tell(speech: string, _context: string, state?: VoiceState) {
			told.push(speech);
			if (state) voice.state = state;
		},
		deps: {
			sessions: { prompts: new Map([["a", new Map(prompts.map((p) => [p.id, p]))]]) },
			connection: { call: async (_m: string, p: unknown) => void answers.push(p) },
		},
	};
	return { questions: new Questions(voice as unknown as Conversation), voice, answers, told };
}
const push: Prompt = { id: "q1", kind: "confirm", title: "Push 3 commits to main?" };

test("a question is asked, also one that can't be undone", () => {
	const { questions, voice, told } = conversation(push);
	questions.askOpen();
	assert.equal(voice.state, VoiceState.Asking);
	assert.equal(told.length, 1);
	assert.equal(questions.shown, null);
});

test("what you asked for by name goes ahead after the undo window", async (t: TestContext) => {
	t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
	const { questions, answers, told } = conversation(push);
	questions.rememberHeard("Push my commits to main.");
	questions.ask(push);
	assert.match(told[0], /^Push 3 commits to main: going ahead in a few seconds\. Say stop to cancel\.$/);
	assert.deepEqual(questions.shown, { id: "q1", until: GRACE_MS });
	t.mock.timers.tick(GRACE_MS - 1);
	assert.deepEqual(answers, []);
	t.mock.timers.tick(1);
	assert.deepEqual(answers, [{ id: "q1", value: true }]);
	await Promise.resolve();
	await Promise.resolve();
	assert.equal(questions.shown, null);
});

test("the undo window goes on when the voice model asks for it too", (t: TestContext) => {
	t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
	const { questions, answers } = conversation(push);
	questions.rememberHeard("Push my commits to main.");
	questions.ask(push);
	t.mock.timers.tick(1000);
	questions.startGrace(push);
	assert.deepEqual([answers, questions.shown], [[], { id: "q1", until: GRACE_MS }]);
	t.mock.timers.tick(GRACE_MS);
	assert.deepEqual(answers, [{ id: "q1", value: true }]);
});

test("the undo window: cancelled, it says no; dropped, it says nothing", (t: TestContext) => {
	t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
	for (const [end, expected] of [
		[(q: Questions) => q.cancelGrace(), [{ id: "q1", value: false }]],
		[(q: Questions) => q.dropGrace(), []],
		[(q: Questions) => q.dropGrace("another"), [{ id: "q1", value: true }]],
	] as const) {
		const { questions, answers } = conversation(push);
		questions.rememberHeard("Push my commits to main.");
		questions.ask(push);
		end(questions);
		t.mock.timers.tick(GRACE_MS * 2);
		assert.deepEqual(answers, expected);
	}
});

test("only what you said yourself, lately, names an action", (t: TestContext) => {
	t.mock.timers.enable({ apis: ["Date"] });
	const { questions } = conversation();
	questions.rememberHeard("Push my commits to main.", true);
	assert.equal(questions.namedEarlier(push), false, "pi's own voice");
	questions.rememberHeard("Push my commits to main.");
	assert.equal(questions.namedEarlier(push), true);
	assert.equal(questions.namedEarlier(push, "run the tests"), false, "the claim doesn't name it");
	assert.equal(questions.namedEarlier({ id: "q2", kind: "confirm", title: "Allow file change?" }), false);
	t.mock.timers.tick(180_001);
	questions.rememberHeard("And then?");
	assert.equal(questions.namedEarlier(push), false, "too long ago");
});
