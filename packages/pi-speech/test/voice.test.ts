// Voice: vocabulary matching, intent distillation, writing for the ear, realtime setup, voice host.

import assert from "node:assert/strict";
import { test } from "node:test";
import { DISTILL_SYSTEM, distill, distillPrompt, editorText, heuristicDistill, parseDistilled } from "../src/distill.ts";
import { VoiceHost } from "../src/host.ts";
import { isLocalModel, outputBudget, registryComplete, THINKING_ALLOWANCE, voiceModelCandidates } from "../src/model.ts";
import { chatgptAccountId, createCall, realtimeSession, VOICE_TOOLS, voiceInstructions } from "../src/realtime.ts";
import { agentVoiceNote, BRIEF_SYSTEM, brief, changedAreas, describeActivity, digestText, heuristicBrief, parseBrief, runDigest, speakable } from "../src/speech.ts";
import { pcmToWav } from "../src/stt.ts";
import { extractNames, matchNames, recentNames, recognizerHints, sayName, spokenWords, type Vocabulary } from "../src/vocab.ts";

const vocab: Vocabulary = {
	project: "pi-mobile",
	branch: "feat/voice-mode",
	files: ["src/auth.ts", "src/users/getUserById.ts", "src/hub.ts", "web/app.js", "README.md"],
	recent: ["validateToken", "src/bridge.ts"],
};

const msg = (role: string, content: any, extra: any = {}) => ({ type: "message", message: { role, content, ...extra } });

test("spoken forms of code names", () => {
	assert.deepEqual(spokenWords("getUserById"), ["get", "user", "by", "id"]);
	assert.deepEqual(spokenWords("auth.ts"), ["auth", "dot", "ts"]);
	assert.deepEqual(spokenWords("HTTPServer2_config"), ["http", "server", "2", "config"]);
	assert.equal(sayName("src/users/getUserById.ts"), "get user by id dot ts");
});

test("recogniser mistakes map back to real names", () => {
	const m = matchNames("Please refractor the get userbide function in orthodotts and run the test.", vocab);
	const names = m.map((x) => x.name);
	assert.ok(names.includes("src/auth.ts"), JSON.stringify(m));
	assert.ok(names.includes("src/users/getUserById.ts"), JSON.stringify(m));
	assert.ok(!names.includes("README.md"));
	assert.equal(m.find((x) => x.name === "validateToken"), undefined);
	assert.ok(matchNames("call validate token first", vocab).some((x) => x.name === "validateToken"));
});

test("name matching stays fast on a large repo", () => {
	const files = Array.from({ length: 5000 }, (_, i) => `src/module${i}/someComponentName${i}.tsx`);
	// CPU time of this process, not wall clock: a loaded machine delays the test but does not add work.
	const t0 = process.cpuUsage();
	matchNames("so I want you to look at the user profile component and the settings page and then run all the tests again please".repeat(2), { ...vocab, files });
	const { user, system } = process.cpuUsage(t0);
	const ms = (user + system) / 1000;
	assert.ok(ms < 1500, `took ${ms} ms of CPU`);
});

test("declared code symbols, compound names first", async () => {
	const { parseSymbols } = await import("../src/vocab.ts");
	const out = "const text\nconst text\nconst text\nfunction getUserById\nclass Hub\ndef parse_config\nlet x\nconst default\nfn validateToken";
	// Compound names outrank a local used three times; names under four letters and keywords are dropped.
	assert.deepEqual(parseSymbols(out), ["getUserById", "parse_config", "validateToken", "text"]);
});

test("names and recogniser hints come from the session and repo", () => {
	assert.deepEqual(extractNames("Edit `src/hub.ts` and call fooBar() then snake_case_name in web/app.js"), ["src/hub.ts", "fooBar", "snake_case_name", "web/app.js"]);
	const branch = [msg("user", "fix parseConfig"), msg("assistant", [{ type: "text", text: "Changed `loadConfig` in store.ts" }])];
	assert.deepEqual(recentNames(branch), ["loadConfig", "store.ts", "parseConfig"]);
	const hints = recognizerHints(vocab);
	assert.ok(hints.includes("pi-mobile") && hints.includes("voice") && hints.includes("auth.ts") && hints.includes("validateToken"));
});

test("distillation prompt grounds the dictation in the workspace and context", () => {
	const branch = [msg("assistant", [{ type: "text", text: "Option one: cache it. Option two: index it." }])];
	const p = distillPrompt("go with the second option in orthodotts", vocab, branch, "Also:");
	assert.match(p, /src\/auth\.ts\s+\(maybe heard as "orthodotts"\)/);
	assert.match(p, /RECENT CONTEXT[\s\S]*Option two/);
	assert.match(p, /ALREADY TYPED[\s\S]*Also:/);
	assert.match(p, /DICTATION:\ngo with the second option/);
	assert.match(DISTILL_SYSTEM, /never answer/i);
});

