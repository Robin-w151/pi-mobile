// UI fixture: a real hub with scripted sessions, for designing and screenshotting the phone app
// without running pi or a model. `npm run ui` prints a pairing link; open it in any browser.
//
//   node --experimental-strip-types test/ui/fixture.ts [port]
//
// Control it on stdin: `work` starts a streaming turn with a running tool, `ask` opens a confirm
// dialog, `think` streams a long thinking block (as a reasoning model does) and then an answer,
// `write` streams a long answer (Markdown, for test/ui/perf.mjs), `table` one that starts with a table wider and longer than the screen,
// `turn` streams a message with several blocks, then runs its tool, whose output grows until `turn end` (`turn fail`),
// `pick` a select, `type` a text field; questions add up. `answer` answers the oldest in the terminal. `done` finishes the turn, `quiet` empties the second session.
// Composer dictation longer than a chunk becomes a draft through the real drafting engine with a
// scripted recogniser and models (set `window.PiDraftDebug = { minMs: 1500, maxMs: 2500 }` in the
// page for short chunks). `renew` starts a new session in the first pi (as /new does), `quit` ends it.
// `close renew`: the next session the phone closes starts a new one instead of quitting, as the last pi on a computer does.
// `lose` makes the computer lose every open draft (as when pi restarts).
// Several machines: `box` starts a second computer (port + 1) and offers it to paired phones, as
// `/remote add` does; `box off` / `box on` take it away and bring it back; `box remove` does what `/remote remove` does.
// `refuse` makes the first computer refuse every phone (401), `accept` lets the same ones in again.
// `compact` compacts the first session as pi does when its context fills up (`compact fail`: it fails;
// `uncompact` puts the transcript back); the phone's Compact context does the same.
// `doc` has pi edit the document it wrote (docs/plans/rounding.md) and `doc delete` removes the file, to see an open one change.
// `doc code` has pi edit the source file it wrote (src/report.ts). `doc languages` has it write files in several languages,
// one with an unknown ending, and two around the size up to which source code is coloured.
// `doc blocks` has it write a Markdown file with code blocks in several languages (docs/blocks.md), another text every second time.
// `diagrams` streams a message with Mermaid diagrams, and code that isn't one. `doc diagrams` has pi write them to a file (docs/diagrams.md).
// `doc source` has it write a source file of nearly 500 KB (src/ledger.ts), about the longest the phone gets whole, and one with very short lines (src/numbers.json).
// `doc long` has pi make it too long for the phone, `doc broken` puts a folder in its place, so it can't be read; `doc` repairs both.
// `saved` gives the messages you sent, and those of `write`, their final ids and loads the transcript again, as pi does.
// `doc more`: pi writes three more, one with the name of the first in another folder, and one with a long name.
// `doc many`: one batched edit of 250 source files (src/parts/), more than the list takes. `doc web 4`: the second session has 4 files.
// `doc two`: one batched edit of two documents. `back` brings the first pi back after `quit`. `old pi`: it knows no documents and no default model for a new session (until `old pi off`). `old pi first`: only the laptop's first pi is old.
// `long` adds a session of 500 items ("report"), which loads in parts: Load earlier messages.
// `resume`: the first pi goes on with a session of 500 items, as after /resume.
// `keep`: snapshots also contain what sessions write from now on, as real ones do, e.g. to test a reconnect.
// `slow`: opening a session waits (its snapshot is held) until `slow off`, to see the loading state.
// Closed sessions, for Resume: a few on each computer, and those that quit here. `closed many`: over 100; `closed none`; `closed fail`: an error,
// once (`closed fails`: until `closed`); `closed slow`: the answers wait for `closed go`; `closed`: as at first, and at once.
// `closed open` opens the latest one (or `closed open c4`, by its ID) in the laptop's terminal, `closed quit` ends it again.
// Resuming one: infra asks about trust, Release notes fails at first, web is starting already (also from another phone), the older
// api is open by then. `closed taken`: the next one is open in the second session's pi, which the phone hasn't heard. With
// `closed slow` a start waits for `closed go` too, with `closed none` the session is gone.
// Voice mode is basic voice (`hear <words>`: what the microphone hears next). `call on`: the computer sets up realtime calls,
// with nobody at the other end (test/ui/live.mjs plays it); `call slow`: only once told `call answer`; `call off`: none again.
// `speech on` / `speech off`: the computer speaks itself. `push` asks something that can't be undone.
// `realtime off` / `realtime on` set `realtime` in the laptop's voice config (the phone sees it on its next resync, e.g. a reload).

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { createInterface } from "node:readline";
import { Hub } from "../../src/hub.ts";
import { HubLink } from "../../src/link.ts";
import { documentPaths, listDocuments, readDocument } from "../../src/documents.ts";
import type { AgentInfo, Block, ClosedSession, Item, Prompt } from "../../src/protocol.ts";
import { DeviceStore, OfferStore, PushStore } from "../../src/store.ts";
import { personaList } from "../../packages/pi-speech/src/personas.ts";
import { DRAFT_SYSTEM, RECONCILE_SYSTEM } from "../../packages/pi-speech/src/drafting.ts";
import { PhoneDrafts } from "../../packages/pi-speech/src/phone-drafts.ts";
import type { VoiceConfig } from "../../packages/pi-speech/src/config.ts";

const port = Number(process.argv[2] ?? 7979);
const dir = mkdtempSync(join(tmpdir(), "pilark-ui-"));
const SECRET = "u".repeat(43);
const BOX_PORT = port + 1;
// The page may call the second fixture computer (not on a tailnet, so it is listed explicitly).
const config = { port, enabled: true, machineOrigins: [`http://127.0.0.1:${BOX_PORT}`] };
const laptop = { id: "fx-laptop", name: "MacBook Pro" };
// PILARK_FIXTURE_HTTPS=https://… pretends Tailscale Serve gave the hub that address (for the secure-address UI).
const https = process.env.PILARK_FIXTURE_HTTPS;
let voiceConfig: VoiceConfig = {};
const devices = new DeviceStore(dir);
const refusedDevices: ReturnType<typeof devices.list> = [];
const hub = new Hub({
	config,
	secret: SECRET,
	devices,
	push: new PushStore(dir),
	offers: new OfferStore(dir),
	machine: laptop,
	serve: https ? async () => ({ url: https }) : undefined,
	voiceConfig: () => voiceConfig,
});
await hub.listen();

const now = Date.now();
const md = `Found it. \`add()\` subtracted instead of adding, so every total in the report was off by twice the second operand.

**What I changed**

- \`calc.py\`: \`return a - b\` → \`return a + b\`
- \`test_calc.py\`: a regression test for negative numbers

\`\`\`python
def add(a, b):
    return a + b
\`\`\`

| Check | Result |
|---|---|
| unit tests | 42 passed |
| lint | clean |

All green. Want me to open a PR?`;

// A stand-in screenshot for the image thumbnails and viewer.
const shot = `<svg xmlns="http://www.w3.org/2000/svg" width="780" height="520"><rect width="780" height="520" fill="#f4f5f7"/><rect x="40" y="40" width="700" height="56" rx="10" fill="#dde3f0"/><text x="64" y="78" font-family="sans-serif" font-size="26" fill="#223">Monthly report · March</text>${[0, 1, 2, 3, 4]
	.map((i) => `<rect x="40" y="${128 + i * 64}" width="700" height="48" rx="8" fill="#fff"/><text x="64" y="${160 + i * 64}" font-family="sans-serif" font-size="22" fill="#334">Line ${i + 1}</text><text x="600" y="${160 + i * 64}" font-family="monospace" font-size="22" fill="${i === 4 ? "#c0392b" : "#334"}">${i === 4 ? "-1 204.50" : `${(i + 2) * 113}.00`}</text>`)
	.join("")}</svg>`;
const images = new Map<string, { data: string; mimeType: string }[]>([["u1", [{ data: Buffer.from(shot).toString("base64"), mimeType: "image/svg+xml" }]]]);

/** A step that writes or edits a file, with Open when pi would offer it. */
const fileStep = (id: string, name: string, path: string): Block => {
	const docs = documentPaths(name, { path }).length;
	return { t: "tool", id, name, title: path, args: "", ...(docs ? { docs } : {}) };
};

// Files that aren't Markdown: source code and a log, each with a line of 300 characters, a page as
// Windows writes it, with a byte order mark, one with tabs, and an empty one.
const REPORT = `// The monthly report: one line for each account, and their total.
import { readFileSync } from "node:fs";

export interface Line {
	account: string;
	/** In cents, so that adding is exact. */
	amount: number;
}

${`const HEADER = "Account;Amount;${"Booked on;Booked by;Cost centre;Comment;".repeat(9)}`.slice(0, 298)}";

/** Adds the amounts, & rounds once at the end. */
export function total(lines: readonly Line[]): number {
	return lines.reduce((sum, line) => sum + line.amount, 0);
}

