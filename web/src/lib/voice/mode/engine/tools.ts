// What the voice can do with pi: realtime tool calls, and the cascade's own intents.

import { answerFor, isDestructive, matchSession, norm } from "../../core.ts";
import type { Conversation } from "./conversation.ts";
import { GRACE_MS } from "./types.ts";

/** Goes to the realtime model as JSON. */
export type ToolAnswer = Record<string, any>;

export class Tools {
	private readonly voice: Conversation;

	constructor(voice: Conversation) {
		this.voice = voice;
	}

	async run(name: string, args: Record<string, any>): Promise<ToolAnswer> {
		const { voice } = this;
		const { questions } = voice;
		const { connection, sessions, transcript } = voice.deps;
		switch (name) {
			case "ask_pi": {
				const text = String(args.request || "").trim();
				if (!text) return { error: "empty request" };
				const r = await connection.call("send", { text, mode: args.when === "after" ? "followUp" : "steer" }, voice.agent);
				voice.workingSince ||= Date.now();
				return { delivered: r.delivered, note: r.delivered === "prompt" ? "pi started working on it" : r.delivered === "steer" ? "pi is busy; the request steers its current work" : "queued until pi finishes" };
			}
			case "answer_question": {
				const prompts = questions.all();
				const p = prompts.find((x) => x.id === args.id) || prompts[0];
				if (!p) return { error: "pi is not waiting on a question" };
				if (questions.lastHeardEcho && isDestructive(p))
					return { error: "Not answered: the microphone picked up your own voice, not the developer. Ask them, naming the action." };
				const r = answerFor(p, String(args.answer ?? ""));
				if (r.needConfirm !== undefined && questions.namedEarlier(p, args.earlier_request)) {
					questions.startGrace(p);
					return { pending: `Confirming in ${GRACE_MS / 1000} seconds unless the developer says stop. Tell them in a few words that it is going ahead and that stop cancels.` };
				}
				if (r.needConfirm !== undefined) return { error: `Not answered: this is an irreversible action. Ask the developer to confirm by saying "yes, ${r.needConfirm}".` };
				if (r.unclear) return { error: "Not answered: the answer does not fit the question. Ask again briefly." };
				await connection.call("answer", { id: p.id, value: r.value }, voice.agent);
				return { answered: r.value === undefined ? "cancelled" : r.value };
			}
			case "stop_pi":
				await connection.call("abort", {}, voice.agent);
				return { stopped: true };
			case "pi_status":
				return connection.call("voiceStatus", {}, voice.agent);
			case "pi_details":
				return connection.call("details", { topic: String(args.topic || ""), mode: voice.attention }, voice.agent);
			case "switch_session": {
				const list = [...sessions.agents.values()]
					.filter((x) => connection.reachable(x.agent))
					.map((x) => ({ agent: x.agent, name: x.name, cwd: x.cwd, task: x.task, status: x.status, machine: voice.machineOf(x.agent) }));
				const waiting = (agent: string) => sessions.prompts.get(agent)?.size || 0;
				const brief = (x: (typeof list)[number]) => ({ name: x.name, ...(x.machine ? { machine: x.machine } : {}), status: x.status, task: x.task, waiting: waiting(x.agent) });
				const q = norm(args.name);
				if (!q || q === "list" || q === "sessions") return { sessions: list.map(brief) };
				const hit = matchSession(list, q);
				if (hit.ambiguous) return { ambiguous: hit.ambiguous.map(brief), say: "Ask which computer they mean." };
				if (!hit.match) return { error: `no session matches "${args.name}"`, sessions: list.map((x) => (x.machine ? `${x.name} on ${x.machine}` : x.name)) };
				transcript.openAgent(hit.match.agent);
				return { switched: voice.labelOf(hit.match.agent), status: hit.match.status, waiting: waiting(hit.match.agent) };
			}
			case "remain_silent":
				return { ok: true };
			default:
				return { error: `unknown tool ${name}` };
		}
	}
}