test("distilled output and unclear points are parsed for the editor", () => {
	const d = parseDistilled("Rename `getUser` to `getUserById`.\n---unclear---\n- In both packages or only the API?\n");
	assert.equal(d.text, "Rename `getUser` to `getUserById`.");
	assert.deepEqual(d.unclear, ["In both packages or only the API?"]);
	assert.equal(editorText(d), "Rename `getUser` to `getUserById`.\n\nUnclear:\n- In both packages or only the API?");
	assert.deepEqual(parseDistilled("Just this."), { text: "Just this.", unclear: [] });
});

test("distill uses the model and falls back to local cleanup", async () => {
	let seen = "";
	const ok = await distill("um so uh fix the get user by id thing", vocab, [], async (_s, u) => {
		seen = u;
		return "Fix `getUserById`.";
	});
	assert.equal(ok.by, "model");
	assert.equal(ok.text, "Fix `getUserById`.");
	assert.match(seen, /getUserById/);
	const failed = await distill("um so uh fix the get user by id thing", vocab, [], async () => {
		throw new Error("offline");
	});
	assert.equal(failed.by, "heuristic");
	assert.equal(failed.error, "offline");
	assert.equal(failed.text, "So fix the `getUserById.ts` thing.");
});

test("recogniser loops are collapsed before distillation", async () => {
	const { collapseRepeats } = await import("../src/distill.ts");
	assert.equal(collapseRepeats("fix the hub. Thank you. Thank you. Thank you. Thank you. Thank you."), "fix the hub. Thank you.");
	assert.equal(collapseRepeats("URL URL URL URL URL"), "URL");
	assert.equal(collapseRepeats("no, no, no, that's wrong"), "no, no, no, that's wrong", "three times is still speech");
});

test("heuristic cleanup drops fillers and scratched sentences, flags mid-sentence corrections", () => {
	const a = heuristicDistill("um add a test. scratch that. uh update the readme", vocab);
	assert.equal(a.text, "Update the `README.md`.");
	const b = heuristicDistill("change the port to 80 no wait 8080", vocab);
	assert.equal(b.unclear.length, 1);
});

test("speakable() writes for the ear", () => {
	const s = speakable(
		"## Done\nFixed `getUserById` in `src/users/getUserById.ts`:\n```ts\nconst x = 1;\n```\n- Tests pass -> 12/12\n- See https://example.com/x\n| a | b |\n|---|---|\n| 1 | 2 |",
	);
	assert.doesNotMatch(s, /```|`|#|https?:|\||const x/);
	assert.match(s, /get user by id/);
	assert.match(s, /a link/);
	assert.equal(speakable("Run with `--force` on snake_case_name"), "Run with dash dash force on snake case name");
});

const runBranch = [
	msg("user", "fix the login bug"),
	msg("assistant", [{ type: "toolCall", id: "t1", name: "edit", arguments: { path: "src/auth.ts" } }, { type: "toolCall", id: "t2", name: "bash", arguments: { command: "npm test" } }]),
	msg("toolResult", [{ type: "text", text: "ok" }], { toolCallId: "t1", toolName: "edit", details: { diff: "+a\n+b\n-c" } }),
	msg("toolResult", [{ type: "text", text: "2 failing\nFAIL login.test.ts" }], { toolCallId: "t2", toolName: "bash", isError: true }),
	msg("assistant", [{ type: "text", text: "Fixed the token check in `src/auth.ts`, but two tests still fail. Should I update the fixtures?" }], { stopReason: "stop" }),
];

test("run digest captures edits, commands and the reply", () => {
	const d = runDigest(runBranch);
	assert.equal(d.request, "fix the login bug");
	assert.deepEqual(d.edits, [{ path: "src/auth.ts", added: 2, removed: 1 }]);
	assert.equal(d.commands[0].ok, false);
	assert.match(d.commands[0].tail, /FAIL login/);
	assert.match(d.final, /Should I update the fixtures\?/);
});

test("spoken brief: model output is cleaned, fallback leads with the outcome and keeps the question", async () => {
	const b = parseBrief("Fixed the login bug in `auth.ts`; two tests still fail.\nMORE: the failing tests; the change");
	assert.equal(b.speech, "Fixed the login bug in auth dot ts; two tests still fail.");
	assert.deepEqual(b.more, ["the failing tests", "the change"]);
	const h = heuristicBrief(runDigest(runBranch), "eyes-busy");
	assert.match(h.speech, /^Fixed the token check in auth dot ts, but two tests still fail\./);
	assert.match(h.speech, /Should I update the fixtures\?$/);
	const viaModel = await brief(runDigest(runBranch), "glance", async (sys, user) => {
		assert.match(sys, /may glance/);
		assert.match(sys, /behaviour, design, decisions/);
		assert.match(user, /AREAS CHANGED: auth \(1 file\); 1 files, about 3 lines/);
		assert.match(user, /FAILED COMMANDS \(routine[^)]*\): npm test/);
		return "Login fixed, two tests fail. Update the fixtures?";
	});
	assert.equal(viaModel.by, "model");
});

