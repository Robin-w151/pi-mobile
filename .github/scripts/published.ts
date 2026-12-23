import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/**
 * Whether the registry has this version. A release is published when it doesn't, so only a clear "it isn't there"
 * returns false: the package's list of versions without this one, or the registry's own answer for a package that
 * was never published. Everything else (no access, a server error, a page from something in between) throws.
 */
export async function isPublished(pkg: { name: string; version: string; registry: string }, token?: string, timeoutMs = 30_000): Promise<boolean> {
	const url = `${pkg.registry.replace(/\/$/, "")}/${pkg.name.replace("/", "%2f")}`;
	const res = await fetch(url, { headers: token ? { authorization: `Bearer ${token}` } : {}, signal: AbortSignal.timeout(timeoutMs) });
	const text = await res.text();
	const unclear = new Error(`can't tell whether ${pkg.name}@${pkg.version} is published: ${url} answered ${res.status} ${text.slice(0, 200)}`);
	let body: { versions?: unknown; error?: unknown } | null;
	try {
		body = JSON.parse(text);
	} catch {
		throw unclear;
	}
	// GitHub answers 404 `npm package "x" does not exist under owner "y"`, and 401 for one that exists but needs a token.
	if (res.status === 404 && typeof body?.error === "string" && /does not exist|not found/i.test(body.error)) return false;
	const versions = body?.versions;
	if (res.status !== 200 || typeof versions !== "object" || versions === null || Array.isArray(versions)) throw unclear;
	return Object.hasOwn(versions, pkg.version);
}

// In the release workflow: writes `published=true` or `published=false` as the step's output.
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
	const { name, version, publishConfig } = JSON.parse(readFileSync("package.json", "utf8"));
	const published = await isPublished({ name, version, registry: publishConfig.registry }, process.env.NODE_AUTH_TOKEN);
	console.log(`${name}@${version} is ${published ? "already" : "not yet"} published`);
	if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `published=${published}\n`);
}
