// Which session comes first, and the questions of a session. No runes, so tests can import it.

import type { AgentInfo, Prompt } from "../../../../src/protocol.ts";

export type Questions = ReadonlyMap<string, Prompt>;

/** 0: it needs you, 1: it works, 2: it is idle. */
export function urgency(info: AgentInfo, questions?: Questions): 0 | 1 | 2 {
	if (questions?.size || info.status === "waiting") return 0;
	return info.status === "working" || info.compacting ? 1 : 2;
}

/**
 * What a session is sorted by among those as urgent. A working one counts from the start of its run: each message
 * makes it `active` again, and two busy sessions would keep swapping places.
 */
function recency(info: AgentInfo, urgent: 0 | 1 | 2): number {
	return (urgent === 1 && (info.since ?? info.compacting?.since)) || info.active || 0;
}

/** The sessions that need you first, then the working ones; the most recent first among equals, else in the order they came. */
export function byUrgency(infos: Iterable<AgentInfo>, questions: ReadonlyMap<string, Questions>): AgentInfo[] {
	return [...infos]
		.map((info) => {
			const urgent = urgency(info, questions.get(info.agent));
			return { info, urgent, recent: recency(info, urgent) };
		})
		.sort((a, b) => a.urgent - b.urgent || b.recent - a.recent)
		.map((x) => x.info);
}

// A new Map each time: storing a changed Map again is no change to a store, and nothing would update.
export function withQuestion(questions: Questions | undefined, q: Prompt): Questions {
	return new Map(questions).set(q.id, q);
}
export function withoutQuestion(questions: Questions | undefined, id: string): Questions {
	const next = new Map(questions);
	next.delete(id);
	return next;
}