test("the voice report talks in areas and significant actions, not tool chatter", () => {
	assert.deepEqual(changedAreas([
		{ path: "src/voice/stt.ts", added: 10, removed: 2 },
		{ path: "src/voice/mic.ts", added: 5, removed: 0 },
		{ path: "web/app.js", added: 1, removed: 1 },
	]), [{ area: "voice", files: 2, lines: 17 }, { area: "web", files: 1, lines: 2 }]);
	const d = runDigest([
		msg("user", "ship it"),
		msg("assistant", [{ type: "toolCall", id: "a", name: "bash", arguments: { command: "rg foo" } }, { type: "toolCall", id: "b", name: "bash", arguments: { command: "git push origin main" } }]),
		msg("toolResult", [{ type: "text", text: "x" }], { toolCallId: "a", toolName: "bash" }),
		msg("toolResult", [{ type: "text", text: "rejected: non-fast-forward" }], { toolCallId: "b", toolName: "bash", isError: true }),
		msg("assistant", [{ type: "text", text: "The push was rejected." }]),
	]);
	const r = digestText(d);
	assert.match(r, /SIGNIFICANT ACTION FAILED: git push origin main\n  last output: rejected/);
	assert.doesNotMatch(r, /rg foo/);
	assert.match(BRIEF_SYSTEM("eyes-busy"), /No identifiers, file names/);
});

test("the agent is told when its user listens instead of reads", () => {
	assert.match(agentVoiceNote("eyes-busy"), /cannot look at a screen/);
	assert.match(agentVoiceNote("eyes-busy"), /explicit confirmation that names the action/);
	assert.doesNotMatch(agentVoiceNote("glance"), /cannot look/);
});

test("running tools are described by what they do, never by name or path", () => {
	assert.equal(describeActivity("bash", "npm test -- --watch=false"), "running the tests");
	assert.equal(describeActivity("edit", "src/auth.ts, src/hub.ts"), "changing code");
	assert.equal(describeActivity("grep", "foo"), "searching the code");
	assert.equal(describeActivity("bash", "psql $PROD_DATABASE_URL -c 'delete from users'"), "running a production database command");
	assert.equal(describeActivity("bash", "git push --force"), "running a change to shared version history");
});

test("voice model: the session's model unless the voice setting names another", () => {
	const models = [
		{ provider: "omlx", id: "qwen4" },
		{ provider: "omlx", id: "gpt-6-mini" },
		{ provider: "claude-sdk", id: "claude-haiku-5-5" },
	];
	const ids = (...a: Parameters<typeof voiceModelCandidates>) => voiceModelCandidates(...a).map((m) => m.id);
	// A "fast-sounding" model is not picked over the session's: on a local server that swaps models.
	assert.deepEqual(ids(models, models[0]), ["qwen4"]);
	assert.deepEqual(ids(models, models[0], "claude-sdk/claude-haiku-5-5"), ["claude-haiku-5-5", "qwen4"]);
	// A preference that isn't available falls back to the session's model.
	assert.deepEqual(ids(models, models[0], "nope/x"), ["qwen4"]);
	// No session model: the first available stands in.
	assert.deepEqual(ids(models, undefined), ["qwen4"]);
});

test("voice model: a quick call may use a fast model of a remote session's provider, never on a local server", () => {
	const cloud = [
		{ provider: "openai", id: "gpt-6", baseUrl: "https://api.openai.com/v1" },
		{ provider: "openai", id: "gpt-6-mini", baseUrl: "https://api.openai.com/v1" },
		{ provider: "google", id: "gemini-3-flash", baseUrl: "https://generativelanguage.googleapis.com" },
		{ provider: "openai", id: "gemini-ish", baseUrl: "https://api.openai.com/v1" },
	];
	const ids = (...a: Parameters<typeof voiceModelCandidates>) => voiceModelCandidates(...a).map((m) => m.id);
	// Same provider only, whole words only ("gemini" is not "mini"); not quick: the session's model.
	assert.deepEqual(ids(cloud, cloud[0], undefined, true), ["gpt-6-mini", "gpt-6"]);
	assert.deepEqual(ids(cloud, cloud[0]), ["gpt-6"]);
	// The `model` setting still comes first.
	assert.deepEqual(ids(cloud, cloud[0], "google/gemini-3-flash", true), ["gemini-3-flash", "gpt-6-mini", "gpt-6"]);

	const local = [
		{ provider: "omlx", id: "qwen4", baseUrl: "http://127.0.0.1:8000/v1" },
		{ provider: "omlx", id: "gpt-6-mini", baseUrl: "http://127.0.0.1:8000/v1" },
	];
	assert.deepEqual(ids(local, local[0], undefined, true), ["qwen4"]);

	for (const url of ["http://localhost:1234/v1", "http://[::1]:8080", "http://10.0.0.5:8000", "http://192.168.1.20/v1", "http://172.20.0.2", "http://100.101.102.103:8000", "http://mac-studio.tail1234.ts.net:8000", "http://studio.local:8000", "http://studio:8000"]) {
		assert.equal(isLocalModel({ provider: "p", id: "m", baseUrl: url }), true, url);
	}
	for (const url of ["https://api.openai.com/v1", "https://172.32.0.1", "https://100.128.0.1", undefined]) {
		assert.equal(isLocalModel({ provider: "p", id: "m", baseUrl: url }), false, String(url));
	}
});

