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

/** How a call goes; the names are its classes. */
export const StepState = {
	/** It hasn't started, as far as the phone knows. */
	Unknown: "",
	Running: "run",
	Done: "ok",
	Failed: "err",
} as const;
export type StepState = (typeof StepState)[keyof typeof StepState];

export class Step {
	state: StepState;
	/** What it says while it runs; null before the first word and once it ended. */
	output = $state.raw<string | null>(null);
	result: ToolResult | null;
	/** Whether it shows more than its row. */
	open: boolean;
	/** The reader opened it, so it stays open when it ends. */
	private kept = false;
	/** Whether its arguments start open: the reader had them open while pi wrote the call. */
	argsOpen = false;
	readonly id: string;
	readonly name: string;
	readonly title: string;
	readonly args: string;

	/** With `result` it is finished. Loading makes hundreds: they start as they are, because changing state costs time. */
	constructor({ id, name, title, args }: Call, result: ToolResult | null = null) {
		this.state = $state(result ? (result.isError ? StepState.Failed : StepState.Done) : StepState.Unknown);
		this.result = $state.raw(result);
		this.open = $state(!!result?.isError);
		this.id = id;
		this.name = name;
		this.title = title;
		this.args = args;
	}

	/** The reader may have opened or closed it: then it isn't as this set it. */
	toggled(open: boolean): void {
		if (open === this.open) return;
		this.open = open;
		this.kept = open;
	}
	/** Takes over what the reader opened in the step that stood for it until now. */
	keepOpen(open: boolean, argsOpen = false): void {
		if (open) this.toggled(true);
		this.argsOpen = argsOpen;
	}
	/** Goes on from `step`, which showed the same call while it had no place in a message. */
	takeOver(step: Step): void {
		this.start();
		this.output = step.output;
		this.open = step.open;
		this.kept = step.kept;
	}

	start(): void {
		this.state = StepState.Running;
	}
	/** Its output so far. The first words open it. */
	say(output: string): void {
		if (this.output === null) this.open = true;
		this.output = output;
	}
	/** It ended; what came out follows with `finish`. What it said while it ran closes, unless the reader opened it. */
	end(failed: boolean): void {
		this.state = failed ? StepState.Failed : StepState.Done;
		this.output = null;
		this.open = failed || (this.open && this.kept);
	}
	/** What came out. A failure opens it. */
	finish(result: ToolResult): void {
		this.state = result.isError ? StepState.Failed : StepState.Done;
		this.output = null;
		this.result = result;
		if (result.isError) this.open = true;
	}
}
