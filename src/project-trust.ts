// What pi has decided about trusting a folder, by its own rules and in its own file (trust.json).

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