/** A context whose registry answers per model id from `answer`, recording each call. */
function fakeRegistryCtx(models: any[], current: any, answer: (model: any, opts: any) => any) {
	const calls: { id: string; maxTokens: number }[] = [];
	const ctx: any = {
		model: current,
		scopedModels: [],
		modelRegistry: {
			getAvailable: () => models,
			streamSimple: (model: any, _c: any, opts: any) => {
				calls.push({ id: model.id, maxTokens: opts.maxTokens });
				return { result: async () => answer(model, opts) };
			},
		},
	};
	return { ctx, calls };
}

const said = (text: string) => ({ stopReason: "stop", content: [{ type: "text", text }] });

test("voice model: a preference that failed is tried first again after its ten minutes", async () => {
	const pref = { provider: "cloud", id: "quick" };
	const session = { provider: "omlx", id: "qwen4" };
	let down = true;
	const { ctx, calls } = fakeRegistryCtx([pref, session], session, (m) =>
		m.id === "quick" && down ? { stopReason: "error", errorMessage: "503", content: [] } : said(m.id),
	);
	const complete = registryComplete(() => ctx, () => "cloud/quick");
	const realNow = Date.now;
	let now = realNow();
	Date.now = () => now;
	try {
		assert.equal(await complete("s", "u"), "qwen4");
		assert.equal(await complete("s", "u"), "qwen4");
		down = false;
		now += 10 * 60_000 + 1;
		assert.equal(await complete("s", "u"), "quick");
		assert.deepEqual(calls.map((c) => c.id), ["quick", "qwen4", "qwen4", "quick"]);
	} finally {
		Date.now = realNow;
	}
});

test("voice model: a thinking model gets room to think; thinking without an answer is a failure", async () => {
	assert.equal(outputBudget({ provider: "p", id: "a" }, 120), 120);
	assert.equal(outputBudget({ provider: "p", id: "a", reasoning: true }, 120), 120 + THINKING_ALLOWANCE);
	assert.equal(outputBudget({ provider: "p", id: "a", reasoning: true, maxTokens: 1000 }, 120), 1000);

	const pref = { provider: "omlx", id: "qwen4", reasoning: true };
	const session = { provider: "cloud", id: "big" };
	const { ctx, calls } = fakeRegistryCtx([pref, session], session, (m) =>
		m.id === "qwen4" ? { stopReason: "length", content: [{ type: "thinking", thinking: "hmm…" }] } : said("done"),
	);
	assert.equal(await registryComplete(() => ctx, () => "omlx/qwen4")("s", "u", { maxTokens: 120 }), "done");
	assert.deepEqual(calls, [
		{ id: "qwen4", maxTokens: 120 + THINKING_ALLOWANCE },
		{ id: "big", maxTokens: 120 },
	]);

	const alone = fakeRegistryCtx([pref], pref, () => ({ stopReason: "length", content: [{ type: "thinking", thinking: "hmm…" }] }));
	await assert.rejects(registryComplete(() => alone.ctx)("s", "u"), /used its output on thinking/);
});

