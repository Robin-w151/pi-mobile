// Which language a file or a code block is in, by its name only: guessing from the text is slow and often wrong.
// No highlight.js in here, as this is part of the page's script.

/** What the worker can colour, by the names highlight.js uses. */
export const Language = {
	TypeScript: "typescript",
	JavaScript: "javascript",
	Json: "json",
	Css: "css",
	Scss: "scss",
	Html: "xml",
	Python: "python",
	Go: "go",
	Rust: "rust",
	Java: "java",
	Kotlin: "kotlin",
	Swift: "swift",
	C: "c",
	Cpp: "cpp",
	CSharp: "csharp",
	Php: "php",
	Ruby: "ruby",
	Bash: "bash",
	Yaml: "yaml",
	Ini: "ini",
	Sql: "sql",
	Dockerfile: "dockerfile",
	Diff: "diff",
	Lua: "lua",
	Makefile: "makefile",
	Dart: "dart",
	GraphQL: "graphql",
	PowerShell: "powershell",
	Markdown: "markdown",
} as const;
export type Language = (typeof Language)[keyof typeof Language];

type Names = Partial<Record<Language, string>>;

/** The endings of files. After a fence they work as well. */
const ENDINGS: Names = {
	typescript: "ts tsx mts cts",
	javascript: "js jsx mjs cjs",
	json: "json jsonc json5 jsonl ndjson webmanifest map ipynb",
	css: "css",
	scss: "scss",
	// Svelte and Vue have no language of their own: HTML with the script and style in it.
	xml: "html htm xhtml xml svg xsl xsd plist rss atom svelte vue",
	python: "py pyi pyw",
	go: "go",
	rust: "rs",
	java: "java",
	kotlin: "kt kts",
	swift: "swift",
	c: "c h",
	cpp: "cpp cc cxx hpp hh hxx ino",
	csharp: "cs csx",
	php: "php phtml",
	ruby: "rb gemspec podspec rake ru",
	bash: "sh bash zsh ksh",
	yaml: "yaml yml",
	ini: "ini toml cfg properties service",
	sql: "sql",
	dockerfile: "dockerfile",
	diff: "diff patch",
	lua: "lua",
	makefile: "mk mak",
	dart: "dart",
	graphql: "graphql gql graphqls",
	powershell: "ps1 psm1 psd1",
	markdown: "md markdown mdown mdx",
};

/** Files known by their whole name, in lower case. Another part may follow: `Dockerfile.dev`, `.env.local`. Not `.lock`: those files are something else. */
const FILES: Names = {
	json: ".babelrc",
	ruby: "gemfile rakefile podfile",
	bash: ".bashrc .bash_profile .bash_aliases .bash_logout .profile .zshrc .zprofile .zshenv",
	ini: ".env .editorconfig .gitconfig .npmrc cargo.lock poetry.lock uv.lock",
	dockerfile: "dockerfile containerfile",
	makefile: "makefile gnumakefile",
};

/** What else people write after a fence, beside a language's own name and the endings. */
const WORDS: Names = {
	javascript: "node",
	python: "python3",
	go: "golang",
	cpp: "c++",
	csharp: "c#",
	bash: "shell console",
	dockerfile: "docker",
	makefile: "make",
	powershell: "pwsh ps",
};

// Maps, not objects: a file may be called `constructor`.
const byName = (...all: Names[]) => new Map(all.flatMap((names) => Object.entries(names).flatMap(([language, list]) => list.split(" ").map((name) => [name, language as Language] as const))));
const endings = byName(ENDINGS);
const files = byName(FILES);
const words = new Map([...byName(ENDINGS, WORDS), ...Object.values(Language).map((language) => [language, language] as const)]);

/** The language of a file by its name, without the path. */
export function languageOfFile(name: string): Language | undefined {
	const lower = name.toLowerCase();
	const dot = lower.lastIndexOf(".");
	const ending = dot >= 0 ? lower.slice(dot + 1) : "";
	return files.get(lower) ?? endings.get(ending) ?? (ending === "lock" ? undefined : files.get(/^\.?[^.]*/.exec(lower)![0]));
}

/** The language of a code block by the word after its fence. */
export function languageOfWord(word: string): Language | undefined {
	return words.get(word.toLowerCase());
}
