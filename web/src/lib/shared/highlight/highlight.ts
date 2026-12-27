// Code to coloured HTML, with highlight.js. Only worker.ts and the tests import this: the library is large, and a long
// file takes a phone about a second.
//
// The page may draw the answer with {@html} (docs/ui.md, "Components"): highlight.js escapes the code, and the only
// tags in it are its own <span class="hljs-…">. test/highlight.test.ts checks both for every language.

import type { LanguageFn } from "highlight.js";
import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import c from "highlight.js/lib/languages/c";
import cpp from "highlight.js/lib/languages/cpp";
import csharp from "highlight.js/lib/languages/csharp";
import css from "highlight.js/lib/languages/css";
import dart from "highlight.js/lib/languages/dart";
import diff from "highlight.js/lib/languages/diff";
import dockerfile from "highlight.js/lib/languages/dockerfile";
import go from "highlight.js/lib/languages/go";
import graphql from "highlight.js/lib/languages/graphql";
import ini from "highlight.js/lib/languages/ini";
import java from "highlight.js/lib/languages/java";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import kotlin from "highlight.js/lib/languages/kotlin";
import lua from "highlight.js/lib/languages/lua";
import makefile from "highlight.js/lib/languages/makefile";
import markdown from "highlight.js/lib/languages/markdown";
import php from "highlight.js/lib/languages/php";
import powershell from "highlight.js/lib/languages/powershell";
import python from "highlight.js/lib/languages/python";
import ruby from "highlight.js/lib/languages/ruby";
import rust from "highlight.js/lib/languages/rust";
import scss from "highlight.js/lib/languages/scss";
import sql from "highlight.js/lib/languages/sql";
import swift from "highlight.js/lib/languages/swift";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";
import yaml from "highlight.js/lib/languages/yaml";
import type { Language } from "./languages.ts";

const LANGUAGES: Record<Language, LanguageFn> = {
	bash, c, cpp, csharp, css, dart, diff, dockerfile, go, graphql, ini, java, javascript, json, kotlin, lua, makefile,
	markdown, php, powershell, python, ruby, rust, scss, sql, swift, typescript, xml, yaml,
};
for (const [name, language] of Object.entries(LANGUAGES)) hljs.registerLanguage(name, language);

/** HTML that shows exactly `code`, or nothing when it can't be coloured. */
export function highlight(code: string, language: Language): string | undefined {
	const { value, errorRaised } = hljs.highlight(code, { language, ignoreIllegals: true });
	if (errorRaised) return undefined;
	// The browser reads \r\n in HTML as \n, and the text would no longer be the file's.
	return withoutPlain(value).replaceAll("\r", "&#13;");
}

/** What highlight.js marks most often of all that app.css has no colour for. */
const PLAIN = /class="hljs-(property|params|function|operator|punctuation)[" ]/;

/** Leaves out the spans without a colour: with fewer elements the page draws a long file faster. */
function withoutPlain(html: string): string {
	const left: boolean[] = [];
	return html.replace(/<span [^>]*>|<\/span>/g, (tag) => {
		if (tag === "</span>") return left.pop() ? "" : tag;
		const plain = PLAIN.test(tag);
		left.push(plain);
		return plain ? "" : tag;
	});
}