test("realtime session: voice layer instructions, tools, semantic turn detection", () => {
	const s: any = realtimeSession({ mode: "eyes-busy", project: "pi-mobile", hints: ["getUserById"], language: "fi-FI" });
	assert.equal(s.type, "realtime");
	assert.equal(s.audio.input.turn_detection.type, "semantic_vad");
	// The phone decides barge-in and asks for replies itself (soft interruption, backchannels, echo).
	assert.equal(s.audio.input.turn_detection.interrupt_response, false);
	assert.equal(s.audio.input.turn_detection.create_response, false);
	assert.equal(s.audio.input.transcription.language, "fi");
	assert.equal(s.audio.input.transcription.prompt, undefined, "a transcription prompt leaks into transcripts of short audio");
	assert.match(s.instructions, /getUserById/, "names go to the voice model instead");
	assert.deepEqual(
		VOICE_TOOLS.map((t) => t.name),
		["ask_pi", "answer_question", "stop_pi", "pi_status", "pi_details", "switch_session", "remain_silent"],
	);
	const i = voiceInstructions("eyes-busy", "pi-mobile");
	assert.match(i, /\[PI\]/);
	assert.match(i, /Never read code/);
	assert.match(i, /only answer yes when they confirm the action by name/);
	assert.match(i, /a bare "yeah" is not enough/);
	assert.match(i, /Never ask for confirmation yourself before passing a request to pi/);
	assert.match(i, /earlier_request/);
	assert.match(i, /ask them to repeat instead of guessing a task/);
	// Questions the voice can't answer from the conversation go to pi, never "I don't know" (#5).
	assert.match(i, /no current information/);
	assert.match(i, /never say you don't know or can't look something up when pi could answer it/);
	assert.match(i, /Answer yourself only from this conversation or for voice controls/);
	assert.match(VOICE_TOOLS[0].description, /current information, the web, a file or a command/);
	// Interrupting the voice never stops pi, on the phone too: "stop" is about the voice.
	assert.match(i, /Interrupting you never stops pi\. "Stop", "stop talking", "shush" are about you: stop and say nothing\. Only an explicit "stop pi", "cancel that", "stop the work" or "abort" calls stop_pi/);
	assert.doesNotMatch(i, /"Stop", "cancel", "hold on" about pi's work/);
	assert.match(VOICE_TOOLS.find((t) => t.name === "stop_pi")!.description, /Only when the developer explicitly says so: 'stop pi', 'cancel that', 'stop the work', 'abort'\. Never for 'stop' alone/);
});

test("realtime call: ChatGPT sign-in posts JSON to the Codex endpoint, an API key posts multipart", async () => {
	const calls: { url: string; init: any }[] = [];
	const fake = (async (url: string, init: any) => {
		calls.push({ url, init });
		return new Response("v=0\r\nanswer", { status: 201, headers: { location: "/v1/realtime/calls/rtc_abc" } });
	}) as any;
	const jwt = `x.${Buffer.from(JSON.stringify({ "https://api.openai.com/auth": { chatgpt_account_id: "acct-1" } })).toString("base64url")}.y`;
	assert.equal(chatgptAccountId(jwt), "acct-1");
	const r = await createCall({ kind: "chatgpt", token: jwt, accountId: "acct-1" }, "v=0 offer", { type: "realtime" }, fake);
	assert.deepEqual(r, { sdp: "v=0\r\nanswer", callId: "rtc_abc" });
	assert.equal(calls[0].url, "https://chatgpt.com/backend-api/codex/realtime/calls");
	assert.equal(calls[0].init.headers["chatgpt-account-id"], "acct-1");
	assert.deepEqual(JSON.parse(calls[0].init.body), { sdp: "v=0 offer", session: { type: "realtime" } });
	await createCall({ kind: "api-key", token: "sk-1" }, "v=0 offer", {}, fake);
	assert.equal(calls[1].url, "https://api.openai.com/v1/realtime/calls");
	assert.ok(calls[1].init.body instanceof FormData);
	const blocked = (async () => new Response("<html>challenge</html>", { status: 403 })) as any;
	await assert.rejects(createCall({ kind: "chatgpt", token: jwt }, "v=0", {}, blocked), /blocked by the service/);
});

function host(over: Partial<ConstructorParameters<typeof VoiceHost>[0]> = {}) {
	const branch = runBranch;
	const ctx: any = { cwd: "/tmp/not-a-repo-pi-mobile", sessionManager: { getBranch: () => branch }, modelRegistry: {} };
	return new VoiceHost({
		ctx: () => ctx,
		config: () => ({}),
		stateDir: () => "/tmp",
		complete: async () => "Fix the token check.",
		stt: () => ({ name: "apple", transcribe: async (audio, mime) => ({ text: `heard ${audio.length} bytes of ${mime}`, provider: "fake" }) }),
		credentials: async () => undefined,
		...over,
	});
}

test("voice host: transcribe then distil", async () => {
	const r: any = await host().transcribe({ audio: Buffer.from("abcd").toString("base64"), mime: "audio/webm" });
	assert.equal(r.raw, "heard 4 bytes of audio/webm");
	assert.equal(r.text, "Fix the token check.");
	assert.equal(r.by, "model");
	const plain: any = await host().transcribe({ audio: Buffer.from("ab").toString("base64"), mime: "audio/mp4", distill: false });
	assert.equal(plain.text, "heard 2 bytes of audio/mp4");
	await assert.rejects(host().transcribe({}), /no audio/);
});

test("voice host: brief, details without a model, and listening state", async () => {
	const h = host();
	const b = await h.brief({ mode: "eyes-busy" });
	assert.equal(b.speech, "Fix the token check.");
	assert.match(b.report, /AREAS CHANGED/);
	assert.equal((await h.details({ topic: "which files changed?" })).speech, "one file changed: auth dot ts, two lines added and one line removed.");
	assert.equal(h.listeningMode(), undefined);
	h.setListening({ on: true, mode: "glance" });
	assert.equal(h.listeningMode(), "glance");
	assert.equal(h.listeningMode(Date.now() + 200_000), undefined);
	h.setListening({ on: false });
	assert.equal(h.listeningMode(), undefined);
});

test("voice host: realtime needs credentials and is explained when missing", async () => {
	await assert.rejects(host().voiceSession({ sdp: "v=0" }), /realtime unavailable: sign in/);
	await assert.rejects(host({ config: () => ({ realtime: "off" }) }).voiceSession({ sdp: "v=0" }), /realtime unavailable: turned off/);
	let body: any;
	const h = host({
		credentials: async () => ({ kind: "chatgpt", token: "t" }),
		fetch: (async (_u: string, init: any) => {
			body = JSON.parse(init.body);
			return new Response("v=0 answer", { status: 201 });
		}) as any,
	});
	const r = await h.voiceSession({ sdp: "v=0 offer", mode: "glance" });
	assert.equal(r.sdp, "v=0 answer");
	assert.equal(body.session.audio.input.turn_detection.type, "semantic_vad");
	const server: any = realtimeSession({ mode: "glance", project: "p", turnDetection: "server" });
	assert.equal(server.audio.input.turn_detection.type, "server_vad");
});

test("OpenAI transcription: vocabulary as a prompt, and a leaked prompt is not speech", async () => {
	const { openaiProvider } = await import("../src/stt.ts");
	let sent: FormData | undefined;
	const reply = (text: string) =>
		(async (_u: string, init: any) => {
			sent = init.body;
			return new Response(JSON.stringify({ text }), { status: 200 });
		}) as any;
	const ok = await openaiProvider("sk", reply("Fix the hub.")).transcribe(Buffer.from("x"), "audio/webm", ["getUserById"]);
	assert.equal(ok.text, "Fix the hub.");
	assert.match(String(sent!.get("prompt")), /getUserById/);
	assert.equal(sent!.get("model"), "gpt-4o-transcribe");
	const leaked = await openaiProvider("sk", reply("Software development dictation. Names: getUserById")).transcribe(Buffer.from("x"), "audio/webm", ["getUserById"]);
	assert.equal(leaked.text, "");
});

test("speech from the computer: a local OpenAI-compatible server, OpenAI, or the phone's own voice", async () => {
	const { synthesize, ttsTarget } = await import("../src/tts.ts");
	assert.equal(ttsTarget({}, {}), undefined);
	assert.equal(ttsTarget({ tts: "off" }, { OPENAI_API_KEY: "sk" }), undefined);
	assert.equal(ttsTarget({}, { OPENAI_API_KEY: "sk" })?.model, "gpt-4o-mini-tts");
	const local = ttsTarget({ ttsUrl: "http://127.0.0.1:17493/v1/" }, { OPENAI_API_KEY: "sk" })!;
	assert.equal(local.url, "http://127.0.0.1:17493/v1/audio/speech", "a configured local server wins over the API key");
	assert.equal(local.key, undefined);
	await assert.rejects(synthesize("hi", undefined), /tts unavailable/);
	let body: any;
	const fake = (async (_u: string, init: any) => {
		body = JSON.parse(init.body);
		return new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "content-type": "audio/mpeg" } });
	}) as any;
	const r = await synthesize("Done. Two tests fail.", ttsTarget({}, { OPENAI_API_KEY: "sk" }), fake);
	assert.deepEqual(r, { audio: "AQID", mime: "audio/mpeg" });
	assert.equal(body.input, "Done. Two tests fail.");
	assert.match(body.instructions, /calm/);
});

