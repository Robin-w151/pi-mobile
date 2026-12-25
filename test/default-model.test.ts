import assert from "node:assert/strict";
import { test } from "node:test";
import { readDefault, sameModel } from "../web/src/lib/sessions/model/default.ts";

test("the stored default is a model, or none", () => {
	assert.deepEqual(readDefault({ provider: "anthropic", id: "opus", name: "Opus", more: 1 }), { provider: "anthropic", id: "opus", name: "Opus" });
	assert.equal(readDefault({ provider: "anthropic", id: "opus" })?.name, "opus");
	for (const broken of [null, undefined, "opus", 3, {}, { provider: "anthropic" }, { provider: "", id: "opus" }, { provider: 1, id: 2 }]) assert.equal(readDefault(broken), null);
});

test("the same id at another provider is another model", () => {
	const a = { provider: "a", id: "m" };
	assert.ok(sameModel(a, { ...a }));
	assert.ok(!sameModel(a, { provider: "b", id: "m" }));
	assert.ok(!sameModel(null, null));
});
