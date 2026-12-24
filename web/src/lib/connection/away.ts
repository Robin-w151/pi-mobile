// Since when a computer can't be reached, in words. No runes, so tests can import it.

import { MachineState, type MachineWithState } from "./fleet.ts";

export function awayLine(m: Pick<MachineWithState, "state" | "lastSeen">, now = Date.now()): string {
	if (m.state === MachineState.Revoked) return "Removed this phone";
	if (!m.lastSeen) return "Not reached yet";
	const t = new Date(m.lastSeen);
	const today = t.toDateString() === new Date(now).toDateString();
	return `Offline since ${today ? t.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : t.toLocaleDateString([], { month: "short", day: "numeric" })}`;
}