test("a personal dictionary is learned from corrections to dictations", async () => {
	const { corrections, Dictionary } = await import("../src/dictionary.ts");
	assert.deepEqual(corrections("Make the get user function return undefined.", "Make the `fetchUser` function return undefined."), [{ from: "get user", to: "`fetchUser`" }]);
	assert.deepEqual(corrections("Please fix the bug.", "Please fix the nasty bug quickly."), [], "ordinary rewording is not learned");
	assert.deepEqual(corrections("Deploy to the cube cluster.", "Deploy to the kube-prod cluster."), [{ from: "cube", to: "kube-prod" }]);
	const files = new Map<string, string>();
	const dict = new Dictionary("/tmp/x", (p, t) => files.set(p, t));
	(dict as any).list = () => JSON.parse(files.get("/tmp/x/voice-dictionary.json") ?? "[]");
	dict.learn("call get user", "call `fetchUser`");
	dict.learn("then get user again", "then `fetchUser` again");
	assert.deepEqual(dict.top().map((c) => [c.from, c.to, c.count]), [["get user", "`fetchUser`", 2]]);
	const v = { ...vocab, learned: dict.top() };
	assert.match(distillPrompt("get user is slow", v, []), /PERSONAL DICTIONARY:\n"get user" -> `fetchUser`/);
	assert.ok(recognizerHints(v).includes("fetchUser"));
	assert.match(DISTILL_SYSTEM, /Editing by voice/);
});

