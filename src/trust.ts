// pi asks in the terminal whether to trust a folder that brings its own extensions, skills or settings. It asks before
// it starts the session, so before Pilark can show anything on the phone. So Pilark asks first, and tells pi the answer.
// The phone app imports this file too: what needs pi is in project-trust.ts.

/** What the phone says about trust when it starts a session. */
export const Trust = {
	/** Nothing yet: tell me if pi would ask. */
	Ask: "ask",
	/** Trust the folder from now on: saved where pi saves it. */
	Always: "always",
	/** Trust it for this session only. */
	Once: "once",
	/** Start without what the folder brings, this time. */
	No: "no",
} as const;
export type Trust = (typeof Trust)[keyof typeof Trust];

export const isTrust = (x: unknown): x is Trust => Object.values(Trust).includes(x as Trust);

/** pi's arguments for an answer. */
export function trustArgs(trust: Trust | undefined): string[] {
	if (trust === Trust.Always || trust === Trust.Once) return ["--approve"];
	return trust === Trust.No ? ["--no-approve"] : [];
}