export function toHtml(lines: readonly Line[]): string {
	// The page may hold no <script> of an account's name.
	const rows = lines.filter((line) => line.amount !== 0 && line.account).map((line) => {
		const name = line.account.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
		return \`<tr><td>\${name}</td><td>\${line.amount / 100}</td></tr>\`;
	});
	return \`<table>\${rows.join("")}</table>\`;
}
${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
	.map((month, i) => `
export function read${month}(folder: string): Line[] {
	const text = readFileSync(\`\${folder}/${String(i + 1).padStart(2, "0")}.csv\`, "utf8");
	return text.split("\\n").filter(Boolean).map((row) => {
		const [account, amount] = row.split(";");
		return { account, amount: Math.round(Number(amount) * 100) };
	});
}
`).join("")}`;
const FILES: [id: string, path: string, content: string][] = [
	["t6", "src/report.ts", REPORT],
	["t7", "notes/run.log", `${Array.from({ length: 60 }, (_, n) => `09:${String(n).padStart(2, "0")}:12  INFO  account ${1000 + n} read, ${n * 7} lines`).join("\n")}\n${`10:00:12  ERROR  can't write the report: ${"/var/reports/2026/monthly/totals ".repeat(9)}`.slice(0, 300)}\n10:00:13  INFO  <script> & # title are plain characters here\n`],
	["t8", "web/report.html", `\uFEFF<!doctype html>\n<html lang="en">\n\t<head>\n\t\t<title>Totals &amp; accounts</title>\n\t\t<script>document.title = "# title";</script>\n\t</head>\n\t<body>\n\t\t<h1>Totals</h1>\n\t</body>\n</html>\n`.replaceAll("\n", "\r\n")],
	["t9m", "Makefile", "report: src/report.ts\n\tnode src/report.ts > web/report.html\n\n.PHONY: report\n"],
	["t9e", "notes/empty.txt", ""],
];

/** For `doc blocks`: code that names its language or doesn't, in a list, and with a line that scrolls sideways. */
const BLOCKS = `---
title: def front
---

# How totals are read

Read the file, then add its lines.

\`\`\`python title="totals.py"
def total(lines):  # ${"exact, so nothing is rounded here; ".repeat(6)}
    return sum(line.amount for line in lines)
\`\`\`

- In the app:

  \`\`\`ts
  export const total = (lines: Line[]) => lines.reduce((sum, { amount }) => sum + amount, 0); // <b>
  \`\`\`

~~~sh
if [ -f report.csv ]; then echo "read it"; fi
~~~

\`\`\`
if plain: return "no language"
\`\`\`

\`\`\`plantuml
A --> B : return
\`\`\`

    def indented(): return 1

\`\`\`"><img src=x onerror=alert(1)>
return "<b>"
\`\`\`

${"Then compare them with the old report, line by line.\n\n".repeat(20)}`;
/** For `diagrams` and `doc diagrams`: one as narrow as a phone, one wider than the screen, one in a list, and one Mermaid can't draw. */
const DIAGRAMS = `# How a total is made

Every line is read, then added once.

\`\`\`mermaid
flowchart TD
  accTitle: From file to total
  A[Read report.csv] --> B{Any lines?}
  B -->|yes| C[Add the amounts]
  B -->|no| D[Say so]
  subgraph once [Only once]
    C --> E[Round]
  end
  E --> F[(report.html)]
\`\`\`

Who asks whom:

\`\`\`mermaid
sequenceDiagram
  participant Phone
  participant Hub
  participant pi
  participant Model
  Phone->>Hub: Fix the totals
  Hub->>pi: prompt
  pi->>Model: The task and the files
  Model-->>pi: add() subtracts
  Note over pi,Model: Until nothing is left to do
  pi-->>Phone: All green
\`\`\`

- The states of a run:

  \`\`\`Mermaid
  stateDiagram-v2
    [*] --> Working
    Working --> Waiting: a question
    Waiting --> Working: your answer
    Working --> [*]
  \`\`\`

Not a diagram:

\`\`\`mermaid
flowchart TD
  A[Read --> "
\`\`\`

${"Then compare the totals with the old report, line by line.\n\n".repeat(20)}`;
let rewritten = false;

/** Whether the report has pi's edit. `doc code` again takes it back. */
let edited = false;
/** Exactly 150,000 characters are coloured, one more isn't. */
const LONG = REPORT.repeat(Math.ceil(150_001 / REPORT.length));
/** For `doc languages`. */
const LANGUAGES: [path: string, content: string][] = [
	["src/app.ts", 'export const total: number = 1; // <b> & "c"\n'],
	["src/app.py", "def total(lines):\n\treturn sum(lines)  # once\n"],
	["web/App.svelte", '<script lang="ts">\n\tlet total = 1;\n</script>\n\n{#if total}<p class="total">{total}</p>{/if}\n'],
	["config.toml", '# Totals\n[report]\nname = "monthly"\n'],
	["Dockerfile", "FROM node:22\nRUN npm ci\n"],
	["report.xyz", "const plain = 1;\n"],
	// Short enough, but in too many coloured pieces.
	["src/dense.js", "a=1;b='c';".repeat(8_000)],
	["docs/dense.md", [6_000, 1_000, 1].map((n) => `\`\`\`js\n${"a=1;b='c';".repeat(n)}\n\`\`\``).join("\n\n")],
	["src/long.ts", LONG.slice(0, 150_000)],
	["src/longer.ts", LONG.slice(0, 150_001)],
];
/** For `doc source`. */
const LEDGER: typeof LANGUAGES = [
	["src/numbers.json", JSON.stringify(Array.from({ length: 80_000 }, (_, n) => (n * 7) % 9973), null, 1)],
	["src/ledger.ts", REPORT.repeat(Math.floor(499_000 / Buffer.byteLength(REPORT)))],
];

const items: Item[] = [
	{ k: "user", id: "u1", text: "The totals in the monthly report are wrong. Find out why and fix it.", images: 1, files: ["monthly-report.pdf"], ts: now - 600_000 },
	{
		k: "assistant",
		id: "a1",
		ts: now - 590_000,
		model: "claude-opus-5-5",
		stop: "toolUse",
		blocks: [
			{ t: "thinking", text: "The report sums with `add()`; check calc.py first, then the tests." },
			{ t: "text", text: "Let me look at how totals are computed." },
			{ t: "tool", id: "t1", name: "read", title: "src/calc.py", args: '{\n "path": "src/calc.py"\n}' },
			{ t: "tool", id: "t2", name: "bash", title: "pytest -q", args: '{\n "command": "pytest -q"\n}' },
		],
	},
	{ k: "tool", id: "t1", name: "read", output: "def add(a, b):\n    return a - b\n", isError: false, truncated: false, ts: now - 589_000 },
	{
		k: "tool",
		id: "t2",
		name: "bash",
		output: "F.........................................\nFAILED test_calc.py::test_add_negative - assert -1 == 3\n1 failed, 41 passed in 0.31s",
		isError: true,
		truncated: false,
		ts: now - 588_000,
	},
	{
		k: "assistant",
		id: "a2",
		ts: now - 580_000,
		stop: "toolUse",
		blocks: [{ t: "tool", id: "t3", name: "edit", title: "src/calc.py", args: "" }],
	},
	{ k: "tool", id: "t3", name: "edit", output: "", diff: "@@ -1,2 +1,2 @@\n def add(a, b):\n-    return a - b\n+    return a + b", isError: false, truncated: false, ts: now - 579_000 },
	// A document, opened from its row or the menu's Documents.
	{ k: "assistant", id: "a2b", ts: now - 575_000, stop: "toolUse", blocks: [{ t: "tool", id: "t4", name: "write", title: "docs/plans/rounding.md", args: "", docs: 1 }] },
	{ k: "tool", id: "t4", name: "write", output: "Successfully wrote 1482 bytes to docs/plans/rounding.md", isError: false, truncated: false, ts: now - 574_000 },
	{ k: "assistant", id: "a2c", ts: now - 573_900, stop: "toolUse", blocks: FILES.map(([id, path]) => fileStep(id, "write", path)) },
	...FILES.map(([id, path, content], n): Item => ({ k: "tool", id, name: "write", output: `Successfully wrote ${content.length} bytes to ${path}`, isError: false, truncated: false, ts: now - 573_800 + n * 100 })),
	{ k: "assistant", id: "a3", ts: now - 570_000, stop: "stop", blocks: [{ t: "text", text: md }] },
	// Extension messages: a long one (a pi-actors delivery, collapsed until tapped) and a short one (plain).
	{
		k: "custom",
		id: "c1",
		customType: "pi-actors",
		text: "■ Message from reviewer (msg reviewer:1:1):\nReviewed the totals fix. The change in `calc.py` is right and the regression test covers negative numbers.\n\nTwo things before the PR:\n- `report.py` still rounds each line before summing, so totals can drift by a cent; round once at the end.\n- The changelog entry is missing.\n\nEverything else looks good; no need to wait for me.",
		ts: now - 560_000,
	},
	{ k: "custom", id: "c2", customType: "notes", text: "Saved the review to `notes/totals.md`.", ts: now - 559_000 },
];

// What pi's session file and folder would hold for the documents: read by the real src/documents.ts.
const docDir = join(dir, "api");
const docFile = join(docDir, "docs/plans/rounding.md");
const PLAN = `---
status: draft
owner: api
---

# Round totals once

The report rounds **each line** before summing, so a long report can
drift by a few cents. Round the sum instead, and keep the lines exact.

## Steps<br>to take

1. Change \`report.py\`:
   - sum the exact amounts
   - round at the end:

     \`\`\`python
     total = round(sum(line.amount for line in lines), 2)
     \`\`\`
2. Update the tests.

## Progress

- [x] Find where lines are rounded
- [ ] Round once at the end
- [ ] Add a changelog entry

> [!NOTE]
> Old reports keep their totals; see [the export plan](export.md).

| Report | Before | After |
|---|---:|---:|
| March | 1 204.48 | 1 204.50 |
| April | 998.11 | 998.12 |

![Totals before and after](totals.png)

Background: https://en.wikipedia.org/wiki/Rounding
`;
mkdirSync(join(docDir, "docs/plans"), { recursive: true });
writeFileSync(docFile, PLAN);
writeFileSync(join(docDir, "CHANGELOG.md"), "# Changelog\n\n- Totals add instead of subtract.\n");
for (const [, path, content] of FILES) {
	mkdirSync(join(docDir, path, ".."), { recursive: true });
	writeFileSync(join(docDir, path), content);
}
const wrote = (id: string, name: string, args: object, ts: number) => [
	{ type: "message", message: { role: "assistant", content: [{ type: "toolCall", id, name, arguments: args }] } },
	{ type: "message", message: { role: "toolResult", toolCallId: id, content: [], timestamp: ts } },
];
let oldPi = false;
let oldFirst = false;
let docEntries: any[] = [
	...wrote("t0", "write", { path: "notes/first-look.md", content: "# First look\n\nThe totals are off by twice the second operand.\n" }, now - 595_000),
	...wrote("t4", "write", { path: "docs/plans/rounding.md", content: PLAN }, now - 574_000),
	...FILES.flatMap(([id, path, content], n) => wrote(id, "write", { path, content }, now - 573_800 + n * 100)),
	...wrote("t5", "edit", { path: "CHANGELOG.md", edits: [] }, now - 572_000),
];

/** For `doc web`. */
let webFiles = 0;
const entriesOf = (f: Fake) => (f === api ? docEntries : f.info.agent === "f-web" ? docEntries.slice(0, webFiles * 2) : []);

interface Fake {
	info: AgentInfo;
	items: Item[];
	link?: HubLink;
	n: number;
	/** The message pi is writing, and the tools that run: a snapshot has them. */
	streaming?: { id: string; blocks: any[] };
	tools?: Map<string, { id: string; name: string; title: string; output: string }>;
	/** The transcript before `compact`, for `uncompact`. */
	uncompacted?: Item[];
	/** Its pi has ended, so its session is closed. */
	quit?: boolean;
}

const SUMMARY = `## Goal
Fix the wrong totals in the monthly report.

## Done
- \`add()\` in \`src/calc.py\` subtracted; it adds now, with a regression test for negative numbers.
- All 42 tests pass, lint is clean.

## Next
- Round once at the end in \`report.py\`, add the changelog entry, then open the PR.`;

/**
 * As pi does (src/bridge.ts): the session says it is compacting for a while, then the transcript reloads
 * with the summary where the kept messages start and everything before it marked old.
 */
function compact(f: Fake, reason: "manual" | "threshold" | "overflow", fail = false): void {
	f.info = { ...f.info, compacting: { since: Date.now(), reason } };
	emit(f, { type: "info", info: f.info });
	setTimeout(() => {
		const { compacting: _, ...info } = f.info;
		f.info = info;
		if (fail) {
			emit(f, { type: "info", info: f.info });
			emit(f, { type: "notice", level: "error", text: "Compaction failed: the model didn't answer" });
			return;
		}
		f.uncompacted ??= f.items;
		const keep = Math.max(0, f.items.length - 3);
		const id = `cmp${Date.now()}`;
		const fresh = ({ old: _, ...x }: Item) => x as Item;
		f.items = [
			...f.items.slice(0, keep).map((x) => ({ ...x, old: true as const })),
			{ k: "summary", id, kind: "compaction", text: SUMMARY, tokens: 182_000, ts: Date.now() },
			...f.items.slice(keep).map(fresh),
		];
		f.info = { ...f.info, context: f.info.context && { ...f.info.context, tokens: null, percent: null } };
		emit(f, { type: "reset", compacted: { id, tokensBefore: 182_000, reason } });
		emit(f, { type: "info", info: f.info });
	}, 3000);
}

const fakes: Fake[] = [
	{
		info: { agent: "f-api", pid: 101, sessionId: "s1", name: "api", task: "The totals in the monthly report are wrong", cwd: "/Users/you/work/api", status: "idle", model: { provider: "anthropic", id: "claude-opus-5-5", name: "Claude Opus 5.5", reasoning: true }, thinking: "medium", webSearch: true, context: { tokens: 41_000, window: 1_000_000, percent: 4.1 }, cost: 0.42, last: "All green. Want me to open a PR?", herdr: true, active: now - 559_000 },
		items,
		n: 0,
	},
	{
		info: { agent: "f-web", pid: 102, sessionId: "s2", name: "web", task: "Migrate the settings page to the new form components", cwd: "/Users/you/work/web", status: "working", since: now - 72_000, active: now - 72_000, model: { provider: "anthropic", id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5", reasoning: true }, thinking: "low", cost: 1.87, last: "Moving the validation into the shared hook next.", herdr: true },
		items: [{ k: "user", id: "w1", text: "Migrate the settings page to the new form components", images: 0, ts: now - 300_000 }],
		n: 0,
	},
	{
		info: { agent: "f-infra", pid: 103, sessionId: "s3", name: "infra", task: "Add a staging environment to the OpenTofu stack", cwd: "/Users/you/work/infra", status: "waiting", model: { provider: "openai-codex", id: "gpt-6-luna", name: "GPT-6 Luna", reasoning: true }, thinking: "high", cost: 0.12, herdr: true, active: now - 3 * 3_600_000 },
		items: [],
		n: 0,
	},
];

const prompts = new Map<string, any[]>([["f-infra", [{ id: "pi1", kind: "confirm", title: "Allow tofu apply?", message: "bash wants to run: tofu apply -auto-approve" }]]]);

// Long dictation: the real drafting engine (pi-speech phone-drafts.ts) with a scripted recogniser (each chunk
// "hears" the next part of a ramble about upload retries) and scripted models that turn each part into
// section edits; the finishing check corrects one point, and a change by voice drops one.
const RAMBLE = [
	"So I want to rework how photo uploads behave on a bad connection. Uploads should retry by themselves with exponential backoff.",
	"Cap the retries at five, no wait, make it three. And show the progress of each upload in the list.",
	"The error message should say how long until the next try. Oh and the docs need a section on offline use.",
	"Not sure yet whether downloads should get the same cap.",
	"Also keep the queue when the app restarts.",
];
const CHANGES = ["Drop the point about the progress of each upload.", "Add that the retry button is disabled while the phone is offline."];
let changes = 0;
const EDITS: [RegExp, object[]][] = [
	[/rework how photo uploads/, [{ op: "add", section: "Goal", text: "Make photo uploads survive a bad connection." }, { op: "add", section: "Requirements", text: "Retry uploads automatically with exponential backoff" }]],
	[/Cap the retries/, [{ op: "add", section: "Requirements", text: "Cap retries at 5" }, { op: "add", section: "Requirements", text: "Show the progress of each upload in the list" }]],
	[/error message/, [{ op: "add", section: "Requirements", text: "The error message says how long until the next try" }, { op: "add", section: "Also mentioned", text: "The docs need a section on offline use" }]],
	[/downloads/, [{ op: "add", section: "Open questions", text: "Should downloads get the same retry cap?" }]],
	[/keep the queue/, [{ op: "add", section: "Requirements", text: "Keep the upload queue across app restarts" }]],
];
let heardChunks = 0;
let changing = false;
const openDrafts = new Set<string>();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Snapshots waiting for `slow off` while `slow` is on; null when they answer at once. */
/** The next close starts a new session (`close renew`). */
let closeRenews = false;
let held: (() => void)[] | null = null;
const drafts = new PhoneDrafts({
	stt: () => ({
		name: "apple",
		transcribe: async () => {
			await wait(300);
			return { text: changing ? CHANGES[changes++ % CHANGES.length]! : RAMBLE[heardChunks++ % RAMBLE.length]!, provider: "fixture" };
		},
	}),
	vocabulary: async () => ({ project: "api", files: [], recent: [] }),
	fast: async (system, user) => {
		await wait(1200);
		if (system !== DRAFT_SYSTEM) return '{"edits": []}';
		const speech = /NEW SPEECH[^\n]*:\n([\s\S]*)$/.exec(user)?.[1] ?? "";
		if (/Drop the point about the progress/.test(speech)) return JSON.stringify({ edits: [{ op: "remove", match: "progress of each upload" }] });
		if (/retry button is disabled/.test(speech)) return JSON.stringify({ edits: [{ op: "add", section: "Requirements", text: "The retry button is disabled while the phone is offline" }] });
		const edits = EDITS.filter(([re]) => re.test(speech)).flatMap(([, e]) => e);
		return JSON.stringify({ kind: "description", shape: "spec", title: "Photo upload retries", edits });
	},
	careful: async (system) => {
		await wait(1500);
		if (system !== RECONCILE_SYSTEM) return '{"edits": []}';
		return JSON.stringify({ edits: [{ op: "change", match: "Cap retries at 5", text: "Cap retries at 3", note: "You first said 5, later 3; kept 3." }] });
	},
	dir: () => join(dir, "drafts"),
});

/** As pi does (src/bridge.ts): the last `limit` items, or those before item `before`. */
function snapshotOf(f: Fake, p: { limit?: number; before?: number }) {
	const end = p.before ?? f.items.length;
	const start = Math.max(0, end - (p.limit ?? 120));
	return { n: f.n, info: f.info, items: f.items.slice(start, end), start, total: f.items.length, streaming: f.streaming, tools: [...(f.tools?.values() ?? [])], prompts: prompts.get(f.info.agent) ?? [] };
}

/** What a snapshot taken right after `ev` says is going on (src/bridge.ts). */
function goesOn(f: Fake, ev: any): void {
	const s = f.streaming;
	const tools = (f.tools ??= new Map());
	if (ev.type === "stream_start") f.streaming = { id: ev.key, blocks: [] };
	else if (ev.type === "stream" && s?.id === ev.key) {
		const b = (s!.blocks[ev.i] ??= ev.kind === "tool" ? { t: "tool", id: "", name: ev.name, title: "", args: "" } : { t: ev.kind, text: "" });
		b[ev.kind === "tool" ? "args" : "text"] += ev.delta;
	} else if (ev.type === "item" && s && s.id === ev.replaces) f.streaming = undefined;
	else if (ev.type === "tool_start") tools.set(ev.id, { id: ev.id, name: ev.name, title: ev.title, output: "" });
	else if (ev.type === "tool_update" && tools.has(ev.id)) tools.get(ev.id)!.output = ev.output;
	else if (ev.type === "tool_end") tools.delete(ev.id);
	else if (ev.type === "reset") {
		f.streaming = undefined;
		tools.clear();
	}
}

/** The closed sessions of each computer at first, by how many minutes ago they were active. */
const closedOn = (place: string, list: [id: string, minutes: number, folder: string, more: Partial<ClosedSession>][]): ClosedSession[] =>
	list.map(([id, minutes, folder, more]) => ({ id, cwd: `${place}/${folder}`, active: now - minutes * 60_000, messages: 12, ...more }));
const CLOSED = {
	laptop: closedOn("/Users/you/work", [
		["c1", 42, "api", { name: "Rounding", task: "Fix the rounding in the monthly report" }],
		["c2", 5 * 60, "web", { task: "Move the settings page to the new form components, and keep the old links working" }],
		["c3", 26 * 60, "old-importer", { name: "Importer", task: "Read the bank's new export format", missing: true }],
		["c4", 3 * 24 * 60, "infra", {}],
		["c5", 6 * 24 * 60, "docs", { name: "Release notes", task: "Write the release notes for March" }],
		["c6", 40 * 24 * 60, "api", { task: "Why is the nightly build so slow?" }],
	]),
	box: closedOn("/home/you", [
		["b1", 90, "api", { name: "Staging", task: "Set up staging with the new certificates" }],
		["b2", 2 * 24 * 60, "backup", { task: "Restore last night's backup into a scratch database" }],
	]),
};
/** Sessions that ended here. */
const ended: ClosedSession[] = [];
function ends({ info }: Fake): void {
	const was = ended.findIndex((s) => s.id === info.sessionId); // `many` again
	if (was >= 0) ended.splice(was, 1);
	ended.push({ id: info.sessionId, name: info.name, task: info.task, cwd: info.cwd, active: Date.now(), messages: 2 });
}
let closedState = "";
let heldClosed: (() => void)[] = [];
async function listClosed(onBox: boolean): Promise<{ sessions: ClosedSession[]; more?: true }> {
	if (closedState.startsWith("fail")) {
		if (closedState === "fail") closedState = "";
		throw new Error("can't tell which sessions are open; try again");
	}
	if (closedState === "none") return { sessions: [] };
	const more = Array.from({ length: closedState === "many" ? 100 : 0 }, (_, n) => ({ id: `cm${n}`, name: `Report ${n + 1}`, task: `Check the totals of month ${n + 1}`, cwd: "/Users/you/work/report", active: now - (50 + n) * 24 * 3_600_000, messages: 9 }));
	const open = new Set((onBox ? boxFakes : fakes).filter((f) => f.link && !f.quit).map((f) => f.info.sessionId));
	// One that was resumed and has ended again is in both.
	const sessions = [...(onBox ? CLOSED.box : [...ended, ...CLOSED.laptop, ...more])].filter((s, i, all) => !open.has(s.id) && all.findIndex((x) => x.id === s.id) === i).sort((a, b) => b.active - a.active);
	// What was true when it was asked, however late it comes.
	if (closedState === "slow") await new Promise<void>((r) => heldClosed.push(r));
	return { sessions: sessions.slice(0, 100), ...(sessions.length > 100 ? { more: true as const } : {}) };
}

/** What a closed session holds: enough to scroll. */
function pastItems({ id, task, active }: ClosedSession): Item[] {
	const ask = (n: number, text: string): Item[] => [
		{ k: "user", id: `${id}-u${n}`, text, images: 0, ts: active - (10 - n) * 60_000 },
		{ k: "assistant", id: `${id}-a${n}`, ts: active - (10 - n) * 60_000 + 5000, stop: "stop", blocks: [{ t: "text", text: md }] },
	];
	return [...ask(1, task || "Look around"), ...ask(2, "Run the tests again"), ...ask(3, "Good. That's all for today.")];
}
const resumes = new Set<string>();
let failsOnce = true;
let taken = false;
/** Resumes a closed session, as src/resume.ts does. */
async function resumeClosed(by: Fake, cfg: typeof config | typeof boxConfig, secret: string, p: any): Promise<unknown> {
	const onBox = cfg === boxConfig;
	const { _device, _k, ...said } = p;
	console.log(`asked to resume ${JSON.stringify({ ...said, attempt: !!p.attempt })}`);
	if (taken) {
		taken = false;
		return { open: "f-web" };
	}
	const id = String(p.id);
	const session = [...ended, ...CLOSED.laptop, ...CLOSED.box].find((s) => s.id === id);
	if (!session || closedState === "none") throw new Error("that session is no longer on this computer");
	const all = onBox ? boxFakes : fakes;
	const open = all.find((f) => f.link && !f.quit && f.info.sessionId === id);
	if (open) return { open: open.info.agent };
	if (resumes.has(id)) return { starting: true };
	if (id === "c4" && p.trust === "ask") return { trust: session.cwd };
	resumes.add(id);
	const n = Date.now();
	const agent = `f-re-${id}-${n}`;
	const arrive = async (ms: number) => {
		await wait(ms);
		const { task, cwd } = session;
		const f: Fake = { info: { ...by.info, agent, pid: n % 100000, sessionId: id, name: session.name || basename(cwd), task, cwd, status: "idle", cost: 0.2, last: undefined, active: session.active, spawn: undefined }, items: pastItems(session), n: 0 };
		all.push(f);
		link(f, cfg, secret);
		resumes.delete(id);
	};
	if (id === "c6") return void arrive(800), { open: agent };
	if (id === "c2") return void arrive(1500), { starting: true };
	if (closedState === "slow") await new Promise<void>((r) => heldClosed.push(r));
	else await wait(800); // the shell of the new tab
	if (id === "c5" && failsOnce) {
		failsOnce = false;
		resumes.delete(id);
		throw new Error("the shell in the new herdr tab is still busy; look at that tab on your computer");
	}
	console.log(`resume ${onBox ? box.name : laptop.name} ${id}${p.trust !== "ask" ? ` trust ${p.trust}` : ""}`);
	void arrive(500); // herdr answers before pi is ready
	return { name: session.name, paneId: `p${n}` };
}

/** The first start in `busy-clone` fails, as when its shell waits for something. */
let busy = true;
/** Snapshots contain what sessions wrote since `keep` on stdin, as pi's do. Without it, a load brings back how they began. */
let keeps = false;
function emit(f: Fake, ev: any): void {
	goesOn(f, ev);
	if (keeps && ev.type === "item") f.items = [...f.items, ev.item];
	f.link?.send({ t: "ev", ev: { ...ev, n: ++f.n } });
}

function link(f: Fake, cfg: typeof config | typeof boxConfig, secret: string): void {
	f.link = new HubLink({
		config: () => cfg,
		secret,
		info: () => f.info,
		onRequest: (m, p) => {
			if (m === "snapshot") return held ? new Promise<void>((r) => held!.push(r)).then(() => snapshotOf(f, p)) : snapshotOf(f, p);
			if (m === "models")
				return {
					current: f.info.model,
					thinking: f.info.thinking,
					levels: ["off", "minimal", "low", "medium", "high", "xhigh"],
					models: fakes.map((x) => x.info.model).filter((x, i, a) => a.findIndex((y) => y?.id === x?.id) === i),
				};
			// herdr's "New session": logged with the computer it ran on, and the new session appears on that
			// computer, echoing the phone's spawn id so the phone opens it.
			if (m === "spawn") {
				const onBox = cfg === boxConfig;
				const cwd = String(p.cwd);
				// A folder with its own extensions that pi doesn't know yet (src/trust.ts).
				if (p.trust === "ask" && ["new-clone", "busy-clone"].includes(basename(cwd))) return { trust: cwd };
				if (basename(cwd) === "busy-clone" && busy) {
					busy = false;
					throw new Error("the shell in the new herdr tab is still busy; look at that tab on your computer");
				}
				const model = fakes.map((x) => x.info.model).find((x) => !!x && x.provider === p.model?.provider && x.id === p.model?.id);
				console.log(`spawn ${onBox ? box.name : laptop.name} ${cwd}${model ? ` ${model.id}` : ""}${p.trust && p.trust !== "ask" ? ` trust ${p.trust}` : ""}`);
				const begin = () => {
					const n = Date.now();
					const nf: Fake = { info: { ...f.info, agent: `f-new${n}`, pid: n % 100000, sessionId: `s${n}`, name: basename(cwd), task: p.prompt || undefined, cwd, status: "idle", cost: 0, last: undefined, spawn: p.spawnId, ...(model && { model }) }, items: [], n: 0 };
					(onBox ? boxFakes : fakes).push(nf);
					link(nf, cfg, secret);
					return { name: nf.info.name, paneId: `p${n}`, ...(!oldPi && { model: !!model, asksTrust: true }) };
				};
				// While the shell of the new tab is busy, the phone waits.
				return basename(cwd) === "new-clone" || basename(cwd) === "slow-shell" ? new Promise((r) => setTimeout(() => r(begin()), 1500)) : begin();
			}
			// As pi does (src/bridge.ts): the new name arrives in an info event a beat after the reply.
			if (m === "rename") {
				const name = String(p.name ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
				setTimeout(() => {
					f.info = { ...f.info, name: name || basename(f.info.cwd) };
					emit(f, { type: "info", info: f.info });
				}, 30);
				return { ok: true, name };
			}
			// As pi does (src/redo.ts): back to just before your message, sent again (or edited), then a reload.
			if (m === "redo") {
				const at = f.items.findIndex((x) => x.k === "user" && (x.id === p.id || x.ts === p.ts));
				if (at < 0) throw new Error("that message is no longer in this session");
				const was = f.items[at] as Extract<Item, { k: "user" }>;
				const text = typeof p.text === "string" ? p.text : was.text;
				// An edit keeps the attachments it names (by position) and adds new ones.
				const keep = <T,>(list: T[], at?: number[]) => (at ? list.filter((_, i) => at.includes(i)) : list);
				const files = [...keep(was.files ?? [], p.keepFiles), ...(p.files ?? []).map((x: any) => String(x.name))];
				const images = keep(Array.from({ length: was.images }, (_, i) => i), p.keepImages).length + (p.images?.length ?? 0);
				console.log(`redo ${f.info.agent} ${JSON.stringify(text)} images=${images} files=${files.join(",")}`);
				// pi takes a moment to stop and go back: long enough to see the phone say "Going back…".
				return new Promise((r) =>
					setTimeout(() => {
						f.items = [...f.items.slice(0, at), { ...was, id: `r${Date.now()}`, text, images, files, ts: Date.now() }];
						emit(f, { type: "reset" });
						r({ ok: true });
					}, 1500),
				);
			}
			// As pi does (src/close.ts): it answers, then quits, which takes a moment: long enough to see "Closing…".
			if (m === "close") {
				console.log(`close ${f.info.agent}`);
				setTimeout(async () => {
					f.link?.stop();
					ends(f);
					f.quit = !closeRenews;
					if (!closeRenews) return;
					closeRenews = false;
					await wait(600);
					f.items = [];
					f.streaming = undefined;
					f.tools?.clear();
					f.n = 0;
					f.info = { ...f.info, sessionId: `s${Date.now()}`, task: undefined, last: undefined, status: "idle" };
					link(f, cfg, secret);
				}, 1500);
				return { ok: true };
			}
			if (m === "info") {
				setTimeout(() => emit(f, { type: "info", info: f.info }), 30);
				return { ok: true };
			}
			// As pi does (src/bridge.ts): the info event after the reply moves the switch.
			if (m === "setWebSearch") {
				console.log(`setWebSearch ${f.info.agent} ${p.on}`);
				setTimeout(() => {
					f.info = { ...f.info, webSearch: p.on };
					emit(f, { type: "info", info: f.info });
				}, 30);
				return { ok: true };
			}
			if (m === "compact") {
				compact(f, "manual");
				return { ok: true, reports: true };
			}
			if (m === "commands") return [{ name: "review", description: "Review the current diff" }, { name: "compact", description: "Compact the conversation context" }];
			if (m === "answer") {
				console.log(`answer ${f.info.agent} ${JSON.stringify(p.value)}`);
				prompts.set(f.info.agent, (prompts.get(f.info.agent) ?? []).filter((x) => x.id !== p.id));
				emit(f, { type: "prompt_end", id: p.id, by: "remote" });
				f.info = { ...f.info, status: "working" };
				emit(f, { type: "info", info: f.info });
				return { ok: true };
			}
			// Voice: dictation is "transcribed" after a beat; realtime is unavailable so voice mode runs basic, until `call on`.
			if (["voiceState", "abort", "brief"].includes(m)) console.log(`${m} ${f.info.agent} ${p?.on ?? ""}`.trim());
			if (m === "transcribe" && spoken.length) {
				console.log(`transcribe ${f.info.agent} as "${spoken[0]}"`);
				return { raw: spoken.shift() };
			}
			if (m === "transcribe") {
				// Logged so whoever runs the fixture can see the call.
				console.log(`transcribe ${f.info.agent} ${String(p?.audio ?? "").length} chars ${p?.mime ?? ""}`);
				return new Promise((r) =>
					setTimeout(
						() =>
							r({
								raw: "um so in the report make the totals use add not subtract no wait also round to cents",
								text: "In the report, make the totals use `add` instead of subtract, and round them to cents.",
								editor: "In the report, make the totals use `add` instead of subtract, and round them to cents.",
								unclear: [],
								provider: "fixture",
								by: "fixture",
							}),
						1200,
					),
				);
			}
			if (m === "draftStart") {
				heardChunks = 0;
				return drafts.start(p).then((v) => {
					openDrafts.add(v.id);
					return v;
				});
			}
			if (m === "draftChunk") return drafts.chunk(p);
			if (m === "draftState") return drafts.state(p);
			if (m === "draftFinish") return drafts.finish(p);
			if (m === "draftEdit") {
				changing = true;
				return drafts.edit(p).finally(() => (changing = false));
			}
			if (m === "draftClose") return drafts.close(p);
			if (m === "distill") return { raw: p.raw, text: p.raw, editor: [p.draft, p.raw].filter(Boolean).join(" "), unclear: [], by: "fixture" };
			if (m === "voiceSession") {
				console.log(`voiceSession ${f.info.agent} ${p?.persona ?? ""}`.trim());
				if (!calls) throw new Error("realtime voice is not set up");
				const answered = { sdp: "answer", model: "fixture", provider: "fixture" };
				return calls === "slow" ? new Promise((r) => (answerCall = () => r(answered))) : answered;
			}
			if (m === "speak") {
				if (!speaks) throw new Error("tts unavailable");
				console.log(`speak ${f.info.agent} ${p?.text}`);
				return { audio: silence(4), mime: "audio/wav" };
			}
			if (m === "voices") return { personas: personaList(), sample: speaks };
			if (m === "voiceStatus") return { speech: "pi is idle.", status: f.info.status, elapsedMs: 0, tools: [], prompts: prompts.get(f.info.agent) ?? [] };
			if (m === "brief") return { speech: "Done. The totals now add instead of subtract.", more: [], report: "", by: "fixture" };
			if (oldPi && m.startsWith("document")) throw new Error(`unknown request ${m}`);
			if ((oldPi || (oldFirst && f === api)) && (m === "closedSessions" || m === "resume")) throw new Error(`unknown request ${m}`);
			if (m === "closedSessions") return listClosed(cfg === boxConfig);
			if (m === "resume") return resumeClosed(f, cfg, secret, p);
			if (m === "documents") return listDocuments(entriesOf(f), docDir).then((documents) => ({ documents }));
			if (m === "document") return readDocument(entriesOf(f), docDir, String(p.id), p.i, p.since);
			if (m === "image") {
				const img = images.get(String(p.id))?.[Number(p.i) || 0];
				if (!img) throw new Error("that image is no longer in this session");
				return img;
			}
			if (m === "send") {
				console.log(`send ${f.info.agent} ${p.text}`);
				// A file named fail.csv makes the send fail (the screenshots check the composer keeps it all).
				const fails = (p.files ?? []).some((x: { name: string }) => x.name === "fail.csv");
				const sent = () => {
					if (fails) throw new Error("pi couldn't save fail.csv");
					const id = `u${Date.now()}`;
					if (p.images?.length) images.set(id, p.images);
					const files = (p.files ?? []).map((x: { name: string }) => x.name);
					f.items.push({ k: "user", id, text: p.text, images: p.images?.length ?? 0, ...(files.length ? { files } : {}), ts: Date.now() });
					emit(f, { type: "item", item: f.items.at(-1) });
					return { ok: true, delivered: f.info.status === "idle" ? "prompt" : p.mode === "followUp" ? "followUp" : "steer" };
				};
				// Attachments take a moment to travel, so the screenshots catch Send's sending state.
				return p.files?.length ? new Promise((r) => setTimeout(r, 1500)).then(sent) : sent();
			}
			return { ok: true };
		},
	});
	f.link.start();
}
for (const f of fakes) link(f, config, SECRET);

// ── a second computer ──────────────────────────────────────────────────────────────────────────
const boxDir = mkdtempSync(join(tmpdir(), "pilark-ui-box-"));
const BOX_SECRET = "b".repeat(43);
const boxConfig = { port: BOX_PORT, enabled: true };
const box = { id: "fx-box", name: "hetzner-box" };
const boxFakes: Fake[] = [
	{
		info: { agent: "f-deploy", pid: 201, sessionId: "s4", name: "deploy", task: "Roll the API out to staging", cwd: "/home/you/api", status: "idle", model: { provider: "anthropic", id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5", reasoning: true }, thinking: "low", cost: 0.4, last: "Staging is on 2026.10.3; health checks pass.", herdr: true },
		items: [{ k: "user", id: "d1", text: "Roll the API out to staging", images: 0, ts: now - 900_000 }],
		n: 0,
	},
];
let boxHub: Hub | undefined;
async function boxOn(): Promise<void> {
	if (boxHub) return;
	boxHub = new Hub({ config: boxConfig, secret: BOX_SECRET, devices: new DeviceStore(boxDir), push: new PushStore(boxDir), offers: new OfferStore(boxDir), machine: box });
	await boxHub.listen();
	for (const f of boxFakes) link(f, boxConfig, BOX_SECRET);
}
function boxOff(): void {
	for (const f of boxFakes) f.link?.stop();
	boxHub?.close();
	boxHub = undefined;
}
/** What `/remote add` does, minus ssh and HTTPS: enrol the box for every phone here, offer it to each. */
async function offerBox(prefix = "fx"): Promise<void> {
	await boxOn();
	const cli: any = await import(new URL("../../bin/pilark.mjs", import.meta.url).href);
	const phones = new DeviceStore(dir).list();
	const push = new PushStore(dir);
	const out = await cli.enrol({ from: laptop.name, vapid: push.vapid, origin: `http://127.0.0.1:${BOX_PORT}`, phones: phones.map((p) => ({ id: p.id, name: p.name, sub: push.entries().find(([id]) => id === p.id)?.[1] })) }, boxDir);
	mkdirSync(join(dir, "offers"), { recursive: true });
	for (const d of out.devices)
		writeFileSync(join(dir, "offers", `${prefix}${d.phone}.json`), JSON.stringify({ id: `${prefix}${d.phone}`, device: d.phone, kind: "add", machine: box, origin: out.origin, d: d.d, k: d.k, from: laptop.name, createdAt: Date.now() }));
}

/** What `/remote remove` does: tells every phone here to let go of the box. */
function removeBox(): void {
	for (const p of new DeviceStore(dir).list())
		writeFileSync(join(dir, "offers", `gone${p.id}.json`), JSON.stringify({ id: `gone${p.id}`, device: p.id, kind: "remove", machine: box, from: laptop.name, createdAt: Date.now() }));
}

const [api, web] = fakes;

// A long session list (`many` on stdin): enough idle sessions to scroll the list and offer its search.
const MANY: [string, string, number][] = [
	["docs", "Document the export API", 26],
	["billing", "Prorate plan changes mid-cycle", 47],
	["auth", "Rotate the signing keys without downtime", 2 * 60],
	["mobile", "Fix the share sheet on Android 17", 5 * 60],
	["search", "Rank exact matches above fuzzy ones", 26 * 60],
	["ops", "Alert when the queue backs up", 3 * 24 * 60],
	["design", "Tokens for the dark theme's charts", 9 * 24 * 60],
];
const many: Fake[] = [];
function manyOn(total = 0): void {
	if (many.length) return;
	const more = Array.from({ length: Math.max(0, total - fakes.length - MANY.length) }, (_, n): (typeof MANY)[number] => [`job-${n + 1}`, `Run job ${n + 1} again`, (20 + n) * 24 * 60]);
	for (const [i, [name, task, min]] of [...MANY, ...more].entries()) {
		const f: Fake = { info: { ...fakes[0]!.info, agent: `f-many${i}`, pid: 300 + i, sessionId: `sm${i}`, name, task, cwd: `/Users/you/work/${name}`, status: "idle", cost: 0, last: undefined, active: Date.now() - min * 60_000 }, items: [], n: 0 };
		many.push(f);
		fakes.push(f);
		link(f, config, SECRET);
	}
}
function manyOff(): void {
	for (const f of many.splice(0)) {
		f.link?.stop();
		ends(f);
		fakes.splice(fakes.indexOf(f), 1);
	}
}

// A long session (`long` on stdin). Seven items a turn, so that parts of 120 also begin with a tool's result, whose
// call comes only with the part before.
function longItems(): Item[] {
	const turn = (n: number): Item[] => {
		const ts = now - (72 - n) * 60_000;
		const id = `l${n}`;
		const fails = n % 5 === 4;
		return [
			{ k: "user", id: `${id}u`, text: `Part ${n + 1}: are the totals of this month right?`, images: 0, ts },
			{
				k: "assistant",
				id: `${id}a`,
				ts: ts + 1000,
				stop: "toolUse",
				blocks: [
					{ t: "thinking", text: `Part ${n + 1} sums with \`add()\`. Read it first, then run its tests.` },
					{ t: "text", text: "Let me look at how it is computed." },
					{ t: "tool", id: `${id}r`, name: "read", title: `src/part_${n + 1}.py`, args: "" },
					{ t: "tool", id: `${id}b`, name: "bash", title: `pytest -q tests/test_part_${n + 1}.py`, args: "" },
				],
			},
			{ k: "tool", id: `${id}r`, name: "read", output: "def total(lines):\n    return sum(line.amount for line in lines)\n".repeat(8), isError: false, truncated: false, ts: ts + 2000 },
			{ k: "tool", id: `${id}b`, name: "bash", output: fails ? "FAILED test_total - assert 3 == 4\n1 failed in 0.31s" : "42 passed in 0.31s", isError: fails, truncated: false, ts: ts + 3000 },
			{ k: "assistant", id: `${id}c`, ts: ts + 4000, stop: "toolUse", blocks: [fileStep(`${id}e`, "edit", `src/part_${n + 1}.py`)] },
			{ k: "tool", id: `${id}e`, name: "edit", output: "", diff: "@@ -1,4 +1,4 @@\n def total(lines):\n     amounts = [line.amount for line in lines]\n-    return round(sum(amounts))\n+    return round(sum(amounts), 2)", isError: false, truncated: false, ts: ts + 5000 },
			{ k: "assistant", id: `${id}d`, ts: ts + 6000, stop: "stop", blocks: [{ t: "text", text: md }] },
		];
	};
	return Array.from({ length: 72 }, (_, n) => turn(n)).flat().slice(0, 500);
}
function longOn(): void {
	if (fakes.some((f) => f.info.agent === "f-long")) return;
	const f: Fake = { info: { ...fakes[0]!.info, agent: "f-long", pid: 400, sessionId: "sl", name: "report", task: "Check the totals month by month", cwd: "/Users/you/work/report", status: "idle", last: undefined, active: now - 24 * 3_600_000 }, items: longItems(), n: 0 };
	fakes.push(f);
	link(f, config, SECRET);
}

async function work(): Promise<void> {
	api.info = { ...api.info, status: "working", since: Date.now() - 4000, active: Date.now() };
	emit(api, { type: "info", info: api.info });
	emit(api, { type: "item", item: { k: "user", id: "u9", text: "Yes, open a PR and link the ticket.", images: 0, ts: Date.now() } });
	emit(api, { type: "stream_start", key: "s9", ts: Date.now() });
	// The model takes a moment before its first token: the transcript's activity row covers it.
	await new Promise((r) => setTimeout(r, 1500));
	for (const chunk of ["Opening the PR. ", "I'll reference TUL-512 in the description ", "and request a review from the team."]) {
		emit(api, { type: "stream", key: "s9", i: 0, kind: "text", delta: chunk });
		await new Promise((r) => setTimeout(r, 150));
	}
	emit(api, { type: "item", replaces: "s9", item: { k: "assistant", id: "s9", ts: Date.now(), blocks: [{ t: "text", text: "Opening the PR. I'll reference TUL-512 in the description and request a review from the team." }, { t: "tool", id: "t9", name: "bash", title: "gh pr create --fill", args: "" }] } });
	emit(api, { type: "tool_start", id: "t9", name: "bash", title: "gh pr create --fill" });
	emit(api, { type: "tool_update", id: "t9", output: "Creating pull request for fix/add-sign into main in acme/api\n\nhttps://github.com/acme/api/pull/" });
}

// A reasoning model's turn: a long run of thinking deltas at Pilark's 60 ms batching, then a short answer.
async function think(): Promise<void> {
	api.info = { ...api.info, status: "working", since: Date.now(), active: Date.now() };
	emit(api, { type: "info", info: api.info });
	// A key of its own each time: a reused one would draw the new stream into the finished message.
	const key = `s8${Date.now().toString(36)}`;
	emit(api, { type: "stream_start", key, ts: Date.now() });
	const sentence = "Let me check how `add()` rounds the totals before the report sums them, and whether the tests cover negative amounts. ";
	let thought = "";
	for (let n = 0; n < 150; n++) {
		const delta = n % 12 === 11 ? `${sentence}\n\n` : sentence;
		thought += delta;
		emit(api, { type: "stream", key, i: 0, kind: "thinking", delta });
		await wait(60);
	}
	let answer = "";
	for (const chunk of ["The totals drift because ", "`add()` rounds each line ", "instead of the sum."]) {
		answer += chunk;
		emit(api, { type: "stream", key, i: 1, kind: "text", delta: chunk });
		await wait(60);
	}
	emit(api, { type: "item", replaces: key, item: { k: "assistant", id: key, ts: Date.now(), blocks: [{ t: "thinking", text: thought }, { t: "text", text: answer }] } });
	api.info = { ...api.info, status: "idle" };
	emit(api, { type: "info", info: api.info });
}

/** Wider than the text of a document, which is up to 1000 px, and not as wide as a table gets in full width. */
const months = [
	"| Month | Orders | Total before the fix | Total after the fix | Difference | Largest order | Smallest order | Discounts | Refunds | Checked in |",
	"|---|---:|---:|---:|---:|---:|---:|---:|---:|---|",
	...Array.from({ length: 40 }, (_, n) => `| Month ${n + 1} | ${120 + n * 7} | ${1204 + n * 31}.48 | ${1204 + n * 31}.50 | 0.02 | ${88 + n}.90 | 4.20 | ${14 + n} | ${n % 5} | [report ${n + 1}](https://example.com/${n + 1}) |`),
].join("\n");

// A long answer, in pieces at Pilark's 60 ms batching. `write`: headings, lists, tables and code.
async function write(text: string, pieces = 150): Promise<void> {
	api.info = { ...api.info, status: "working", since: Date.now(), active: Date.now() };
	emit(api, { type: "info", info: api.info });
	const key = `s7${Date.now().toString(36)}`;
	emit(api, { type: "stream_start", key, ts: Date.now() });
	const step = Math.ceil(text.length / pieces);
	for (let i = 0; i < text.length; i += step) {
		emit(api, { type: "stream", key, i: 0, kind: "text", delta: text.slice(i, i + step) });
		await wait(60);
	}
	emit(api, { type: "item", replaces: key, item: { k: "assistant", id: key, ts: Date.now(), blocks: [{ t: "text", text }] } });
	api.info = { ...api.info, status: "idle" };
	emit(api, { type: "info", info: api.info });
	console.log("written");
}

// A message with several blocks: text, thinking, text that grows for two seconds, and a call of a tool of an extension.
// Then the tool runs, and says a line more every 250 ms until `turn end` or `turn fail`.
let ending: ((failed: boolean) => void) | undefined;
async function turn(): Promise<void> {
	api.info = { ...api.info, status: "working", since: Date.now(), active: Date.now() };
	emit(api, { type: "info", info: api.info });
	const id = `s6${Date.now().toString(36)}`;
	const call = `t-${id}`;
	const [name, title] = ["check_totals", "June"];
	const args = JSON.stringify({ month: "June", files: Array.from({ length: 12 }, (_, i) => `src/part_${i + 1}.py`) }, null, 2);
	const parts = [
		{ kind: "text", text: "The totals drift by **a cent or two**. I check where that starts.", pieces: 4 },
		{ kind: "thinking", text: "Each line is rounded before the sum, so every line can be half a cent off. ".repeat(20).trim(), pieces: 20 },
		{ kind: "text", text: "It starts in `add()`: it rounds each line, not the sum.\n\n".repeat(8).trim(), pieces: 32 },
		{ kind: "tool", text: args, pieces: 10, name },
	];
	emit(api, { type: "stream_start", key: id, ts: Date.now() });
	for (const [i, { kind, text, pieces, name }] of parts.entries()) {
		const step = Math.ceil(text.length / pieces);
		for (let at = 0; at < text.length; at += step) {
			emit(api, { type: "stream", key: id, i, kind, delta: text.slice(at, at + step), name });
			await wait(60);
		}
	}
	const blocks = parts.map((p) => (p.kind === "tool" ? { t: "tool", id: call, name, title, args } : { t: p.kind, text: p.text }));
	const reset = api.streaming?.id !== id; // pi says no more about the message then; this does, for test/ui/live.mjs
	emit(api, { type: "item", replaces: id, item: { k: "assistant", id, ts: Date.now(), blocks } });
	if (reset) return;
	emit(api, { type: "tool_start", id: call, name, title });
	let failed: boolean | undefined;
	ending = (f) => (failed = f);
	const lines: string[] = [];
	while (failed === undefined && api.tools?.has(call)) {
		lines.push(`part_${lines.length + 1}.py: ok`);
		emit(api, { type: "tool_update", id: call, output: lines.join("\n") });
		await wait(250);
	}
	if (failed === undefined) return; // the session ended or loaded again
	emit(api, { type: "tool_end", id: call, isError: failed });
	emit(api, { type: "item", item: { k: "tool", id: call, name, output: failed ? "June is a cent off" : "June adds up", isError: failed, truncated: false, ts: Date.now() } });
	api.info = { ...api.info, status: "idle" };
	emit(api, { type: "info", info: api.info });
}

/** What the microphone hears next, instead of the usual dictation (`hear`). */
const spoken: string[] = [];
/** Whether the computer can make a realtime call (there is nobody at the other end); `slow`: once told `call answer`. */
let calls: "" | "on" | "slow" = "";
let answerCall = (): void => {};
/** The computer has speech of its own. */
let speaks = false;
/** So many seconds of it: WAV in base64. */
function silence(seconds: number): string {
	const wav = Buffer.alloc(44 + seconds * 16_000);
	wav.write("RIFF");
	wav.writeUInt32LE(wav.length - 8, 4);
	wav.write("WAVEfmt ", 8);
	wav.writeUInt32LE(16, 16);
	wav.writeUInt16LE(1, 20);
	wav.writeUInt16LE(1, 22);
	wav.writeUInt32LE(8000, 24);
	wav.writeUInt32LE(16_000, 28);
	wav.writeUInt16LE(2, 32);
	wav.writeUInt16LE(16, 34);
	wav.write("data", 36);
	wav.writeUInt32LE(wav.length - 44, 40);
	return wav.toString("base64");
}

/** Asks in the first session, after what it already asks. */
function ask(p: Prompt): void {
	prompts.set("f-api", [...(prompts.get("f-api") ?? []), p]);
	emit(api, { type: "prompt", prompt: p });
}
let steps = 0;
/** The ID of a step. Not the time alone: commands run side by side, and two steps in the same millisecond would open the same file. */
const stepId = () => `t${Date.now()}-${++steps}`;

createInterface({ input: process.stdin }).on("line", async (line) => {
	const cmd = line.trim();
	if (cmd === "keep") keeps = true;
	if (cmd === "slow") held ??= [];
	if (cmd === "slow off") {
		const waiting = held ?? [];
		held = null;
		for (const r of waiting) r();
	}
	if (cmd === "work") await work();
	if (cmd === "think") await think();
	if (cmd === "write") await write(Array.from({ length: 6 }, (_, i) => `## Part ${i + 1}\n\n${md}\n\n`).join(""));
	if (cmd === "table") await write(`${months}\n\n${md}`, 60);
	if (cmd === "diagrams") await write(DIAGRAMS, 20);
	if (cmd === "turn") await turn();
	if (cmd === "turn end" || cmd === "turn fail") ending?.(cmd === "turn fail");
	if (cmd === "ask") {
		api.info = { ...api.info, status: "waiting" };
		emit(api, { type: "info", info: api.info });
		ask({ id: `pa${Date.now()}`, kind: "confirm", title: "Allow file change?", message: "edit wants to modify src/report.py (+12 −4)" });
	}
	if (cmd === "pick") ask({ id: `pp${Date.now()}`, kind: "select", title: "Which branch should the PR target?", options: ["main", "release/2026.10", "develop"] });
	if (cmd === "push") ask({ id: `pu${Date.now()}`, kind: "confirm", title: "Push 3 commits to main?" });
	if (cmd.startsWith("hear ")) spoken.push(cmd.slice(5));
	if (cmd === "call on" || cmd === "call slow") calls = cmd === "call on" ? "on" : "slow";
	if (cmd === "call off") calls = "";
	if (cmd === "call answer") answerCall();
	if (cmd === "speech on" || cmd === "speech off") speaks = cmd === "speech on";
	if (cmd === "type") ask({ id: `pt${Date.now()}`, kind: "input", title: "What should the branch be called?", placeholder: "fix/rounding" });
	if (cmd === "answer") {
		const [first, ...rest] = prompts.get("f-api") ?? [];
		prompts.set("f-api", rest);
		if (first) emit(api, { type: "prompt_end", id: first.id, by: "terminal" });
	}
	if (cmd === "doc" || cmd === "doc long" || cmd === "doc table" || cmd === "doc broken") {
		rmSync(docFile, { recursive: true, force: true });
		if (cmd === "doc broken") mkdirSync(docFile);
		else writeFileSync(docFile, cmd === "doc" ? PLAN.replace("- [ ] Round once", "- [x] Round once") : cmd === "doc table" ? `# Totals by month\n\n${months}\n` : PLAN + "\nOne more line of a long plan.\n".repeat(20_000));
		const id = stepId();
		docEntries.push(...wrote(id, "edit", { path: "docs/plans/rounding.md", edits: [] }, Date.now()));
		emit(api, { type: "item", item: { k: "assistant", id: `a${id}`, ts: Date.now(), blocks: [{ t: "tool", id, name: "edit", title: "docs/plans/rounding.md", args: "", docs: 1 }] } });
		emit(api, { type: "item", item: { k: "tool", id, name: "edit", output: "", diff: "@@ -29 +29 @@\n-- [ ] Round once at the end\n+- [x] Round once at the end", isError: false, truncated: false, ts: Date.now() } });
	}
	if (cmd === "doc code") {
		const id = stepId();
		edited = !edited;
		writeFileSync(join(docDir, "src/report.ts"), edited ? REPORT.replace("rounds once at the end.", "rounds once, at the very end.") : REPORT);
		docEntries.push(...wrote(id, "edit", { path: "src/report.ts", edits: [] }, Date.now()));
		emit(api, { type: "item", item: { k: "assistant", id: `a${id}`, ts: Date.now(), blocks: [fileStep(id, "edit", "src/report.ts")] } });
		emit(api, { type: "item", item: { k: "tool", id, name: "edit", output: "", isError: false, truncated: false, ts: Date.now() } });
	}
	if (cmd === "doc languages" || cmd === "doc source") {
		for (const [path, content] of cmd === "doc source" ? LEDGER : LANGUAGES) {
			const id = stepId();
			mkdirSync(join(docDir, path, ".."), { recursive: true });
			writeFileSync(join(docDir, path), content);
			docEntries.push(...wrote(id, "write", { path, content }, Date.now()));
			emit(api, { type: "item", item: { k: "assistant", id: `a${id}`, ts: Date.now(), blocks: [fileStep(id, "write", path)] } });
			emit(api, { type: "item", item: { k: "tool", id, name: "write", output: "", isError: false, truncated: false, ts: Date.now() } });
			await wait(5); // the next one's time, by which files are sorted
		}
	}
	if (cmd === "doc blocks" || cmd === "doc diagrams") {
		const id = stepId();
		const path = cmd === "doc blocks" ? "docs/blocks.md" : "docs/diagrams.md";
		const content = cmd === "doc diagrams" ? DIAGRAMS : rewritten ? BLOCKS.replace("def total(lines):", "async def total_of(lines, places=2):").replace("Read the file", "Read the whole file") : BLOCKS;
		if (cmd === "doc blocks") rewritten = !rewritten;
		writeFileSync(join(docDir, path), content);
		docEntries.push(...wrote(id, "write", { path, content }, Date.now()));
		emit(api, { type: "item", item: { k: "assistant", id: `a${id}`, ts: Date.now(), blocks: [fileStep(id, "write", path)] } });
		emit(api, { type: "item", item: { k: "tool", id, name: "write", output: "", isError: false, truncated: false, ts: Date.now() } });
	}
	if (cmd === "doc two") {
		const id = stepId();
		docEntries.push(...wrote(id, "multi_edit", { edits: [{ path: "docs/plans/rounding.md" }, { path: "CHANGELOG.md" }] }, Date.now()));
		emit(api, { type: "item", item: { k: "assistant", id: `a${id}`, ts: Date.now(), blocks: [{ t: "tool", id, name: "multi_edit", title: "docs/plans/rounding.md, CHANGELOG.md", args: "", docs: 2 }] } });
		emit(api, { type: "item", item: { k: "tool", id, name: "multi_edit", output: "Edited 2 files", isError: false, truncated: false, ts: Date.now() } });
	}
	if (cmd === "doc many") {
		const id = stepId();
		const edits = Array.from({ length: 250 }, (_, n) => ({ path: `src/parts/part-${n + 1}.ts` }));
		mkdirSync(join(docDir, "src/parts"), { recursive: true });
		for (const { path } of edits) writeFileSync(join(docDir, path), "export {};\n");
		docEntries.push(...wrote(id, "multi_edit", { edits }, Date.now()));
		emit(api, { type: "item", item: { k: "assistant", id: `a${id}`, ts: Date.now(), blocks: [{ t: "tool", id, name: "multi_edit", title: "250 files", args: "", docs: 250 }] } });
		emit(api, { type: "item", item: { k: "tool", id, name: "multi_edit", output: "Edited 250 files", isError: false, truncated: false, ts: Date.now() } });
	}
	if (cmd.startsWith("doc web ")) webFiles = Number(cmd.slice(8));
	if (cmd === "doc more") {
		for (const path of ["docs/archive/rounding.md", "docs/plans/export.md", "docs/plans/what-the-report-should-do-while-offline.md"]) {
			const id = stepId();
			const content = `# ${path.split("/").at(-1)!.replace(/-|\.md/g, " ").trim()}\n\nFrom \`${path}\`.\n${"\nWhat it says, over and over, so that it fills more than a screen.\n".repeat(5)}\n${Array.from({ length: 900 }, (_, n) => `word${n}`).join(" ")}\n`;
			mkdirSync(join(docDir, path, ".."), { recursive: true });
			writeFileSync(join(docDir, path), content);
			docEntries.push(...wrote(id, "write", { path, content }, Date.now()));
			emit(api, { type: "item", item: { k: "assistant", id: `a${id}`, ts: Date.now(), blocks: [{ t: "tool", id, name: "write", title: path, args: "", docs: 1 }] } });
			emit(api, { type: "item", item: { k: "tool", id, name: "write", output: "", isError: false, truncated: false, ts: Date.now() } });
			await wait(5); // the next one's time, by which files are sorted
		}
	}
	if (cmd === "back") {
		api.quit = false;
		link(api, config, SECRET);
	}
	if (cmd === "old pi" || cmd === "old pi off") oldPi = cmd === "old pi";
	if (cmd.startsWith("old pi")) oldFirst = cmd === "old pi first";
	if (cmd === "doc delete") {
		rmSync(docFile, { force: true });
		emit(api, { type: "info", info: api.info });
	}
	if (cmd === "done") {
		emit(api, { type: "tool_end", id: "t9", isError: false });
		emit(api, { type: "item", item: { k: "tool", id: "t9", name: "bash", output: "https://github.com/acme/api/pull/918", isError: false, truncated: false, ts: Date.now() } });
		api.info = { ...api.info, status: "idle", active: Date.now() };
		emit(api, { type: "info", info: api.info });
	}
	if (cmd === "quiet") {
		web.items = [];
		emit(web, { type: "reset" });
	}
	// A search tool f-web's MCP server brought, which pi doesn't report until it is asked.
	if (cmd === "search comes") fakes[1].info = { ...fakes[1].info, webSearch: true };
	if (cmd === "renew" || cmd === "resume" || cmd === "quit") {
		// pi drops its link and, after /new, comes back under the same agent id with an empty session, after /resume with another one.
		api.link?.stop();
		ends(api);
		api.quit = cmd === "quit";
		if (cmd === "quit") return;
		await wait(600);
		api.items = cmd === "resume" ? longItems() : [];
		api.streaming = undefined;
		api.tools?.clear();
		docEntries = [];
		api.n = 0;
		prompts.delete(api.info.agent);
		api.info = { ...api.info, sessionId: `s${Date.now()}`, task: undefined, last: undefined, status: "idle" };
		link(api, config, SECRET);
	}
	if (cmd === "compact" || cmd === "compact fail") compact(api, "threshold", cmd === "compact fail");
	if (cmd === "uncompact" && api.uncompacted) {
		api.items = api.uncompacted;
		api.uncompacted = undefined;
		emit(api, { type: "reset" });
	}
	if (cmd === "close renew") closeRenews = true;
	// pi writes its session file: what you sent and what it wrote (`write`) get their final ids, and the transcript loads again.
	if (cmd === "saved") {
		api.items = api.items.map((x) => ((x.k === "user" && /^u\d{10,}$/.test(x.id)) || (x.k === "assistant" && x.id.startsWith("s7")) ? { ...x, id: `e${x.id}` } : x));
		emit(api, { type: "reset" });
	}
	if (cmd === "lose") {
		for (const id of openDrafts) drafts.close({ id, how: "discard" });
		openDrafts.clear();
	}
	if (cmd === "box") await offerBox();
	if (cmd === "box again") await offerBox("fx2");
	if (cmd === "box remove") removeBox();
	// This phone is refused, as after `/remote devices` or with a wrong clock, and accepted again.
	if (cmd === "refuse") {
		refusedDevices.push(...devices.remove(devices.list().map((d) => d.id)));
		(hub as any).dropStreams(refusedDevices.map((d) => d.id));
	}
	if (cmd === "accept") for (const d of refusedDevices.splice(0)) devices.add(d);
	if (cmd === "box off") boxOff();
	if (cmd === "many" || cmd === "many 30") manyOn(Number(cmd.slice(5)));
	if (cmd === "closed" || /^closed (many|none|fails?|slow)$/.test(cmd)) closedState = cmd.slice(7);
	if (cmd === "closed") ended.length = 0;
	if (cmd === "closed taken") taken = true;
	if (cmd === "closed" || cmd === "closed go") {
		closedState = closedState === "slow" ? "" : closedState;
		for (const r of heldClosed.splice(0)) r();
	}
	if (/^closed open( c\d)?$/.test(cmd)) {
		const { id, name, task, cwd } = CLOSED.laptop.find((s) => cmd.endsWith(s.id)) ?? CLOSED.laptop[0]!;
		const f: Fake = { info: { ...api.info, agent: "f-again", pid: 401, sessionId: id, name: name || basename(cwd), task, cwd, status: "idle", last: undefined, active: Date.now() }, items: [], n: 0 };
		fakes.push(f);
		link(f, config, SECRET);
	}
	if (cmd === "closed quit") {
		const [f] = fakes.splice(fakes.findIndex((x) => x.info.agent === "f-again"), 1);
		f!.link?.stop();
		CLOSED.laptop.find((s) => s.id === f!.info.sessionId)!.active = Date.now();
	}
	if (cmd === "many off") manyOff();
	if (cmd === "long") longOn();
	if (cmd === "box on") await boxOn();
	if (cmd === "realtime off" || cmd === "realtime on") voiceConfig = { realtime: cmd === "realtime off" ? "off" : "auto" };
	if (cmd === "pair") console.log(hub.createPairing().links.map((l) => l.url).join("\n"));
});

const links = hub.createPairing().links;
console.log(`Pilark UI fixture on port ${port}. Pair:`);
for (const l of links) console.log(`  ${l.label}: ${l.url}`);
console.log("stdin: work | think | write | table | ask | pick | type | answer | done | doc | doc delete | doc long | doc table | doc code | doc languages | doc source | doc broken | doc two | doc more | doc many | doc web 4 | back | old pi | old pi first | old pi off | quiet | compact | compact fail | uncompact | saved | search comes | renew | quit | close renew | lose | pair | box | box again | box remove | box off | box on | refuse | accept | realtime off | realtime on | push | hear <words> | call on | call slow | call answer | call off | speech on | speech off | many | many 30 | many off | long | closed | closed many | closed none | closed fail | closed fails | closed slow | closed go | closed open | closed quit | closed taken");
