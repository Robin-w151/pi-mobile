import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

/**
 * Pushes the tag `v<version>` for the version at HEAD, unless origin has it. The tag goes on the commit that set the
 * version: a run that catches up on a missing tag may be on a later one. Returns the tagged commit, if any.
 */
export function pushVersionTag(cwd = "."): string | undefined {
	const git = (...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }).trim();
	const versionAt = (commit: string): string => JSON.parse(git("show", `${commit}:package.json`)).version;
	if (git("rev-parse", "--is-shallow-repository") !== "false") throw new Error("the whole history is needed to find the commit that set the version");
	const version = versionAt("HEAD");
	const ref = `refs/tags/v${version}`;
	if (git("ls-remote", "origin", ref)) {
		console.log(`v${version} is already tagged`);
		return undefined;
	}
	// Along main itself: a merged pull request counts as its merge commit, which is what was released.
	let set: string | undefined;
	for (const commit of git("log", "--first-parent", "--format=%H", "--", "package.json").split("\n")) {
		if (versionAt(commit) !== version) break;
		set = commit;
	}
	if (!set) throw new Error(`no commit sets version ${version}`);
	git("push", "origin", `${set}:${ref}`);
	console.log(`tagged ${set} as v${version}`);
	return set;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) pushVersionTag();
