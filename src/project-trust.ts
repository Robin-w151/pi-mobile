// What pi has decided about trusting a folder, by its own rules and in its own file (trust.json).

import { Trust } from "./trust.ts";

/** pi itself, as extensions get it. Imported when needed: Pilark's other entry points run without pi. */
const loadPi = () => import("@earendil-works/pi-coding-agent");

/**
 * Whether a new pi in `cwd` would stop to ask. By pi's own rules; a pi before 0.79 has none, and never asks.
 * Throws when pi can't read its trust.json: a new pi would end with that error, in its terminal.
 */
export async function asksForTrust(cwd: string): Promise<boolean> {
	const pi = await loadPi();
	if (!pi.ProjectTrustStore || !pi.hasTrustRequiringProjectResources) return false;
	const dir = pi.getAgentDir();
	// First, because pi reads it for every folder.
	const decision = new pi.ProjectTrustStore(dir).get(cwd);
	if (decision !== null || !pi.hasTrustRequiringProjectResources(cwd)) return false;
	return pi.SettingsManager.create(cwd, dir, { projectTrusted: false }).getDefaultProjectTrust() === "ask";
}

/** Saves that the folder is trusted, as pi's own question does. */
export async function saveTrust(cwd: string): Promise<void> {
	const pi = await loadPi();
	new pi.ProjectTrustStore(pi.getAgentDir()).set(cwd, true);
}

/**
 * Before pi starts in `cwd`: saves the phone's answer if it is for good. `ask`: pi would ask and the phone hasn't
 * answered yet, so nothing may start.
 */
export async function settleTrust(cwd: string, trust: Trust | undefined): Promise<{ ask: boolean; trust?: Trust }> {
	if (trust === Trust.Ask && (await asksForTrust(cwd))) return { ask: true };
	if (trust === Trust.Always) await saveTrust(cwd);
	return { ask: false, trust };
}
