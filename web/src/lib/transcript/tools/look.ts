// How a tool call reads in the transcript: an icon and a verb (present while it runs), then its target.

const TOOL_LOOK: [RegExp, string, string, string][] = [
	[/^read$/, "file", "Read", "Reading"],
	[/^(write)$/, "pencil", "Wrote", "Writing"],
	[/edit|patch/, "pencil", "Edited", "Editing"],
	[/^(bash|shell|exec|powershell)$/, "terminal", "Ran", "Running"],
	[/^ls$/, "folder", "Listed", "Listing"],
	[/grep|find|glob|search/, "search", "Searched", "Searching"],
	[/web|fetch|url|browse/, "globe", "Fetched", "Fetching"],
];

export interface ToolLook {
	icon: string;
	verb: string;
	doing: string;
	/** Its title says everything, so its raw arguments aren't shown. */
	known: boolean;
}

export function toolLook(name: string | undefined): ToolLook {
	const hit = TOOL_LOOK.find(([re]) => re.test(name || ""));
	if (hit) return { icon: hit[1], verb: hit[2], doing: hit[3], known: true };
	const pretty = String(name || "tool").replace(/^mcp__/, "").replace(/[_-]+/g, " ");
	const verb = pretty.charAt(0).toUpperCase() + pretty.slice(1);
	return { icon: "bolt", verb, doing: verb, known: false };
}