test("PCM is wrapped as WAV", () => {
	const w = pcmToWav(Buffer.alloc(320), 16000);
	assert.equal(w.toString("ascii", 0, 4), "RIFF");
	assert.equal(w.readUInt32LE(24), 16000);
	assert.equal(w.length, 364);
});

test("voice personas change how pi sounds, matched across realtime, the computer's speech and the phone", async () => {
	const { chooseVoice, PERSONAS, personaList } = await import("../src/personas.ts");
	const { ttsTarget } = await import("../src/tts.ts");
	assert.equal(new Set(PERSONAS.map((p) => p.id)).size, PERSONAS.length);
	assert.equal(chooseVoice(undefined, undefined).realtime, "marin", "default");
	assert.equal(chooseVoice({ realtimeVoice: "verse" }, undefined).realtime, "verse", "the config applies until the phone picks");
	assert.equal(chooseVoice({ realtimeVoice: "verse" }, "cedar").realtime, "cedar", "the phone's pick wins");
	assert.equal(chooseVoice(undefined, "nobody").persona.id, "marin", "unknown picks fall back");
	assert.equal(chooseVoice({ ttsUrl: "http://x/v1" }, "cedar").tts, "am_michael", "Kokoro voice on a local server");
	assert.equal(chooseVoice({ ttsUrl: "http://x/v1", ttsModel: "voicebox", ttsVoice: "me" }, "cedar").tts, "me", "other servers keep their own voice");
	const t = ttsTarget({}, { OPENAI_API_KEY: "sk" }, "coral")!;
	assert.equal(t.voice, "coral");
	assert.equal(t.speed, 1.06);
	assert.match(t.instructions!, /calm, competent colleague.*Voice: a bright/s, "delivery is added; the speaking style stays");
	assert.equal(ttsTarget({}, { OPENAI_API_KEY: "sk" })!.speed, undefined);
	const s: any = realtimeSession({ mode: "glance", project: "p", voice: "cedar", delivery: "a low, calm voice" });
	assert.equal(s.audio.output.voice, "cedar");
	assert.match(s.instructions, /Your voice: a low, calm voice\. It shapes how you sound, never what you say or how much\./);
	assert.ok(personaList().every((p) => !("delivery" in p) && p.phone.prefer), "the phone gets names, blurbs and its own voice hints only");
});

test("voice host: the phone's persona reaches the realtime call and the speech", async () => {
	let body: any;
	const fetch = (async (_u: string, init: any) => {
		body = JSON.parse(init.body);
		return new Response("v=0 answer", { status: 201 });
	}) as any;
	const h = host({ credentials: async () => ({ kind: "chatgpt", token: "t" }), fetch });
	await h.voiceSession({ sdp: "v=0 offer", mode: "glance", persona: "ash" });
	assert.equal(body.session.audio.output.voice, "ash");
	assert.match(body.session.instructions, /Your voice: a crisp/);
	const v = h.voices();
	assert.deepEqual(v.personas.map((p) => p.id), ["marin", "cedar", "coral", "ash"]);
});

test("a caveat that changes what the developer does next is never cut for length", () => {
	for (const mode of ["eyes-busy", "glance"] as const) {
		assert.match(BRIEF_SYSTEM(mode), /caveat that changes what they should do next .* is always said, even past the length limit/);
		assert.match(voiceInstructions(mode, "p"), /Never drop a caveat that changes what they should do next/);
	}
});

