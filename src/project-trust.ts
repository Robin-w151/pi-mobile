// What pi has decided about trusting a folder, by its own rules and in its own file (trust.json).

/** pi itself, as extensions get it. Imported when needed: Pilark's other entry points run without pi. */
const loadPi = () => import("@earendil-works/pi-coding-agent");

/** Whether a new pi in `cwd` would stop to ask. By pi's own rules; a pi before 0.79 has none, and never asks. */
export async function asksForTrust(cwd: string): Promise<boolean> {
	try {
		const pi = await loadPi();
		if (!pi.hasTrustRequiringProjectResources?.(cwd)) return false;
		const dir = pi.getAgentDir();
		if (new pi.ProjectTrustStore(dir).get(cwd) !== null) return false;
		return pi.SettingsManager.create(cwd, dir, { projectTrusted: false }).getDefaultProjectTrust() === "ask";
	} catch {
		return false; // e.g. a broken trust.json: pi says so itself, in its terminal
	}
}

/** Saves that the folder is trusted, as pi's own question does. */
export async function saveTrust(cwd: string): Promise<void> {
	const pi = await loadPi();
	new pi.ProjectTrustStore(pi.getAgentDir()).set(cwd, true);
}
