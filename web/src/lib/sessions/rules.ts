// Which session comes first, and the questions of a session. No runes, so tests can import it.

import type { AgentInfo, Prompt } from "../../../../src/protocol.ts";

export type Questions = ReadonlyMap<string, Prompt>;

/** 0: it needs you, 1: it works, 2: it is idle. */
export function urgency(info: AgentInfo, questions?: Questions): 0 | 1 | 2 {
	if (questions?.size || info.status === "waiting") return 0;
	return info.status === "working" || info.compacting ? 1 : 2;
}

/** The sessions that need you first, then the working ones; otherwise in the order they came. */
export function byUrgency(infos: Iterable<AgentInfo>, questions: ReadonlyMap<string, Questions>): AgentInfo[] {
	const of = (a: AgentInfo) => urgency(a, questions.get(a.agent));
	return [...infos].sort((a, b) => of(a) - of(b));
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