test("dictation names the likely cause when the microphone delivers only silence (#3)", async () => {
	const { silenceAdvice, SILENT_PEAK } = await import("../src/mic.ts");
	const { audioPeak, findFfmpeg } = await import("../src/stt.ts");
	const mac = silenceAdvice("MacBook Pro Microphone", "darwin", { TERM_PROGRAM: "ghostty" } as any);
	assert.match(mac, /only silence from MacBook Pro Microphone/);
	assert.match(mac, /Privacy & Security → Microphone, turn on ghostty/);
	assert.match(silenceAdvice(undefined, "linux", {} as any), /isn't muted/);
	if (!(await findFfmpeg())) return;
	const silent = pcmToWav(Buffer.alloc(32000), 16000);
	const tone = Buffer.alloc(32000);
	for (let i = 0; i < 16000; i++) tone.writeInt16LE(Math.round(Math.sin(i / 5) * 8000), i * 2);
	assert.ok((await audioPeak(silent, "audio/wav"))! < SILENT_PEAK);
	assert.ok((await audioPeak(pcmToWav(tone, 16000), "audio/wav"))! > 0.2);
});

test("recognition from your own server needs no OpenAI key", async () => {
	const { chooseStt, findFfmpeg, pcmToWav } = await import("../src/stt.ts");
	const { createServer } = await import("node:http");
	const seen: { url?: string; auth?: string; body: string }[] = [];
	let reply: [number, unknown] = [200, { text: "Fix the hub." }];
	const server = createServer((req, res) => {
		const chunks: Buffer[] = [];
		req.on("data", (c) => chunks.push(c));
		req.on("end", () => {
			seen.push({ url: req.url, auth: req.headers.authorization, body: Buffer.concat(chunks).toString("latin1") });
			res.writeHead(reply[0], { "content-type": "application/json" }).end(JSON.stringify(reply[1]));
		});
	});
	await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
	try {
		const sttUrl = `http://127.0.0.1:${(server.address() as any).port}/v1/`;
		const field = (name: string) => new RegExp(`name="${name}"\\r\\n\\r\\n([^\\r]*)`).exec(seen.at(-1)!.body)?.[1];
		const wav = pcmToWav(Buffer.alloc(3200, 1), 16000);

		const stt = chooseStt({ sttUrl, sttModel: "Qwen3-ASR", sttKey: "k", locale: "de-AT" }, "/nowhere", {});
		assert.equal(stt.name, "local");
		assert.deepEqual(await stt.transcribe(wav, "audio/wav", ["getUserById"]), { text: "Fix the hub.", provider: "local" });
		assert.equal(seen[0].url, "/v1/audio/transcriptions");
		assert.equal(seen[0].auth, "Bearer k");
		assert.equal(field("model"), "Qwen3-ASR");
		assert.equal(field("language"), "de");
		assert.match(field("prompt")!, /getUserById/);

		// No key, no language: neither is sent. Even with an OpenAI key around, the audio stays with your server.
		await chooseStt({ sttUrl, sttModel: "m" }, "/nowhere", { OPENAI_API_KEY: "sk" }).transcribe(wav, "audio/wav", []);
		assert.equal(seen[1].auth, undefined);
		assert.equal(field("language"), undefined);

		// A phone's recording arrives as WAV when ffmpeg can convert it.
		const ff = await findFfmpeg();
		if (ff) {
			const { execFileSync } = await import("node:child_process");
			const webm = execFileSync(ff, ["-loglevel", "error", "-f", "lavfi", "-i", "sine=duration=0.3", "-c:a", "libopus", "-f", "webm", "-"]);
			await stt.transcribe(webm, "audio/webm;codecs=opus", []);
			assert.match(seen.at(-1)!.body, /filename="audio\.wav"/);
			assert.match(seen.at(-1)!.body, /RIFF....WAVE/s);
		}

		reply = [404, { detail: "Model 'x' not found" }];
		await assert.rejects(stt.transcribe(wav, "audio/wav", []), /Local transcription: Model 'x' not found/);
	} finally {
		server.close();
	}
	assert.throws(() => chooseStt({ sttUrl: "http://x/v1" }, "/nowhere", {}), /sttModel/);
	assert.equal(chooseStt({ stt: "openai", sttUrl: "http://x/v1", sttModel: "m" }, "/nowhere", { OPENAI_API_KEY: "sk" }).name, "openai", "an explicit choice wins");
	assert.equal(chooseStt({ stt: "local", sttUrl: "http://x/v1", sttModel: "m" }, "/nowhere", {}).name, "local");
	assert.throws(() => chooseStt({ stt: "local", sttModel: "m" }, "/nowhere", { OPENAI_API_KEY: "sk" }), /needs sttUrl/);
});

test("a speech server that never answers is given up on", async () => {
	const { localProvider, pcmToWav } = await import("../src/stt.ts");
	const hang = ((_url: string, init: RequestInit) =>
		new Promise((_, reject) => init.signal!.addEventListener("abort", () => reject(init.signal!.reason)))) as unknown as typeof fetch;
	const wav = pcmToWav(Buffer.alloc(320), 16000);
	// AbortSignal.timeout doesn't hold the process open (a real connection would).
	const alive = setInterval(() => {}, 1000);
	try {
		await assert.rejects(localProvider({ sttUrl: "http://x/v1", sttModel: "m" }, hang, 20).transcribe(wav, "audio/wav", []), /Local transcription: no answer within/);
		// The caller's own abort stays an abort.
		const ctrl = new AbortController();
		const pending = localProvider({ sttUrl: "http://x/v1", sttModel: "m" }, hang).transcribe(wav, "audio/wav", [], ctrl.signal);
		ctrl.abort();
		await assert.rejects(pending, (e: any) => e?.name === "AbortError");
	} finally {
		clearInterval(alive);
	}
});

test("the phone's voice pick works with a Kokoro model's full id", async () => {
	const { chooseVoice } = await import("../src/personas.ts");
	assert.equal(chooseVoice({ ttsUrl: "http://x/v1", ttsModel: "Kokoro-82M-bf16" }, "cedar").tts, "am_michael");
});
