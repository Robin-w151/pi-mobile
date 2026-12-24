// One tool call in the transcript: what pi called, how it goes, and what came out. ToolStep.svelte draws it.

import type { Item } from "../../../../../src/protocol.ts";

export type ToolResult = Extract<Item, { k: "tool" }>;

/** What is known about a call before it runs. */
export interface Call {
	id: string;
	name: string;
	/** What it works on, e.g. a path or a command. */
	title: string;
	args: string;
}

export class Step {
	/** Empty: it hasn't started, as far as the phone knows. */
	state: "" | "run" | "ok" | "err";
	/** What it says while it runs; null before the first word and once it ended. */
	output = $state.raw<string | null>(null);
	result: ToolResult | null;
	/** Whether it shows more than its row. The reader changes it too. */
	open: boolean;
	readonly id: string;
	readonly name: string;
	readonly title: string;
	readonly args: string;

	/** With `result` it is finished. Loading makes hundreds: they start as they are, because changing state costs time. */
	constructor({ id, name, title, args }: Call, result: ToolResult | null = null) {
		this.state = $state(result ? (result.isError ? "err" : "ok") : "");
		this.result = $state.raw(result);
		this.open = $state(!!result?.isError);
		this.id = id;
		this.name = name;
		this.title = title;
		this.args = args;
	}

	start(): void {
		this.state = "run";
	}
	/** Its output so far. The first words open it. */
	say(output: string): void {
		if (this.output === null) this.open = true;
		this.output = output;
	}
	/** It ended; what came out follows with `finish`. */
	end(failed: boolean): void {
		this.state = failed ? "err" : "ok";
		this.output = null;
		this.open = failed;
	}
	/** What came out. A failure opens it. */
	finish(result: ToolResult): void {
		this.state = result.isError ? "err" : "ok";
		this.output = null;
		this.result = result;
		if (result.isError) this.open = true;
	}
}
