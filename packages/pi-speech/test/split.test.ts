// pi-speech as its own extension: one dictation owner per pi, also when Pilark brings it too.

import assert from "node:assert/strict";
import { test } from "node:test";
import { registerDictation } from "../src/dictation.ts";

function fakePi() {
	const commands: string[] = [];
	const shortcuts: string[] = [];
	const handlers = new Map<string, ((...a: any[]) => any)[]>();
	const pi: any = {
		registerCommand: (name: string) => commands.push(name),
		registerShortcut: (key: string) => shortcuts.push(key),
		on: (event: string, h: (...a: any[]) => any) => handlers.set(event, [...(handlers.get(event) ?? []), h]),
		sendUserMessage: () => {},
	};
	const emit = async (event: string) => {
		for (const h of handlers.get(event) ?? []) await h({}, {});
	};
	return { pi, commands, shortcuts, emit };
}

test("dictation is registered once when both Pilark and pi-speech load, and again after a reload", async () => {
	const a = fakePi();
	const b = fakePi();
	registerDictation(a.pi);
	registerDictation(b.pi);
	assert.deepEqual(a.commands, ["dictate"]);
	assert.deepEqual(a.shortcuts, ["alt+m"]);
	assert.deepEqual(b.commands, []);
	assert.deepEqual(b.shortcuts, []);
	// A reload shuts the old runtime down, then loads the extensions again.
	await a.emit("session_shutdown");
	const c = fakePi();
	registerDictation(c.pi);
	assert.deepEqual(c.commands, ["dictate"]);
	await c.emit("session_shutdown");
});
